# Chrome Web Store listing

Copy each section into the matching field when uploading.

## Name
DueBoard

## Summary (max 132 characters)
Every deadline from Brightspace and the homework platforms your courses use, on one page.

## Category
Productivity › Education

## Language
English

## Description
Stop clicking through every course in Brightspace and signing in to platform after platform. Sign in to Brightspace once — DueBoard reads your courses, finds the homework platforms they use, and puts every deadline on one page, one click from your toolbar.

• One sign-in: Brightspace is the only account you connect. When it signs you out, DueBoard signs back in quietly if it can, or shows one "Reconnect Brightspace" button
• Next deadline: the nearest deadline in a large tile with a live countdown, Open and Done buttons
• At a glance: "due in 48 h" and "due this week" tiles (click either to see the work behind the number, grouped by day) and a "Next 7 days" strip that shows which days pile up
• Course cards: upcoming work per course in the course's color, plus one-click shortcuts to the homework platforms each course uses
• Your class schedule in the calendar: DueBoard reads your own lecture, recitation and lab times and rooms from MyPurdue in the background and shows them in the week view (you can turn this off in Settings)
• One course at a time: in the week view, click a course to see just its work with its classes outlined, and open its Brightspace page from there. The month view shows the whole month at once
• To-do list: work you handed in is ticked off automatically, with its score, when Brightspace or the platform shows it; Overdue lists every past-due item of the term, and anything DueBoard can't tell is marked "Not sure" for you to tick
• Due dates, scores and submission status from Brightspace (including your gradebook), Gradescope and Pearson MyLab, read in the background
• Due dates from other homework platforms (WileyPLUS, ALEKS, WebAssign and more): DueBoard opens your Brightspace homework link in a hidden frame inside the extension, reads the "Due" line (and, for past-due work, whether the page shows a score or "Submitted") and closes it, automatically and without opening a window or tab. Pages that can't be read that way keep their last known dates.
• Syllabus suggestions: dated work found in your syllabus, to add with one click
• Add your own: anything DueBoard can't read can be added by hand
• Toolbar popup: what's due next, with a checkbox to mark work done (with Undo)
• Four study themes (Morning Dew, Noon Cafe, Dusk Lullaby, Nightowl) that follow the time of day, or pick the one you like
• Syncs every 30 minutes and when Chrome opens, using the sessions already in your browser; a sync that couldn't reach a site (say, before Wi-Fi is back) is tried again a few minutes later
• Send feedback: a short form in the dashboard, the popup and Settings. You see everything it contains before you click Send

Privacy: everything stays in your browser. No analytics, and DueBoard never sees your password. Only feedback you choose to send leaves your browser, after you see what it contains.

Currently works with Purdue University's Brightspace (purdue.brightspace.com).
DueBoard is an open-source student project and is not affiliated with Purdue University, D2L or any homework platform it reads.

## Screenshots (1280×800)
Upload in this order: store/screenshots/1-dashboard.png, 2-week-calendar.png, 3-due-soon.png, 4-todo.png, 5-nightowl-month.png
(Made-up demo courses from src/site/demo/fixture.ts, loaded into the built extension, a Tuesday afternoon in Indiana time; retaken for 1.7.6. Retake them when the interface changes.)

## Privacy practices

### Single purpose
Show the student's own assignments, deadlines and course resource links from Brightspace and the homework platforms its courses use, in one dashboard page.

### Permission justifications

- webNavigation: observe only top-level navigation to Purdue Brightspace's public `/d2l/lp/auth/saml/initiate-login` campus entry, using an exact URL filter. Save only the selected public campus provider so a later expired Brightspace session can use the same entry. No browsing history, navigation URLs, credentials or authentication payloads are stored or sent.
- Host permissions for login.purdue.edu, idp.purdue.edu, sso.purdue.edu and casprod.pfw.edu: let normal SSO redirects reuse the student's existing identity cookies. These exact hosts run no DueBoard content script or page-world helper, and retain their identity-page embedding protections. Required MFA remains interactive.
- storage: keep synced assignments, the user's own entries and choices on this device.
- alarms: re-sync assignments and deadlines in the background every 30 minutes.
- background: on Windows, keep Chrome running after its last window is closed, so the 30-minute background sync keeps deadlines current and keeps the student's existing Brightspace session alive. Chrome's own setting "Continue running background apps when Google Chrome is closed" turns this off. It opens no window or tab and reads nothing more than the regular sync.
- offscreen: parse Gradescope, Pearson and syllabus pages and PDFs in the background (service workers cannot parse HTML or run the PDF reader's worker). Reason DOM_SCRAPING: the offscreen page also embeds the student's own assignment pages, reached through their Brightspace homework links, in hidden frames, to read the due date; the pages are only read, never changed, and the frames are removed afterwards.
- declarativeNetRequestWithHostAccess (homework platforms forbid being embedded): while DueBoard is reading, one session rule removes the `X-Frame-Options` and `Content-Security-Policy` response headers from page loads inside DueBoard's own hidden frames (requests that belong to no browser tab) on the homework sites it has access to; it never applies to the student's tabs, and it is removed when reading ends.
- activeTab, scripting: only when the user clicks “Export this page” in the popup, read the current tab and save it as a local file to help add support for another homework platform.
- Host permission https://purdue.brightspace.com/*: read the user's own courses, assignments, quizzes, calendar, course content listing, their own submissions (handed in or not) and their own gradebook grades.
- Host permission https://*.gradescope.com/*: read the user's own courses, assignments, due dates and submission status.
- Host permission https://timetable.mypurdue.purdue.edu/*: read the student's own class schedule (their enrolled sections' times, rooms and instructors) from Purdue's Timetabling personal schedule export, with the student's own MyPurdue sign-in, about once a day, to show class times in DueBoard's calendar. Turned off in Settings. When the Timetabling session has ended, DueBoard opens the Scheduling Assistant in its hidden reader and presses only Timetabling's own "Log In" (once per page), which hands the student to Purdue's normal sign-in; it never types, submits or approves anything. Nothing else on the site is read.
- Host permission https://socket.pearsoned.com/*: only when Pearson MyLab reports the student signed out, open Pearson's sign-in gateway (reached from the student's own Brightspace link) inside DueBoard's hidden frame and press its "Open Pearson" button, which signs the student back in to MyLab. It never types, and reads nothing on that page.
- Host permission https://mylab.pearson.com/*: only when one of the user's courses links to Pearson MyLab, read the assignment list, due dates and the student's own scores (the same read-only "see score" request the page sends).
- Host permissions, one per homework platform site (https://*.aleks.com/*, https://*.wileyplus.com/*, https://*.wwnorton.com/*, https://*.webassign.com/*, https://*.macmillanlearning.com/*, https://*.mheducation.com/*, https://*.cengage.com/*, https://*.zybooks.com/* and the other platform sites listed in the extension's permissions): read the due date on the student's own assignment pages and, for past-due work, whether the page shows it handed in (a labeled score or a status such as "Submitted"). The same permissions let the due-date reader run in the hidden frames that show these pages.
- Content script on https://education.wiley.com/*: when the user opens a WileyPLUS assignment, read only its title and due-date line so the dashboard can show that deadline; never clicks or changes anything.
- Content script on the homework platform sites above, all frames, page world, at document start (Chrome): does nothing unless the frame is inside DueBoard's own hidden frames (its top page is the extension's page). There, a link, form or window.open that would open a new tab opens inside the hidden frame instead, so no tab appears in front of the student. It never reads, sends or changes anything else. The hidden frames are also sandboxed without permission to open windows or tabs.
- Signing back in: when Gradescope or Pearson MyLab reports the student signed out, DueBoard opens that platform's entry in one of the student's Brightspace courses (at most every 6 hours, or on Refresh). Pearson's entry shows its course page first; there DueBoard presses only its "Assignments" link, which signs the student in to MyLab. It never presses anything else on that page.
- Optional host permission https://*/*: never granted at install. When DueBoard finds a homework platform in the user's Brightspace courses that is not in the list above, it names the site and asks for access to that site only, on the user's click ("Allow"). With it, DueBoard reads the assignment page's heading and due-date line the same way, in a hidden frame; it never opens a window or tab. On a platform page that waits for a click, it may press that page's one "open the assignment" button (Open, Launch, View assignment); it never types, and never presses anything that starts, continues or submits work. Access can be removed in DueBoard's Settings.

### Host permission justification (one field in the dashboard, max 1,000 characters)
The dashboard has one box for all host permissions, too small for the list above. Paste this shorter version (copy from the code block so the `*` stay):

```
purdue.brightspace.com: read own courses, assignments, quizzes, calendar, content, submissions and grades.
*.gradescope.com: read own courses, assignments, due dates, submission status and scores.
mylab.pearson.com: if linked by a course, read own assignment list, due dates and scores.
socket.pearsoned.com: renew an expired MyLab session via "Open Pearson" in a hidden frame. Never types.
education.wiley.com: read an opened assignment's title and due date.
timetable.mypurdue.purdue.edu: read own class schedule; renew via its "Log In". Never types.
login.purdue.edu, idp.purdue.edu, sso.purdue.edu, casprod.pfw.edu: reuse existing SSO cookies in redirects; no page scripts or MFA automation.
Other homework platforms (*.aleks.com, *.webassign.net, etc.): read own due dates and handed-in status.
Optional https://*/*: never granted at install; asked one site at a time, on the student's click, for an unlisted platform.
```

### Remote code
No remote code. All code ships inside the extension package.

### Data usage
- Data type: "Website content": the user's own course and assignment information, used locally. Course codes, link titles of tools DueBoard does not know and, if the student opts in, assignment titles and dates are sent only when the student clicks Send in the feedback form, after seeing all of it.
- Data type: "Personally identifiable information": an email address, only if the student types one into the feedback form and clicks Send.
- Feedback goes to a Cloudflare Worker that files it in a private GitHub repository read only by the maintainers. No analytics, no background reporting.
- Certify: not sold to third parties; not used for unrelated purposes; not used for creditworthiness.
- Privacy policy URL: https://yokiwa.github.io/dueboard/privacy.html
