// Email notifications. Uses nodemailer if SMTP is configured via environment
// variables; otherwise it safely does nothing (logs and returns) so the app
// never crashes or blocks on a missing/broken mail server.
//
// Configure in .env:
//   SMTP_HOST, SMTP_PORT, SMTP_SECURE ("true"/"false"), SMTP_USER, SMTP_PASS
//   MAIL_FROM        e.g. "AOTC Track <[email protected]>"
//   NOTIFY_EMAIL     who hears of a login-email request when no administrator has an email
//   APP_URL          base URL of the app, used in links (optional)

const nodemailer = require('nodemailer');
const { logNotification } = require('./notifications');
const { esc } = require('./html');

let injectedTransport = null; // for tests
let cachedTransport = null;

// Allow tests to inject a fake transport (an object with sendMail()).
function setTransport(t) {
  injectedTransport = t;
  cachedTransport = null;
}

function getTransport() {
  if (injectedTransport) return injectedTransport;
  if (cachedTransport) return cachedTransport;
  if (!process.env.SMTP_HOST) return null; // not configured
  cachedTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return cachedTransport;
}

async function sendMail({ to, subject, html, attachments }) {
  if (!to) return { skipped: 'no-recipient' };
  const transport = getTransport();
  if (!transport) {
    console.log(`[mail] SMTP not configured — skipping "${subject}" to ${to}`);
    return { skipped: 'not-configured' };
  }
  const from = process.env.MAIL_FROM || 'PCG Adabraka Official Town Congregation <no-reply@localhost>';
  try {
    const info = await transport.sendMail({ from, to, subject, html, attachments });
    console.log(`[mail] sent "${subject}" to ${to}`);
    return info;
  } catch (err) {
    // Never let email failure break the business action.
    console.error(`[mail] failed to send "${subject}" to ${to}:`, err.message);
    logNotification({
      level: 'error', source: 'email',
      message: `Email "${subject}" to ${to} failed: ${err.message}`,
      meta: { to, subject },
    });
    return { error: err.message };
  }
}

// ---- Notification templates ----
// Names and notes typed by people go into these as text, never as HTML: the
// "forgot my login email" form is open to anyone, and what they typed as their
// name used to reach the administrators' inbox as live HTML from our address.

async function sendPasswordResetEmail(user, resetLink) {
  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a">
      <h2 style="color:#0B4C86">Reset your password</h2>
      <p>Hi ${esc(user.name)},</p>
      <p>We received a request to reset the password for your AOTC Track staff account (${esc(user.email)}).</p>
      <p><a href="${resetLink}" style="background:#0B4C86;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">Reset password</a></p>
      <p style="color:#666;font-size:13px">This link expires in 1 hour. If you didn't request this, you can safely ignore this email — your password will not change.</p>
    </div>`;
  return sendMail({ to: user.email, subject: 'Reset your AOTC Track password', html });
}

async function sendForgotEmailRequest({ user, requestedName, admins }) {
  const recipients = (admins || []).map(a => a.email).filter(Boolean);
  const to = recipients.join(',') || process.env.NOTIFY_EMAIL;
  if (!to) return { skipped: 'no-admin-email' };
  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a">
      <h2 style="color:#0B4C86">Login email recovery request</h2>
      <p>Someone using the phone number on file for <strong>${esc(user.name)}</strong> asked to recover their login email
         ${requestedName ? `(they identified themselves as "${esc(String(requestedName).slice(0, 120))}")` : ''}.</p>
      <p>Their account email is: <strong>${esc(user.email)}</strong></p>
      <p style="color:#666;font-size:13px">Please verify their identity before sharing this, then help them sign in.</p>
    </div>`;
  return sendMail({ to, subject: 'Staff login recovery request', html });
}

module.exports = { setTransport, getTransport, sendMail, sendPasswordResetEmail, sendForgotEmailRequest };
