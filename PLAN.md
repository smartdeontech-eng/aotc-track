# AOTC Track — plan (what is to be done)

What is done is in `HANDOVER.md` (§6 what was built, §9 what is built but not deployed).
This file is what is to be done. Read both before starting; update both after each step.

## Done, waiting for the user: 0.4.56 Harvest schedule, quarter goals and analysis (29 Dec 2026)

- [x] 1. Schedule: the year's harvests entered in one window; the quarter worked out from the date; year picker.
- [x] 2. Realised amount: from the recorded days, or one total typed against the harvest.
- [x] 3. Quarter goals in Quarterly Entry, the quarterly report (PDF, Word, print) and the annual report.
- [x] 4. Analysis worked out inside the app, year and each quarter; can be left out of the printed report.
- [x] 5. Tests, screens at computer and phone width, sample report.
- [x] 6. Saved to this folder.
- [x] 7. Released 29 Dec 2026 together with 0.4.57. The user looks at it and releases it (0.4.55 is also waiting, so one release carries both):
      `node scripts/check-version.js`; `git add -A && git commit -m "0.4.56: harvest schedule and analysis"`; `git push`; `deploy/push.sh`.
- [ ] 8. After release: the Harvest Committee enters the real dates and targets, 2026 and 2027.

## Done, waiting for the user to release: 0.5.9 (2 Jan 2027), after 0.5.8
- [x] The Congregational Conference: before, on and after the day (HANDOVER §6).
- [ ] The user releases it, sets up the 2026 Conference (23 January 2027), and shares the workshop groups early in January.
- [ ] The user gives the Session's decision on each of the 35th's 22 recommendations.
- [ ] The user sends the 35th's workshop reports and the corrected minutes.

## Done, waiting for the user to release: 0.5.8 (2 Jan 2027)
- [x] Church Registers, and the Session Clerk's annual report in two editions (HANDOVER §6).
- [ ] The user releases it, then enters the year's baptisms, confirmations, marriages and deaths.
- [ ] The user confirms the 2024 and 2025 attendance figures.
- [ ] The report goes to the District by Monday 11 January 2027.

## Committed by the user: 0.5.7 (1 Jan 2027, `db22fdd`)
- [x] Q1 and Q2 2026 count as submitted in the Conference report's reporting deadlines (HANDOVER §6).

## Committed by the user: 0.5.6 (1 Jan 2027, `cb8c4f9`)
- [x] Junior Youth is a fellowship; its Sunday attendance feeds its quarterly and annual reports (HANDOVER §6).
- [ ] The user checks the Q4 2026 average, before the 5 January reports.

## Committed by the user: 0.5.5 (1 Jan 2027, `25b2a8a`)
- [x] A tapped notification opens after signing in; Back returns to where you were, as you left it (HANDOVER §6).
- [ ] The user releases it and tries it on the iPhone.

## Committed by the user: 0.5.4, with 0.5.3 (30 Dec 2026, `1fac005`)
- [x] Reports as its own part of the menu; the annual report handed in; both Q4 reports on Home, Reports and the poster; District report page and Excel (HANDOVER §6).
- [ ] The committees and groups submit their annual reports by 5 January.

## Next: the Session Clerk's annual report for the District (due 11 January 2027)
- [ ] The user sends one or two past reports.
- [x] Map what the app holds for 2026 that it can draw on (`aotc-track-work/annual-reports/clerk-annual-report-map.md`).
- [ ] Build it under Reports, as a document to edit.

## Done, waiting for the user to release: 0.5.3 (30 Dec 2026)
- [x] Pull down to refresh, with a question before losing typed work (HANDOVER §6). 0.5.2 (the phone's bottom menu) is pushed.
- [x] New look on every page, Face ID first on the sign-in page (HANDOVER §6).
- [ ] The user releases it.

## Released: 0.4.58 (29 Dec 2026)

- [x] The other chat's separate 0.4.57 compared with the released one, what was new brought in, tested, saved to this folder.
- [x] The user released it (said on 30 Dec 2026). The redesign (0.5.0) builds on it.

## Testing and fixing the whole app (testing thread, started 29 Dec 2026)

The user: "a similar thing we did for RondoQ": run the whole app with agents, report every issue by severity, then fix.
Saved work: project files, `aotc-track-testing/` (report, patch, bundle; no real records). Fixes become 0.4.57 on top of
0.4.56, in this folder, releasable without the redesign. The redesign is a separate thread and version (0.5.0) and merges these fixes.

- [x] T1. Working copy in the cloud with invented records; existing tests run on it (what passes today).
- [x] T2. Agents test every area: sign-in and access; goals, Quarterly Entry, reports; harvest and fundraising; attendance,
      meetings, members, visitors; Session minutes and correspondence; messages, elections, marriage, counselling, documents; all screens.
- [x] T3. Report, ranked critical / serious / medium / small, with how to repeat each.
- [x] T4. Fix critical and serious, with tests. T5. Fix medium, with tests. Small ones stay listed.
- [x] T6. Whole test run, save to this folder as 0.4.57 (replaced files in `backups/`), update HANDOVER. The user releases.
Finished 29 Dec 2026 in the "software" project at the user's choice. Report: project files, `aotc-track/whole-app-check-2026-12-29.md`.

Decided by the user, 29 Dec 2026:
- The District Excel template keeps its typed Q1 and Q2 2026 figures. (A 2027 template is still needed; since 0.4.58 the app says so for 2027.)
- Session minutes: members of the Session only. Done in 0.4.57.
- Basket money, expenses and weekly confirmations should in the end also be blocked once a quarter is submitted. NOT now:
  bring it up again when the user goes through the app with the finance team.

Still to do:
- [ ] Block finance changes after a quarter is submitted (see above), after the session with the finance team.
- [ ] Attach to The Session every presbyter who only has a Viewer account (User Accounts → "+ Add committee/group" → The Session → Presbyter).
- [ ] Existing records to look over: phones shared by two people; people moved between committees earlier who may keep the old
      special right; office terms reset to the day somebody was edited (`office_terms` where `from` = the day of `updatedAt`, later than `createdAt`).

Small, left as they are: "Turn off notifications on this device" comes back at the next page load; an access request for a
committee that no longer exists can be approved with nothing linked; the search box (Ctrl K) lists goals of every year; text
messages to a second workspace use that workspace's own contact; consent files stay on disk when a marriage case is deleted.

- Ask the user first: any fix that changes how committees work, or changes existing records.

## Ideas, not agreed yet

- Harvest dates shown on the Church Diary.
- Reminders to the committee before a harvest and when an amount has not been entered.
- An analysis in fuller prose from an outside AI (sends figures out and costs money; needs the user's yes).
