# Class schedule in the calendar, read from MyPurdue in the background — design

Date: 2026-12-01 · Status: built with the maintainer, checked against the live Timetabling site by the maintainer

## 1. Why

Many Purdue instructors do not post class meetings in the Brightspace calendar, so the week view's class grid
(2026-11-13 design) is often empty. Every student's real schedule (their own lecture, recitation and lab sections,
rooms, instructors) is in MyPurdue. The maintainer wants DueBoard to read it **in the background, with no steps**:
"it's just a class schedule".

This reverses a non-goal of the 2026-11-13 design ("Importing Purdue's class schedule").

## 2. Findings

- MyPurdue's Scheduling Assistant is Purdue's Timetabling (UniTime) at `timetable.mypurdue.purdue.edu`. MyPurdue and
  Brightspace share Purdue's web sign-in, so a student signed in to Brightspace is usually signed in there too.
- Purdue turned off the Scheduling Assistant's iCalendar export button (checked on the live page: no Export, no
  calendar link). A first version that took the link from that page read nothing.
- UniTime's events export (`EventsExporter`) gives the signed-in student's personal schedule as iCalendar:
  `…/Timetabling/export?output=events.ics&type=person`. Checked on the live site by the maintainer, signed in:
  without a term it answers an empty calendar (the account's current term); with `term=Fall2026PWL` or
  `e:flag=All Sessions` it answers the student's 22 meetings. Entries look like `SUMMARY:PHYS 17200HDPT 26979-H01`;
  UniTime puts the kind of class ("Lecture", "Recitation") first in DESCRIPTION, then instructors when enabled.
- Purdue's Acceptable Use policy (VII.A.4) forbids automated queries designed to get around access limits. This is
  one request a day, for the student's own data, to the export Purdue's own application offers its users; DueBoard
  does not scrape MyPurdue's registration pages.

## 3. Approaches considered

- Read MyPurdue's Banner registration pages: scraping, unknown pages, policy grey area. Rejected.
- Student pastes an iCalendar link once a semester (first version): works, but the link is hard to find. Removed.
- Open the Scheduling Assistant from Settings and take its export link (second version): Purdue hides the export.
  Removed.
- **Background request to the personal schedule export with the student's own sign-in. Chosen.** No steps; next
  term's classes appear on their own once registered (`All Sessions`).

Site access (maintainer's choice, **A**): `https://timetable.mypurdue.purdue.edu/*` is a required host permission.
New installs get it at install; current users are asked to accept the new permission when this version reaches them.
(B, one "Allow" click later, was not chosen.)

## 4. Behavior

- On by default (Settings → Class schedule → "Show my class schedule from MyPurdue in the calendar").
- When: during a sync, at most once a day (6 hours after a failed read); whenever a tab finishes loading a Timetabling
  page (the student is signed in then) if the last read is an hour old or failed; and on "Update now" in Settings.
- A failed read keeps the classes already read and records why: signed out (the request ended on a sign-in page),
  network, not a calendar, no site access. Settings shows "N classes · Aug 24 – Dec 11 · updated X ago", the last
  failure, and for "signed out" an "Open Scheduling Assistant" button (signing in there triggers a read).
- Turning it off forgets the schedule and stops reading; turning it on reads at once.
- The calendar week view shows each meeting as a class block, matched to the student's course by course code (letters
  after the number, as in "17200HDPT", are ignored), in the course's color, named by its kind ("PHYS 17200 ·
  Recitation"), room under the time, instructors in the tooltip, opening the course home. Classes of hidden courses
  are left out; a class no course matches shows as "TDM 10100 Lecture" in a neutral color. Free time (no name) is
  left out. Never in To-do, cards, counts or the month view.
- A Brightspace class meeting that overlaps a scheduled meeting of the same course is the same class: shown once.

## 5. Data

- `Settings.schedule: boolean` (default true).
- `StoreShape.classSchedule?: { url, events: IcsEvent[], readAt ('' before the first read), error?: { at, reason } }`.
  Events are stored parsed (wall time + zone) and expanded when the dashboard is built.
- `Meeting` gains `location?` and `instructors?`; `url` may be empty.
- Code: `src/schedule/ics.ts` (iCalendar reader: folding, TZID with DST, weekly/daily rules, EXDATE, RECURRENCE-ID,
  cancelled meetings, DESCRIPTION, ORGANIZER/ATTENDEE), `src/schedule/feed.ts` (the request and when to make it),
  `src/schedule/meetings.ts` (course matching, names, merge with Brightspace meetings),
  `src/ui/components/ClassScheduleSettings.tsx`, `src/ui/scheduleText.ts`.
- Manifest: `hostPermissions()` = platform origins + Timetabling. No content script runs on Timetabling. Store
  listings explain the new host.

## 6. Left open

- How long the Timetabling sign-in lasts in the background. If it often reads as signed out, a later change can sign
  in through a hidden frame the way DueBoard already restores Gradescope and Pearson.
- Later (maintainer's idea, separate feature): with the student's own sections and instructors known, show only their
  own instructor's materials in courses where several instructors share one Brightspace course.
