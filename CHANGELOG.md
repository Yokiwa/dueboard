# Changelog

## 1.7.7 — 2026-12

- The dashboard and toolbar popup share the same workspace design, with compact panels and more room for long assignment names.
- MyPurdue class schedules sync when you return to the Scheduling Assistant. If Purdue needs a new sign-in, Settings offers the official shortcut immediately.
- Macmillan Achieve homework opens directly through Brightspace. DueBoard can recognize closed homework with all questions completed when you open it.
- Assignments with a date inferred from their title show an unconfirmed time when the title gives no time.

## 1.7.6 — 2026-12

- **WileyPLUS homework that showed no due date gets it back** (#116): on some WileyPLUS assignments (Physics HW15, for example) the deadline is split across the page and sits in a long block beside the late-penalty text, so DueBoard found no date. It now reads that whole line, and if a background read came back empty, the date read when you opened the assignment yourself fills it in
- The Chrome Web Store listing has new screenshots and a description that covers 1.7
- No new permissions

## 1.7.5 — 2026-12

- **The class schedule presses Timetabling's Log In for you** (#114): signed out, Purdue's Timetabling only shows "Log In" and waits; it never starts the Purdue sign-in by itself, so opening it in the background could not sign you in. DueBoard's background sign-in now presses that Log In (only there, only that, once per page). If your Purdue sign-in is still valid, you are signed in to Timetabling without a password; if Purdue needs your password or Duo, nothing is typed and Settings asks after 2 days. The privacy policy says so
- No new permissions

## 1.7.4 — 2026-12

- **Signing back in to MyPurdue for the class schedule works in the background** (#112): DueBoard's hidden reader didn't run on Purdue's Timetabling, so the background sign-in closed the page after 20 seconds, possibly before Purdue had signed you in, and the visit log couldn't say where it stopped. The reader now runs there too (no new permission), never clicks anything, and keeps the page open about a minute. The visit log shows where it went and what the page showed. The schedule is read after the rest of the sync, so this never delays Refresh. The privacy policy mentions these log entries
- No new permissions

## 1.7.3 — 2026-12

- **The class schedule signs back in to MyPurdue on its own** (#110): when MyPurdue signed you out and the background sign-in didn't work at once, DueBoard waited 6 hours and Settings asked you to open the Scheduling Assistant. Now it tries again every 30 minutes, and right after you sign in to Brightspace or click Refresh, since that is when your Purdue sign-in works. Settings just says it is signing you back in; it offers the Scheduling Assistant only if that hasn't worked for 2 days. Each background sign-in attempt is in the visit log (Settings → Diagnostics). The privacy policy describes the retries
- No new permissions

## 1.7.2 — 2026-12

- **One course's work at a time in the week view** (#104): in a week with classes, the Due row above the class grid starts folded, with one small dot per item in its course's color. A bar above the grid lists the week's courses with how much is still to do; click a course there, or any of its classes in the grid, to open just that course's work. Its classes are outlined, the others fade, and "Open MA 26100" (for example) goes to its Brightspace page. Click the course again to close it. Weeks without classes and the month view are unchanged
- **Mark work done from the toolbar popup** (#105): each item in the popup's list has a checkbox, with the usual Undo
- **The popup says what a sync is doing** (#106): while Brightspace is read it says "Fetching your courses and assignments from Brightspace…" instead of "Reading 0 of 0 platform pages…"
- README and website updated for 1.7 (#107)
- No new permissions

## 1.7.1 — 2026-12

- **Your MyPurdue class schedule keeps syncing** (#101): the Timetabling session ends long before your Purdue sign-in does, and DueBoard then said "Couldn't reach MyPurdue" and stopped reading the schedule. Now it signs you back in to Timetabling in the background, the same way it does for Brightspace, and reads the schedule again. If Purdue needs you to sign in yourself, Settings says so and offers "Open Scheduling Assistant". The privacy policy now describes the class schedule read
- **Feedback fixes** (#100): "You seem to be offline" shows only when you really are; "Back to settings" when the form was opened from Settings; a message if copying the report fails; the read report is ready sooner when Brightspace is slow; and a course without a course code is sent as "Gradescope course 1" instead of its full name

## 1.7.0 — 2026-12

Includes everything from 1.6.2.

- **New dashboard** (#82): a bento grid. The next deadline is a large tile with the countdown as the biggest text on the page, beside "due in 48 h" and "due this week" tiles and a "Next 7 days" strip. Course cards are tiles in the course's color, and busier courses get a taller tile. The dark theme was re-tuned
- **"Due in 48 h" and "due this week" open a list** (#95): click either tile to see the homework behind the number, grouped by day, with a switch between the next 48 hours and the next 7 days
- **Your class schedule from MyPurdue in the calendar** (#57, #64, #65, #77): DueBoard reads your own lecture, recitation and lab times, rooms and instructors from MyPurdue in the background and shows them in the week view, even for courses that post nothing in the Brightspace calendar. It keeps the last good schedule if a refresh is cut off, and Settings offers to sign in to MyPurdue when needed. It can be turned off in Settings
- **Send feedback** (#98): a feedback button in the dashboard header, the popup and Settings opens a short form. Tell us what went wrong (missing homework, a wrong date, wrong done/not done, something broken, or an idea), add an email if you want a reply, and optionally attach a read report: which courses and homework sites DueBoard read, what it couldn't, and homework tools it doesn't know yet. No grades, no page text, no name; you see everything before it is sent, and nothing is sent until you click Send. The privacy policy has a new Feedback section
- **Sync when Chrome opens** (#94): if the last sync is more than 30 minutes old, DueBoard syncs right away. A sync that could not reach a site (say, before Wi-Fi is back after the laptop wakes) is tried again after 1, 5 and 15 minutes
- **Only Brightspace asks you to sign in** (#45, #52, #93): DueBoard reads every homework platform through Brightspace, so the dashboard no longer tells you about Gradescope or Pearson sessions. Brightspace signs back in silently when your school sign-in can still be reused; otherwise there is one "Reconnect Brightspace" button. The header's sync time is when Brightspace last synced
- **Homework is ticked off only at 100%** (#80, #84): work is checked automatically only when its score is exactly 100% (or full points), on every platform. Any other score stays visible on the item, and you tick it yourself. Quizzes and exams work as before
- **More reliable homework reading**: Pearson and WileyPLUS homework opens directly (#48, #50, #72); all your MyLab scores are read in one Refresh (#81); a threshold, progress bar or late penalty is no longer read as a score (#63); hidden page sections are ignored (#67); deadlines with a time zone are read correctly and are not confused with availability dates (#66)
- **Gradescope**: one course that refuses you (a closed or dropped course) no longer signs out all of Gradescope (#54, #75), and Gradescope signs back in through a homework link when there is no Gradescope link in Brightspace (#53)
- **Calendar fixes**: all-day Brightspace events land on their day instead of under "No due date" (#51); a calendar entry like "HW 14 due Sat" merges with the HW14 assignment instead of showing twice (#46); homework from the calendar stays on the dashboard when a calendar read fails (#92); recitation meetings and announcements no longer show up as homework (#73)
- Settings → Diagnostics shows Brightspace gradebook read failures (#56)
- **New site access**: `timetable.mypurdue.purdue.edu`, to read your class schedule. Chrome asks you to approve it when DueBoard updates

## 1.6.2 — 2026-11

Includes everything from 1.6.1 (it was never published on the stores).

- **The Open button in the next-deadline card works everywhere on it** (#41): the card's decorative ring was drawn over Open and Done and took most clicks on Open; in the light themes it also showed as a white band across the button. The ring is now behind the buttons and ignores clicks
- New store screenshots and description for the 1.6 look (#42)
- No new permissions

## 1.6.1 — 2026-11

- **Signing in to Brightspace brings you back to DueBoard again** (#37): the banner's "Sign in" now takes the tab to Brightspace and, once you are signed in, back to the dashboard, which reads your courses at once. Before, it only did this on the first-run screen, which was skipped when Gradescope had synced first, so the banner's button opened a sign-in tab that never came back
- **Banners readable in every theme** (#36): with Dusk Lullaby or Nightowl on a computer in light mode (or Morning Dew or Noon Cafe in dark mode), the "needs you to sign in again" and site-access banners had text the same color as their background. They now follow the theme
- **The sync status names what failed** (#38): "Synced · just now" no longer hides a platform that could not be read; it adds "· Brightspace signed out" or "· Gradescope failed", with an orange dot
- **The Brightspace banner says why it matters** (#39): "Homework platforms and syllabi update after you sign in", since DueBoard reads them only after Brightspace
- No new permissions

## 1.6.0 — 2026-11

Includes everything from the 1.5.0 trial (it was never published on the stores).

- **Class meetings in the calendar, not among your work** (#29): lectures, recitations and other class meetings your courses post in the Brightspace calendar ("Lec21", "LEC 22", "Lecture", "Office hours"…) no longer show up on course cards, in To-do or in the counts. They appear only in the calendar
- **Week view laid out by time**: each day's work sits in a "Due" row on top; below it, a time grid shows your classes at their real times, in the course's color, side by side when they overlap, with a line at the current time. Weeks without classes show only the Due row. The month view is unchanged
- **New look**: the dashboard, popup and settings were redesigned, with four study themes (Morning Dew, Noon Cafe, Dusk Lullaby, Nightowl) that follow the time of day or the one you pick, and a calendar laid out like a notebook
- **A tidier To-do**: fewer groups (Tomorrow is part of This week), a count on each group, overdue work says how late it is, and work DueBoard could not check sits in its own "Not sure if handed in" section
- **Background reading never opens a window or tab**: homework pages are read only in hidden frames inside the extension; Pearson signs back in there too, through its sign-in gateway, and WileyPLUS dates are read through its two-step launcher. Pages that cannot be read that way keep their last known dates. The "use a small window" setting is gone
- **Readings posted as plain calendar events** (titled after the text, the reading in the description) are listed as work
- The logo uses the extension icon's blue in every theme; the "due in 48 h" chip's flame stands out
- **New site access**: `socket.pearsoned.com` (Pearson's sign-in gateway), so Pearson can sign back in without a window. Chrome asks you to approve it when DueBoard updates from 1.4.9

## 1.5.0 — 2026-11 (trial build)

- **Done or not, for the whole term**: Overdue now lists every past-due assignment, quiz and homework of the term (from the course's start, at most 150 days back), not only the last 7 days. Exams and calendar events still leave the page 7 days after their date
- **Work you handed in is ticked off automatically, with its score**: from Brightspace (your submission in an assignment folder, your gradebook grade, which is also how quizzes count), Gradescope (a score, "Submitted" or "No Submission"), Pearson MyLab (its "see score" answer) and other homework platforms (the page's own score or "Submitted" status, read in the background like due dates). A score of 0 alone does not count, since platforms show 0 for missing work
- **"Not sure"**: past-due work that nothing has said anything about stays in Overdue with a "Not sure" tag; tick it if you did it. DueBoard keeps checking (each page at most once a day, after three checks with no answer only on Refresh), and the tag goes away by itself once a source answers
- **You decide**: untick work DueBoard ticked and it stays unticked, whatever a later sync reads
- To-do's Overdue group shows the 3 most recently due items and "Show all N overdue"
- Finished work due in the last 14 days is read again once a day, so regrades show up
- The visit log in Diagnostics shows what each page said about whether the work was handed in
- No new permissions

## 1.4.9 — 2026-11 (trial build)

- **Pearson signs back in by itself (for real this time)**: the visit log showed DueBoard pressing Assignments on Pearson's course page and then closing the window on MyLab's launch address, one step before MyLab had signed the student in. A sign-in now ends only on a MyLab page itself, and the minimized window gives Pearson's slow course page up to a minute

## 1.4.8 — 2026-11 (trial build)

- **Pearson signs back in more reliably**: in the minimized window, a Pearson sign-in page that moves on to the next one while DueBoard is setting up no longer ends the attempt with an error; in the background, Pearson's page gets up to 35 seconds to show its Assignments link (the whole sign-in up to about a minute)
- **Refresh tries signing back in to Pearson or Gradescope at once**; automatic syncs still try at most every 6 hours
- When a sign-in does not get through, the visit log says what the page showed (or which error the window hit), so the cause can be found
- A course syllabus read from a Brightspace link (for example "Syllabus Quiz") is no longer read again on every sync: DueBoard kept the read but not the link's last-changed time, so the link always looked changed
- A syllabus page the minimized window read no longer sends its platform to the window for 7 days (only homework pages do)

## 1.4.7 — 2026-11 (trial build)

- **Faster syncs**:
  - A platform whose pages the background could not read but the minimized window could (WileyPLUS) now goes straight to the window for 7 days, instead of costing a background attempt of about 20 seconds per homework every time. Within one sync, after two such pages in a row the rest of that platform goes straight to the window too, so the first sync after installing is fast as well
  - Brightspace links that land on Gradescope (or Pearson) and show no due date are not opened again: DueBoard reads those platforms' dates directly
  - A page read in the background that shows no due date ends as soon as it has been read, instead of waiting out about 20 seconds

## 1.4.6 — 2026-11 (trial build)

- **No page read in the background can open a tab or window any more**: the hidden frames are now sandboxed without permission to open new windows, so the browser itself refuses, whatever way a page tries (1.4.4 and 1.4.5 caught specific ways only; Brightspace's launch page for an "open in a new window" tool still got through). Pages DueBoard can move into the frame are still read in the background; the others are read by the minimized window

## 1.4.5 — 2026-11 (trial build)

- **No more stray tabs, second part**: a launch page whose script clicks a link it never adds to the page (or one inside a web component, or sends it a click event) still opened a real tab in 1.4.4. The click itself is now caught, so the page opens inside the hidden frame

## 1.4.4 — 2026-11 (trial build)

- **No more stray tabs during a sync**: a tool your instructor set to "open in a new window" (for example Achieve / Macmillan) made Brightspace's launch page open a real tab in front of you while DueBoard read it in the background. Forms and links meant for a new window now open inside DueBoard's hidden frame, where the page is read without a window

## 1.4.3 — 2026-11 (trial build)

- **The dashboard always says what a sync is doing**, from start to end: "Fetching your courses and assignments from Brightspace…", then "Reading your course syllabi…", then "Reading 3 of 20 platform pages…". 1.4.2 showed "Synced" while syllabi were read, so a sync that had started on its own (after installing or updating) looked finished
- "Session expired" lines stay hidden for the whole run, until DueBoard has tried to sign back in

## 1.4.2 — 2026-11 (trial build)

- **Pearson signs back in by itself**: Purdue's Pearson link first shows "Access Pearson for D2L Brightspace", and MyLab only signs you in once its **Assignments** link is opened. DueBoard now presses that link (the only one it presses there) and waits for MyLab, in the background and, if needed, in the minimized window
- An "open in a new tab" link pressed in the minimized window opens in that window, also on pages that open an empty window first
- On update, DueBoard again forgets which platforms it could not read in the background and how often Pearson's sign-in failed

## 1.4.1 — 2026-11 (trial build)

- **Background reading works on Purdue's real launch pages**: Brightspace shows a platform inside its own launch page, and 1.4.0 only looked at the outer page, so every page fell back to the window. The hidden frame now reads the platform page inside it
- **Pearson signs back in by itself**: signing in to Pearson through Brightspace passes through several Pearson pages; DueBoard now waits until MyLab itself has loaded (1.4.0 stopped at the first Pearson page, so the session never came back)
- **Fewer windows**: a platform page read in the background that shows no due date is final; the window tries again only when the page was blank, asked to sign in, or needed an "Open assignment" click
- "Open Assignment" buttons that open a new window now open the assignment inside the hidden frame, also on pages that open an empty window first
- The dashboard says "Fetching your courses and assignments from Brightspace…" while the sync reads Brightspace, also for a sync it didn't start
- "Session expired" lines wait until the sync has ended, so they only appear when DueBoard could not sign back in by itself
- On update, DueBoard forgets which platforms 1.4.0 could not read in the background and tries them again

## 1.4.0 — 2026-11 (trial build)

- **Homework pages are read in the background**: DueBoard opens your Brightspace homework links in hidden frames inside the extension, three at a time, reads each due date and shows it as soon as it arrives. Normally no window or tab opens
- **A small minimized window only as a fallback**: pages that can't be read in a hidden frame are read in the minimized window in the same run, which then closes. Settings has a new checkbox to turn the window off
- **Automatic by default**: "Automatically, in the background" is the new default for reading platforms (existing "Only when I click Refresh" choices move to it once; "Never" stays)
- **No more "Allow" prompts for known platforms**: access to every platform site DueBoard knows is part of the install, so the banner now appears only for a site DueBoard doesn't know. The platform list covers more sites (Achieve, Connect, WebAssign, Top Hat, Perusall, Sapling and others)
- **"Log in to Brightspace" on the first-run page**: one button signs you in (or starts the sync if you already are) and brings you back to the dashboard, where the first sync starts
- **Faster**: a page that lists several homeworks with their dates (a course page with "HW11 … Due Nov 11") dates all of them from one visit
- Settings → Diagnostics shows a Mode column (Background or Window) in the visit log
- A homework on a site DueBoard doesn't know yet is opened once in a small minimized window to find out which site it is; DueBoard then asks you to allow that site (as in 1.2.4)
- While a page is read in a hidden frame, DueBoard removes the "do not embed" headers from that one hidden request; your own tabs are never affected
- On update, Chrome asks once to accept the new list of homework sites (DueBoard stays off until you accept); Firefox may ask in a similar way
- This trial build does not include the scores feature, which is still on its own branch. Firefox support for background reading is untested

## 1.2.4 — 2026-11

- **Course cards keep their place**: courses are sorted by code instead of by their next deadline, so ticking off work no longer reshuffles the page
- **Cards show the next 7 days**: unfinished work due in the next 7 days, soonest first; finished work moves to the bottom of the card. "Show next week" adds the following week's work
- **Overdue work is off the cards**: a small "N overdue" line opens the course, whose detail now groups work as Overdue, Upcoming, No due date and Completed
- Old homework no longer comes back as overdue: dates read from a title or a platform page more than 7 days ago are dropped like any other old item
- **Settings → Finished work on the Courses page**: keep finished work at the bottom of each card, or list it in a separate "Done this week" section

## 1.2.3 — 2026-11

- **Fewer visit windows on Refresh**: a due date read from a platform page is read again every 3 days while the due date is more than 3 days away, and daily in its last 3 days (it was daily for all). Most Refreshes now open no window. How pages are read is unchanged

## 1.2.2 — 2026-11

- **Firefox no longer gets stuck at "Reading 1 of N platform pages…"**: Firefox can keep DueBoard waiting forever while one of a page's frames is still loading. DueBoard now reads the frames that are ready and moves on, so the run finishes, the visit window closes and Gradescope is read again
- The visit log (Settings → Diagnostics) gets each page as soon as it's read, so it shows how far a run got

## 1.2.1 — 2026-11

- **Gradescope dates after a visit signs you in**: opening a homework link that ends up on Gradescope (DataMine's projects, for example) signs you in there; DueBoard now reads Gradescope again in the same run, so those assignments get their dates right away
- A Pearson or Gradescope sign-in visit that ends on a page DueBoard can't see is still followed by a re-read, which tells whether the sign-in worked
- The visit log shows the date read and the text it came from

## 1.2.0 — 2026-11

- **Homework links open as full pages**, like "Open in new window". Platforms don't show inside Brightspace's own frame (WileyPLUS shows a launcher there; Gradescope doesn't load at all), so DueBoard now opens each homework's Brightspace launch link as a page and waits through the platform's steps
- **Launchers that wait for a click**: on platform pages DueBoard may press one "open the assignment" button (Open, Launch, View assignment), never anything that starts, continues or submits work; an assignment meant for a new tab opens in DueBoard's hidden tab
- **Gradescope signs back in through Brightspace**: when Gradescope (or Pearson) is signed out and any of your courses has its entry, DueBoard opens that entry once and reads Gradescope again, so every course's Gradescope assignments get their dates
- The visit log (Settings → Diagnostics) also shows the button pressed and, for pages without a date, a short text sample and their buttons

## 1.1.3 — 2026-11

- **Homework is opened even when its Brightspace link doesn't reveal the platform.** Purdue's launch links don't say which site they go to ahead of time, so 1.1.2 skipped every homework. DueBoard now opens each homework's own Brightspace page (as you would) and reads the frames of the platforms you allowed. Bare launch links whose site is unknown are still never opened
- The visit log says why a link's site couldn't be told
- **Settings button** on the dashboard and in the toolbar popup
- After updating, homeworks the previous version couldn't read are tried again on the next Refresh

## 1.1.2 — 2026-11

- **Platform pages are opened only when you click Refresh** (by default), so no window appears on its own; Settings can make it automatic again
- **Due dates written in homework titles** ("HW11 (10.3, 12.1)_due_Nov 11", "Set #05, Due Oct 02") are used when Brightspace has no date, marked "Date from title"; those homeworks are never opened in the visit window
- Documents named like "Assignments and due dates" are read like a syllabus
- **Visit log** in Diagnostics (Settings → Diagnostics): what each platform visit saw, step by step, to download and send when a date isn't read. It stays on your computer

## 1.1.1 — 2026-11

- **Homework embedded in a Brightspace page is read.** Some courses (for example WileyPLUS in PHYS 172) give several homeworks the same platform link, which only reaches the course page; DueBoard now opens each homework's own Brightspace content page, the way you do, and reads the assignment embedded in it
- After updating, homeworks the previous version found no date on are read again right away

## 1.1.0 — 2026-11

- **Due dates from any homework platform.** For homework that Brightspace launches on another platform (WileyPLUS, ALEKS, InQuizitive, WebAssign, Connect, Achieve and others, including ones DueBoard doesn't know), DueBoard opens the Brightspace link in a minimized window, reads the page's "Due …" line and closes it. It never clicks or submits anything. New homework is read once, and dates are rechecked daily. Settings: "Automatically", "Only when I click Refresh" or "Never"
- **Platform access asked per platform.** A bar names the platforms found in your courses and asks to allow reading their due dates; access can be removed in Settings
- **Pearson stays signed in.** When the Pearson session expires, DueBoard reopens it through Brightspace and reads it again, instead of asking you to
- **Syllabus suggestions.** Dated work found in your syllabus (Simple Syllabus, or a PDF or web page in Content) appears under "From syllabus" in the to-do list and course details, with Add and Hide
- **Firefox version** (Firefox 140 or newer), built from the same code; coming to Firefox Add-ons
- Every date read on a platform page says where it came from ("Read from ALEKS")
- Two syncs that overlap (for example a page load and a Refresh click) now share one run

## 1.0.2 — 2026-11

- Homework launched from Brightspace content is now found for any platform, not only known ones: numbered work (HW 3, Project #2, Lab 5, Quiz 4, Problem Set 1…), "Chapter 7 Quiz"-style titles, and every launch inside a Homework or Assignments module. Platform home pages, practice copies, solutions and registration links are left out
- Clearer extension description in Chrome's extensions list
- New illustrated install guide: https://yokiwa.github.io/dueboard/install.html

## 1.0.1 — 2026-11

- Sign-in prompts for Gradescope and Pearson now open the platform through your course in Brightspace (the way Purdue courses reach them), falling back to the platform's own sign-in page only when no course links it
- A course's Gradescope shortcut uses the Gradescope link in its Brightspace content when there is one

## 1.0.0 — 2026-11

First public release.

- Dashboard page opened from the toolbar: course cards, calendar (week / month) and to-do views, plus a "Next deadline" banner with a live countdown, *Open* and *Done* buttons
- Sign in to Brightspace only; DueBoard discovers each course's homework platforms from its content
- Reads Brightspace assignments, quizzes, calendar events, dated content items and homework launches
- Reads Gradescope assignments, due dates and submission status
- Reads Pearson MyLab assignments and due dates for courses that link to Pearson
- Notes WileyPLUS due dates when an assignment page is opened
- Shortcut buttons for Gradescope, Pearson, WileyPLUS, Achieve, WebAssign, McGraw-Hill Connect, Cengage, zyBooks, Piazza and Ed
- Tick items done (stays ticked in place), add assignments and links by hand
- Lecture and recitation sections of one course share a card; non-course Brightspace entries are hidden by default
- Settings: show / hide courses, course colors, merge Gradescope courses
- Toolbar popup with the next deadline and upcoming work; developer tools to export a page for adding new platforms
- All data stays in the browser
