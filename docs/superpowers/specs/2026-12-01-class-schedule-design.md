# Class schedule in the calendar, from Purdue's Timetabling iCalendar link — design

Date: 2026-12-01 · Status: built from the conversation with the maintainer (the maintainer asked for it to be built)

## 1. Why

Many Purdue instructors do not post class meetings in the Brightspace calendar, so the week view's class grid
(2026-11-13 design) is often empty. Every student's real schedule lives in MyPurdue. The maintainer asked for DueBoard
to read it, once a semester, without the student typing anything in.

This reverses a non-goal of the 2026-11-13 design ("Importing Purdue's class schedule").

## 2. Where the schedule comes from (findings)

- MyPurdue and Brightspace share Purdue's web single sign-on (Purdue Login, Microsoft MFA since 2026), which is why
  a student signed in to Brightspace is rarely asked to sign in to MyPurdue.
- MyPurdue's schedule pages are Banner self-service pages. Reading them means sending automated requests to a
  registration system and parsing pages we can't see without a student session. Purdue's Acceptable Use policy
  (VII.A.4) prohibits accessing data "in a manner designed to circumvent access limitations … (e.g., replicating a
  database by automated queries) without permission". A student reading their own schedule is arguably not that,
  but it is a grey area, and the pages can change without notice.
- Purdue's Timetabling application (UniTime, reached from MyPurdue) has an official feature for exactly this:
  **Personal Schedule → Export → Export iCalendar** gives a link that calendar apps subscribe to. Purdue documents it
  for students (Google Calendar, Outlook). In UniTime's source (`CalendarServlet`), the link is `…/calendar?q=<AES-
  encrypted query>`: it works without a session and always returns the current schedule (classes with rooms, and
  midterm/final exams once published), with weekly rules, days off as EXDATE, and moved meetings as RECURRENCE-ID.

- Students actually see their sections in the **Scheduling Assistant** (MyPurdue → Register for Classes →
  Scheduling Assistant, `https://timetable.mypurdue.purdue.edu/Timetabling/sectioning`), the same UniTime
  application. Once a term's schedule shows, the page carries an "Export in iCalendar format" link
  (`StudentSectioningWidget`: `…/Timetabling/calendar?sid=<term>&cid=<courseId>-<classId>,…[&ft=<free time>]`): the
  student's own lecture and recitation sections, readable without a session, with the room and the instructors
  (ORGANIZER / ATTENDEE). Its Export button downloads the file, so copying the link by hand is awkward.

## 3. Approaches considered

- **Read MyPurdue (Banner) pages with the student's session.** Automatic, but scrapes a registration system (policy
  grey area), page structure unknown to us, breaks when Purdue changes it. Rejected.
- **The student pastes the official iCalendar link once a semester.** Uses the feature Purdue built for this, no
  scraping, updates itself. But students don't know where the link is, and the Scheduling Assistant's Export button
  downloads a file instead of showing a link. Kept as a fallback ("Or paste a calendar link"), which also works for
  any school's iCalendar link.
- **DueBoard opens the Scheduling Assistant and takes the export link from it. Chosen (maintainer: "open the page
  once a semester").** From a Settings click, DueBoard asks for `timetable.mypurdue.purdue.edu`, opens the
  Scheduling Assistant in a new tab and, only in that tab, waits for the export link to appear. It reads nothing else
  on the page; the link itself is then read like a pasted one.

## 4. Behavior

- Settings gets a **Class schedule** section with **Get my schedule from MyPurdue**. The click asks for
  `https://timetable.mypurdue.purdue.edu/*` (optional host permission), then the background opens the Scheduling
  Assistant in a new tab and remembers it (session storage, 30 minutes, forgotten when the tab closes). Each time
  that tab finishes loading a Timetabling page (also after a Purdue sign-in), DueBoard injects a small watcher. When
  the export link appears or changes (the student picks a term), the watcher sends it; the background accepts it only
  from that tab, only on that site and only as a `/calendar` link naming classes, reads it, saves it, and answers
  with a note shown on the page: "DueBoard saved your class schedule: 5 classes, Aug 24 – Dec 11. You can close this
  tab." (or why it failed). Picking another term replaces it; the note and Settings show the dates.
- "Or paste a calendar link" (collapsed): `webcal://` is accepted as https; the browser asks for the link's site, then
  the background reads the link. A link that can't be read is not saved, and the reason is shown.
- Once saved: "N classes · Aug 24 – Dec 11 · updated X ago" and a Remove button.
- The background reads the saved link again during a sync at most once a day (6 hours after a failure). A failed read
  keeps the last copy and Settings shows "Last update failed: …".
- The calendar's week view shows each meeting as a class block, the same as Brightspace class meetings: matched to
  the student's course by course code ("CS 18000 Lec 001" → CS 18000), in that course's color, title without the
  code ("CS 18000 · Lec 001"), the room under the time, the instructors in the tooltip, opening the course home.
  Free time the student blocked in the Scheduling Assistant (no name) is not shown. Classes of hidden courses are left
  out; a class no course matches is shown under its own name in a neutral color (not a link unless the feed gives a
  URL). Exams in the feed show as blocks too. Never in To-do, cards, counts or the month view.
- When a course has both, a Brightspace class meeting that overlaps a scheduled meeting of the same course is the same
  class: only the schedule's block is shown.

## 5. Data

- `StoreShape.classSchedule?: { url, events: IcsEvent[], readAt, error?: { at, reason } }`. Events are stored parsed
  (wall time + zone), and expanded into meetings when the dashboard is built.
- `Meeting` gains `location?`; `url` may be empty.
- `Meeting` gains `instructors?`; `IcsEvent` keeps instructor names from ORGANIZER / ATTENDEE.
- New code: `src/schedule/capture.ts` (Scheduling Assistant: link check, the injected watcher, tab handling),
  `src/ui/scheduleText.ts` (error and page-note text), `src/schedule/ics.ts` (iCalendar reader: line folding, TZID with DST, weekly/daily rules with
  UNTIL/COUNT/INTERVAL, EXDATE, RECURRENCE-ID, cancelled meetings; open-ended rules stop after 200 days),
  `src/schedule/feed.ts` (read, save, daily refresh), `src/schedule/meetings.ts` (course matching, merge with
  Brightspace meetings), `src/ui/components/ClassScheduleSettings.tsx`.
- Privacy: the link is a personal link. It stays in local storage, is not part of any diagnostics export, and is only
  sent to its own site.

## 6. Left open

- Checked only against a simulated Scheduling Assistant: a student should try it on the live site.
- Later (maintainer's idea, separate feature): with the student's own sections and instructors known, show only
  their own instructor's materials in courses where several instructors share one Brightspace course.
