// AOTC Track — will this fit in ONE text message? (Dec 2026)
//
// One file for both sides (like visitors-text.js): the Messages page and the
// announcement box count with it as you type, and the server checks with the
// same code before anything is sent, so the counter and the refusal agree.
//
// One SMS holds 160 characters in the GSM alphabet (plain letters, digits,
// most punctuation; ^ { } [ ] ~ \ | € count as two). One character outside it
// (an emoji, Ghanaian letters such as ɛ ɔ, many accented letters) turns the
// whole text into Unicode, and then one SMS holds only 70. Curly quotes,
// long dashes and the ellipsis that phones type by themselves are swapped for
// their plain forms first (gsmSafe), so they do not cost the 160.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SmsText = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BASIC = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
  const EXT = '^{}\\[~]|€\f';
  const basic = new Set(BASIC), ext = new Set(EXT);
  const ONE_GSM = 160, ONE_UNICODE = 70;

  function gsmSafe(text) {
    return String(text == null ? '' : text)
      .replace(/[‘’‚′`´]/g, "'")
      .replace(/[“”„″]/g, '"')
      .replace(/[–—−]/g, '-')
      .replace(/…/g, '...')
      .replace(/[    ]/g, ' ')
      .replace(/•/g, '-')
      .replace(/\t/g, ' ');
  }

  // { text, chars, unicode, limit, left, fits }
  function smsInfo(raw) {
    const text = gsmSafe(raw);
    const chars = [...text];
    const unicode = chars.some(c => !basic.has(c) && !ext.has(c));
    // Unicode texts are counted in UTF-16 units: an emoji takes two of the 70.
    const count = unicode ? text.length : chars.reduce((n, c) => n + (ext.has(c) ? 2 : 1), 0);
    const limit = unicode ? ONE_UNICODE : ONE_GSM;
    const odd = unicode ? [...new Set(chars.filter(c => !basic.has(c) && !ext.has(c)))] : [];
    return { text, chars: count, unicode, limit, left: limit - count, fits: count <= limit, odd };
  }

  // What the recipient's phone shows: who it is from, then the message. The
  // sender ID (PCG-AOTC) already says it is from the church.
  function smsBody(fromName, text) {
    const who = String(fromName || '').trim();
    return who ? `${who}: ${String(text || '').trim()}` : String(text || '').trim();
  }

  return { gsmSafe, smsInfo, smsBody, ONE_GSM, ONE_UNICODE };
});
