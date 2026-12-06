// Chat messages that also go by SMS (Dec 2026). The message itself appears in
// the app at once; the TEXTS go out only when approved (the user: "anything
// that goes out should go through approval" — Session Clerk or an admin;
// their own go straight out). See utils/smsSenders.js isMessageApprover.
//
// message.sms = { status: 'pending' | 'sent' | 'declined', text, chars, limit,
//                 requestedAt, decidedByName, decidedAt, declineReason,
//                 sent, failed, noPhone, at }
const db = require('./db');
const push = require('./push');
const { sendSms } = require('./sms');
const { isMessageApprover, messageApproverIds } = require('./smsSenders');

const phoneKey = s => String(s || '').replace(/\D/g, '').slice(-9);
const APPROVALS_LINK = '/messages.html?tab=approvals';

function textOnlyMembers(conv) {
  return (conv.textOnlyIds || []).map(id => db.findById('members', Number(id))).filter(Boolean);
}

// Text everyone else in the conversation with a phone — login members and
// text-only roster officers — once per number. → { sent, failed, noPhone }
async function deliverChatSms(conv, msg) {
  const others = (conv.memberIds || []).filter(id => Number(id) !== Number(msg.fromUserId));
  const people = [
    ...others.map(id => db.findById('users', Number(id))).filter(u => u && !u.disabled),
    ...textOnlyMembers(conv),
  ];
  const seen = new Set(); let sent = 0, failed = 0, noPhone = 0;
  for (const p of people) {
    const k = phoneKey(p.phone);
    if (!k) { noPhone++; continue; }
    if (seen.has(k)) continue; seen.add(k);
    try { const r = await sendSms({ to: p.phone, message: msg.sms.text }); if (r && !r.skipped && !r.error) sent++; else failed++; } catch (e) { failed++; }
  }
  return { sent, failed, noPhone };
}

function convTitle(conv) {
  if (conv.type === 'group') return conv.title || 'Group';
  const names = (conv.memberIds || []).map(id => (db.findById('users', Number(id)) || {}).name).filter(Boolean);
  return names.join(' & ');
}
function recipientsCount(conv, msg) {
  const others = (conv.memberIds || []).filter(id => Number(id) !== Number(msg.fromUserId));
  const withPhone = others.map(id => db.findById('users', Number(id))).filter(u => u && !u.disabled && phoneKey(u.phone)).length
    + textOnlyMembers(conv).filter(m => phoneKey(m.phone)).length;
  return withPhone;
}

async function requestApproval(conv, msg, sender) {
  try {
    await push.sendPushToUsers(messageApproverIds().filter(id => Number(id) !== Number(sender.id)), {
      title: 'SMS waiting for your approval',
      body: `${sender.name || 'Someone'} in "${convTitle(conv)}": ${msg.text.slice(0, 90)}`,
      url: APPROVALS_LINK, kind: 'approval',
    });
  } catch (e) {}
}

function pendingChatSms() {
  return db.findAll('messages', m => m.sms && m.sms.status === 'pending')
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
    .map(m => {
      const conv = db.findById('conversations', Number(m.conversationId)) || {};
      return { id: m.id, conversationId: m.conversationId, conversation: convTitle(conv), fromName: m.fromName, text: m.sms.text, chars: m.sms.chars, limit: m.sms.limit, requestedAt: m.sms.requestedAt || m.createdAt, phones: recipientsCount(conv, m) };
    });
}

async function approveChatSms(approver, id) {
  if (!isMessageApprover(approver)) return { status: 403, body: { error: 'Only the Session Clerk or an admin can approve what goes out.' } };
  const msg = db.findById('messages', Number(id));
  if (!msg || !msg.sms) return { status: 404, body: { error: 'Message not found.' } };
  if (msg.sms.status !== 'pending') return { status: 409, body: { error: 'This text has already been decided.' } };
  const conv = db.findById('conversations', Number(msg.conversationId));
  if (!conv) return { status: 404, body: { error: 'Conversation not found.' } };
  db.update('messages', msg.id, { sms: { ...msg.sms, status: 'sending' } });
  const r = await deliverChatSms(conv, msg);
  const sms = { ...msg.sms, status: 'sent', ...r, decidedByName: approver.name || '', decidedAt: new Date().toISOString(), at: new Date().toISOString() };
  db.update('messages', msg.id, { sms });
  try { require('./activityLog').logActivity({ userId: approver.id, userName: approver.name, action: `Approved SMS from ${msg.fromName} in "${convTitle(conv)}" — sent to ${r.sent}`, entityType: 'message', entityId: msg.id, entityLabel: msg.text.slice(0, 60) }); } catch (e) {}
  try { await push.sendPushToUsers([msg.fromUserId], { title: 'Your text was approved', body: `"${msg.text.slice(0, 80)}" — sent by SMS to ${r.sent}.`, url: `/messages.html?c=${conv.id}`, kind: 'sms-status' }); } catch (e) {}
  return { status: 200, body: { id: msg.id, sms } };
}

async function declineChatSms(approver, id, reason) {
  if (!isMessageApprover(approver)) return { status: 403, body: { error: 'Only the Session Clerk or an admin can approve what goes out.' } };
  const msg = db.findById('messages', Number(id));
  if (!msg || !msg.sms) return { status: 404, body: { error: 'Message not found.' } };
  if (msg.sms.status !== 'pending') return { status: 409, body: { error: 'This text has already been decided.' } };
  const why = String(reason || '').trim().slice(0, 300);
  const sms = { ...msg.sms, status: 'declined', declineReason: why, decidedByName: approver.name || '', decidedAt: new Date().toISOString() };
  db.update('messages', msg.id, { sms });
  try { require('./activityLog').logActivity({ userId: approver.id, userName: approver.name, action: `Declined SMS from ${msg.fromName}${why ? `: ${why}` : ''}`, entityType: 'message', entityId: msg.id, entityLabel: msg.text.slice(0, 60) }); } catch (e) {}
  try { await push.sendPushToUsers([msg.fromUserId], { title: 'Your text was not approved', body: `"${msg.text.slice(0, 80)}" was not sent by SMS${why ? ` — ${why}` : ''}. It is still in the chat.`, url: `/messages.html?c=${msg.conversationId}`, kind: 'sms-status' }); } catch (e) {}
  return { status: 200, body: { id: msg.id, sms } };
}

module.exports = { deliverChatSms, requestApproval, pendingChatSms, approveChatSms, declineChatSms, textOnlyMembers };
