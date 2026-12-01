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

## 3. Approaches considered

- **Read MyPurdue (Banner) pages with the student's session.** Automatic, but scrapes a registration system (policy
  grey area), page structure unknown to us, breaks when Purdue changes it. Rejected.
- **Content script on the Timetabling page that captures the export link when the student visits it.** Closest to
  "open the page once", but depends on UniTime's page internals. Possible later, on top of the chosen approach.
- **The student pastes the official iCalendar link once a semester. Chosen.** Uses the feature Purdue built for this,
  no scraping, updates itself (room changes, cancellations) for the rest of the term. Works for any school's
  iCalendar schedule link too.

## 4. Behavior

- Settings gets a **Class schedule** section: three steps (Timetabling → Personal Schedule → Export iCalendar), a link
  field, "Add schedule". `webcal://` links are accepted as https. On Add, the browser asks for the link's site
  (optional host permission, from the click), then the background reads the link. A link that can't be read is not
  saved, and the reason is shown: not a link, permission refused, network, sign-in page, not a calendar, empty
  calendar. Once saved: "N classes · updated X ago", a Remove button, and the field becomes "New semester? Paste this
  semester's link".
- The background reads the saved link again during a sync at most once a day (6 hours after a failure). A failed read
  keeps the last copy and Settings shows "Last update failed: …".
- The calendar's week view shows each meeting as a class block, the same as Brightspace class meetings: matched to
  the student's course by course code ("CS 18000 Lec 001" → CS 18000), in that course's color, title without the
  code ("CS 18000 · Lec 001"), the room under the time, opening the course home. Classes of hidden courses are left
  out; a class no course matches is shown under its own name in a neutral color (not a link unless the feed gives a
  URL). Exams in the feed show as blocks too. Never in To-do, cards, counts or the month view.
- When a course has both, a Brightspace class meeting that overlaps a scheduled meeting of the same course is the same
  class: only the schedule's block is shown.

## 5. Data

- `StoreShape.classSchedule?: { url, events: IcsEvent[], readAt, error?: { at, reason } }`. Events are stored parsed
  (wall time + zone), and expanded into meetings when the dashboard is built.
- `Meeting` gains `location?`; `url` may be empty.
- New code: `src/schedule/ics.ts` (iCalendar reader: line folding, TZID with DST, weekly/daily rules with
  UNTIL/COUNT/INTERVAL, EXDATE, RECURRENCE-ID, cancelled meetings; open-ended rules stop after 200 days),
  `src/schedule/feed.ts` (read, save, daily refresh), `src/schedule/meetings.ts` (course matching, merge with
  Brightspace meetings), `src/ui/components/ClassScheduleSettings.tsx`.
- Privacy: the link is a personal link. It stays in local storage, is not part of any diagnostics export, and is only
  sent to its own site.

## 6. Left open

- The exact wording of the Timetabling steps should be checked against Purdue's live site by a student.
- Capturing the link automatically from the Personal Schedule page (section 3, second approach).
