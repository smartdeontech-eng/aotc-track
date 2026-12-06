// Message and announcement audiences (Dec 2026, the user's request): tick
// "Secretaries", "Assistant secretaries", "Chairpersons & Presidents",
// "Coordinators"… instead of picking people one by one.
//
// People come from two places, and a person is counted once:
//   - login accounts — their Position (free text on User Accounts). An account
//     with role 'secretary' and no position counts as a Secretary (that role is
//     the committee/group secretary's login);
//   - committee/group rosters (`members`) — their Position (Secretary,
//     Assistant Secretary, Financial Secretary, Chairperson, President,
//     Coordinator, Member). A roster person whose email or phone matches an
//     active login account IS that account. One without a login can only be
//     reached by SMS or email (announcements), never by an in-app message.
// Linked workspaces (linkedTo) fold into their main account. Switched-off
// accounts, archived committees/groups and their rosters are left out.
// Classification is by the position's words, so a new title like
// "Asst. Secretary" or "Group Coordinator" falls into place by itself.
const db = require('./db');
const { activeUsers } = require('./accountStatus');

const AUDIENCES = [
  { key: 'secretaries', label: 'Secretaries', test: p => /secretary/.test(p) && !/assist|asst|deputy|vice|financ|treasur/.test(p) },
  { key: 'assistants', label: 'Assistant secretaries', test: p => /(assist\w*|asst\.?|deputy|vice)[\s-]*secretary/.test(p) },
  { key: 'finsecs', label: 'Financial secretaries', test: p => /financ\w*[\s-]*secretary/.test(p) },
  { key: 'chairs', label: 'Chairpersons & Presidents', test: p => /\b(chair\w*|president)\b/.test(p) && !/assist|deputy|vice/.test(p) },
  { key: 'vicechairs', label: 'Vice chairpersons & vice presidents', test: p => /(vice|deputy|assist\w*)[\s-]*(chair\w*|president)/.test(p) },
  { key: 'coordinators', label: 'Coordinators', test: p => /co-?ordinator/.test(p) && !/assist|deputy|vice/.test(p) },
];

const norm = s => String(s || '').trim().toLowerCase();
const phoneKey = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };

function classify(position, role) {
  const p = norm(position);
  if (!p) return role === 'secretary' ? ['secretaries'] : [];
  return AUDIENCES.filter(a => a.test(p)).map(a => a.key);
}

function entityNames() {
  const map = new Map(); const archived = new Set();
  db.findAll('committees').forEach(c => { map.set(`committee:${c.id}`, c.name); if (c.active === false) archived.add(`committee:${c.id}`); });
  db.findAll('groups').forEach(g => { map.set(`group:${g.id}`, g.name); if (g.active === false) archived.add(`group:${g.id}`); });
  return { map, archived };
}

// Every classified person: [{ key:'u:12'|'m:34', kind, id, name, where, position,
// account, phone, email, audiences:[...] }], sorted by name.
function audiencePeople() {
  const { map: names, archived } = entityNames();
  const users = activeUsers();
  const byId = new Map(users.map(u => [Number(u.id), u]));
  const rootOf = u => (u.linkedTo && byId.has(Number(u.linkedTo))) ? byId.get(Number(u.linkedTo)) : u;
  const people = new Map();
  const add = (key, base, auds, where, position) => {
    if (!auds.length) return;
    const p = people.get(key) || { ...base, where: [], positions: [], audiences: [] };
    auds.forEach(a => { if (!p.audiences.includes(a)) p.audiences.push(a); });
    if (where && !p.where.includes(where)) p.where.push(where);
    if (position && !p.positions.includes(position)) p.positions.push(position);
    people.set(key, p);
  };
  const userBase = u => ({ key: `u:${u.id}`, kind: 'user', id: Number(u.id), name: u.name || u.email || 'User', account: true, phone: !!u.phone, email: !!u.email });
  const entWhere = e => e && e.type && e.type !== 'congregation' ? names.get(`${e.type}:${Number(e.id)}`) : '';

  users.forEach(u => {
    const ent = u.entity && u.entity.type ? `${u.entity.type}:${Number(u.entity.id)}` : '';
    if (ent && archived.has(ent)) return;
    const root = rootOf(u);
    add(`u:${root.id}`, userBase(root), classify(u.position, u.role), entWhere(u.entity), (u.position || '').trim());
  });

  const byEmail = new Map(), byPhone = new Map();
  users.forEach(u => { const r = rootOf(u); if (u.email) byEmail.set(norm(u.email), r); const k = phoneKey(u.phone); if (k) byPhone.set(k, r); });
  db.findAll('members').forEach(m => {
    const ent = `${m.entityType}:${Number(m.entityId)}`;
    if (archived.has(ent) || !names.has(ent)) return;
    const auds = classify(m.position, null);
    if (!auds.length) return;
    const acct = (m.email && byEmail.get(norm(m.email))) || (phoneKey(m.phone) && byPhone.get(phoneKey(m.phone)));
    if (acct) add(`u:${acct.id}`, userBase(acct), auds, names.get(ent), m.position);
    else add(`m:${m.id}`, { key: `m:${m.id}`, kind: 'member', id: Number(m.id), name: m.name || 'Member', account: false, phone: !!m.phone, email: !!m.email }, auds, names.get(ent), m.position);
  });

  return [...people.values()]
    .map(p => ({ ...p, where: p.where.join(', '), position: p.positions.join(', ') }))
    .map(({ positions, ...p }) => p)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The audiences with their people (only audiences that have someone).
function audienceList({ accountsOnly = false, excludeUserId = null } = {}) {
  const people = audiencePeople().filter(p => (!accountsOnly || p.account) && !(p.kind === 'user' && Number(p.id) === Number(excludeUserId)));
  return AUDIENCES.map(a => ({ key: a.key, label: a.label, people: people.filter(p => p.audiences.includes(a.key)) }))
    .filter(a => a.people.length);
}

module.exports = { AUDIENCES, classify, audiencePeople, audienceList, phoneKey };
