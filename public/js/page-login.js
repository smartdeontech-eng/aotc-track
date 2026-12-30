    document.getElementById('footerYear').textContent = new Date().getFullYear();

    // ---- Oct 2026 polish ----
    // Greeting by the time of day; Caps Lock warning; a working state on
    // every submit button so a slow network never looks like nothing happened.
    (function () {
      const h = new Date().getHours();
      const t = document.getElementById('lcTitle');
      if (t) t.textContent = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
      const pw = document.getElementById('password'), caps = document.getElementById('capsNote');
      const capsCheck = e => { if (caps && e.getModifierState) caps.hidden = !e.getModifierState('CapsLock'); };
      if (pw) { pw.addEventListener('keydown', capsCheck); pw.addEventListener('keyup', capsCheck); pw.addEventListener('blur', () => { if (caps) caps.hidden = true; }); }
      // Backup codes have letters and a dash; switch the keyboard for them.
      const code = document.getElementById('twoFaCode'), useBackup = document.getElementById('useBackupLink');
      if (useBackup && code) useBackup.addEventListener('click', () => {
        const backup = code.getAttribute('inputmode') === 'numeric';
        code.setAttribute('inputmode', backup ? 'text' : 'numeric');
        code.placeholder = backup ? 'xxxxx-xxxxx' : '000000';
        code.classList.toggle('is-backup', backup);
        useBackup.textContent = backup ? 'Use the 6-digit code' : 'Use a backup code';
        code.value = ''; code.focus();
      });
    })();
    // Busy state: wraps a form's submit handler so its button spins and can't
    // be pressed twice. The handler's own success/redirect code is unchanged.
    function lcBusyOn(btn, label) { if (!btn || btn.dataset.busy) return; btn.dataset.busy = btn.innerHTML; btn.disabled = true; btn.classList.add('is-busy'); btn.innerHTML = '<span class="lc-spin" aria-hidden="true"></span>' + label; }
    function lcBusyOff(btn) { if (!btn || !btn.dataset.busy) return; btn.innerHTML = btn.dataset.busy; delete btn.dataset.busy; btn.disabled = false; btn.classList.remove('is-busy'); }
    [['loginForm', 'Logging in…'], ['twoFaForm', 'Checking…'], ['mustChangeForm', 'Saving…']].forEach(([id, label]) => {
      const f = document.getElementById(id); if (!f) return;
      const btn = f.querySelector('button[type="submit"]');
      f.addEventListener('submit', () => lcBusyOn(btn, label), true);
    });
    // Turn the spinner off again whenever an error appears, or the next step shows.
    ['error', 'twoFaError', 'mcError'].forEach(id => {
      const el = document.getElementById(id); if (!el) return;
      new MutationObserver(() => { if (el.textContent.trim()) document.querySelectorAll('.lc-submit.is-busy').forEach(lcBusyOff); }).observe(el, { childList: true, characterData: true, subtree: true });
    });
    ['twoFaForm', 'mustChangeForm', 'loginForm'].forEach(id => {
      const el = document.getElementById(id); if (!el) return;
      new MutationObserver(() => document.querySelectorAll('.lc-submit.is-busy').forEach(b => { if (!b.closest('form') || b.closest('form').style.display === 'none') lcBusyOff(b); })).observe(el, { attributes: true, attributeFilter: ['style'] });
    });
    window.addEventListener('pageshow', () => document.querySelectorAll('.lc-submit.is-busy').forEach(lcBusyOff));
    // The lead line follows the step.
    (function () {
      const lead = document.getElementById('lcLead'), title = document.getElementById('lcTitle'); if (!lead) return;
      const first = { t: title.textContent, l: lead.textContent };
      const sync = () => {
        if (document.getElementById('twoFaForm').style.display === 'block') { title.textContent = 'Check it’s you'; lead.textContent = 'One more step to keep the account safe.'; }
        else if (document.getElementById('mustChangeForm').style.display === 'block') { title.textContent = 'Choose a new password'; lead.textContent = 'You’ll use it from now on.'; }
        else { title.textContent = first.t; lead.textContent = first.l; }
      };
      ['twoFaForm', 'mustChangeForm', 'loginForm'].forEach(id => new MutationObserver(sync).observe(document.getElementById(id), { attributes: true, attributeFilter: ['style'] }));
    })();
    let pendingToken = null;
    let rememberMe = false;
    let twoFaMethod = 'totp';

    const wa = window.SimpleWebAuthnBrowser;

    // ---- Biometric / passkey sign-in ----
    // Where the device can do it, this comes FIRST, before email and password
    // (0.5.0): one press and you are in. A computer without Face ID, Touch ID or
    // Windows Hello gets the email form first and a passkey button under it.
    const passRow = document.getElementById('biometricRow');
    const passBtn = document.getElementById('biometricBtn');
    const passHint = document.getElementById('biometricHint');
    const passErr = document.getElementById('biometricError');
    const FACE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8V6a3 3 0 0 1 3-3h2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2M8.5 9v1.5M15.5 9v1.5M12 9v4h-1M9 16c1.7 1.3 4.3 1.3 6 0"/></svg>';
    const FINGER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 11c0 3 0 5-1 7M8 10a4 4 0 0 1 8 0c0 3.5-.4 5.5-1 7M5 12a7 7 0 0 1 12-5M4 9a9 9 0 0 1 16 0v3M15 12c0 3 0 5.5-.7 8"/></svg>';
    const KEY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3"/></svg>';
    // What this device calls it. An iPhone with a Home button has Touch ID.
    const pass = (function () {
      const ua = navigator.userAgent, touch = navigator.maxTouchPoints > 1;
      if (/iPhone|iPod/.test(ua)) return Math.max(screen.width, screen.height) <= 736 ? { name: 'Touch ID', icon: FINGER } : { name: 'Face ID', icon: FACE };
      if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch)) return { name: 'Face ID or Touch ID', icon: FACE };
      if (/Macintosh/.test(ua)) return { name: 'Touch ID', icon: FINGER };
      if (/Android/.test(ua)) return { name: 'fingerprint or face', icon: FINGER };
      if (/Windows/.test(ua)) return { name: 'Windows Hello', icon: FACE };
      return { name: 'a passkey', icon: KEY };
    })();
    const cap = s => s[0].toUpperCase() + s.slice(1);
    const remembering = document.getElementById('rememberMe');

    // On a computer the cursor starts in the email box; on a phone that would
    // throw the keyboard up. Never taken from somebody already typing.
    function startAtEmail() {
      if (document.activeElement === document.body && matchMedia('(pointer: fine)').matches) document.getElementById('email').focus();
    }
    function placePasskey(first) {
      // The answer came late and they have started with their email: leave the boxes where they are.
      if (/^(email|password)$/.test(document.activeElement.id) || document.getElementById('email').value) first = false;
      const row = document.getElementById('rememberRow'), or = document.getElementById('orDivider');
      const name = first ? pass.name : 'a passkey';
      document.getElementById('biometricIcon').innerHTML = first ? pass.icon : KEY;
      document.getElementById('biometricLabel').textContent = 'Sign in with ' + name;
      passRow.hidden = false; or.hidden = false;
      passBtn.classList.toggle('btn-primary', first);
      passBtn.classList.toggle('lc-pass', first);
      passBtn.classList.toggle('btn-secondary', !first);
      const submit = document.getElementById('loginBtn');
      submit.classList.toggle('btn-primary', !first);
      submit.classList.toggle('btn-secondary', first);
      document.getElementById('orText').textContent = first ? 'or use your email' : 'or';
      if (first) {
        // "Keep me logged in" belongs to both ways in, so it sits between them.
        const top = document.getElementById('rememberTop');
        top.before(passRow); top.after(or); top.appendChild(row); row.classList.remove('in-form');
      } else {
        const foot = document.getElementById('passBottom');
        foot.append(or, passRow);
        submit.before(row); row.classList.add('in-form');
        startAtEmail();
      }
    }
    if (wa && wa.browserSupportsWebAuthn()) {
      wa.platformAuthenticatorIsAvailable().then(placePasskey, () => placePasskey(false));
    } else {
      startAtEmail();
    }

    passBtn.addEventListener('click', async () => {
      passErr.textContent = '';
      passHint.hidden = true;
      const remember = remembering.checked;
      lcBusyOn(passBtn, 'Checking…');
      try {
        const options = await api('/auth/passkey/login/options', { method: 'POST', body: { remember } });
        const authResp = await wa.startAuthentication({ optionsJSON: options });
        const result = await api('/auth/passkey/login/verify', { method: 'POST', body: { authResp } });
        if (result.mustChangePassword) {
          rememberMe = remember;
          pendingToken = result.pendingToken;
          document.getElementById('loginForm').style.display = 'none';
          document.getElementById('mustChangeForm').style.display = 'block';
          return;
        }
        window.location.href = '/index.html';
      } catch (err) {
        lcBusyOff(passBtn);
        // Cancelled, or nothing is set up on this device yet: the browser says
        // the same for both, so say what to do in either case.
        if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
          passHint.textContent = `${passBtn.classList.contains('lc-pass') && pass.icon !== KEY ? cap(pass.name) : 'The passkey'} did not finish. Try again, or use your email and password. First time on this device? Sign in with your email, then set it up in My Account.`;
          passHint.hidden = false;
          return;
        }
        passErr.textContent = err.message || 'That did not work. Use your email and password.';
      }
    });

    // Show the 2FA step, tailored to the account's method. For email/SMS we
    // send a code immediately and adjust the wording; for an authenticator app
    // the code is already in their app.
    async function enterTwoFaStep(method) {
      twoFaMethod = method || 'totp';
      document.getElementById('loginForm').style.display = 'none';
      document.getElementById('mustChangeForm').style.display = 'none';
      document.getElementById('twoFaForm').style.display = 'block';
      const prompt = document.getElementById('twoFaPrompt');
      const resend = document.getElementById('resendOtpLink');
      document.getElementById('twoFaCode').focus();
      if (twoFaMethod === 'email' || twoFaMethod === 'sms') {
        resend.style.display = '';
        prompt.textContent = 'Sending your code…';
        await sendLoginOtp(prompt);
      } else {
        resend.style.display = 'none';
        prompt.textContent = 'Enter the 6-digit code from your authenticator app, or one of your backup codes.';
      }
    }

    async function sendLoginOtp(promptEl) {
      try {
        const r = await api('/auth/login/send-otp', { method: 'POST', body: { pendingToken } });
        promptEl.textContent = `We sent a 6-digit code to ${r.sentTo}. Enter it below, or use a backup code.`;
      } catch (err) {
        promptEl.textContent = err.message || 'Could not send your code. Use a backup code, or go back.';
      }
    }

    document.getElementById('resendOtpLink').addEventListener('click', async () => {
      const prompt = document.getElementById('twoFaPrompt');
      prompt.textContent = 'Resending…';
      await sendLoginOtp(prompt);
    });

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;
      rememberMe = document.getElementById('rememberMe').checked;
      const errEl = document.getElementById('error');
      errEl.textContent = '';
      try {
        const result = await api('/auth/login', { method: 'POST', body: { email, password, remember: rememberMe } });
        if (result.mustChangePassword) {
          pendingToken = result.pendingToken;
          document.getElementById('loginForm').style.display = 'none';
          document.getElementById('mustChangeForm').style.display = 'block';
          return;
        }
        if (result.twoFactorRequired) {
          pendingToken = result.pendingToken;
          await enterTwoFaStep(result.method);
          return;
        }
        window.location.href = '/index.html';
      } catch (err) {
        errEl.textContent = err.message;
      }
    });

    wirePasswordMeter(document.getElementById('mcNewPassword'), document.getElementById('mcPwMeter'));

    document.getElementById('mustChangeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('mcError');
      errEl.textContent = '';
      const newPassword = document.getElementById('mcNewPassword').value;
      const confirmPassword = document.getElementById('mcConfirmPassword').value;
      if (newPassword !== confirmPassword) {
        errEl.textContent = 'Passwords do not match.';
        return;
      }
      try {
        const result = await api('/auth/login/complete-password-change', {
          method: 'POST', body: { pendingToken, newPassword },
        });
        if (result.twoFactorRequired) {
          pendingToken = result.pendingToken;
          await enterTwoFaStep(result.method);
          return;
        }
        window.location.href = '/index.html';
      } catch (err) {
        errEl.textContent = err.message + (err.failedRules ? ' — ' + err.failedRules.join(', ') : '');
      }
    });

    document.getElementById('twoFaForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const codeInput = document.getElementById('twoFaCode').value.trim();
      const errEl = document.getElementById('twoFaError');
      errEl.textContent = '';
      try {
        const body = { pendingToken };
        if (/^\d{6}$/.test(codeInput)) body.code = codeInput; else body.backupCode = codeInput;
        await api('/auth/login/verify-2fa', { method: 'POST', body });
        window.location.href = '/index.html';
      } catch (err) {
        errEl.textContent = err.message;
      }
    });

    document.getElementById('backToLoginLink').addEventListener('click', () => {
      pendingToken = null;
      document.getElementById('twoFaForm').style.display = 'none';
      document.getElementById('loginForm').style.display = 'block';
    });

    document.getElementById('forgotPasswordLink').addEventListener('click', () => {
      document.getElementById('forgotPasswordOverlay').style.display = 'flex';
    });
    document.getElementById('fpCancelBtn').addEventListener('click', () => document.getElementById('forgotPasswordOverlay').style.display = 'none');
    document.getElementById('forgotPasswordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const result = await api('/auth/forgot-password', { method: 'POST', body: { email: document.getElementById('fpEmail').value } });
        toast(result.message);
        document.getElementById('forgotPasswordOverlay').style.display = 'none';
      } catch (err) { toast(err.message, true); }
    });

    document.getElementById('forgotEmailLink').addEventListener('click', () => {
      document.getElementById('forgotEmailOverlay').style.display = 'flex';
    });
    document.getElementById('feCancelBtn').addEventListener('click', () => document.getElementById('forgotEmailOverlay').style.display = 'none');
    document.getElementById('forgotEmailForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const result = await api('/auth/forgot-email', {
          method: 'POST',
          body: { name: document.getElementById('feName').value, phone: document.getElementById('fePhone').value },
        });
        toast(result.message);
        document.getElementById('forgotEmailOverlay').style.display = 'none';
      } catch (err) { toast(err.message, true); }
    });
