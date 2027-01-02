# AOTC Track — handover

Everything a new session needs to pick this up without re-deriving it.

**App:** quarterly planning, reporting and records for PCG Adabraka Official Town
Congregation. Node/Express, JSON-file datastore, vanilla-JS frontend, no build step.
**Code:** `OneDrive Personal / Projects / Software / AOTC Reports Software / aotc-track`
on the user's MacBook. **Live:** `track.pcg-aotc.com` — VPS `172.93.52.195`,
service `aotc-track`, app root `/opt/aotc-track`.
**Scale:** ~170 JS files, 23 route modules, 42 utils, 35 pages, 37 data collections,
13 committees + 12 groups.

> **What this document is built from:** the repository itself, the project docs,
> the stored memory file, and the sessions of 20 Sept – 8 Oct 2026. It does **not**
> recall sessions whose decisions were never written down. Where a project doc covers
> something in depth, this points at it rather than paraphrasing it.

### Keeping this file current — the rule

Update this file (and the project copy, `claude/handover.md`) **at the end of every
piece of work that changes what the app does, before handing the user the deploy
command** — not at the end of the session, which may never come. Each update:

1. adds the work to **§6** (one short entry; detail goes in a project doc, linked);
2. moves it in **§9** between *built, not deployed* and *deployed* — the move to
   *deployed* only once the live site has been checked from the browser pane;
3. adds anything that bit to **§8**.

Small fixes with no behaviour change (a typo, a comment) do not need an entry.

### Unfinished work is saved on the Mac too — the rule for every chat (asked by the user, 29 Dec 2026)

Several Claude chats work on this app and cannot see each other. Work kept only inside a chat is lost to the
others, so any chat must be able to stop at any moment and another carry on from what is on the Mac.

1. **Before starting:** read this file, `PLAN.md`, and the notes in `../aotc-track-work/`. If a job is already
   there, continue it; do not begin it again. If its notes were saved within the last hour or so, another chat may
   still be on it: ask the user.
2. **On starting:** make a folder for the job beside the app folder, not inside it:
   `AOTC Reports Software/aotc-track-work/<job>/` (example: `redesign-0.5.0`). Put a `NOTES.md` in it:
   what the user asked, what is decided, what is done, what is left, which version it was built on, date and chat.
3. **While working:** after each finished step, and always before asking the user something or ending a turn, save
   there the changed files (or a git bundle), any pictures the user was shown, and the updated `NOTES.md`.
4. **Never put unfinished code in this folder.** `git add -A` and `deploy/push.sh` send whatever is here to GitHub
   and to the live site. Code comes in only when finished and tested, and only when no earlier release is still
   waiting here (`git status` is clean), unless the user wants both in one release.
5. **When finished:** bring the code in, update §6, §8, §9 and `PLAN.md` as above, and write "Finished in 0.x.y" at
   the top of the job's `NOTES.md`.
6. **No church records** in `aotc-track-work/`, nor in any copy sent off the Mac: no `data/`, `backups/`, uploads,
   minutes, marriage or document files, or `.env`.

Last updated: **2 Jan 2027** (0.5.9: the Congregational Conference, built on 0.5.8, not deployed). Before that, **2 Jan 2027** (0.5.8: the Session Clerk's annual report and the church registers, built, not deployed). Before that, **1 Jan 2027** (0.5.7: Q1 and Q2 2026 count as submitted in the Conference report, committed and pushed by the user, `db22fdd`; 0.5.6: Junior Youth is a fellowship and its Sunday attendance feeds its reports, committed and pushed by the user, `cb8c4f9`; 0.5.5: a tapped notification opens after signing in; Back returns to where you were; committed and pushed by the user, `25b2a8a`). Before that, **30 Dec 2026** (0.5.4: Reports section, annual report handed in, District report, committed by the user as `1fac005`, 0.5.3 with it; 0.5.3: pull down to refresh, built, not deployed; 0.5.2: the phone's bottom menu, committed and pushed by the user; 0.5.1: loading sign, live; 0.5.0: new look, Face ID first on the sign-in page, committed and pushed by the user the same day). Before that, **29 Dec 2026** (0.4.58: what was new in a second, separate 0.4.57 joined to the released one, built, not deployed; 0.4.57: faults from the whole-app check put right; 0.4.56: harvest schedule, quarter goals and analysis; both live since 29 Dec 2026). What is to be done next is in `PLAN.md`. Before that, **27 Dec 2026** (0.4.55: which day am I entering, built, not deployed; 0.4.54: service days that are not Sundays, deployed). Before that, **25 Dec 2026** (0.4.53: no texts at night, access level at once, packages updated by releases; 0.4.52: a check of the whole app — both built, not deployed). Before that, **9 Dec 2026** (0.4.51: the chair changing hands in the minutes — built, not deployed). Before that, **6 Dec 2026** (0.4.50: special meetings — built, not deployed; 0.4.49: approval before anything goes out — built, not deployed; 0.4.40: Sunday attendance notifications only to whoever still owes; 0.4.41: attendance coordinator; 0.4.42: send to groups; 0.4.43: messages by SMS; 0.4.44: only admin/Clerk/Asst Clerk/Coordinator send SMS; 0.4.45: way back on every page; 0.4.46: Messages & Announcements, Notifications organised; 0.4.47: tabs are steps for Back; 0.4.48: phone tab bar stays at the bottom — built, not deployed). Before that, **21 Nov 2026** (0.4.32: inflow list fits the page — built, not deployed; 0.4.31 deployed, green live). Before that, **19 Nov 2026, evening** (0.4.31: the day is set up first; 0.4.30 deployed). Before that, 18 Nov 2026 (0.4.29: harvest basket sheets — deployed, blue live; fresh git history pushed to GitHub smartdeontech-eng/aotc-track). Before that, 3 Nov 2026, 09:45 UTC (0.4.0: update bar, About with What's new, numbered releases — built, not deployed; before that: Pulse sign-ins reporter, tray deployed; blue live; SQLite + blue-green working). Commits from 10–24 Oct by other sessions are not summarised here; see `git log`.

---

## 1. Running and deploying

```bash
npm start                  # node server.js
npm run seed               # utils/seed.js
AOTC_DATA_DIR=/tmp/x npm start   # run against a throwaway data copy
```

**Source and GitHub (18 Nov 2026).** The source is this folder, a git repository
(branch `main`), with its online copy at **github.com/smartdeontech-eng/aotc-track**
(private). `.gitignore` keeps every live record out (data/, backups/, uploads,
minutes, marriage-files, document-files, .env) — check it before adding any folder
that holds people's records. **Every release, in this order:**

```bash
cd ~/Library/CloudStorage/OneDrive-Personal/Projects/Software/"AOTC Reports Software"/aotc-track
node scripts/check-version.js                        # package.json and changes.json agree
git add -A && git commit -m "0.4.x: what changed"
git push                                             # GitHub holds what is released
deploy/push.sh                                       # then release
```

Run it from THIS folder: each app has its own `deploy/push.sh`, and the one in the
current folder is the one that runs (17 Nov 2026: run from the RondoQ folder, it
released RondoQ).

**Deploy is one script, run by the user from their own Terminal:**

```
~/Library/CloudStorage/OneDrive-Personal/Projects/Software/"AOTC Reports Software"/aotc-track/deploy/push.sh
```

Pre-flight clash check → rollback snapshot on the server → rsync to
`~/aotc-staging` → promote into `/opt/aotc-track` → `systemctl restart aotc-track`
→ curl-based verification markers.

**You cannot deploy yourself.** SSH to the VPS is unreachable from both the
Mac-side shell and the cloud sandbox (`Network is unreachable`), and HTTPS to
`track.pcg-aotc.com` is blocked from both. Hand the user the command; never claim
to have deployed.

**How `push.sh` reaches the server (Oct 2026):** through the SSH alias
`deontech-vps` in the Mac's `~/.ssh/config` (set up once with
`printf '\nHost deontech-vps\n    HostName 172.93.52.195\n    User deploy\n' >> ~/.ssh/config`;
the script prints this line if the alias is missing). **On a phone hotspot** the
network is IPv6-only and a bare IPv4 address is unreachable — deploy with
`AOTC_HOST=deploy@track.pcg-aotc.com push.sh`. A Wi-Fi network that times out on
port 22 is blocking SSH; use another network. The verify step waits up to 30 s for
the service and uses `ssh -t` so sudo can prompt. Full notes: `server-access-issues.md`
(sent to the user 8 Oct).

**Seeing the live site:** the Claude desktop app's **browser pane** reaches
`track.pcg-aotc.com`. The user signs in there (never type passwords); then read live
data with `fetch('/api/…')` in the page. **Writes from the pane are blocked** by the
session's safety check — for a live data fix, give the user a one-line console
command (a `.then()` chain: Safari's console rejects top-level `await`), then
re-read to confirm. After every deploy, confirm from the pane, not only from the
markers.

**Never touched by a deploy:** `data/`, `.env`, `minutes/`, `generated/`,
`backups/`, `public/uploads`, `marriage-files`, `document-files`. These are live
records. `document-files` was added to the excludes on 1 Oct — it had been missing,
which would have destroyed ShareHub uploads on the first deploy after anyone used it.

**Verification markers** are the tail of `push.sh`: a `401` on an API line means the
route is mounted and wants a login; a count above zero means the client code landed.
One marker inverts — `mobile scroll fix` must print **0**, because it checks a bad
CSS rule is *gone*.

**Rollback** is the server-side tarball the script writes to `/opt/aotc-track-*.tar.gz`
before promoting. Git history is the other fallback (commits since Oct 2026, pushed to
GitHub from 18 Nov 2026).

---

## 2. Architecture, and the rules that are not obvious

- **Datastore** — `utils/db.js`. **SQLite since Oct 2026** (`data/aotc.db`, `DB_PATH` overrides),
  through `utils/sqliteDatastore.js` copied from `@deontech/db` 0.4.1 (IFAIMA's). Same contract as the
  old JSON store — `insert/findAll/findOne/findById/update/remove/mutate/readAll/writeAll`, same ids,
  insertion order, stamps — so no route changed. One `records` row per record, JSON document; WAL,
  every write in `BEGIN IMMEDIATE`, safe across processes. Opens on **first use**, not on require.
  A collection with no rows reads `data/<c>.json` in (once) and moves it to `data/json-before-sqlite/`.
  **Outside production it refuses to open the project's own data/** unless `AOTC_LOCAL_DB=1`; tests use
  `AOTC_DATA_DIR`. Way back: `scripts/sqlite-export.js`. Detail: `claude/sqlite-store.md`.
- **`utils/settings.js`** keeps `settings.json` beside the records: `AOTC_DATA_DIR` when set
  (since 0.4.52; before, a test wrote the live file), else `data/`.
- **The minutes engine is `utils/minutesLib.js`**, never `require('@deontech/minutes')`: a release
  does not run `npm install`, so only the app's own copy (`lib/deontech-minutes`) is sure to be there.
- **Frontend** — plain `<script src>` tags, no bundler. `app.js` loads first and
  defines the shell, `api()`, `esc()`, `toast()`, `confirmDialog()`, `isElevated()`,
  `requireAuthAndRenderShell()`, `money()`, the date helpers and `NAV_ITEMS`.
- **Classic scripts share one global scope.** A `const` in a page script that collides
  with anything `app.js` declares is a `SyntaxError` at parse time and the **entire
  page script never runs** — silently, with no handler and no error card. See §8.
- **`api()` throws** an `Error` carrying `.status` and `.data`. Every page load path
  must catch and *show* the failure; a blank page is indistinguishable from a broken
  feature.
- **Derived figures are materialised, not computed at read time.** Attendance fills
  KPI entries; the weekly finance ledger writes into `finance_quarterly`. The rule:
  compute once, write it where every existing reader already looks, so the entry page,
  the report and the District workbook cannot disagree about the same number.

---

## 3. Domain model

**Entities.** A committee, a group, or `congregation` (code `OG`). Every account is
scoped to one, or is congregation-wide. `utils/scope.js` holds `userEntity`,
`canViewAll`, `isAdmin`, `isClerkOrAdmin`, `deriveOwnerType`.

**Goals and KPIs.** One goal row **per owner**, several owners sharing a `code` — that
is how a shared goal is modelled. `utils/goalRollup.js` derives the family at read
time (zero writes): the parent is the single committee/congregation-owned copy, the
participants are the group copies. `reportedValue()` is the one place all three
documents must go through. Only countable units sum — never `%` or `Date`.

**Quarter lifecycle.** Three states, not four: **not submitted** → **submitted**
(submitting *is* what locks it; there is no separate final-draft step) → **reopened**
(a timed window that re-locks itself). Nothing records a report being *received*.

**Reopening** has exactly two paths and they must stay distinct:
- `POST /entry/reopen-quarter` and change-request approval both call
  `openChangeWindow()` — a timed window, 48 hours or until the quarter's deadline.
- `POST /entry/unlock` is the admin's blunt instrument: strips the lock with no expiry
  (`status: 'unlocked'`). Anything reading submission state must treat this as *open*.

**Group ordering** is generational, never alphabetical: `utils/groupOrder.js`,
`CS, JY, YPG, YAF, MF, WF`, then everything else alphabetically. Matched on **code**,
so renaming a group never silently drops it to the bottom.

**Dates.** A calendar day and an instant are different things and the distinction has
already caused a data fault. Read `claude/dates-and-timezones.md` before touching any
date. `TZ=Africa/Accra` is pinned in the systemd unit.

---

## 4. Access

Role → default permissions → stored permissions array. **Checks read the array, not
the role**, except `admin`/`localadmin` which short-circuit everything. Changing a
role's defaults does *not* update existing accounts.

Full detail in `claude/roles-and-access.md`. The traps:

- A permission can be **declared in `middleware/auth.js` but missing from the group
  list in `public/js/page-users.js`** — in which case nobody can ever be granted it.
  This had happened to `docs.upload` (ShareHub never worked for non-admins) and
  `correspondence.intake`. Both fixed; all 26 are now reachable. **Check this whenever
  you add a permission.**
- **Client gates must match server gates exactly.** Narrower client = a feature that
  silently vanishes for one person; wider = a dead button.

---

## 5. Module map

**Routes** — analytics, attendance, auth, backups, checkin, counselling, documents,
entry, financeWeekly, fundraising, inbox, marriage, meetings, messages, minutes,
planning, push, reminders, reports, settings, setup, visitors.

All 22 are mounted in `server.js`. `documents` was **not** mounted for the whole life
of the project until 1 Oct 2026 — ShareHub had never worked. If a feature looks
complete but dead, check the mount first.

**Notable utils** — `goalRollup` (shared goals), `groupOrder`, `financeWeekly` (the
weekly money ledger), `attendanceStats`, `districtExcel` (the District return),
`harvestPlan` (harvests by quarter + analysis), `reportData`/`reportPdf`/`reportDocx`, `congregationData`, `reminders` (ten job
families, deduplicated through `reminder_log`), `dates`, `scope`, `aiAssist`.

**Pages** — 34 HTML files; `NAV_ITEMS` in `app.js` decides the sidebar, and
`items.slice(0, 4)` decides the phone tab bar.

---

## 6. Modules worth knowing in detail

| Module | Project doc |
| --- | --- |
| Shared goals (committee goal extended to groups) | `claude/shared-goals.md` |
| Meeting types (general vs executive) | `claude/meeting-types.md` |
| Group ordering | `claude/group-ordering.md` |
| Attendance & meetings overviews | `claude/attendance-meetings-overview.md` |
| Naming & categorisation audit | `claude/naming-and-categorisation.md` |
| Dates and timezones | `claude/dates-and-timezones.md` |
| Fundraising | `claude/fundraising-module.md` |
| Roles and access | `claude/roles-and-access.md` |
| Committee minutes | `claude/committee-minutes.md` |
| Correspondence inbox | `claude/correspondence-inbox.md` |
| Office terms & handover | `claude/office-terms-and-handover.md`, `claude/handover-roll-fix.md` |
| Shared core extraction | `claude/shared-core-plan.md`, `-step1.md`, `-runbook.md` |
| Reopening anything that locks | `claude/unlock-requests.md` |
| Permissions split, sensitive rights, account on/off | `claude/roles-and-access.md` |
| Session minutes: tidy-up, decisions, matters, chairman signs | `claude/session-minutes-oct-2026.md` |
| Proofreading loop and the lessons so far | `claude/proofreading-lessons.md` |
| In-app document viewer (PDF close/download/share, PNG) | `claude/document-viewer.md` |

### Built 6 Dec 2026 — 0.4.48: the phone tab bar stays at the bottom

- The user, on iPhone (iOS 26): on Notifications the tab bar floated in the middle of the screen
  over the list. WebKit bug 297779: Safari can leave a bar fixed to the bottom floating while the
  *document* scrolls. Same fix as Pulse 0.1.14.
- `style.css` (end, phone query): `html:has(.shell)` and its body are 100% tall, overflow hidden;
  `.shell > .main` is `position: fixed; inset: 0; overflow-y: auto` — the one scroller. The tab bar,
  sheets and toasts sit outside it. Pages without `.shell` and the desktop are unchanged.
  `html.dg-lock` also stops `.main` scrolling behind an open sheet.
- Not the 19 July experiment (reverted, see the note in `style.css`): that made the flex `.shell`
  the scroller. Here `.main` is pinned to exactly one screen.
- `app.js`: `window.pageScroller()` and `window.pageScrollTop(y, smooth)` — use them instead of
  `window.scrollY`/`scrollTo` (attendance `openDate`, marriage `openCase`, minutes' proofreading way
  back now do). Back to a page restores where you were on it (`pagehide` saves `.main`'s place in
  sessionStorage; `pageshow` on a back/forward load puts it back as the page fills, up to 2 s).
- Checked in Chromium at 390×844, 844×390 and 1280×800: on a phone the document never scrolls,
  `.main` does, the tab bar stays at 787–844, the last card and an input clear it; desktop as before.
  Not testable here: real iOS Safari and its keyboard — check a form (Quarterly Entry) on the phone.
- `push.sh` marker `tab bar stays put` must print **1**.

### Built 2 Jan 2027 — 0.5.9: the Congregational Conference
- Asked by the user (Session Clerk) with the 2025 brochure: minutes, attendance, workshop groups, sharing the papers each
  needs, their reviews before the day, presenting them on the day, decisions. Later that night: the 35th's minutes and its
  22 recommendations; "the roll of delegates … just indicate and then type in the numbers present". Conference: 23 January
  2027; District Conference: 30 January.
- Page `/conference.html` (`page-conference.js`, `css/conference.css`), routes `/api/congconf/:year` (`routes/congConference.js`),
  rules and data `utils/congConference.js` (who may do what is at its top), documents `utils/congConferenceDocs.js`, drawn as
  PDF or Word by `utils/congConferencePrint.js`. Collections `congconf_*`. Keyed by the year under review: 2026 is the 36th.
- Before the day: delegates (each body's secretary names its own until the closing date), groups suggested by the app (even,
  nobody on their own body's report where that can be avoided, one group takes all accounts), papers (annual reports come in by
  themselves when submitted; the Clerk's report through `clerkReport.conferencePdf`), each group's answers to last year's
  questions, sent in by its chairperson or secretary. Sharing is a switch for each thing; notices are in the app only.
- On the day: the register (names, Appendix A) and the ROLL CALL (numbers typed, with its time) are two different things. A
  body may be 0 at the roll call and come later. The user said this plainly; never "correct" one from the other.
- Minutes: numbered headings in the order of the 35th's, facts at the top, what was said kept apart from what was agreed, a
  table of who does what by when, motions with votes, Appendix A and B, and, once the Session has answered, the recommendations
  "upheld and amended" after the appendices, where the 2025 brochure had them. Marking them final closes everything they print
  (`conf.frozen` holds the roll and the papers' state). The Session's answers stay open.
- A motion can be remitted to the District Session (the 35th did so on section 18 (e)); it prints on its own.
- Matters Arising of 2026 start with the 35th's 22 recommendations (`utils/conference35.js`). Responses are the user's to type.
  From 2027 they are made of the year before's recommendations and the Session's answers.
- Shared code touched: `confirmDialog` (Enter on Cancel used to mean yes, on every page) and the phone sheets' `close` hook
  (a form that asks before closing sets `overlay.askClose`).
- Four agents looked for faults; what they found is fixed and tested. `node scripts/test-conference.js` (96).
  `AOTC_FILES_DIR` points uploaded papers at a throwaway folder in tests.

### Built 2 Jan 2027 — 0.5.8: the Session Clerk's annual report, and the church registers
- The user, sending the last report to the District (Word) and the 2025 Conference brochure: "take note of how it is
  structured and then you can work around that"; "people who are baptized, data is entered … marriages same … the
  software should be able to pull it out"; then "run agents to see if there are any bugs". Due at the District 11 Jan 2027.
- **Church Registers** (`/registers.html`, `routes/registers.js`, `utils/churchRegister.js`, collection `church_register`):
  baptisms, confirmations, marriages, naming, new converts, faithful departed. Several people of one ceremony at once, or
  numbers only. `year` is the year it is REPORTED in (a death on 29 December can go in the next report). Marriages
  solemnised under Intended Marriages come in by themselves and are not counted twice. Kept by the Clerk, administrators
  and `registers.manage`; Ministers read. `departedRoll(year)` is for the conference.
- **Session Clerk's Report** (`/clerk-report.html`, `routes/clerkReport.js`, `utils/clerkReport.js`, `utils/clerkDocument.js`,
  collections `clerk_reports`, `church_year_stats`). Clerk and administrators only, its files in `generated_reports` too
  (entityType `clerk`). One draft, two editions: `district` and `conference` (brochure). Every part is text: the app writes
  it live until the Clerk changes it, then it is the Clerk's, with `basis` (what the app said then) to show when the
  app's figures have moved. Parts nobody has written print "[To be written: …]"; nothing is filled in by guess. A committee
  with nothing entered is named under "Reports not received". Groups start left out (they report to the District themselves).
- One layout (`layout()`) feeds both Word and PDF. Word charts are real charts, put into the zip after packing.
- `conferencePdf(year)`: the brochure edition as a Buffer, or null while a part is unwritten. For the conference packs.
- **Attendance of 2024 and 2025**: last year's written report gives the adults as 430 and 470, but in the District Excel 470
  is ALL services together and adults are 355. The app counts the Excel's way, so 2024 and 2025 use the Excel, and 2022 and
  2023 have no attendance. The user has been asked to confirm (2 Jan 2027). The Clerk can type any of them over.
- Two people editing: each part, figure and the due date is checked against what the page showed (`was`, `statsWas`,
  `dueWas`); what clashes is not saved and is named in `clash`, the rest is. Register entries send `seen` (their updatedAt).
- Home: in "Needs you" for the Clerk and administrators until it is marked as sent.
- Tests: `node scripts/test-clerk-report.js` (makes its own data).

### Built 1 Jan 2027 — 0.5.7: Q1 and Q2 2026 count as submitted in the Conference report

- The user: the church began using the app around the third quarter, so in the Congregational Conference report's "Meeting Reporting Deadlines" a first or second quarter report that is in the app is treated as submitted.
- `utils/conferenceData.js`: for Q1 and Q2 of 2026 only, it says "submitted", with no "on time" or "late", when the quarter was ever sent in (reopened since or not), or when something of it was written or a goal figure entered. Nothing there: "not submitted". From Q3 2026, and in later years, the deadline rule is unchanged.
- It changes the words in the report only. No quarter is marked submitted, or locked, by it. Test: `scripts/test-annual-district.js`.

### Built 1 Jan 2027 — 0.5.6: Junior Youth is a fellowship

- The user: Junior Youth is a fellowship, not a group; its attendance is the one recorded on Sunday, and it must reach its
  quarterly and annual reports. Where an attendance goal applies to it, the average comes from the data already in the app.
- **Cause:** JY's "Average Attendance" (its copy of CLN-02) was worked out from `group_attendance`, which JY may not fill in
  (it meets within the Sunday service), so it was always blank.
- `utils/fellowships.js`: for code JY, one row per Sunday from `service_attendance.counts.jy`: members in person and online, both
  services added together. Leaders are adults, as elsewhere. Days with nobody entered, Christmas Day and the like are left
  out. `derivedKpi.statsFor` uses it, so Quarterly Entry, the quarterly report, the annual report and Home agree. A quarter
  with no Sundays recorded keeps what was typed.
- **Kept apart:** JY is not added to CLN's CLN-02 total (`keptApart`, `goalRollup`, `apart: true` on the contribution): that
  goal is YPG, YAF, WF and MF by the District's wording and target, and JY is already in CLN-01.
- It still lives in the `groups` collection with entityType `group`; `type: 'fellowship'` (set once by
  `migrations/juniorYouthFellowship2027`) and `entity.fellowship` from `/auth/me` only change what it is called.
  Children's Service is in the same position (its CLN-02 average is blank); not changed, offered to the user.
- Tests: `test-junior-youth` 13/13; the other suites give the same results as 0.5.5; PDF, Word and the pages read with invented data.

### Built 1 Jan 2027 — 0.5.5: back to where you were; a tapped notification opens after signing in

- The user: a notification tapped while the app is locked did not open after the passkey; and "if you are somewhere and
  it leads you to another place, you should be able to come back to where you were".
- **Cause of Back going Home:** helmet sends `Referrer-Policy: no-referrer`, so `document.referrer` was always empty and
  `pageBackTarget()` always said Home (the old test supplied a referrer, so it passed). Nothing uses the referrer now.
- **The trail** (`aotcTrail` in app.js): each page is a step in `sessionStorage aotc.trail`; `history.state.aotcStep =
  {i, k, in}`. `history.pushState` is wrapped so a step inside a page (tab, More, viewer) keeps it. The button says
  "‹ Back to Notifications". Signing in takes the step's place, so Back never lands on the sign-in page. Logging out, or
  another person signing in, clears it.
- **Signing in:** a 401 goes to `/login.html?next=<page>` (`goSignIn`); all four ways of signing in end in
  `afterSignIn()`. `pageInApp()` lets only this app's own pages through.
- **Tapped notifications:** the service worker also leaves the tap in the device's cache (`aotc-tap`), because an iPhone may
  have put the app away and the message is then lost. `takeTap()` picks it up when the app starts, comes to the front or is on
  the sign-in page; used once, good for 10 minutes.
- **As you left it:** when the phone keeps the page, nothing is done but a check of who is signed in, and
  `window.pageCameBack` (Home, Notifications) refreshes the list. When it opens afresh, `keptPlace` puts back the boxes in
  `KEPT_BOXES`, the tabs, the open record and the scroll. **Only boxes that choose what is shown may be added there**: it fires
  their `change`, so a box that saves would save.
- **Records are steps:** Session Minutes, Session Meetings, Elections, Intended Marriages and Messages call
  `pageView.register({open, close, current})`, `.opened(id)` and, from their own "All …" button, `.leave()`.
- Back and a tapped notification ask before unsaved typing is lost (`mayLeave`); an iPhone never asks by itself.
- `api()` uses `cache: 'no-cache'`: on Back a browser answered from its own copy, so old figures showed, and a page still
  opened after signing out.
- Tests: `test-way-back` 83/83; the other suites give the same results as 0.5.4. In Chromium at iPhone size, with invented
  records, page kept and page reopened (`aotc-track-work/go-back-0.5.5/browser-test/`): all pass, a passkey sign-in included.
  **Not tried on a real iPhone.** Boxes open on top of a page (a roster, a document's details) are not reopened when the
  phone did not keep the page.

### Built 30 Dec 2026 — 0.5.4: Reports section; both Q4 reports; the District report

Asked: in Q4 two reports are due with one deadline, the quarter's and the annual report for the Congregational Conference, and Home must show both; the District report hard to find, to have its own place; its output compared with the District's templates.
- **Menu**: "Plan & Entry" and "Reports" (Quarterly Reports, `/annual-reports.html`, `/district-report.html`). The last two were cards at the foot of Reports. District Report shows to administrators and whoever has `approvals.manage`.
- **Annual report handed in**: collection `conference_submissions` (year, entityType, entityId, status submitted/reopened). `POST /reports/conference/submit` (from 1 October; refused when nothing is written), `/conference/reopen` (Clerk or administrator, with a reason). Submitted = notes locked (423). It is also a kind in `utils/unlockKinds.js` ("conference"), so a body can ask for it back. `utils/reportPeriod.js` has `conferenceRow` and `conferenceStatus`.
- **Both together**: the submission board has `annual` on each row in Q4 only; Home, Quarterly Reports, Annual Reports and the poster all read it. Home stays on Q4 until 5 January. `daysLeft` counts whole days, the same as Home.
- **Reminders**: the Q4 message also names the annual report. A body whose Q4 is in but whose annual report is not gets an app notification only (no text, no email); keys start `annual:`.
- **District Report page**: what the report is made from and how much is in; the written parts, with "Bring in what N wrote" (`utils/congregationWords.js`). Nothing is brought in by itself and nothing typed is replaced; an older page cannot save over a newer one (409). The Session Clerk may now write these parts; before, only administrators could, on Quarterly Entry.
- **District Excel** (`utils/districtExcel.js`): fills Q1 up to the quarter asked for; earlier quarters only where the cell is blank, so the figures typed for Q1 and Q2 2026 stay. Before, a Q4 return had an empty Q3 and the workbook's own Annual Report added up short. New in it: men and women on roll, generational group meetings by week, land in court, cover through TIB, AQT and QAR sheets (20 activities a committee), days of training and Bible clubs in the side tables the workbook reads. A leftover link to another workbook in `QAR-CLN` C11 is pointed at this one.
- **Quarterly Entry**: AHRM can enter men and women (the total adds itself), PDBP whether a land is in court and whether cover is through TIB.
- Tests: `scripts/test-annual-district.js` (invented data, its own folder). `KEEP_XLSX=/tmp/x.xlsx` keeps the workbook; LibreOffice works it out only with "recalculate on load" set to always.

### Built 30 Dec 2026 — 0.5.3: pull down to refresh; the loading sign is a row of Sundays
**The loading sign** replaces the crest of 0.5.1. The user found the crest did not sit well and asked for something without the logo that matches the app, then chose this from three: five Sundays, as on Home, filling with blue. `sundaysMark()` in `app.js`, `.suns` in `look.css`. **No logo or church emblem in the loading sign.** While a page opens and is still grey shapes, the page fades back and the sign is in the middle, under the menus; as soon as there is something to read the page is clear again (`_loaderEmpty()`). When it shows is as in 0.5.1. Pull to refresh uses the same sign.

Asked: the pull to refresh that RondoQ and the school system have, in every app without it. The glass kit's own only started near the top edge, only in the installed app, and asked nothing first; it is switched off here (`DEONTECH_GLASS.refresh = false`), the kit itself is not changed.
- "Pull down to refresh" in `app.js`, style at the end of `look.css`. Touch screens, pages with the app frame, from anywhere while the page (and any list under the finger) is at its top. Not over an open dialog, a drawing area, or the box being typed in.
- `refreshPage()` is the one way to refresh; the two Refresh buttons use it too. It leaves the current box (so boxes that save themselves do), waits for what is being sent, asks `SessionSave.safeToLeave()`, then asks if anything typed is unsaved, then checks the server answers, then reloads.
- What counts as unsaved: `window.pageUnsaved()` where a page knows (Attendance, Quarterly Entry, committee minutes), and `typedWork` everywhere else: a box typed in counts until a save carrying its words succeeds. A new page with its own way of saving (not `api()`) should set `window.pageUnsaved`, or people are asked when they need not be.

### Built 30 Dec 2026 — 0.5.2: the phone's bottom menu
Asked with a picture: the highlight behind "Quarterly Entry" was too small for the name, which spilled out of it.
- The highlight (a blue pill) now holds **the icon only**; the name is under it. Style: end of `look.css`. `vendor/glass` is not touched: its `.dg-bubble` still slides and follows a finger, but is invisible, and the pill is its `::before`.
- One short word per tab: `TAB_WORD` in `app.js` (Goals, Plan, Entry, Diary). The full name is the tab's `aria-label`, and stays in the side menu and page titles. A page newly placed among the first four needs a word there if its name is long.
- "More" sat higher than the rest because the unread dot (`.tab-dot`) never had a style: it was invisible but took room. It is now a red dot on the icon.
- On tablets and wide phones the bar is at most 500px, in the middle.

### Built 30 Dec 2026 — 0.5.1: the loading sign
Asked: a loading animation of its own, as RondoQ has one. The full PCG crest (`img/logo.png`) stands still, on white in both themes, and a ring in its blue, red and green turns round it. The user chose this from three. A first version with a simplified shield was refused: since 0.5.3 there is no emblem in it at all.
- (Replaced in 0.5.3 by the Sundays.) `crestMark()` in `app.js` made it; its style is at the end of `look.css`. `vote.html`, `booth.html` and `card.html` carry the same mark in the page, because they do not load `app.js`.
- `api()` calls `loaderStart()` / `loaderStop()`; nothing shows before 500 ms. **Large in the middle** while a page opens or you go to another page; **small** (top on a computer, above the tab bar on a phone) for something the person just did; **the thin line alone** for a check the page makes by itself.
- `loaderLeaving()` covers a slow move to another page. Downloads, new tabs and cancelled presses do not start it, and it gives up after 15 seconds.
- In a busy button there is only the ring, because the crest cannot be read that small. With "less motion" set on the device, the ring turns slowly.

### Built 30 Dec 2026 — 0.5.0: the new look; Face ID first
Asked: improve how the whole app looks, as was done for RondoQ but with its own identity, and put Face ID before email on the sign-in page. No route, figure or stored record changed.
- **`public/css/look.css` is the look**, linked last on every page except `report-print.html`. `style.css` keeps the layout. Change colours through the tokens at the top of `look.css` (`--tint`, `--ok`, `--warn-tint`, `--bad-tint`, `--ctl-line`, `--serif`, `--saltire`), never with fixed colours in a page, or dark mode breaks. Do not fork `public/vendor/glass/`.
- Identity: the crest's flat blue `#1D3F94`, the crest's cross on the sign-in page and Home band, serif titles (Source Serif 4), Geist for the rest.
- **Fonts are served by the app** (`public/fonts/`, with licences). Google's font addresses are out of the security policy in `server.js`.
- **The Sundays row** (`paintSundayRow()` in `app.js`) shows a quarter as its Sundays: on Home to read, on Attendance and Weekly Finance to choose the day. It replaced the ring on Home.
- **Sign-in** (`page-login.js`, `placePasskey()`): the passkey button comes first where the device has one, named after the device (Face ID, Touch ID, Windows Hello…). Otherwise email comes first. If it is cancelled, a line says how to set it up. The email box takes the cursor on computers only.
- The side menu is real links in a `<nav>`, with "Find a page".
- **Kept on purpose:** the bright green, amber and red labels on the Reports board, because they match the WhatsApp poster colour for colour.
- Three agents reviewed the design, the phone screens and dark mode; what they found was put right, except the small points listed in §9.

### Built 29 Dec 2026 — 0.4.58: the other chat's 0.4.57 joined to the released one

Two chats fixed the same faults and both called the result 0.4.57. The released one is git `4ddd722`. The other
(`aotc-track-0.4.57-files.tgz`, 55 files made from 0.4.56) was compared file by file and only what the released one lacked
was brought in. **Never copy that archive over this folder:** it has no Session minutes rule and would undo released fixes.
Where both had fixed a fault, the released way stays. No migration, and no existing record is rewritten.

- **Backups are for administrators and local administrators only** (`routes/backups.js`, the tab in User Accounts). A log line's
  `snapshot` (the copy of a deleted record) also goes only to them (`logsFor` in `routes/auth.js`).
- **Session office holders' phone and email** (`officeHolderClash` in `utils/smsSenders.js`): below an administrator nobody can
  put them on another person's account. A phone held by two people's working logins gives neither the right to text or approve.
  `nameSetByOwner` on a user marks a name the person typed, which proves nothing about who they are.
- **ShareHub copies on a device belong to one person** (`claimDeviceDocs`, `clearDeviceDocs` in `public/js/app.js`): cleared at sign-out
  and when another person signs in. Copies kept before 0.4.58 have no owner and are cleared once.
- **Marriage:** a form save without a form is refused; only a draft goes to Session; a clearer scan may replace the signed copy
  until the Session approves; `formTouched` and `renderPhase2`/`drawPhase2` keep unsaved typing when a part is redrawn.
- **Entry:** a figure is a number or up to 100 characters; a stored longer one may be saved again. The Session has no quarterly return.
- **District Excel:** `TEMPLATE_YEAR = 2026` in `utils/districtExcel.js`; another year is refused with a message. Change it with the 2027 template.
- **Rollover:** the harvest's previous-year amount is the recorded one; the usual four harvests are made only if the new year has none.
- **Session roll:** somebody on the roll of any minutes, drafts too, is taken off, not deleted. Deleted minutes keep a snapshot in the log.
- **Conference notes** saved before 0.4.57 without a committee are shown to the Clerk on Reports.
- `db.transaction` may be opened inside another; it joins the outer one.
- Tests: `scripts/test-joined-accounts.js` 66 (needs jsdom), `-marriage-minutes` 57, `-entry-reminders` 25.

### Built 29 Dec 2026 — 0.4.57: a check of the whole app, faults put right

Every area was tested on invented records, then the critical, serious and medium faults were fixed. The full list is in the
project files, `aotc-track/whole-app-check-2026-12-29.md`. No existing record is rewritten and there is no migration. What a
later change must know:

- **Ids are never reused.** `utils/sqliteDatastore.js` keeps a mark per collection (`id_marks`) when the newest record is
  deleted. Inside your own transaction use `db.nextId(collection)`, never `MAX(id)+1`. New accounts start from a random `sessionVersion`.
- **A person is a group of accounts.** Password, email, phone, 2FA and passkeys live on the login (`loginOf`), and
  `signOutPerson` ends every session of the group. Use `personGroup` from `utils/scope.js`.
- **Session minutes save by part, with a revision** (`utils/minutesParts.js`, `public/js/session-save.js`). A stale save gets 409
  and the person chooses. Every write asks `openForWriting` first: final and adopted minutes answer 423. Committee minutes and the
  harvest schedule do the same in a simpler form.
- **One figure everywhere:** `figuresFor(year)` in `utils/goalRollup.js` (reports, District Excel, Home, rollover);
  `public/js/report-figures.js` for units and percent; `utils/reportPeriod.js` for which quarter is open and which submission row counts.
- **KPIs are stored by position.** `planKpis` in `routes/setup.js` moves the figures with the KPI and refuses to drop one that has figures.
- **Harvest:** a harvest in a submitted quarter cannot be changed, moved in or out, or added. Basket money and expenses are not blocked.
- **No record text inside `onclick="..."`:** `esc()` does not protect there. Pass the id, or use a `data-` attribute.
- **Backups** hold `document-files`, `marriage-files` and `minutes` too. Unchanged files are hard links to the previous backup, so copy out of a backup, never edit one.
- **Quarter reminders** go on to the 5th of the next month for bodies that have not submitted.
- **The Clerk sees intended marriages in a reduced form** (names, dates, approvals, banns), an allow-list in `routes/marriage.js`.
- **Who reads the Session's papers: `canReadSession` in `utils/scope.js`** (the user, 29 Dec 2026). Administrators, `approvals.manage`,
  `session.manage`, Ministers, and people attached to The Session, from any of their workspaces. `congregation.view` no longer
  opens them: the Coordinator, Treasurer, Accounts and Viewers outside the Session are refused. `/auth/me` sends `sessionView` for the menu.
- `pdf-lib` is now in `package.json`; releases install it.
- Tests: `scripts/test-check-access.js` 52, `-reports` 66, `-money` 68, `-people` 93, `-session` 52.

### Built 29 Dec 2026 — 0.4.56: harvest schedule, quarter goals and analysis

- The user: enter all the year's harvest dates once; each goes to its quarter by its date; target and realised
  amount against each, so the quarter's report is easy; a short analysis for the year and the quarter.
- **One source of truth: `utils/harvestPlan.js`** (`planFor(year)`). The page, Quarterly Entry, the quarterly and
  annual reports and the statement all read it, so they cannot disagree. Nothing is copied into goals or KPIs.
- **Model:** `fundraising_events` gains `plannedDate`, `remarks`, `cancelled`, `dateChanges`; `fundraising_meta`
  gains `analysisHidden`. No migration. An event with no date takes the quarter of its first recorded day.
- **Money counts in the quarter of the day it was recorded.** A harvest moved to another quarter leaves a "moved
  to" line in the old one. No quarter percentage when some of the money came from a harvest without a target.
- **Routes:** `PUT /fundraising/schedule` (whole year in one save), `PUT /fundraising/events/:id/realised` (one
  total, stored as an ordinary day, replaced by the sheets if they are entered later), `PUT /fundraising/analysis-print`.
  A quarter already submitted locks its harvests' dates and targets (423) until it is reopened.
- **Pages:** `page-fundraising-plan.js` (schedule by quarter, "Enter the year's harvest dates", year picker, analysis);
  `page-entry.js` shows the quarter's harvests to the Harvest Committee with the amount entered there.
- **Reports:** harvest table and "Analysis of Results" in quarterly (PDF, Word, print) and annual; Table 1.0 line
  under T-HRV-01; "Summary by Quarter" in the statement. The analysis is worked out in the app, with no outside AI.
- A committee whose name ends in "Committee" no longer prints as "COMMITTEE ON ... COMMITTEE".
- Tests: `scripts/test-harvest-plan.js` 58/58. Reports of other groups compared with 0.4.55: same text. Looked at
  in Chromium, computer and phone, light and dark.

### Built 27 Dec 2026 — 0.4.55: which day am I entering? (two days open at once)

- The user: with Christmas Day and a Sunday both open, "no confusion in entering"; numbered 1 and 2, a pop-up.
- `GET /attendance/special-days` also returns `open`: the days this person still has something to do on (latest
  Sunday; special and reopened days of the last 14 days). The Clerk's are those not locked, a recorder's those
  whose own section is not submitted.
- Page (`page-attendance.js`, "Which day am I entering?"): more than one open → numbered cards, and `askWhichDay()`
  before any box or the joint / 1st + 2nd switch shows. Day named on sections and buttons; first save per day asks
  (`saveAgreed`). Picking a date, the arrows, an Open button or `?date=` in the address count as choosing.
- **Every write goes to `shownDate` (the day on screen), never to the date box**: the box changes before the new
  day has loaded, so a quick Save used to file the old day's figures under the new date. Boxes are shut while loading.
- Attendance notifications link to `/attendance.html?date=…`.
- Tests: `scripts/test-special-days.js` 50/50 (page part: cloud sandbox); looked at in Chromium, computer and phone.

### Built 27 Dec 2026 — 0.4.54: service days that are not Sundays (Christmas Day, Good Friday…)

- The user: Sundays come up to be confirmed, Christmas Day did not; "make it so that you can create the days".
- **Model** (`utils/serviceDays.js`, header comment): `special_days` = {name, date, yearly, inAverage}. At
  set-up the name and `inAverage` are copied to the `service_days` record, so removing or changing the entry
  never renames or recounts a day already confirmed. `lookup()` reads the store once for many dates.
- **Routes** (`routes/attendance.js`): GET/POST/PUT/DELETE `/attendance/special-days`; Clerk/admin write, anyone
  who records reads. One name per date. Removing an entry also removes a day set up but still empty.
- **Christmas Day** is seeded once, yearly from 2026 (`utils/migrations/christmasDay2026.js`).
- **Page:** "+ Add a day" (list, change, remove); opens on the latest service day; arrows go to the nearest
  Sunday or special day; "Still to do" shows special days of the last 14 days not yet locked.
- **Reminders:** `checkServiceAttendanceReminders` runs the Sunday, then each special day of the last 7 days, with
  the same people, hours and channels, under the day's name.
- **Average:** days with `inAverage` false stay out of the quarter average, CLN-01 and the Home Sunday chart; they
  still show by name in the lists. A special day that falls on a Sunday always counts. A weekday entered through
  the calendar without a name still counts, as before. The District Excel is unchanged (fills only its own dates).
- Tests: `scripts/test-special-days.js` 39/39 (needs a working jsdom: run in the cloud sandbox, the Mac shell's
  jsdom does not load there); page looked at in Chromium, computer and phone widths.

### Built 25 Dec 2026 — 0.4.53: no texts at night, access level at once, packages updated by releases

- **Reminders at night:** quarter, statutory, Harvest pledge, banns, action point and visitor follow-up
  reminders are counted in days and checked hourly, so they were texted in the first hour after midnight.
  `utils/quietHours.js`: those and "meeting tomorrow" 8 am–8 pm; the two-hours-before reminder 6 am–9 pm.
  A special meeting's reminder says today/tomorrow by the calendar.
- **Access level:** `requireAuth` takes role, name and email from the account, not the 30-day sign-in token
  (a Local Admin made a viewer kept every administrator's power until the session ended).
- **Meeting texts** (`utils/textLimit.js`): each number once; still at most 60 texts per notice, but the
  activity log and Notifications now say how many numbers got none. Raising the 60 is the user's choice (cost).
- **Backups** (`utils/backup.js toPrune`): the last of each of 14 days plus the newest 5; it was the newest
  14, and every release or restart makes one.
- **Packages:** releases never ran `npm install`, so security updates never reached the server.
  `install_packages` (`deploy/bluegreen/common.sh`) gives each `package-lock.json` its own folder in
  `/opt/aotc-modules` and points the released line at it; the other line keeps its own, for a rollback. No
  network: it says so and uses what is there. Updated: body-parser, multer, proxy-addr, nodemailer 9.1.1, qs…
- **Tests:** `test-hardening.js` 25/25; `rehearse.sh` 39/39 (423 requests, none failed); other suites as on 0.4.52.

### Built 25 Dec 2026 — 0.4.52: a check of the whole app

- **Sign-in:** `/login/complete-password-change` works once (it could set the password again for ten
  minutes) and refuses a switched-off account; a password that is not text is a wrong password, not a 500.
- **Emails:** what people type is escaped (`utils/html.js` `esc`). The public "forgot my login email" form
  could put a stranger's link into the administrators' inbox, from the church's own address.
- **Minutes engine:** five places loaded `@deontech/minutes` from node_modules, which a release never
  installs; where it is missing, saving a section of the minutes answered 500. All use `minutesLib` now.
  Whether the live server had the package was not checked.
- **Tests cannot reach real people:** `server.js` drops the live SMS, email, push, AI and Pulse keys that
  come from `.env` when `AOTC_DATA_DIR` is set and it is not production.
- **Removed:** `utils/pdf.js` and the invoice, payment, job-card, packing-list and stock emails and text
  (about 870 lines), called by nothing.
- Settings beside the records in use; calendar years and quarters from the day itself; User Accounts headings.
- **Tests:** `scripts/test-hardening.js` 13/13. All 48 suites green, the four long-standing failures
  included, plus `test/*.test.js` 16/16. Suites find the app from their own folder (no `$HOME/mnt`).
  `data/` md5-identical. Golden minutes unchanged.

### Built 9 Dec 2026 — 0.4.51: the chair changing hands in the minutes

- The user: the person who constitutes the Session isn't always the one who chairs to the end — the
  Chairman may not be ready, someone else starts, and the chair is handed over later. Decided: record
  each change where it happened; the minutes say so at that point; **whoever is in the chair at the
  close signs as Chairman** (the usual case), with a manual choice for the rare emergency.
- `utils/chairChanges.js` (shared): `sanitize`, `locate` (a change {at: section key, sub: item
  subject, i: its index} → the printed row: subject matched first, index if renamed, section head if
  neither), `sentence` ("At this point / At 7:20 pm, A handed over the chair to B[, reason]." —
  "handed the chair back to" when B chaired earlier), `apply` (opens that row's body; a change to the
  one already in the chair is skipped), `chairAtClose`, `absencePrefix(p, title)`.
- **Session:** `proceedings.chairChanges`, `constitutedInAbsence` (tick → "In the absence of the
  Chairman, X duly constituted …" in `constitutionSentence`), `signedAsChair` (PUT /proceedings,
  names resolved to the roster). `SM.renderRows` applies the changes after numbering;
  `SM.chairmanOf(doc, {members, rows})` = signedAsChair || chair at the close; the print data's
  "Confirmed by" uses it (minister keeps "Minister-in-Charge", anyone else "Chairman").
- **Page** (minutes.html, Constitution pick group): the tick, a "The chair changing hands" card
  (`#chairCard`, rows with Before / Time / Handed by / To / Why + datalist, live sentence preview,
  never redrawn under the cursor) and "Signs the minutes as Chairman" (`#pSignedAsChair`).
- **Committee and group executive minutes** (routes/meetings.js `minutesRows`, page-meeting-minutes.js
  `chairBlock`): the same three fields in `meeting_minutes.proceedings` (`effectiveProceedings`
  carries them; PUT /:id/write sanitises them). Title is Chairperson, or President for a group.
  "Confirmed by" stays the head on record unless the chair changed hands or someone is chosen.
- Tests: `scripts/test-chair-changes.js` 16/16 (API, rows, renamed item, signer, committee rows).
  test-constitution-word 5/5. Browser (cloud): Session card at 1280 / 390 / dark — places list,
  preview, saved, nothing past the card, no errors; committee page at 1280/390 — sentence, signer
  default, saved, PDF builds, Word carries the sentence at the right item.
- **Unrelated, noticed:** `meeting-minutes-check.js` times out on `#attCard` (the page lost it when
  tabs were added — the check is stale).

### Built 6 Dec 2026 — 0.4.50: special meetings (trainings for chosen people); congregation reminders fixed

- The user wanted to schedule "special" meetings, such as a training, for particular people,
  e.g. only chairpersons and secretaries, picked "similar to how the messages are sent out".
  Brainstormed first; decisions: kept under Meetings (not a separate module); the four schedule
  (admin, Session Clerk, Assistant Session Clerk, Reporting Coordinator); invitations from the
  Assistant Clerk or Coordinator need approval; replies are in the app only (the organiser marks
  people without a login); a meeting can be linked to a KPI.
- `utils/specialMeetings.js` holds the model (header comment). A special meeting is stored as
  `entityType 'congregation'`, `kind 'special'`, with `specialType`, `invitees` [{rid, key
  u:/m:/g:, name, position, where, phone (guests only)}], `audiences`, `inviteStatus`
  (approved/pending/declined), `rsvps` {rid: {answer, at, by}} and `kpiLink` {goalId, index,
  counts: meetings|attendees, code, kpi}. **Roll ids:** a roster member keeps their member id;
  logins (-userId) and guests (-(1000000+n)) are negative, so they can never match a member in
  attendanceStats (which is entity-scoped anyway). The module also has `buildInvitees`
  (audiencePeople keys only + guests), `contacts`, `rosterRows`, `myInvitee` (login / workspace /
  roster member by email or phone), `rsvpSummary`, `smsText` (one SMS, title/venue trimmed to
  fit), `notifyInvitees`, `kpiOptions` (countable KPIs only), `cleanKpiLink`, `linkedKpiValue`,
  `pendingSpecialMeetings`, and `approveSpecialInvites` / `declineSpecialInvites` (a declined
  meeting is cancelled; the organiser is told).
- `routes/meetings.js` changes:
  - `GET /special/options`; `POST /special` (requireAuth + canSendSms — not
    meetings.manage); `POST /:id/rsvp` (own answer, or the organiser's `{rid}`; null clears).
  - GET / hides pending/declined specials from non-managers and adds canManage, invited, myRsvp
    and rsvpSummary; managers also get invitees with replies (phones are never sent).
  - `resolveMeetingRoster` → invitees; `canManageMeeting` → canSendSms; `notifyMeetingAudience`
    → `notifyInvitees` only when approved.
  - `module.exports.resolveMeetingRoster` is exported.
- **Approvals:** `routes/announcements.js` `/approvals` adds `meetings`;
  `POST /meetings/:mid/approve|decline`. The waiting counts include them; the page shows
  "🎓 Training invitations" cards with invitees, programme, KPI, and "Approve & send invitations".
- **Reminders** (`checkMeetingReminders`): specials are skipped until approved; they go to
  invitees minus those who said Not coming, as one SMS plus push. **Bug fixed:**
  congregation-wide meetings used `rosterContacts('congregation', 0)` and accounts attached to
  "congregation", so the 24h/2h reminders reached almost nobody. Now
  `congregationMeetingContacts` uses the meeting's roster (all / leaders / chosen bodies) and the
  accounts matched to those people by email/phone.
- **KPI link:** `derivedKpiValue` checks `linkedKpiValue` first: once any meeting is linked, the
  KPI is derived (count of held linked meetings in the quarter, or people present + walk-ins).
  `GET /entry` returns `linked`, and page-entry's `derivedFor` shows it read-only ("Auto from
  Meetings") and syncs it, like the attendance-derived KPIs.
- **Diary:** a special meeting shows only once approved. Home uses GET /meetings (already
  filtered).
- **Page:** the meetings.html scope has "Special meeting…" (offered only when
  `options.canSchedule`), with `#specialBlock` (type + Other, group chips, people list with
  filter, guest rows, KPI select + counts, approval note). `public/js/meetings-special.js` (IIFE)
  provides `window.SpecialMtg` {canSchedule, reset, show, body, badges} and the replies modal
  (`#spReplies`, built by the script). page-meetings has `isSpecialScope()`, its `buildBody` /
  `submitMeeting` (POST /meetings/special) and `applyScopeUI` hook into that, and its row badges
  come from `SpecialMtg.badges`.
- Not done: changing the invitee list after scheduling (people can be added as walk-ins on the
  day); a tap-to-reply link in the SMS.
- Tests: `scripts/test-special-meetings.js` 41/41. diary 33, derived-KPI 10, session-regression 38,
  unlock-requests 25, approvals 38, inbox 41, way-back 73 all still green; global clashes clean.
  Form, list row and replies box seen in Chromium at 390/1280 (the only page error came from the
  harness's fake overview data).

### Built 6 Dec 2026 — 0.4.49: approval before anything goes out

- The user: "the messages thing … should be approved by the Session Clerk or an admin before the
  message goes out … the other messages are automated, but anything that goes out should go
  through approval."
- **Scope:** announcements (push/SMS/email) and the SMS part of chat messages. Plain in-app chat
  messages and every automated reminder/notice are NOT held (`utils/reminders.js` untouched).
- **Approvers:** `isMessageApprover` in `utils/smsSenders.js` covers admin/localadmin/clerk roles,
  the Session Composition holder of the `session_clerk` office (by email/phone), and Position
  "Session Clerk". The Assistant Session Clerk and Reporting Coordinator are senders, not
  approvers. Approvers' own messages go straight out (`selfApproved`).
- **Announcements** (`utils/announcements.js` rewritten): a record is inserted with
  `status: 'pending' | 'sending' | 'sent' | 'declined'`, and `toKeys` / `everyone` are kept so
  recipients are worked out at sending (`resolveRecipients`, `deliver`). Pending ones notify the
  approvers (push `kind: 'approval'`, url `/messages.html?tab=approvals`).
  `approveAnnouncement` / `declineAnnouncement` (reason) notify the sender
  (`kind: 'announcement-status'`); a decided one gives 409. Readers see only sent ones; the sender
  sees their pending/declined; approvers see all. Legacy records with no status count as sent.
- **Chat texts** are handled in the new `utils/chatSms.js`: the message posts at once, with
  `message.sms = {status: 'pending', text, chars, limit, requestedAt}`. `approveChatSms` sends
  (`deliverChatSms`: members + text-only, once per number) and `declineChatSms` keeps the message
  marked "not approved". The page bubble shows "SMS waiting for approval" / "not approved — reason"
  / "approved by …".
- **Routes** (`routes/announcements.js`): GET /approvals (approvers), POST /:id/approve|decline,
  POST /sms/:mid/approve|decline. GET / adds `canApprove` and `waiting`. `/messages/unread` adds
  `approvals` for approvers, and GET conversation adds `smsNeedsApproval`. The inbox puts
  `tab=approvals` / `kind: approval` under Needs action.
- **Page:** a third tab "✅ Approvals" (approvers only, with a count) holds both kinds, with Approve
  & send / Decline (promptDialog for the reason). The board tags "⏳ Waiting for approval — not sent
  yet" / "✗ Not approved — reason" / "✓ Approved by …". The composer's toast and the chat hint say
  it will wait.
- Tests: `scripts/test-approvals.js` 38/38. `test-inbox-announcements` was updated (the
  Coordinator's announcement now waits, then the Clerk approves) 41/41. Screens checked in
  Chromium at 390 with the real app.js: Approvals list, tags, Back from Announcements to
  Approvals, no errors, no sideways scroll.
- Possible next steps, not done: let the approver edit the text before approving; a time limit
  after which pending items expire.

### Built 6 Dec 2026 — 0.4.47: tabs are steps for Back

- The user, testing live: on Messages & Announcements, after tapping Announcements the button said
  "‹ Home" — it should go back to the Chats side.
- `app.js` (after `goBack`): a capture-phase click listener on `[data-tab]`, `[data-utab]` and
  `[data-view]` buttons inside `.shell .main` (not in pop-ups or sheets). When a tap changes the
  active tab (`.active` / `.on` / `aria-selected`), the current entry is stamped
  `history.state.aotcTab = {attr, idx (which tab group), val (the tab it showed), depth: 0}`, and
  after the page has switched, a new entry with the new tab and depth + 1 is pushed. `popstate`
  re-clicks the remembered tab's own button (`_tabReplaying` stops a re-push), so pages needed no
  tab code. `goBack()` calls history.back() while depth > 0. `pageBackLabel()` /
  `refreshPageBack()` keep the button saying "‹ Back" inside a page.
- **Rule for pages:** never `history.replaceState(null, …)`. Keep `history.state`, and when a tab
  click changes the address, defer it (`setTimeout`) so the step is pushed first. Fixed in
  page-users (#hash), page-announcements (?tab=), page-messages (?c=), page-elections and
  page-poll-desk. `test-way-back.js` now fails if any page script calls `replaceState(null`.
- Checked in real Chromium with the real app.js and fake API (`/home/claude/vis/back.py`-style
  harness, not in the repo), 15/15: Messages opened directly says ‹ Home → Announcements → ‹ Back
  → Chats → ‹ Home; the phone Back does the same; User Accounts from Home → two tabs → Back, Back
  → Accounts → Back → Home page; Reopen Requests Decided → Back → Waiting; no page errors.
  `test-way-back` 73/73.

### Built 6 Dec 2026 — 0.4.46: Messages & Announcements; Notifications organised

- The user: Notifications is "your personal area … like an inbox"; the announcement box should not
  sit there; the list should be collapsed and organised; maybe put announcements and messages in
  one place ("since they are limited").
- **Announcements** have their own store and noticeboard. `utils/announcements.js`
  (`sendAnnouncement`, `announcementsFor`) and `routes/announcements.js` (GET / → {items, canSend,
  unread}; POST /read; GET /audiences; POST /) are mounted at `/api/announcements`. The
  `announcements` collection holds {title, message, everyone, audiences[labels],
  recipientUserIds, rosterIds, sms, email, sentBy(Name), sentAt, counts}. **Senders are
  `canSendSms`** (admin, Session Clerk, Assistant Session Clerk, Reporting Coordinator); before
  this, sending was admin-tier only. "Everyone" now means active main accounts only: no
  switched-off accounts, and a linked workspace does not get a second SMS. The push goes out as
  `kind: 'announcement'`, titled "📣 <title>", with url `/messages.html?tab=announcements&a=<id>`.
  Readers see what was sent to them (or to everyone); senders see everything, with counts.
  `/api/push/audiences` and `/api/push/broadcast` stay as aliases for any old open page.
- **Messages page = "Messages & Announcements"** (nav label too): tabs Chats | Announcements.
  `public/js/page-announcements.js` (IIFE — the page shares its global scope with
  page-messages.js) has the board, deep link and flash, read-marking, and the composer moved here
  from Notifications (`#anOverlay`, same bc* ids). `/messages/unread` adds `announcements` to the
  count, so the nav badge covers both.
- **Notifications** (`page-notifications.js` rewritten): the inbox route returns all 100 with `cat`
  (`categoryOf` in routes/inbox.js: `kind` first, then link path, then title words). Areas:
  action, attendance, meetings, money, reports, pastoral, letters, announcement, message, other.
  The page has filter chips (only areas with items; unread counts; remembered in localStorage
  `aotc.nfFilter`; wrap on desktop, scroll on phone), day groups, repeats folded (same day + title
  + url → one line ×N, "Show all N"), chat messages folded into one "N new chat messages" line
  (own filter shows them), and "Mark these read" for the filter shown. The announcement box is
  gone.
- `saveToInbox` stores `payload.kind`. Chat pushes carry `kind: 'message'`, and opening a chat
  (`setRead`) marks its inbox lines read. `/auth/me` `unreadNotifications` leaves chat messages
  out, so they are not badged on both bell and Messages.
- Tests: `scripts/test-inbox-announcements.js` 40/40 (areas, chat clearing, who may send, who
  sees what, counts, old alias, both pages in jsdom). `test-message-audiences` was updated
  (announcement page checks moved; "everyone" = active main accounts) 27/27. Screenshots of both
  pages checked at 390 and 1280 in Chromium with sample data: no errors, no sideways scroll.

### Built 6 Dec 2026 — 0.4.45: a way back on every page

- The user: "in Church Diary I can't go back … run a thorough check … all the pages that don't
  have that … you're stuck till you totally quit the app."
- **Cause:** `diary.html` (0.4.25) had no `<div class="tabbar" id="tabbar">`. On a phone the
  sidebar is hidden, so with no tab bar and no browser chrome in the installed app there was no
  way out. It was the only one of the 33 shell pages missing it.
- **Fixes:** the tab bar was added to `diary.html`. `requireAuthAndRenderShell` now creates
  `#tabbar` itself when a `.shell` page lacks it (so this cannot recur). `addPageBack()` puts
  "‹ Back" at the top of `.main` on every shell page but Home: `goBack()` calls history.back()
  when the previous page was an app page (same origin, not login/reset, history.length > 1),
  otherwise it goes to /index.html and the button reads "‹ Home". CSS `.page-back` is hidden
  in print.
- **Audit results:** all 66 static pop-ups (`.modal-overlay`) have a Close/Cancel. The only one
  without one in its markup, `elNewOverlay`, gets its Cancel from `formHtml(null, true)`. The
  correspondence photo tray and ShareHub's PDF viewer have Cancel/Close. The app.js dialogs
  (confirm/prompt/doc viewer/More sheet) close as before, and Escape closes the top pop-up on a
  computer. Shell-less pages are left alone on purpose: vote/booth/live (election kiosks and hall
  screens, no login), card (members' link), report-print, login/reset. offline-docs has "Try
  online" back to ShareHub.
- Test: `scripts/test-way-back.js` 71/71. It loads every shell page with the real app.js in jsdom
  and checks the tab bar with More, Back everywhere but Home, the Back target (from Home /
  notification / just after login), and a page with no tab bar in its HTML.
- Not checked on a real phone yet: where "‹ Back" sits above each page's title.

### Built 6 Dec 2026 — 0.4.43: messages also by SMS (one text), text-only roster people

- The user: when messaging a group (e.g. Secretaries), an option to also text those with phones,
  so people not using the app get it — "make sure the drafted message is within the limit of one
  message".
- `public/js/sms-text.js` (UMD, used by both page and server, like visitors-text.js): `gsmSafe`
  turns curly quotes/dashes/…/nbsp into their plain forms; `smsInfo` gives
  {chars, limit 160 GSM or 70 Unicode (UTF-16 units, emoji = 2), fits, odd chars}; `smsBody`
  builds "<name>: <message>".
- **Who may send by SMS** (the user: "only the admin, session clerk, assistant session clerk,
  reporting coordinator"): a fixed rule in `utils/smsSenders.js` (`canSendSms`), deliberately not
  a tickable right. It covers roles admin/localadmin/clerk/coordinator; the active Session
  Composition holder of the `session_clerk` or `assistant_session_clerk` office (by `officeOf`),
  matched to the login by email or phone (last 9 digits); and an account whose Position says
  "(Assistant) Session Clerk". A linked workspace counts as its main account. Switched-off
  accounts never count. This is **0.4.44**: 0.4.43 (committed 5cbd20e) shipped a tickable
  `messages.sms` right plus a migration granting it to the Session Clerk. 0.4.44 removes the right,
  that migration (file now in `_to_delete/`), and its server.js call. One-time
  `utils/migrations/messagesSmsRemoved2026.js` (key `messages-sms-removed-2026-12`) strips the
  leftover `messages.sms` from any account.
- `routes/messages.js`: POST .../messages with `sms: true` needs `canSendSms` and is refused (400,
  says by how much / which character) unless the name plus the message fit in one text. It texts
  every other member (active accounts) and every text-only person with a phone, once per number,
  and stores `message.sms = {sent, failed, noPhone, chars, limit, at}`. Conversations can hold
  `textOnlyIds` (roster officers without a login), set at New group only by an SMS sender, and
  limited to the people `audiencePeople()` offers. GET /audiences adds `roster` names only for
  SMS senders. GET conversation returns `canSms`.
- Page: composer row with "📱 Also send by SMS", a live counter (red and Send disabled when over),
  and a hint when text-only people would miss an app-only message. The tick clears after each
  send. Bubbles show "📱 By SMS to N". New group has a "Text only" list, ticked by the audience
  chips too.
- Announcements: with SMS ticked, "<title>: <message>" must fit in one text (server 400, page
  counter); the SMS text is now gsmSafe. Without SMS, the 300-character limit is unchanged.
- Not done: adding/removing people in an existing group (text-only or not) — set at creation only.
- Test: `scripts/test-messages-sms.js` 49/49 (incl. 12 who-may-send checks).

### Built 6 Dec 2026 — 0.4.42: send messages and announcements to groups (Secretaries, Chairpersons…)

- The user: "have some groups there, so you just tick the people you want to send the messages or
  notifications to — secretaries, assistants, chairpersons, coordinators… look at the
  classifications."
- `utils/audiences.js` classifies by the words of the Position: Secretaries, Assistant
  secretaries (assistant/asst/deputy/vice secretary), Financial secretaries, Chairpersons &
  Presidents, Vice chairpersons & vice presidents, and Coordinators. People come from two
  sources. Login accounts are classified by their Position; a `secretary`-role login with no
  position counts as a Secretary. Committee/group rosters (`members`) are classified by
  position too. A roster person whose email, or phone (last 9 digits), matches an account IS
  that account. Workspaces (`linkedTo`) fold into the main account. Switched-off accounts,
  archived bodies and their rosters, and plain Members are left out. The Reporting Coordinator
  role with no position is NOT a group coordinator.
- `GET /api/messages/audiences` returns account ids per group, plus `rosterOnly` counts. Messages →
  New group shows quick-pick chips that tick/untick people (a person stays ticked while another
  ticked group holds them). The group name fills in from the picks. A group with no logins can't
  be ticked.
- `GET /api/push/audiences` (admin tier) returns the people per group. Notifications → Send
  announcement now offers "Everyone" (as before) or "Only the groups I tick", with the people
  listed so any can be unticked. `POST /api/push/broadcast` with `to: ['u:<id>','m:<rosterId>']`
  sends only to people the groups offer. Accounts get push and inbox, plus SMS/email if ticked;
  roster people without a login get SMS/email only. The reply counts `unreached`, and an activity
  line is logged. Without `to`, the broadcast is unchanged.
- Not checked against live data: the browser pane was not signed in. Positions on the live site
  decide who appears; any odd title (e.g. "Scribe") falls into no group until a rule is added.
- Test: `scripts/test-message-audiences.js` 33/33 (classifier, APIs, both screens in jsdom); global
  clashes clean; `data/` md5-identical. No browser check at 390/1280 yet.

### Built 6 Dec 2026 — 0.4.40: Sunday attendance notifications only to whoever still owes

- The user's rule: attendance notifications go only to people who have not added their data, and
  each person is told only their own part.
- `utils/reminders.js`: the new `serviceAttendanceOwed(day)` (exported) decides who owes what. If the
  day is not set up, only the Session Clerk is told (recorders cannot enter until it is). If a section
  is not in, only that section's recorders are told: "enter and submit", or "submit" when there is a
  saved draft. If a section has no recorder, the Clerk owes it. Once all sections are in, only the
  Clerk is told, to confirm. Before this, the Clerk and every admin were chased whenever any section
  was late, and everyone got one message listing every section. Now there is one message per
  distinct "what you owe", and phones/emails are de-duplicated at the 6pm SMS/email step.
- "Clerk" means active holders of `approvals.manage`. Admins only stand in when nobody holds it.
- `utils/push.js`: the new `userIdsHolding(...perms)` returns active accounts that hold a permission
  explicitly. `userIdsWithPermission` counts every admin, so it is wrong for "you have something to
  do" messages. `routes/attendance.js` now uses it, plus a `clerkIds()` helper, for the day-open,
  setup-request, section-submitted, section-reopened and confirmed pushes. A reopened JY section
  used to push every admin.
- Test: `scripts/test-svc-attendance-reminders.js` 22/22; `data/` md5-identical before and after.
- **0.4.41 — Attendance coordinator** (the user: "coordinator should get all notifications in
  relation to attendance"): new right `attendance.notify` (declared in `middleware/auth.js`, in the
  Coordinator role defaults, offered in `PERM_GROUPS` → Attendance & Meetings). The holders come from
  `utils/attendanceCoordinators.js`: active accounts with the right; admins do not count. They get
  every reminder as **one summary** of everything outstanding, never the owers' messages as well. The
  6pm SMS/email goes to them too. They also get every attendance-page notice: day set up and section
  reopened in neutral wording, the rest as sent. One-time `utils/migrations/attendanceNotify2026.js`
  (run in `server.js`, key `attendance-notify-2026-12`) adds the right to existing `coordinator`-role
  accounts. It records before/after and never runs again, so unticking it later sticks.
  Test: `scripts/test-attendance-coordinator.js` 22/22.
- Not changed: the meeting reminders, quarter-end and finance-weekly families (finance already
  chases only whoever's turn it is).
- `session.manage` and `elections.manage` were under "Other" on User Accounts (they could be granted,
  whatever this note used to say); they have headings of their own since 0.4.52.

### Built 22 Nov 2026 — 0.4.39: statement PDF layout; target colours

Statement PDF (`buildStatementPdf` → `tableRows`): rows grow to the tallest cell (heightOfString, text
wraps), and a column is right-aligned only when all its data cells are amounts/numbers (`isNumCell`);
widths retuned (summary, IOU register, expenses) so totals fit. Target colours: `targetMark()` /
`targetSwitchHtml()` in page-fundraising.js (localStorage `aotc.targetColours`, default on) — Events
table Raised cell green (`tg-hit`) at/over target, red (`tg-miss`) under; tally KPIs "<event> raised" and
"Day target" likewise; "Target colours" checkbox beside the Events heading and above the tally KPIs (one
setting; `window.refreshHarvestTally` re-renders the tally). `.hs-kpi b` now wraps.

### Built 22 Nov 2026 — 0.4.38: breakdown rows grow to fit

On the live summary, "Standard Chartered Bank Ghana" and "ADB (Agricultural Development Bank)" wrapped
into the next row (fixed 15pt rows). Each breakdown row now takes the height of its tallest cell
(`heightOfString`, text drawn with wrap), the Bank column is wider, and the columns are scaled to FULL so
the table matches the heading bars.

### Built 22 Nov 2026 — 0.4.37: breakdown by basket (summary PDF + tally)

Gideon: for the breakdowns (cheques etc.), one table with headings, each line telling which basket
(day-born, Gratitude, Chairpersons…) and which service it came from. `sheetItems(plan, entries)` in
routes/fundraising.js lists every cheque / MoMo / transfer / foreign note / pledge with {type, no,
basket, service, ref, party, bank, amount}: from each sheet's catMethods (seed bodies by name), MoMo
lines from the sheet record (`sheet.momo`, else one "(no details typed)" line from bd.momo), plus
service-level items as "Not on a sheet" (methodsDirect cheques/transfers, uncategorised forex and IOUs).
Sorted by kind, then service, then sheet. GET /sheets returns it as `items`; the tally renders
`#sBreakdown` (renderBreakdown). Day summary PDF: page 1 grouped by service with a subtotal row each;
page 2 keeps the cash handover with the cheque count/total line; page 3+ "BREAKDOWN BY BASKET" (paginates).
Same release: Gideon — "if anything was not entered, don't let it come there at all": the summary PDF drops
unentered sheets (`rows.filter(r => r.bd)`) and the "not final" warning line.

### Built 22 Nov 2026 — 0.4.36: Add a sheet on a day set up by its figures

Live on harvest day, "+ Add a sheet" said "Set up the day first" on an already running day: POST
/days/sheets required a fundraising_days record, but a day with figures and no record counts as set up
everywhere else (daySetUp). Now it creates the record (ensureDay, shape from the figures) and carries on.
Test added.

### Built 22 Nov 2026 — 0.4.35: "+ Add a sheet" (special sheets)

Gideon on harvest day: "something can always come up, so we should be able to create extra sheets and
give it a name". A new giving family **special**: key `special.<name>`, stored in `categories.special`
(specialTotal is in entryTotal; catLabel = the name; catAmountOf/setCatAmount handle it). The day record
(`fundraising_days.extras`: [{name, service, addedBy, at}]) holds which special sheets a day has, per
service. `sheetPlan` appends them AFTER every regular sheet in the order added (dual day: 21, 22, …) so
printed numbers never move; plan rows carry `special: true`.
Routes: `POST /days/sheets` {eventId,date,name,service} (name unique per service, not a regular label;
day must be set up and unlocked); `DELETE /days/sheets/:no` (only special sheets with nothing saved —
otherwise "Remove this sheet" first). `basket-sheets.pdf?no=N` prints one sheet.
**buildEntry keeps special money when a form doesn't send `categories.special`** (the totals form): it
carries over the stored special figures and their catMethods — tested.
Reports: announcement PDF "SPECIAL SHEETS" block + a "Special sheets" closing line; year statement
"Special sheets" table; Results view rows (page-fundraising.js). UI: dashed "+ Add a sheet" tile per
service (prompt for the name → asks to print it → opens it for entry); "Take away this sheet" button for
an added sheet with nothing saved. Tests: +14 in test-fundraising-sheets.js.

### Built 22 Nov 2026 — 0.4.34: Clear on a saved sheet says what it did

Gideon cleared sheet 09 (Chairpersons) and the tile still showed GHS 89,200 — Clear only empties the
screen, by design. Now Clear on an entered sheet puts an amber note in `#sWhich` (`.hs-warnmsg`): only the
screen was cleared, sheet NN is still saved (GHS x); press Remove this sheet to take it off, or type it
again and save. Focus moves to Remove this sheet.

### Built 22 Nov 2026 — 0.4.33: empty basket and "Remove this sheet"

Gideon, after trials: clearing a sheet and saving (blank or 0) was refused — "what if in real life we have
to clear?". Two separate cases now:
- **Empty basket** (real life): typed nothing and BASKET TOTAL 0 → saves. PUT /sheets/:no only refuses a
  zero sheet when the written total isn't 0. Because an empty breakdown leaves no catMethods, the sheet
  record carries `empty: true`; GET /sheets shows it `entered` (GHS 0), GET /sheets/:no says entered, and
  the 409 already-entered guard counts it. On screen, an empty save over an entered sheet asks first.
- **Sheet saved by mistake**: new `DELETE /api/fundraising/sheets/:no` (manage; same locks) removes the
  basket's catMethods, zeroes its category, drops the sheet record, rebuilds via buildEntry/persistEntry
  (as the PUT does), logs "Removed harvest sheet NN — … GHS x taken off". UI: red **Remove this sheet**
  (`#sRemoveBtn`, shown only for an entered, unlocked sheet; confirm). Clear now says it only empties the
  screen. Tests: test-fundraising-sheets.js +9 (empty refused without 0, saved with 0, board shows it,
  remove takes money back off, sheet missing again, 404 when nothing, re-type without replace).

### Built 21 Nov 2026 — 0.4.32: the inflow entries list fits the page (no sideways scrolling)

Gideon: "I don't like that I have to scroll." The inflow list sat beside the expenses card and each row
carried up to nine buttons (Results, PDF, Open, Edit totals, Submit, Verify, Approve, Decline, ✕1st, ✕2nd).
Now: the inflows card is full width with expenses below; Event and Date are one column; each row shows
**Open**, the **one next step** in the chain (Submit → Verify → Approve, whichever this user can do now)
and **More ▾** (app.js `showActionsMenu`, as on the other list pages) holding Results, Announcement PDF,
Edit totals, any other approval step, Decline, Unlock / Ask to reopen and "Delete 1st/2nd service entry".
Code: `dayActionsHtml()` in page-fundraising.js (menu items kept in `_dayMenus`, one delegated click
handler for `[data-day-menu]` / `[data-day-next]`); CSS `.fr-inflows` / `.fr-act-row` at the end of
style.css — on phones the three buttons share one row (the selector has to beat
`table.responsive td.rt-actions .btn`'s 50% min-width). Draft badge shortened to "draft" (tooltip says
not yet submitted). Checked in Chrome at 1280 and 390 px: no horizontal overflow, menu opens.

Same release — **bank dropdown**. Gideon: "we know all the banks in Ghana… a drop down". `GH_BANKS` +
`bankPickHtml(attrs, value, style)` near the top of page-fundraising.js (used by the totals form's cheque /
transfer rows, the per-basket breakdown rows, and page-fundraising-sheets.js `rowHtml` for the sheet
entry). The select (`data-bank-pick`) writes into the existing text input beside it, so save code,
routes and PDFs are unchanged; the input only shows for "Other (type it)…" (rural/community banks,
savings & loans). An old value not on the list opens as Other with its text. List = the 23 universal banks
on the BoG register, Nov 2026 (Société Générale Ghana kept: its sale to Attijariwafa awaited approval in
Oct 2026 — rename it here when the bank rebrands).

Same release — **sheet entry mirrors the paper**. Gideon: "the sheet entering should be same as the sheet
itself in terms of format"; he chose to reletter so letters follow the page. Paper (`basketSheetPage` in
utils/fundraisingPdf.js): This-basket box and section titles now **A Cash, B Cheques, C MoMo, D Transfers,
E Foreign, F Pledges** (cheques table is full width just under the cash, so it is B); the day summary's
columns follow the same order. Screen (`#sEntry .hs-paper` in fundraising.html): navy band with
`sBandBasket/Event/Date/Svc` and the sheet-no. box; `.hs-top` = cash table (A cash total written at the
bottom, counted under it) + `.hs-basket` (sPartA–F, sTyped, BASKET TOTAL `sWrittenTotal`, sCheck); then
cheques full width, `.hs-two` MoMo|Transfers, Foreign|Pledges. `LISTS` in page-fundraising-sheets.js holds
each list's columns in paper order with fr widths (rows are CSS grids, `headHtml` draws the column
headings); cheques gained `drawer` (stored by `normCheques` only when typed); forex rows show a worked-out
GHS cell. Enter: reading order with the basket total forced last; Enter on an empty line jumps to the next
list; Enter on the last box of the last line adds a line. Phone: one column in the same order, two boxes
per line. Old `.hs-cols/.hs-totals/.hs-sum` CSS is now unused.

### Built 19 Nov 2026 — 0.4.31: the fundraising day is set up first (as Sunday attendance)

Owner, 19 Nov 2026 evening: "set up the day for the main harvest or whatever item, then everything follows."
- New collection **`fundraising_days`** `{eventId, eventName, year, date, shape: joint|dual, target, status, setBy,
  setAt, via?}`. `POST /api/fundraising/days` sets it up or changes it (shape change refused once figures of
  the other shape exist; empty photo-only entries of the other shape are removed; push to fundraising.manage
  users); `DELETE /api/fundraising/days` removes a day with nothing on it.
- `dayServices()` and `dayShapeError()` follow the record first. Sheets cannot be printed, entered or
  photographed until the day is set up (`daySetUp()`: a record, or figures from before this release).
  Totals typed in the totals form or "Save this basket" for a day nobody set up set it up (`ensureDay`,
  `via: 'totals form'`).
- `GET /sheets` returns `day` and `setUp`; `/overview` returns `days`, and the inflows list shows a set-up
  day with nothing entered ("set up — nothing entered yet", Open).
- Day window: until set up, only the "Set up the day" panel (joint / 1st and 2nd, optional day target);
  then the day line (who set it up, the day's target and % so far, change, remove this day) and the three
  steps. Changing Services on a set-up day asks first. Tally shows the day target and the event target.
- Tests: test-fundraising-sheets 62/62 (set-up gating, shape change, remove, totals form sets up);
  breakdown 99 (one message check widened: the refusal now names the set-up day), roles 31, pdf-layout 49,
  entry-dom 69. Browser check (Chrome 1280): set-up panel, set up, print step, tally.

### Built 19 Nov 2026 — 0.4.30: Record fundraising day and the harvest sheets are one window

Owner, 19 Nov 2026: the day and its sheets are one thing — set up the day with its target, print the
sheets, enter them, tally, report.
- **One button**, "+ Record fundraising day" (#entryBtn), opens the day window (`#sOverlay`,
  `page-fundraising-sheets.js`): event (with "＋ New event…", POST /events) and its target ("change
  target", PUT /events/:id), date, services; then three steps: **1 Print sheets** (+ "Type totals without
  sheets" → `openTotalsForm()`, the old form, now titled "Type the day's totals (without sheets)"),
  **2 Enter sheets** (board + entry, as 0.4.29), **3 Tally & report** (day total, sheets entered, event
  raised vs target, one line per basket with a column per service, by payment type; Results, Announcement,
  Day summary & cash handover, Submit). The window opens on the step the day is at.
- Inflow rows: "Sheets" → **Open**; "Edit" → **Edit totals**. The header's separate Print / Enter buttons
  are gone.
- **Gratitude & Thanksgiving is sheet 01** (then Sun–Sat-borns, Chairpersons, Seed, activities).
- Sheets are now matched to records by **basket** (`recordFor(entry, plan)`), not by the number stored with
  them, so renumbering loses nothing; a basket typed in the totals form shows on the board as entered
  (`source: 'form'`) and a sheet does not overwrite it without "replace" (409 names the totals form).
- `GET /sheets` also returns `event.target`, `event.raised` and `methods` (cash, momo, cheque, transfer,
  forex, ious) for the tally.
- Tests: test-fundraising-sheets 50/50 (new numbering, tally, form-typed basket); breakdown 99, roles 31,
  pdf-layout 49, entry-dom 69. Browser check (Chrome 1280): the three steps.

### Built 17 Nov 2026 — 0.4.29: harvest basket sheets (paper first, typed at the desk)

Why: at the last harvest figures "did not save" (the whole-day Save refuses the lot unless the whole day
balances, and on a dual day can save 1st and not 2nd), money got lumped together, and compiling was slow.
The Harvest Committee chose paper first, typed straight after (owner, 17 Nov 2026).
- **Printed set** `GET /api/fundraising/basket-sheets.pdf?eventId&date&services=joint|dual`
  (`buildBasketSheetsPdf`): one A4 per basket per service — Sun–Sat-borns, Gratitude & Thanksgiving,
  Chairpersons, ONE Seed sheet (counter circles the body), one per configured activity — pre-printed
  with event, date, service, basket and **sheet number**; denominations (pieces, amount optional),
  lists for MoMo / cheques / transfers / foreign / pledges, basket total, second count, two signatures;
  crest at the top and faint behind; the PCG – AOTC disclaimer. Then a "sheets returned" tick list per
  service. Numbers run through the DAY (dual: 1st = 01–10, 2nd = 11–20) — `sheetPlan()`.
- **Entry desk** `public/js/page-fundraising-sheets.js` (Fundraising → ⌨ Enter harvest sheets, or
  "Sheets" on an inflow row): board of every sheet (missing / photo to type / entered), sheet no. →
  basket fills in; pieces, lists, the cash total and BASKET TOTAL written on the sheet; Enter moves
  down, Ctrl/⌘+Enter saves; typing kept in localStorage until saved.
- **API** `GET /sheets`, `GET /sheets/:no`, `PUT /sheets/:no` (same buildEntry/persistEntry path as
  "Save this basket"; refuses a sheet whose typed figures disagree with its written cash/basket total
  unless marked "sheet's own adding-up is wrong" + note; 409 if already entered unless `replace`;
  a seed sheet needs `seedBody`; a typed forex rate becomes the day's rate, a clash is refused),
  `POST /sheets/:no/photo` (resized in the browser; stored in `<data>/fundraising-sheets/`, never
  public/; `GET /sheet-photo/:id` for viewers). Sheet meta lives on the entry as
  `entry.sheets[basketKey] = {no, enteredBy, at, writtenCash, writtenTotal, corrected, note, momo[], photoId}`.
- **Day summary & cash handover** `GET /day-summary.pdf` (`buildDaySummaryPdf`): one line per sheet
  (NOT ENTERED in red), then cash by note/coin across all sheets with a "pieces bagged" column, and every
  cheque (must agree with the deposit slip), with signatures.
- **Whole-day form can no longer overwrite** another desk's work: it sends `baseUpdatedAt` per service
  (`entryBase`, set when the form opens); `PUT /entries` answers 409 if the entry changed since.
- `server.js`: `/api/fundraising/sheets` takes JSON up to 4 MB (photos), before the 1 MB parser.
- Tests: `scripts/test-fundraising-sheets.js` 45/45; breakdown 99, roles 31, pdf-layout 49,
  entry-dom 69 still pass. Browser check (Chrome, 1280 and 390): keyboard entry, mismatch message,
  save, board; the cash table has no `<thead>` on purpose (app.js would turn it into cards on phones).

### Built 7 Nov 2026 — 0.4.28: About shows the last three releases

- `page-about.js`: the three newest `changes.json` entries in full (the running one marked "the version
  you are using"); all older ones inside a single `<details id="olderReleases">`, each still its own fold.

### Built 7 Nov 2026 — 0.4.27: programme offerings in Weekly Finance

- `utils/financeWeekly.js`: `rec.programmes = [{name, days:[{date, amount}]}]` (≤8, days only inside the
  Mon–Sun week, `cleanProgrammes`). Added to receipts total, to the quarter's Offertory feed
  (`byLine.programmes`), a "Programme offerings" totals row, and one announcement line per programme
  (`programmeLabel`: "<name> offering (<days>)", `daysLabel`).
- `routes/financeWeekly.js`: PUT saves `programmes`. Confirmed weeks still lock (409).
- `page-finance-weekly.js`: "Programmes during the week" block under receipts; name datalist from the
  Church Diary programmes that week (picking one ticks its days).
- Tests: `scripts/test-weekly-programmes.js` 12/12; browser check 6/6 at 1280 and 390.

### Built 7 Nov 2026 — 0.4.26: About folds earlier releases; Refresh page button

- `page-about.js`: the running release in full ("What's new in 0.4.x — the version you are using"),
  every other release a `<details>` with its number and first phrase.
- `app.js`: **Refresh page** (`#refreshPageBtn`, `location.reload()`) under the theme button in the
  sidebar, and in the phone's More sheet. The installed app (Mac Dock / home screen) has no browser
  bar, and `overscroll-behavior-y: contain` on html/body (the 30 Aug fundraising data-loss fix) turns
  off pull-to-refresh on purpose — a custom pull gesture was not added for the same reason.
- Browser check (ad hoc): About 5/5 at 1280 and 390.

### Built 7 Nov 2026 — 0.4.25: the Church Diary

Full detail: project doc `claude/church-diary.md`. In short: `routes/diary.js` (`/api/diary`),
`public/diary.html` + `public/js/page-diary.js`, nav "Church Diary" (Meetings & Attendance, every
signed-in user; Minister's fixed menu too). Auto items read live (Session meetings, meetings not
cancelled, marriages `approved`/`married` — traditional, church wedding, thanksgiving); entries in
`diary_entries` (programme, funeral, preaching, wedding, traditional, thanksgiving, other; multi-day
via `endDate`); suggestions derived on read from letters with a future `eventDate` and from minutes
visitors (funeral/marriage events), declined/accepted keys in `diary_decisions`, and a suggestion is
hidden when the same kind is already on the diary that day. Keepers: admin tier, `approvals.manage`,
`correspondence.intake`, or the new `diary.manage` (in `PERM_GROUPS`). Preaching plan: POST
`/preaching/read` (Word → table rows "a | b | c" via jszip; PDF as a document block; Claude returns
rows), review table, POST `/preaching` (same date+service updates, never doubles). Home's Coming up
adds diary items (not meetings/Session, already there); `fmtTime` now passes "1:00 pm" through.
`callClaudeFull` exported from `aiAssist.js`. Annual-plan activities are NOT on it: they carry a
quarter, not a date. Tests: `scripts/test-diary.js` 33/33; browser `scripts/diary-ui/` 16/16 at
1280 and 390, light and dark.

### Built 5 Nov 2026 — 0.4.24: constituted on the word shared; re-entrant redraw fixed

- **Tick** `proceedings.constitutedOnWord` (boolean, PUT /proceedings branch like `graceSaid`) and
  optional `constitutedWordRef` (a scripture). `constitutionSentence()` in `utils/sessionMinutes.js`:
  "X, drawing on the words shared during the devotion, duly constituted the Session at …" or "X,
  drawing on Hebrews 4:16, duly constituted …". From the minutes: "standing on the words from the
  devotion" (Nov, Dec 2025; Feb, Mar 2026), "drawing from/on the words … devotion" (Apr, Jun 2026) —
  the latest wording was used. `#constPreview` mirrors it on the page; the scripture box shows only
  when ticked. Committee minutes (`routes/meetings.js`, `minutesDocx.js`) unchanged.
- **Bug in 0.4.22's layout:** moving a focused pick field during `renderSections()` fires its
  change/blur handler, which called `renderSections()` again mid-move → "node to be removed is no
  longer a child". Now guarded: a nested call is deferred and run once after (`sectionsRendering`).
- Tests: `scripts/test-constitution-word.js` 5/5; `visitors-ui/ui-layout.js` 10–11/11 light/dark,
  1280/390; `ui.js` 9/9, `ui-sem.js` 8/8.

### Built 5 Nov 2026 — 0.4.23: thanksgiving service for an intended marriage

- Third, optional occasion `what: 'thanksgiving service'` in the marriage visitor (`MARRIAGE_KINDS`
  `thanks`), and `dates.thanksgivingDate/Time/Venue` on the marriage case (PUT /cases/:id/dates,
  cases list, Intended Marriages page). Three occasions read "A would be held on …, B on …, and C on
  …." "Where" relabelled **Venue**. Tests: `test-visitors-marriage.js` 25/25; `visitors-ui/ui.js`
  9/9 at 1280 and 390.

### Built 5 Nov 2026 — 0.4.22: Minutes tab, one block per section; night-mode fixes

- **Layout** (the user's choice, from two offered): the "What was captured on the night" card is
  gone. Its fields are wrapped in pick groups inside a hidden `#mParking` (`grpOpening`,
  `grpConstitution`, `grpVisitors`, `grpReview`, `grpCarry`, `grpPrayers`, `grpClosure`), and
  `renderSections()` **moves** each into a `.sec-pick[data-slot]` at the top of its section
  (`SEC_PICKS`; `parkPicks()` before the innerHTML rebuild, `placePicks()` after). Moving, not copying,
  keeps listeners and values; the focused field and caret are restored after a re-render, so Tab
  from a pick field still moves on. A disabled section leaves its group parked.
- **Section bar** `#secJump` (sticky, scrolls sideways on a phone; `renderJump()`, `SEC_SHORT`) jumps to
  each block. Block headers are a tinted band; "PICK" / "TYPE" captions; `.hint` small and muted.
- Presentation no longer repeats the visitors' printed text under the visitors' cards
  (`visitorsLead()` returns '' when there are visitors).
- **Night mode:** `.preview-line` and `.prayer-card` used fixed light colours — now theme variables;
  dark overrides for `.sec-no`, review numbers, AI badge, active tab, proofreading diff colours, warn
  tags.
- Selectors used elsewhere still resolve (`#pCommenced`, `#reviewList`, `.rev[data-rev]`, `[data-mi]`):
  `proofread-ui/ui-source.js` 11/11, `ui.js` 27/27 (its comment-Undo check now waits for the minutes to
  be re-read — it raced). Browser `visitors-ui/ui-layout.js` 6/6 light and dark, 1280 and 390.

### Built 5 Nov 2026 — 0.4.21: seminarians and ministerial probationers as visitors

- New visitor purpose **`seminarian`** ("Seminarian or ministerial probationer"): `studentKind`
  (`seminarian` | `probationer`), `studyYear`, `seminary` (blank = Trinity Theological Seminary),
  `attachFrom`/`attachTo`. Modelled on the minutes: 8 Oct 2026 ("Third-year seminarian from Trinity
  Theological Seminary on attachment", then only under IN ATTENDANCE) and 9 Apr 2026 ("a ministerial
  probationer, who was present as an observer as part of his training", then in the constitution).
- Wording: heading "Seminarian on Attachment — name" / "Ministerial Probationer — name"; "Mr X, a
  third-year seminarian from Trinity Theological Seminary, was introduced to the Session by … He had
  been attached to the Congregation from 1 October 2026 to 31 December 2026." A probationer's reason
  defaults to "He was present as an observer as part of his training."
- Also in the server sanitiser (PURPOSES + fields) and the letter reader's purposes (`aiAssist.js`).
- Not done: a seminarian who sits through the meeting is not added to IN ATTENDANCE automatically
  (visitors never are, by design); the Clerk adds him there if he stays.
- Found while testing: `test-visitors-marriage.js` had sent `{visitors}` instead of
  `{proceedings:{visitors}}` to PUT /proceedings, so its "kept when saved" check passed without
  saving anything. Fixed; 23/23. Browser `scripts/visitors-ui/ui-sem.js` 8/8 at 1280 and 390.

### Built 5 Nov 2026 — 0.4.20: intended marriage — traditional marriage and church wedding

- **What the minutes showed:** none of the 20 Session minutes Oct 2025 – Oct 2026 (the user's
  `2025-2029 Session/Minutes` folder) presents an intended marriage, so there was no house form to
  copy. Modelled on the 22 Oct funeral announcements (heading item, who came, introduced by, the
  arrangements with date/time/place, prayed for, took leave).
- **Visitors, purpose Marriage** (`minutes-visitors.js`): two fixed occasions, **Traditional
  marriage** and **Church wedding**, each date + time (`.ve-time`, put in the minutes' style on blur)
  + where; stored as `events: [{what:'traditional marriage'|'church wedding', date, time, venue}]`.
  `weddingDate` is still written (= the church date) and an older entry with only `weddingDate`
  reads as the church wedding.
- **Wording** (`visitors-text.js`, `marriageSentence`): heading **"Intended Marriage — groom and
  bride"**; why defaults to "to announce their intended marriage"; "The traditional marriage would
  be held on Saturday 14 November 2026 at 10:00 am at …, and the church wedding on Saturday 5
  December 2026 at 1:00 pm at the AOTC Chapel."
- **Marriage case picker never filled anything** — the select's value is a string and case ids are
  numbers (`x.id === e.target.value`). Fixed; it now fills names and both occasions (never over
  something typed).
- **Intended Marriages page:** proposed dates take a time and place for each occasion
  (`dates.customaryTime/Venue`, `marriageTime/Venue`; times normalised with `clock()`); the cases
  list returns them. Clearance still needs only the two dates.
- Tests: `scripts/test-visitors-marriage.js` 16/16; browser `scripts/visitors-ui/` 9/9 at 1280 and
  390. Pre-existing, not from this: `test-minutes-oct2026` ("old form" rawNotes TypeError) and
  `test-permission-pages` ("Other" bucket) fail identically at HEAD; `test-elections` fails only in
  the Mac folder because `server.js` loads `.env`, which puts `SMS_API_KEY` back (passes 89/89 on a
  clean HEAD export).

### Built 5 Nov 2026 — 0.4.9: visitors' letters referenced by item number (supersedes 0.4.8 printing)

- User's decision: a linked letter of THIS meeting prints under Correspondence as usual (with the full
  arrangements in its summary); the visit refers to it — funeral: "Details of the funeral arrangements are
  contained in their letter (see item 7.2 under Correspondence)." and its own arrangements are not
  printed; other purposes: "They also brought a letter (see item …)". No letter → arrangements in the visit.
- Item numbers: `renderRows` builds `letterCtx.letterRef(id)`; this meeting's letters get a marker ⟦L:id⟧,
  correspondence children carry `corrId`, and after numbering the markers become the row numbers.
- A letter from an EARLIER meeting can be linked (form: "Find one from an earlier meeting" → searches
  /correspondence/register). Prints "Their letter was received at the meeting of <date> (item 7.3 of those
  minutes)." and the arrangements print with the visit. `earlierLettersFor(doc)` in routes/minutes.js
  works out that number; passed as `earlierLetters` to every renderRows call that exports.
- visitors-read only fills the register entry of a letter of the meeting being written (body.minutesId);
  the AI summary now writes out every date/time/venue as sentences.

### Built 5 Nov 2026 — 0.4.5–0.4.8: visitors refined, letters

- 0.4.5: Presentation item in the body shows the visitors' printed paragraphs above its (extra-only) box.
- 0.4.6: leader/"Spoke" tick only with 2+ people; prints "spokesperson" for family/couple.
- 0.4.7: one flowing paragraph per group. New group fields `from`, `introducedBy:'__self__'`
  ("introduced themselves/himself/herself" — from the title), funeral `relation` and
  `events[{what,date,time,venue,note}]` → "The one-week observance would be held on <longDate> at
  9.00 a.m. at the AOTC premises." (`clock()` normalises times). Funeral order: who came → "<spokesperson
  or They> announced the passing of their <relation>, <deceased>." → why → details → arrangements.
- 0.4.8: `letterId` on a group links a Correspondence record. Editor: pick a letter of this meeting, or
  📷 upload (POST /:id/correspondence, heading "Letter from visitors") then "Fill in from the letter"
  (POST /correspondence/:cid/visitors-read → `ai.readVisitorLetter`, JSON; fills only empty boxes; gives
  the register entry a heading/summary if it has none). Printing (decided by the user): a linked letter is
  told under Presentation only ("A letter to that effect was received." unless the text already mentions a
  letter) and is filtered out of Correspondence in `renderRows`; its card says so.

### Built 5 Nov 2026 — 0.4.4: Change to visitors (older minutes)

- On minutes with the old `presentationBy`/`presentationTopic`, the "older minutes" row has **Change to
  visitors** (`convertPresentation()` in page-minutes.js): splits the names (, ; and &), adds any
  IN ATTENDANCE guests with position "Presenter" (their details become the role) and removes them from
  the roll, topic → why "to make a presentation on …", Linguist as introducer when present; clears the
  two old fields and opens the new group in the editor. Names split from one line may need tidying.

### Built 5 Nov 2026 — 0.4.3: version easy to find

- The running version (`.app-ver` spans, filled by `showVersion()` in the update snippet at the end of
  `public/js/app.js`) shows under the user's name in the sidebar ("AOTC Track 0.4.3 · About"), as an
  "About AOTC Track" row in the phone's More sheet, and in the page footer. All link to /about.html.

### Built 5 Nov 2026 — 0.4.2: Visitors to the Session

- Visitors are received under the **Presentation** item (title kept; the user will rename it on the
  agenda). `proceedings.visitors` = array of groups, in the order received: `purpose`
  (presentation | funeral | marriage | committee | courtesy | other + `otherLabel`), `people[{name, role}]`,
  `leader`, `introducedBy` + `introducedByLinguist`, `why`, `deceased`/`funeralDetails`,
  `groom`/`bride`/`weddingDate`/`marriageCaseId`, `entityName`, `details`, `response` +
  `responseIsDecision` (prints a "Decision:" line), `withdrew`.
- **One wording file for both sides:** `public/js/visitors-text.js` (UMD) — the page previews with it and
  `utils/sessionMinutes.js` `autoBody('presentation')` prints with it. Change wording there only.
- Editor: `public/js/minutes-visitors.js` (overlay `#visOverlay`, cards with the printed paragraph, move
  up/down). "Introduced by" defaults to the Linguist (`eligibility.linguist`, now also sent by GET
  /minutes/:id) only when the Linguist is marked present; otherwise any present member or a typed name.
  Marriage cases come from /api/marriage/cases, committees/groups from /api/setup/committees + groups
  (either may be unavailable; then the name is typed).
- Visitors are **not** put under IN ATTENDANCE; the old "Add presenters to In attendance" button is gone.
- Older minutes: `presentationBy`/`presentationTopic` still print their one sentence when there are no
  visitor groups; the two fields show (as "older minutes") only on minutes that used them.
- PUT /minutes/:id/proceedings has a `visitors` branch that sanitises each group (20 groups, 40 people).

### Built 5 Nov 2026 — 0.4.1: Minutes recorded by

- **Session minutes → closing details → "Minutes recorded by"** (`proceedings.recordedBy`, picker of
  those present + Other; blank = the Session Clerk). In `docData()` (routes/minutes.js) the left
  signature is the Session Clerk as before, unless the recorder is someone else — then that name signs
  as **Recorder**. Choosing the clerk himself (by name or by roster position) still prints Session Clerk.
  `module.exports._docData` added for checks.

### Built 3 Nov 2026 — 0.4.0: update bar, About, numbered releases

- **Update bar** (end of `public/js/app.js`, the same code as Smart DeonTech 1.1.0): a page notes the
  server's version when it opens (`/api/version`, `no-store`); on return to the app and every 5 minutes
  it asks again, and if the server is newer a bar at the top fetches the page's files fresh ("n of N")
  and offers **Reload**. The service worker still keeps no offline copy (unchanged, on purpose).
- **`/api/version`** now also returns `released`, `started`, `node` and `changes` (from `changes.json`).
- **About page** — running vs server version, released, running since, What's new, Check for updates.
- **Every release has its own number:** bump `package.json` `version` + `released` and add a line at the
  top of `changes.json`. `push.sh` refuses to deploy otherwise (`npm run check-version`).

### Built 9 Oct 2026 — sign-ins reported to DeonTech Pulse

- **Pulse reporter** (`utils/pulse-reporter.js`, copied from `deontech-pulse/connectors/`, added by
  its `scripts/connect-app.js`). The first line of `logLogin()` in `routes/auth.js` sends each entry to
  Pulse. In `server.js`, `activity()` on `/api` (after `cookieParser()`) reports who used the app each
  minute, read from the session cookie. It posts to `http://127.0.0.1:3201`, which is Pulse on the
  same VPS. It does nothing unless `PULSE_APP` and `PULSE_APP_TOKEN` are set, and it never throws. If
  Pulse is down, it logs one line every 10 minutes. It sends name, email, role, IP and user-agent,
  never passwords or records.

### Built 5–8 Oct 2026 (one line each — see the docs above)

- **Church Choir twice** — the Choir secretary archived the group by mistake and re-created it
  as `C-C`. Live data fixed by the user (original restored, copy archived). Board and poster
  now skip archived bodies; **Restore** for archived groups/committees; duplicate names and
  codes (case/punctuation-blind) refused; archive/restore logged as such.
- **Permissions** — `setup.manage` split into `setup.years`, `setup.structure`, `setup.venues`,
  `goals.manage`, `roster.manage`, `members.photos`, `finance.weekly.lines`. Sensitive rights
  admin-only to grant; nobody edits their own. Secretaries propose goal/KPI changes for their
  own body, the Clerk approves. Users page: "+N −M vs role", Reset to role, Who can do what,
  Add what's missing. One-time migration `utils/migrations/permSplit2026.js` (33 accounts).
- **Account on/off switch** beside each name (`utils/accountStatus.js`): signs out at once,
  blocks sign-in, drops from every notification list; a login carries its workspaces.
- **User Accounts page** — search (name, email, phone, position, role, committee/group, with
  highlight) and filters (access level; on/off/differs-from-role/2FA off); one **card per
  person** instead of the 8-column table, so nothing scrolls sideways on a phone.
- **Long minutes** — "read with AI" cap raised, cut-off lists salvaged; tidy-up cap grows with
  the notes, a cut-off tidy-up is refused (notes never replaced by part of themselves),
  **thinks first**, and the original notes are **saved with the item** for good.
- **House style** — `Decision:` lines (italic label, gathered into a searchable **Decisions**
  list), short names after first mention (per-member, learned from the Clerk's corrections),
  bracketed instructions obeyed, more dictation repairs, the 24 Sept proofreading lessons,
  times as **"6:30 pm"** (`SM.minuteTime` normalises old records too).
- **Minutes** — signed by the **chairman** (`constitutedBy`); "The Session Clerk led the review"
  when he did; **Carry to Matters Arising** per item; a continuing matter becomes an **update**
  to the open register entry instead of a twin.
- **Proofreading loop** — upload the proofread .docx: accept/reject each tracked change (written
  into the app), a directive on each comment carried out by Claude, suggested house-style rules
  the Clerk approves (`house_style_rules`, live at once), corrections per 1,000 words.
- **Phone "More" menu** — grouped under the same section headings as the desktop sidebar
  (Plan & Report, The Session, Money…), each foldable (remembered on the phone; the current
  page's section always open), with a "Find a page…" box. Was one flat grid of every page.
- **User Accounts views** — four buttons at the top: Accounts, Who can do what, Backups,
  Login activity (each its own view, remembered; `users.html#logins` links straight in).
  Backups and sign-ins are one line each, no wide tables; sign-ins are searchable
  (email, IP, device) and filterable (successful / failed), with the device and the
  reason in plain words ("iPhone · Safari", "Account switched off").
- **More menu ways out** — ✕ Close button, the grab bar, Escape and the phone's Back
  button all close it, as well as tapping outside. Going to a page from it replaces the
  menu's history step, so Back on the new page returns to where you were.
- **Proofreading review screen** — one list in document order, grouped by item (changes and
  comments together); "X of Y done" bar + **Show only what's left**; **Preview** of a change as it
  will read; accepted text shown clean ("Now in the minutes"); **Undo** on every decision
  (refused, 409, if the paragraph was edited since); the commented words highlighted; "Draft the
  change" for comments; **Go to item** opens the Minutes tab at the item and flashes it.
- **SQLite store** — see §2 and `claude/sqlite-store.md`. Look-first on the server:
  `scripts/sqlite-import.js <data dir>` (reads only). Backups now hold a consistent snapshot
  (`VACUUM INTO`) plus every collection as JSON. `/api/healthz` checks the database.
  `test-sqlite-store.js` 31/31: two processes × 150 inserts keep 300; 2 × 100 `mutate()` reach 200.
- **Blue-green deploys** — `deploy/bluegreen/` (README there), modelled on IFAIMA's. Two code lines
  `/opt/aotc-lines/blue` (3001) and `green` (3002) share the records in `/opt/aotc-track` through
  symlinks; `release.sh` releases to the idle line, health-checks it, switches Apache, then **stops**
  the old line (JSON store: two writers lose records; reminders would double). Rollback =
  `switch.sh <colour>`. `server.js` starts reminders/backups only on the live line (`AOTC_LINE`).
  `push.sh` uses it automatically once `/opt/aotc-lines/live` exists. Rehearsed 29/29, 0 of 352
  requests failed. **Not yet provisioned on the server.**
- **Correspondence export** — **Export** (PDF or Word) on the Correspondence Inbox (the view shown),
  the Session's correspondence register (follows the search), the Correspondence tab of a set of
  minutes (the letters read there), and "Export the ticked ones" in its waiting-for-the-Session box.
  Each letter with from, dated, received, the date it asks for, where it went, action, scanned by,
  summary; optionally the scanned pages (JPG/PNG embedded; PDF pages named only — no PDF-merge
  library, and `push.sh` does not run `npm install`). `utils/correspondenceExport.js`,
  `GET /minutes/correspondence/export`, `openCorrExport()` in `app.js`. See `claude/correspondence-inbox.md`.
- **A changed title carried into the text** — changing a member's title on Session Composition
  (Mrs → Madam) offers to rewrite how she is named in everything **not yet signed**: minutes not
  final, open matters, letters not in signed minutes, and her short form. Signed minutes are left as
  approved. `SM.retitleText`, `POST /minutes/roster/:id/retitle` (`apply` to write).
- **Document viewer** — every PDF opens inside the app with Close/Back, Download, Share and
  Image (PNG); Agenda (image) for WhatsApp. Fixes being stranded in the home-screen app.

### Weekly Finance (built 20 Sept – 1 Oct 2026)

`public/finance-weekly.html` + `routes/financeWeekly.js` + `utils/financeWeekly.js`.

One record per Sunday. **Receipts** (offertory ×4, tithes, communion dues, thanks
offering, building pledge, building project support, Kutunse) and **payments**
(the four earmarked heads, total expenditure, transfer to higher courts).

- Lines are **data, not code** — `finance_weekly_lines`, admin-editable, each carrying
  a `feeds` target naming where it lands in the quarterly panel. Retiring a line keeps
  historic figures.
- **Three states:** draft → entered (Accounts Clerk) → confirmed (Treasurer). Only
  confirmed weeks count. The clerk cannot confirm their own week. Confirming notifies
  the Session Clerk.
- **Announcement text** is built from the lines flagged `announce`, totalling only
  those — it reproduces the congregation's existing wording byte-for-byte. Kutunse is
  recorded but not read out. Payments can never be announced.
- **Reminders** from Tuesday 9am, chasing whoever's turn it is (clerk, then Treasurer),
  escalating to SMS/email on Friday, giving up after a fortnight, chasing the *oldest*
  outstanding Sunday.
- **Quarterly panel** splits Receipts from Earmarked expenditure. Every quarter starts
  **manual**; switching one to the weekly ledger materialises the figures and refuses
  typed writes (409). Q1–Q3 2026 are untouched by design.
- **Giving per member** (CLN's SO-2.1): divided by contributing members — default
  everyone 18+ (Youth + Young Adults + Adults = 964), configurable. Each measure, each
  quarter, is **computed or typed**; the typed value is stored separately so the
  computed one is never destroyed and reverting is one click.

### Submission board + WhatsApp poster (built 1–2 Oct 2026)

`GET /entry/submission-board` + a card at the top of the Reports page. All 25 entities,
**submitted → reopened → not submitted** (that order — the user asked for submitted
first), green/amber/red, with counts and days to deadline. Reopen acts through
`openChangeWindow()`. Visible to `canViewAll`; reopening needs `approvals.manage`.

**The poster** replaces the red/green Excel screenshot the user used to paste into
WhatsApp. `utils/submissionPoster.js` builds a **self-contained SVG** (no server image
library, no CDN, works offline); `GET /entry/submission-board/poster.svg` serves it and
**Download image** on the Reports page rasterises it in the browser — SVG data URL →
`Image` → canvas at 2× → `toBlob` → download. Live data every time, so nothing is
retyped. Bright `#00C853 / #FFB300 / #F5222D`, alphabetical, app names, no crest.

> Red↔green is ΔE 6.6 under deuteranopia — indistinguishable. Every chip therefore
> carries a **second encoding**: its own glyph (tick / bar / dash) *and* the word. Do
> not "simplify" that away.

### Reopening anything that locks (built 3 Oct 2026)

`utils/unlockKinds.js` + `routes/unlocks.js` + `public/unlocks.html`.

Five things in the app lock. Until this, exactly one — the quarter — could be reopened
by asking; the other four said "ask an admin", which is the software telling people to
leave the software. The reason, the asker and the decision all happened on the phone and
were recorded nowhere. **The approval is not the point; the record is.**

- **One request model, not five.** Each kind declares four things — where the record
  lives (`find`), whether it is locked (`isLocked`), who may judge it (`approvers`), and
  how to open it (`open`). `routes/unlocks.js` does the rest once. A sixth lockable
  thing later means one entry in that file and nothing else.
- Each `open` does exactly what that module's existing admin unlock does, so an approved
  request and an admin acting by hand leave **identical** records.
- **Who decides** (the user's routing, confirmed in his own words): money → Treasurer
  (`fundraising.approve`, `finance.weekly.confirm`); the rest → Session Clerk
  (`approvals.manage`); **admin always**. One queue, filtered per person — not one
  person approving everything. A secretary approves nothing.
- **Who may ask:** anyone who can sign in. Asking is harmless and the approver is the
  control; making people qualify for the right to ask would send them back to the phone.
- A **reason is mandatory** on asking and requested on declining. Duplicate pending
  requests are refused (409); asking about something not locked is refused (400).
- `quarter` is the only **timed** kind (48 hours or until the quarter's deadline) because
  it re-locks itself on resubmission. The other four open and are re-locked by their
  owner when the correction is in. `resolveWindow()` lives in `unlockKinds.js` so the
  board's reopen and this one cannot drift to different lengths.
- **Self-correction without asking:** `SELF_CORRECT_HOURS = 12` in `routes/meetings.js`
  lets whoever recorded a meeting's attendance fix their own entry for 12 hours. Most
  "errors recorded while taking attendance" are caught in the same evening; those should
  never need an approver.
- **Client side:** `reopenButtonHtml()` + one delegated click handler in `app.js`, so
  every locked screen offers the same button and there is one code path to get wrong.
  `page-entry.js` is deliberately left alone — the quarterly entry already had its own
  change-request flow and does not need a second way to ask.

---

## 7. Testing

`scripts/test-*.js` — each boots the app against a **throwaway copy** of `data/`
(`AOTC_DATA_DIR`), stubs auth, and drives the real routes over HTTP. Several load the
real HTML and JS in jsdom. `npm test` runs `node --test`, which also picks up the
older server-dependent suites (they need a live server on :4321 and fail with
`fetch failed` otherwise — environmental, not a regression).

```
test-global-clashes.js        every page script against app.js (run before deploy)
test-submission-board.js      the board
test-board-reopen.js          reopening + the traffic light
test-weekly-finance-page.js   the weekly page in jsdom
test-weekly-totals.js         running totals
test-per-member-giving.js     per-member figures
test-per-member-override.js   typed vs computed
test-part-year-coverage.js    a part-year must not read as a full year
test-session-regression.js    CLN-02, scoping, weekly finance, the quarterly panel
test-nav-visibility.js        who sees which nav entries
test-dates.js                 run in three timezones
test-fundraising-roles.js     the money-office separation
test-derived-kpi-reporting.js CLN-02 derived server-side, in the report as well as the form
test-submission-poster.js     the poster SVG (layout, wrapping, colourblind encoding)
test-unlock-requests.js       the request model: routing, duplicates, real unlocking
test-reopen-buttons.js        the client half — who is offered the button, on which screen
test-board-archived.js        the board/poster leave archived bodies off
test-permission-split.js      the split, the migration, real middleware over HTTP
test-permission-pages.js      Users page (sensitive, vs role, search, cards) + Goals page, jsdom
test-account-switch.js        account on/off with the real login and cookie
test-matters-truncation.js    cut-off "read with AI" lists salvaged
test-minutes-oct2026.js       tidy-up safety + thinking, house style, decisions, chairman, carry, updates, times
test-proofread.js             export → tracked changes/comment → upload → accept/directive/rules, undo (34)
test-sqlite-store.js          the SQLite store: import, contract, two processes, export round trip, laptop guard
test-special-days.js          special service days: create, set up, reminders, averages, the page (50)
test-harvest-plan.js          harvest schedule, quarters, amounts, locks, analysis, reports (58)
test-check-*.js               the faults of the Dec 2026 whole-app check: access, reports, money, people, session
test-corr-export.js           correspondence export (all scopes, access, pages) + Mrs → Madam carried into text
scripts/proofread-ui/         the review screen in Chromium (21 checks, needs Playwright — cloud sandbox; see its README)
```

**Run them one at a time against a fresh sandbox.** Most suites hard-code
`AOTC_DATA_DIR = $HOME/sbx` on line 1 (no `||`), so they share one directory: run them
in a loop without re-copying `data/` between them and earlier suites' rows poison later
ones. The symptom is a tidy row of plausible wrong numbers, not a crash.

```bash
for f in scripts/test-*.js; do
  rm -rf $HOME/sbx && mkdir -p $HOME/sbx && cp data/*.json $HOME/sbx/
  node "$f"
done
```

`test-harvest.js` and the three `test-marriage*.js` need a live server on **:4321** *and*
a seeded fixture dataset (`harvest@test.com` etc., passwords unknown). They cannot run
against the live snapshot and their failure is environmental, not a regression.

**The discipline that matters.** Before and after any change, md5 every file in
`data/` and prove it is byte-identical. The user's live dataset is the thing that
must never be disturbed; "I didn't mean to write" is not evidence.

---

## 8. Traps that have actually bitten

1. **`const money` in a page script collided with `function money` in `app.js`.**
   Entire page script never parsed. Blank page, no error, API returning perfect data.
   `scripts/test-global-clashes.js` now guards it and runs pre-deploy.
2. **`e instanceof SyntaxError` across a `vm` realm is always false.** The first version
   of that guard reported "no clashes" on the very file that was broken. Compare
   `e.name`. *A test that passes for the wrong reason is worse than no test.*
3. **`routes/documents.js` was never mounted.** Complete module, dead for its whole life.
4. **Permissions declared but not offered in the Users UI** — ungrantable. Twice.
5. **Over-broad gates.** The attendance footnote and the CLN-02 group breakdown were
   gated on "not a group", which is *every committee* — DSS opened its return to a table
   of other groups' headcounts. Gate on the page's own content, not the entity type.
6. **An admin-unlocked quarter read as Submitted** on the board — the opposite of the truth.
7. **`window` as a parameter name** shadowed the global.
8. **Local `data/` is a stale snapshot of the server.** Conclusions drawn from it about
   what exists live are unreliable — the user has corrected this before.
9. **A stale tab.** A blank page was an old tab from days earlier; the date picker gave
   it away. Check what the page *says* before assuming the code is wrong.
10. **The desktop folder mount wedges** ("Resource deadlock avoided"). Every read fails
    while directory listings still work. Say so and wait; do not report conclusions
    drawn from failed greps.
11. **`n - (fail ? 1 : 0)` as a test summary.** Printed "17/18" while five checks were
    red. Count real failures. (Found in eight suites; all now use `n - fail`.)
12. **Python `.replace()` that silently matches nothing** — an em dash against `\u2014`.
    It reported success and changed nothing. Assert the match count before writing.
13. **Backticks inside a `w.eval(\`...\`)` harness block.** Adding a template-literal
    stub to `test-fundraising-entry-dom.js` closed the outer template. String
    concatenation inside those blocks, always.
14. **`innerHTML` re-escapes attribute quotes.** A regex for `"meetingId":7` over
    serialised HTML fails on `&quot;meetingId&quot;:7`. Parse the attribute instead.
15. **A calendar day through `new Date(day).getFullYear()`** is last year on 1 January west of Greenwich.
    Use `yearOfDay` / `quarterOfDay` in `utils/dates.js`. (`test-dates.js` has been green since 0.4.52.)

16. **An archive with no way back.** The red Archive button sat beside Edit for 30 secretaries
    and nothing could restore an archived group, so the Choir was re-created as a twin. Any
    one-way action needs an undo before it ships.
17. **A length cap that silently truncates.** Tidy-up (2,000 tokens) and "read with AI" (3,000)
    stopped mid-answer on long minutes; the page then saved the half-answer over the notes.
    Check `stop_reason`, and never replace user text with a partial result.
18. **The home-screen app has no browser chrome.** `target=_blank` / `window.open` strands the
    user. Route every document through `openDocViewer`.
19. **Express route order.** `GET /:id` swallows `/house-rules`, `/proofreads/trend` etc.
    Literal paths go **before** `/:id`.
20. **Another session edits the same files.** `push.sh` changed under us on 8 Oct (SSH alias).
    Re-read a file before editing it if time has passed.
21. **`sed -i` on `deploy/push.sh` dropped its execute bit** (8 Oct) — it rewrites the file as a
    new one. The deploy then failed with "permission denied". After any `sed -i` on a script,
    `chmod +x` it; or edit with Python, which keeps the mode.
22. **Rehearsal stand-ins can lie.** A `( cd x && node … & )` records the subshell's pid, so "stop"
    left node running; a proxy that re-read its file on every request "failed" during undo where
    Apache (which waits for reload) would not. Make stand-ins behave like the real thing first.
23. **`LINES` is a bash variable.** The blue-green folder variable was called `LINES`; under
    `ssh -t` bash resets it to the terminal height (24) after each command, so the first real
    `--apply` (8 Oct) made the lines in `~/24/` and wrote a relative WorkingDirectory — systemd
    refused the unit and nothing switched. Renamed `LINES_DIR`; every path is now checked to be
    absolute; the rehearsal runs `--apply` under a terminal (`script`). Never name a shell variable
    LINES, COLUMNS, PWD, HOME, PATH, UID, RANDOM, SECONDS.
24. **Opening a database is not reading a file.** With SQLite, merely using `db` creates
    `data/aotc.db` and moves the JSON files in. A page test that required `utils/unlockKinds` for a
    list of names did that to the Mac's own `data/` (9 Oct; stopped by a disk I/O error on OneDrive,
    files intact). Hence: open on first use, and outside production only a throwaway copy. Tests
    that set rows mid-run use `db.writeAll`, not `fs.writeFileSync(<c>.json)`.
25. **A symlinked folder is copied as a symlink.** The first automatic backup on blue (9 Oct 01:55)
    did `fs.cpSync(<line>/data → backup/data)`; on a line `data` is a link, so the backup's `data`
    became a link to the live folder, and `db.snapshot()` then deleted the live `aotc.db` (and its
    WAL) and wrote the snapshot in their place, through the link. Blue kept the real database open
    (deleted but alive). Shown by an 8 KB backup. Fixed: `backup.js` resolves real paths and copies
    with `dereference`; `snapshot()` refuses the live folder; the rehearsal now backs up on a line.
    Recovery: `deploy/bluegreen/recover-2026-10-09.sh` (copies db + WAL out of `/proc/<pid>/fd`,
    rehearsed: all rows back, integrity ok).

26. **The District's workbook does not read every goal from its own row.** Days of training (AHRM-01, AHRM-02, CLN-05), Bible clubs (CLN-04), attendance, lands and properties come from tables lower down or at the side. A figure written in the goal's row alone is not counted in its Quarterly and Annual Report sheets. Follow the formula before adding one.

27. **A test that supplies what the real browser never sends proves nothing.** `test-way-back.js` gave jsdom a referrer; the live app, with helmet's `no-referrer`, never had one (0.4.45 to 0.5.4).

---

- **`RF.yearFigure` decides "average" from `description`; kpiTable rows carry the name in `kpi`.** Passed as they are, four
  quarters of an average are ADDED. Pass `{ ...r, description: r.kpi }`. (0.5.8)
- **`HP.addKpiRow` shortens the harvest's figures ("1.25m").** They are for a narrow column, not for adding up. (0.5.8)
- **Text from a committee may hold a `|`.** In the Clerk's report two lines with one make a table; `tidy()` takes it out. (0.5.8)

## 9. Outstanding

- 0.5.9 (2 Jan 2027): the Congregational Conference. Not seen on a real iPhone. For the user: the Session's decision on each of the
  35th's 22 recommendations (Conference, Decisions), the 35th's minutes as a PDF (Papers), the accounts and addresses as PDF.
- 0.5.8 (2 Jan 2027): in the app folder, tested, not released. For the Clerk to fill in: communicants, staff, midweek and
  Friday prayer, theme, conclusion. Tick `registers.manage` for whoever keeps the registers. Not opened in Microsoft Word
  itself (LibreOffice and a schema check only). Next: 0.5.9, the Conference (another chat).

### 0.5.7 Q1 and Q2 2026 in the Conference report — built, not deployed (1 Jan 2027)
After the release: About shows 0.5.7; open a committee's annual report PDF and read Meeting Reporting Deadlines.

### 0.5.6 Junior Youth is a fellowship — committed and pushed by the user (1 Jan 2027, `cb8c4f9`)
After the release: About shows 0.5.6; open Junior Youth in Quarterly Entry, Q4 2026, and check the average against the Sundays.

### 0.5.5 back to where you were; notifications after signing in — committed and pushed by the user (1 Jan 2027, `25b2a8a`)
To try on the iPhone after release: tap a notification while signed out; open one from Notifications and go back.

### 0.5.4 Reports section, annual report, District report — committed by the user (30 Dec 2026, `1fac005`)
After the release: About shows 0.5.4; every committee and group presses Submit under Reports, Annual Reports (none counts as in until then, even if handed in on paper).
Still wanted: the District's 2027 Excel template. **Next, asked 30 Dec 2026**: the Session Clerk's annual report of the whole congregation for the District (January to December 2026, due to the District Session Clerk Monday 11 January 2027; the Secretariat part only, not the financial one), written from the data in the app as a document that can be edited, with a place under Reports. The user is sending past reports; layout waits for them. Private records (Session minutes, counselling) stay out unless the user says so. It must work while reports are missing: name who has not submitted, never guess, and keep what the Clerk typed when it is made again. What the app can supply is mapped in `aotc-track-work/annual-reports/clerk-annual-report-map.md`; notes beside it in `NOTES.md`.

### 0.5.3 pull down to refresh — built, not deployed (30 Dec 2026)
Check after the release: About shows 0.5.3; on a phone, pull down on Home.

### 0.5.0 new look, Face ID first — committed and pushed by the user (30 Dec 2026)
Check after the release: About shows 0.5.0; on a phone the sign-in page has Face ID or fingerprint above the email box.
Small points left: Correspondence letters could fold; shorter phone tab labels; figures lined up right in some tables.

### 0.4.58 the other chat's 0.4.57 joined to the released one — built, not deployed (29 Dec 2026)

Check after the release: About shows 0.4.58; the deploy prints `consent forms shut: 401`; an administrator sees User Accounts → Backups.
Replaced files are in `backups/before-0.4.58-20261229/`.

### 0.4.57 whole-app check, faults put right — deployed (checked 29 Dec 2026: sign-in page shows 0.4.57, git 4ddd722)

One release carries 0.4.56 and 0.4.57. Check: About shows 0.4.57; a PDF opens in ShareHub; Quarterly Entry shows the year box
and Q4 2026; a new backup has a `document-files` folder. Replaced files are in `backups/before-0.4.57-20261229/`.
Questions for the user and small faults left: see `PLAN.md`.

### 0.4.56 harvest schedule, quarter goals and analysis — deployed (checked 29 Dec 2026: sign-in page shows 0.4.57, git 4ddd722)

Check: About shows 0.4.56; Harvest & Fundraising shows the four quarters and "Enter the year's harvest dates"; enter the real dates
and targets; Quarterly Entry for the Harvest Committee shows that quarter's harvests.
0.4.55 is git `92db216`, and the replaced files are in `backups/before-0.4.56-20261229/`.

### 0.4.55 which day am I entering — deployed (checked 29 Dec 2026: sign-in page shows 0.4.55)

Check: About shows 0.4.55; with Christmas Day and the Sunday both open, Sunday services asks which day.

### 0.4.54 service days that are not Sundays — deployed (checked 27 Dec 2026: sign-in page shows 0.4.54)

Check: About shows 0.4.54; Attendance → Sunday services shows Christmas Day (still to do, or by name once
recorded) and "+ Add a day". The Clerk is reminded about Christmas Day until it is locked, up to 31 December.

### 0.4.53 no texts at night, packages updated by releases — built, not deployed (25 Dec 2026)

Carries 0.4.52. Release with `push.sh`: it should print "packages changed: installing them for this release"
the first time. If it prints a NOTE that they could not be installed, the release still works on the old ones.

### 0.4.52 a check of the whole app — built, not deployed (25 Dec 2026)

Carries 0.4.39–0.4.51 if they are not out yet. Release with `push.sh`. Check: About shows 0.4.52; open a
draft set of Session minutes, change a word in a section and save; User Accounts → edit someone → "The
Session" right is under Session & Correspondence and Elections has its own heading.

### 0.4.48 phone tab bar stays at the bottom — built, not deployed (6 Dec 2026)

Release with `push.sh` (carries 0.4.46–0.4.47 too). Check on the iPhone: Notifications, scroll
up and down — the tab bar stays at the bottom; type in a Quarterly Entry field — the field stays in
view above the keyboard; open a page, scroll, open another, Back — the first is where you left it.

### 0.4.51 the chair changing hands — built, not deployed (9 Dec 2026)

Carries 0.4.49–0.4.50 too. Check after release: open a set of Session minutes → Minutes tab →
Constitution → "+ The chair changed hands", pick the item and who took over; the sentence shows;
download the Word — it is at that item, and "Confirmed by" is whoever was in the chair at the close.

### 0.4.50 special meetings — built, not deployed (6 Dec 2026)

0.4.49 was committed by the user (365f8b1). Check: as the Coordinator, Meetings → Schedule meeting →
Special meeting → tick Secretaries, add a guest → Schedule → "waiting for approval"; as the Clerk,
Messages & Announcements → Approvals → Approve & send invitations; an invitee sees Coming / Not
coming on the meeting.

### 0.4.49 approval before anything goes out — built, not deployed (6 Dec 2026)

0.4.47 was committed by the user and 0.4.48 (iPhone tab bar, another session) by 8381a6d.
Check: as the Coordinator, send an announcement → it shows "Waiting for approval" and nothing
arrives; as the Clerk, Messages & Announcements → Approvals → Approve & send → it arrives.

### 0.4.47 tabs are steps for Back — built, not deployed (6 Dec 2026)

0.4.46 was committed by the user (8ef3c9e). Check on the phone: Messages & Announcements →
Announcements → ‹ Back returns to Chats.

### 0.4.46 Messages & Announcements; Notifications organised — built, not deployed (6 Dec 2026)

Its own commit. Check: Notifications shows the filter chips and day groups; Messages &
Announcements → Announcements shows the board; as the Clerk/Coordinator, "New announcement" sends,
and the notice on a phone opens the board at it.

### 0.4.45 way back on every page — built, not deployed (6 Dec 2026)

0.4.44 was committed by the user (ddadfe5). Check on the phone app: Church Diary shows the bottom
bar, every page shows "‹ Back", and a page opened from a notification shows "‹ Home".

### 0.4.43 messages by SMS (committed 5cbd20e) + 0.4.44 SMS senders fixed — built, not deployed (6 Dec 2026)

Its own commit (0.4.41–0.4.42 were committed by the user as 62ac514). 0.4.44 is its own commit. Check: signed in as the Clerk or Coordinator the SMS tick shows; as a secretary it does not; in a chat, tick SMS; the counter shows
x/160 and Send waits until the text fits; a test text arrives as "<name>: <message>" from PCG-AOTC.

### 0.4.42 send to groups — built, not deployed (6 Dec 2026)

Committed with 0.4.41 by the user (62ac514). Check on the live site: Messages → New group
shows the quick picks with sensible counts; Notifications → Send announcement → "Only the groups I
tick" → Secretaries lists the right people.

### 0.4.40 attendance notifications to owers only + 0.4.41 attendance coordinator — built, not deployed (6 Dec 2026)

0.4.40 was committed by the user at 10:48 (27ab2b1). **0.4.41** (Attendance coordinator, built after
that) is not committed. On the first start of 0.4.41, the log should print "Attendance
coordinator: N Coordinator account(s) given attendance.notify." Release with `push.sh`. Not
committed. The Mac-side shell cannot delete files, so a git commit
would leave lock files behind. The user commits from Terminal. Check: on the next Sunday, a
recorder whose section is in gets no more reminders; the Clerk gets none until all sections are
in.

### 0.4.39 statement layout + target colours — built, not deployed (22 Nov 2026)

### 0.4.38 breakdown rows fit — deployed (checked 22 Nov 2026: healthz 0.4.38)

### 0.4.37 breakdown by basket — deployed (checked 22 Nov 2026: healthz 0.4.37)

### 0.4.36 Add-a-sheet set-up fix — deployed (checked 22 Nov 2026: healthz 0.4.36)

### 0.4.35 + Add a sheet — deployed (checked 22 Nov 2026: healthz 0.4.35)

Check: Record fundraising day → Enter → "+ Add a sheet" under a service → name it → it appears as the
next number, prints on its own, saves, and shows by name in Results and the announcement PDF.

### 0.4.34 Clear note — deployed (checked 22 Nov 2026: healthz 0.4.34)

### 0.4.33 empty basket and Remove this sheet — deployed (Remove button seen live, 22 Nov 2026)

Check: open a sheet you saved as a trial → Remove this sheet → its tile goes back to "—". A blank sheet
with BASKET TOTAL 0 saves as GHS 0.00.

### 0.4.32 inflow list fits the page — deployed (checked 22 Nov 2026: healthz 0.4.32, green live)

Release with the usual order. Check: Fundraising → Inflow entries is full width, no sideways scroll on a
laptop or phone; each day shows Open, its next step and More ▾. In a sheet, the cheque and transfer Bank
boxes are dropdowns; Other shows a box to type in. Print a sheet and type it: the screen reads like the
paper (B Cheques, C MoMo on both) and Enter walks it top to bottom.

### 0.4.31 the day is set up first — deployed (checked 21 Nov 2026: healthz 0.4.31, green live)

0.4.30 was released 19 Nov from the phone (files uploaded to ~/aotc-staging, release.sh run) and checked
live (healthz 0.4.30, blue). Release 0.4.31 with the usual order. Check: Record fundraising day on a new
date shows only "Set up the day"; after it, the day appears in the inflows list.

### 0.4.30 Record fundraising day = harvest sheets — deployed 19 Nov 2026 (from the phone; healthz 0.4.30 on blue)

Release with the usual order (check-version, commit, push, deploy/push.sh). Check on the live site:
"+ Record fundraising day" opens the day window; sheet 01 is Gratitude & Thanksgiving; Tally & report shows
the event's target.

### 0.4.29 harvest basket sheets — deployed 18 Nov 2026 (blue live)

Released 18 Nov 09:50 (carries 0.4.28). Checked from the browser pane: /api/healthz 0.4.29 on blue,
page-fundraising-sheets.js served, the Enter harvest sheets button in the page, /api/fundraising/sheets and
/basket-sheets.pdf answer 401 (mounted, want a login). push.sh markers 'group chart' and 'merge into mine'
printed 0 — this release touched neither (fundraising files, an appended style.css block, server.js body
limit); check against an earlier deploy log whether they were 0 before. Still to do on the live site,
signed in: Fundraising → ⌨ Enter harvest sheets → choose the event and date → Print sheets opens the
PDF; type one sheet (wrong total refused, right total saves, tile turns green); Day summary opens.
Before the harvest: print the set, clip each sheet to its basket, and run one practice sheet with the
desk team.

### 0.4.9 letters by item number — built, not deployed (5 Nov 2026)

Release with `push.sh` (carries 0.4.3–0.4.8).

### 0.4.8 visitors' letters — built, not deployed (5 Nov 2026)

Release with `push.sh` (carries 0.4.3–0.4.7). "Fill in from the letter" needs ANTHROPIC_API_KEY on the
server (already used for letter drafting).

### 0.4.4 Change to visitors — built, not deployed (5 Nov 2026)

Release with `push.sh` (carries 0.4.3 too).

### 0.4.3 version in sidebar / More / footer — built, not deployed (5 Nov 2026)

0.4.2 was deployed on 5 Nov. Release 0.4.3 with `push.sh`.

### 0.4.2 Visitors to the Session — deployed 5 Nov 2026

Release with `push.sh` (carries 0.4.1 as well if that is not yet out). Check: Minutes → + Add visitors;
the Presentation item prints one paragraph per group; nothing is added to In attendance.

### 0.4.1 Minutes recorded by — built, not deployed (5 Nov 2026)

Release with `push.sh`.

### 0.4.0 update bar — built, not deployed (3 Nov 2026)

Commit `d82d0d6`. Release with `push.sh` as usual (it now checks the version first). Check: About shows
0.4.0 · 3 November 2026 and What's new; with a page open, the next release shows the bar.

### Pulse sign-ins — built, not deployed (9 Oct 2026)

Code is in place (see §6). To switch it on:

1. Run `sudo bash /opt/pulse/scripts/app-token.sh aotc-track` on the server. It writes
   `PULSE_APP` and `PULSE_APP_TOKEN` into the line env files.
2. Release with `push.sh` as usual.

Check: AOTC Track's card on Pulse → Sign-ins turns live within a minute of a sign-in.
`clientIp()` in `routes/auth.js` no longer trusts the first `X-Forwarded-For` value, which a client can
spoof. It now uses `req.ip` (with `trust proxy`), or the last value, which Apache appends. That value
feeds the login log, new-device detection and the reports sent to Pulse. Fixed 9 Oct; ships with the
next `push.sh`.

### Proofreading review screen — finished 8 Oct 2026 (night)

Written earlier on 8 Oct, tested and finished in the next session:

- **Browser check** (`scripts/proofread-ui/`, Chromium, desktop 1280px and phone 390px): 21/21 —
  grouping, progress, filter, Preview, Accept, Go to item (tab, scroll, flash), Undo on a change
  and a comment, Draft → Apply, Accept all, no sideways scroll, no page errors.
- **Fixed from looking at it:** the Go-to button rendered as a grey browser-default button
  (`.btn-link` does not exist in `style.css`). `.pr-go` in `minutes.html` is now a plain blue link.
- **`test-proofread.js`** gained undo checks (accept → undo → re-accept; reject → undo; undo after a
  hand edit → 409 with the edit kept; comment apply → undo keeps directive and draft; `para` stored).
  34/34.
- **All suites, one at a time on a fresh `$HOME/sbx`:** green except the two known `test-dates.js`
  source-scan failures (§8 #15). `test-submission-poster.js` hard-coded "days left" and went red
  once the Q3 deadline passed (5 Oct); it now accepts "days overdue" too. `data/` md5-identical
  before and after (37 files).
- **`push.sh` marker:** `review screen` — must print **1**.

**Follow-up the same night, from the Clerk using it live on the 24 Sept file:**

- **A way back from "Go to item".** A floating **← Back to proofreading** button (above the phone
  tab bar), and the phone/browser **Back** button, return to the Documents tab at the very card you
  left, flashed. (`prReturn`, `prBackPill`, `prBack`, `prReturnNow`; a `{prGo:1}` history entry.)
- **Why so many corrections had no Accept** — read from the live record (doc 3, 20 changes, 5
  comments). Four had a false "edited since export": the app stores `Rev.`/`Ms.` while the printed
  minutes say `Rev`/`Ms` (changes 18, 20; comments 4, 5). Also latent: list points print with `•`
  (stored bare or with `-`), and item **headings** were never matchable. `utils/proofread.js` now
  compares with `bare()` (no bullet marker, no title full stop), keeps the stored marker when writing
  back (`withMarker`), and matches/edits headings (`headingMatches`, `subjectFrom`, `li: 'subject'`).
- **Matching is re-done on every read** (`prOut`), not frozen at upload — so the file already
  uploaded gains its Accept buttons after deploy, without uploading again.
- **Still no Accept, correctly:** text the app writes from the meeting details — devotion (change 1),
  constitution (3), a Review-of-Minutes correction (4, "the following was added to item '5.2'…" —
  fix it in that correction on the Agenda tab), and a correspondence letter (17, from the
  Correspondence tab). Possible next step: let Accept reach the correspondence summary and the
  review corrections.
- **Changed since export → settle first, by merging** (the Clerk chose "merge his fixes into mine").
  Pending changes whose paragraph was edited after export are listed first under "⚠ Changed in the
  app since you sent it". Each shows his corrections, the Clerk's wording now, and the result of
  `PR.mergeSegs()` — every tracked change re-found in the new wording by its own words plus a little
  context either side, unique match only, never guessed; what no longer fits is listed "to make by
  hand". Buttons: **Merge into my wording** (action `merge`, status `merged`, `mergedFrom/To`,
  undoable) and **Merge all N that fit** (`accept-all` with `{merge:true}`, only clean merges).
- **Live, then refined (8 Oct, late):** on the real file the "changed" group held a comment that
  the Clerk had not changed at all — Dr Tweneboa's comment 3 sits on "inducted", a word **his own**
  tracked change (7) put in; accepting 7 made the paragraph differ from the copy he commented on.
  `prOut` now tries the paragraph as corrected (`paragraphAfter`, else the same-paragraph change's
  `after`/`mergedTo`) before calling it changed (`at.viaCorrection`), returns `current` (the
  paragraph as it reads now) for comments, and the propose route uses that. Every card in the
  "changed" group now shows **exactly what changed** (`prWordDiff`, word-level, sent → now). The
  bulk buttons say which corrections they act on: "Accept his N corrections on unchanged
  paragraphs" / "Merge his N corrections into your newer wording". Marker: `shows what changed` (1).
- **"Written from the meeting details, or not found" now has a way in and back.** `prSource(text)`
  works out where such text comes from — the closest correspondence summary (Correspondence tab, at
  that letter: `.corr-card[data-cid]`), a Review of Minutes correction (`.rev[data-rev]`), or the
  opening/devotion, constitution, presentation, prayers or closure fields — and the card offers
  "Open the … →" (`prGoTarget(pane, sels, ref)`: opens the tab, flashes the box, puts the cursor in
  the field). "← Back to proofreading" / phone Back return to the card. Going back to Documents by
  hand now ends the offer (it used to end on leaving the Minutes tab, which would have killed the
  way back from the Correspondence tab). Browser check `ui-source.js` 11/11.
- **Found while testing it: the correspondence register was broken.** `loadRegister()` on the
  minutes list page called `pageLinks()`, which did not exist, so any register with a letter in it
  threw and stayed empty. Defined it. Marker: `open where it comes` (1).
- **Tidy-up leaves no empty lines between paragraphs** (`tightParagraphs()` in `aiAssist.js`), except
  the one blank line that ends an unmarked list — that blank line is what keeps the next sentence
  prose in `bulletise()`. The printed minutes were never affected; this is the text in the box.
- Tests: `test-proofread.js` 50/50, `test-minutes-oct2026.js` 50/50; browser checks 27/27 + 7/7
  (`ui-merge.js`), desktop and phone. Markers: `back to proofread` (≥1), `bullets+headings` (1),
  `merge into mine` (≥1), `tidy no blank lines` (1).

**Deploy status (8 Oct 2026):** the 5 Oct deploy (board skips archived bodies) is **live and
checked**. Everything else in "Built 5–8 Oct 2026" in §6 is **built and tested but NOT yet
deployed** — one `push.sh` run takes it all; its markers run from `board skips archived`
through `users tabs` (plus `review screen`, which must print **1**), and `migration ran (1)`
must print exactly **1**.
**SQLite — DEPLOYED 9 Oct 2026.** Look-first on the server: 63 collections, 8,272 records, no id
problems, node 22.23.3. push.sh (single service): `SQLite records: 8272`, `JSON read in (1): 1`,
`migration ran (1): 1`. The JSON files are in `/opt/aotc-track/data/json-before-sqlite/`. Also on that
deploy, every 5–8 Oct item (correspondence export, title carried over, review screen…) is now live.
Marker quoting fixed afterwards (`chairman signs`, `corr export API` printed 000, `users search+cards`
and `users tabs` printed 0 — all were quoting inside the ssh string, not the app).
**Letter-page tray REBUILT and DEPLOYED 9 Oct 02:20 (second blue-green release, green → blue; `camera tray` 2):** `openTray/trayAdd/trayMove/trayDrop/trayUpload`
in `page-correspondence.js`, markup + styles in `correspondence.html`; IndexedDB `aotc-tray`; photos
over 900 KB shrunk to 2000 px JPEG; max 10 pages (server MAX_PAGES). CSP `img-src` now allows `blob:`
(thumbnails and the viewer's image view were blank). Browser check 19/19 at 390 and 1280 px
(`scripts/tray-ui/`). Marker `camera tray` should now print ≥1.
**Found (before the rebuild):** `camera tray` prints 0 and the local `page-correspondence.js` has no `trayAdd` — the photo
tray described in `claude/correspondence-inbox.md` (25 Sept) is NOT in this code (no snapshot since
25 Sept has it). Ask the user before rebuilding.
**SQLite: how it was switched on (before blue-green)** — (1) look first, reads only:
`rsync -avR utils/jsonImportPlan.js scripts/sqlite-import.js deploy@track.pcg-aotc.com:aotc-staging/`
(from the app folder) then `ssh -t deploy@track.pcg-aotc.com "node --version; sudo node
~/aotc-staging/scripts/sqlite-import.js /opt/aotc-track/data"` — must end "ready", node ≥ 22.13;
(2) one ordinary `push.sh`: the restart reads the JSON in (markers `SQLite records` > 0,
`JSON read in (1)` = 1, `migration ran (1)` = 1); (3) sign in and look. Rollback to the JSON code:
stop, `sqlite-export.js` into data/, move `aotc.db*` aside, restore the code tarball.
**9 Oct 02:06–02:08 UTC:** the 01:55 backup had replaced the live `aotc.db` through the data/ link
(trap 25). `recover-2026-10-09.sh --apply` copied the real database + WAL out of blue's open files:
integrity ok, 8,274 records, ~3 s down; the replaced files are in `/root/aotc-recover-20261009-020624/`.
Then the **first blue-green release** (push.sh): records copied to `/var/backups/aotc-track/`, green
healthy on 3012, switched, blue stopped; every marker correct (`SQLite records 8274`), except
`camera tray` 0 (that feature is missing from the code — see above). Confirmed 02:09: green's first
automatic backup is 9.6 MB with a real data/ (aotc.db snapshot, json/, settings, photos).
**Blue-green — PROVISIONED 9 Oct 2026 (01:54 UTC).** Ports **3011 (blue) / 3012 (green)** (3001 and
3100 are other apps; 3101/3102 are IFAIMA). Both Apache files (`track.pcg-aotc.com.conf` and
`-le-ssl.conf`) now `Include /etc/apache2/aotc-live.conf`; backups `*.pre-bluegreen`. Blue healthy
(`database:true`), live; old `aotc-track` service stopped and disabled, kept. HTTPS login page 200.
Every `push.sh` now releases to the idle line. Still to see: the first real release (→ green) and a
rollback. Leftover `~/24` from the failed first run may still be in /home/deploy (harmless; delete).
**Blue-green: how it was switched on** (in this order): (1) one ordinary `push.sh` (puts the scripts and the
`AOTC_LINE` gate on the server); (2) `ssh -t deploy@track.pcg-aotc.com "sudo bash
~/aotc-staging/deploy/bluegreen/provision.sh"` — checks only, paste the output to Claude; (3) the same
with `--apply`. After that `push.sh` is unchanged for the user. **8 Oct:** the first check stopped at "port 3001 is already in use" (as designed, nothing changed). Ports are now chosen at provisioning (`sudo env AOTC_BLUE_PORT=… AOTC_GREEN_PORT=… bash provision.sh`) and remembered in `/etc/aotc-lines/*.env`. Marker: `blue-green ready` (≥1).
**Built 8 Oct, late night, NOT deployed:** correspondence export and the title change carried into
the text (§6). `test-corr-export.js` 37/37; all suites green except the two known `test-dates.js`
scan failures; `data/` md5-identical. Markers: `corr export API` (401), `corr export button` (1),
`title carried over` (1).
**Madam Cecilia Pokua Anto** — the user confirmed "Madam" (8 Oct). After the deploy: Session
Composition → her title → untick Mrs, tick Madam → Save → accept "Change them all". Only her
roster record is live data; the local snapshot has no session_members.
Still for the user: his four 24 Sept
comments; whether the chairman of a meeting should also be able to press Confirm.

**Deployed and in use:** the submission board, board reopening, the green
`badge-done`, `correspondence.intake` in the Users UI, the row ordering, the unlock-request
model, the WhatsApp poster.

**Built but NOT yet deployed as of 3 Oct 2026 (now live)** — the derived-KPI report fix
(`utils/derivedKpi.js`; CLN-02 showed 46 on the entry form and printed 0 in the exported
report, because derived values only persisted while the quarter was unlocked and the
report reads stored entries), the WhatsApp poster and its Download image button, and the
whole reopen-request model above. `deploy/push.sh` carries markers for all of them —
`unlock API`, `unlock page`, `unlock nav`, `ask-to-reopen btn`, `five lock kinds`,
`poster API`, `download button`, `bright chips`, `server-side derive`.

**From the naming audit** (`claude/naming-and-categorisation.md`): §2.3 the two
"minutes", §2.4 entity/workspace vocabulary, §2.5 **one lifecycle vocabulary**
(the one that touches strings a secretary reads weekly), §2.7 permission-key grammar note.

**Open questions for the user:**
- Should Treasurer, Accounts Clerk and Viewer see the submission board? They do today,
  through `congregation.view` (Session papers excepted since 0.4.57: `canReadSession`).
- Does the green `badge-done` look right across all 17 pages it repaints?
- SO-2.1's January 2026 baseline — enter it once and the percentages self-report; without
  it they stay honestly blank.
- Where do Building Pledge and Building Project Support belong in the quarterly panel?
- Is 12 hours the right self-correction window for meeting attendance?
- Should the Reopen Requests queue show a pending count in the nav, as Access Requests does?

**Known-but-unbuilt:** no "Share this goal with…" action (`POST /goals` rejects duplicate
codes); the `supporting` field is dormant; year-on-year comparison will be misleading in
2027 because 2026 holds only a part-year of weekly finance.

---

## 10. How the user works

- Speaks in voice notes — transcripts arrive with run-on phrasing and homophones
  ("clan" = CLN, "ulna" = unlock). Read for intent, confirm when a word changes the build.
- Wants the real answer, not a cheerful one. Flag over-broad gates, wrong assumptions and
  your own mistakes plainly.
- **Must not disturb the live dataset.** Say this with evidence, every time.
- Checks the work on a real device and comes back with precise symptoms. Take them literally.
- Prefers building to discussing, but asks "what do you suggest?" when the shape is unclear —
  that is a real request for a recommendation, not a prompt to start coding.
