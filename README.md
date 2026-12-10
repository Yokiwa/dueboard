<p align="center"><img src="docs/assets/icon.svg" width="72" alt=""></p>

<h1 align="center">DueBoard</h1>

<p align="center">Every assignment, deadline and course platform from Brightspace — in one focused dashboard.</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-nightowl.png">
    <img src="docs/assets/dashboard-morning-dew.png" width="760" alt="The DueBoard dashboard: the next deadline with a live countdown and course cards">
  </picture>
</p>

> DueBoard is a student-built, open-source project and is **not affiliated with Purdue University, D2L Brightspace, Gradescope, Pearson, Wiley or any other platform it reads**.

## What's new since 1.7.7

- **A short setup when you first open DueBoard.** Sign in to Brightspace, keep DueBoard running when Chrome closes (Chrome on Windows), and pick how it looks. If you already use DueBoard, you see only the new steps, once. **Settings → Help → Run setup again** shows them all again.
- **Two layouts.** *Workspace*, a labeled sidebar and one calm reading surface, or *Bento*, rounded tiles where busy courses get taller cards. Choose in the setup or in **Settings → Appearance**; the toolbar popup follows.
- **Choose the themes Automatic uses.** Untick a theme and its hours go to the theme before it.
- **Faster, exact WileyPLUS and Achieve dates.** DueBoard reads their due dates from the platform's own data instead of opening each assignment page: about 0.1 s instead of 12 s for a WileyPLUS assignment. The date includes an extension given to you, and replaces a date taken from the title.
- **Gradescope's "You have no submission" counts as not handed in.**
- **Keeps syncing after you close Chrome on Windows.** The Chrome build asks for the *background* permission, so Chrome stays in the system tray after its last window closes and DueBoard keeps checking every 30 minutes. To turn it off, use Chrome's **Settings → System → Continue running background apps when Google Chrome is closed**.

Full list in the [changelog](CHANGELOG.md); downloads on the [releases page](https://github.com/Yokiwa/dueboard/releases).

## Why

At Purdue every course lives in Brightspace, but homework is spread across Gradescope, Pearson MyLab, WileyPLUS, ALEKS, InQuizitive, WebAssign and more — each with its own list of due dates. DueBoard collects them so you can see what is due next without clicking through every course.

## What it does

- **Start with Brightspace.** DueBoard reads your courses and reaches Gradescope, Pearson and other homework platforms through your Brightspace links. Automatic sync keeps the dashboard open. MyPurdue or a homework platform may ask you to sign in again.
- **Course cards.** Upcoming work per course with countdowns, plus one-click shortcuts to each course's platforms.
- **Next deadline.** The nearest deadline is the largest tile at the top, with a live countdown, an *Open* button and a *Done* button. Beside it, *due in 48 h* and *due this week* open the list behind each number, and *Next 7 days* shows how the week fills up.
- **Calendar and to-do views.** Animated switching between course cards, week and month calendars, and a to-do list you can tick off, grouped into Overdue, Today, This week and Later with a count on each group. The week view lists what's due each day on top and your class meetings below in a time grid; classes appear only there, never among your work. Each day's work shows its course and time; clicking a course (or one of its classes) narrows the week to that course, and the rest becomes colored dots. In the month view, "+N more" opens that day's week.
- **Your class schedule from MyPurdue.** Lecture, recitation and lab times, rooms and instructors, read from your own MyPurdue schedule once a day, so a new term's classes appear as soon as you are registered. It can be turned off in Settings.
- **Finished work ticks itself off, with its score.** DueBoard checks for full credit, or for Achieve homework that the platform confirms is closed with all questions completed. Other scores stay visible. Untick an item to override automatic completion.
- **Overdue for the whole term.** Every past-due assignment, quiz and homework since the course started, not only last week's. Work no source has said anything about moves into a collapsed **Not sure if handed in** section of the to-do list until one does, or until you tick it.
- **A short first-run setup.** Sign in, keep DueBoard running on Windows, and pick a layout and a theme, step by step. It can be run again from Settings → Help.
- **Two layouts.** Workspace or Bento, chosen in Settings → Appearance (see below).
- **Study themes.** Switch between Nightowl, Morning Dew, Noon Cafe and Dusk Lullaby, or let Automatic choose for the time of day, from the themes you tick. Theme changes fade smoothly without interrupting your work.
- **Focused settings flow.** Settings open in the current DueBoard tab, with a back button that returns to the dashboard.
- **Background platform reading.** For homework that Brightspace launches on another platform, DueBoard reads WileyPLUS and Macmillan Achieve due dates from the platform's own data, and tries other platforms' links in a hidden frame inside the extension, without opening tabs or windows. Pages requiring interactive authentication may remain unavailable. Unknown sites require permission.
- **Dates in titles.** A homework titled "HW11_due_Nov 11" gets that date.
- **Syllabus suggestions.** Dated work found in your syllabus (Simple Syllabus, or a PDF in Content), to add with one click.
- **Automatic sync** every 30 minutes and when Chrome opens, using the sessions already in your browser. On Windows, Chrome keeps running in the system tray after you close its windows, so sync carries on (Chrome's own setting can turn this off).
- **Toolbar popup.** The next deadline with its countdown and the next five items, each with a checkbox to mark it done.
- **Send feedback.** A feedback button in the dashboard, the popup and Settings opens a short form; you see everything in the report before it is sent.
- **Chrome and Edge** (and other Chromium browsers such as Brave, Arc and Opera). Firefox is coming soon to Firefox Add-ons.

### Dashboard themes

| Theme | Intended study time | Palette |
|---|---|---|
| Nightowl | 11 PM–5 AM | Low-glare violet navy for late-night work |
| Morning Dew | 5 AM–12 PM | Fresh mist, sky and sage for an early start |
| Noon Cafe | 12 PM–6 PM | Warm oat, coffee and apricot for afternoon study |
| Dusk Lullaby | 6 PM–11 PM | Aubergine, rose and muted sunset tones for the evening |
| Automatic | All day | Follows the schedule above and fades into the next theme |

Use the theme button in the dashboard header to cycle through all five choices. The selected theme is saved across reloads and can also be changed from **Settings → Appearance**, which also sets the themes Automatic uses: an unticked theme's hours go to the ticked theme before it. The toolbar popup follows the same theme.

### Layouts

| Workspace (default) | Bento |
|---|---|
| A labeled sidebar and one calm reading surface. | Rounded tiles at a glance; busy courses get taller cards. |
| <img src="docs/assets/dashboard-morning-dew.png" width="380" alt="DueBoard in the Workspace layout"> | <img src="docs/assets/dashboard-bento-morning-dew.png" width="380" alt="DueBoard in the Bento layout"> |

Pick one in the first-run setup or in **Settings → Appearance**. The toolbar popup uses the same layout.

### Platforms DueBoard reads

**Read directly** (most reliable):

| Platform | What DueBoard reads |
|---|---|
| Brightspace | Courses, assignments, quizzes, calendar events (class meetings go to the calendar only), dated content items, whether you handed work in, and your gradebook scores |
| Gradescope | Assignments, due dates, submission status ("Submitted" / "No Submission") and scores, from your course pages; if the session expired, DueBoard signs back in through Brightspace in the background |
| Pearson MyLab & Mastering | Assignment list, due dates and scores when a course links to Pearson; if the session expired, DueBoard signs back in through Brightspace in the background |

**Read through your Brightspace homework link** (the due date, and for past-due work whether the page shows a score or "Submitted"):

- Confirmed with real accounts, due dates read from the platform's own data (no page opened; a hidden frame is the fallback for WileyPLUS): **WileyPLUS**, **Macmillan Achieve**
- Read in a hidden frame, tested on sample pages only: **ALEKS**, **Norton** (InQuizitive, Smartwork), **WebAssign**, **McGraw-Hill Connect**, **Cengage** (MindTap, OWL), **zyBooks**, **Top Hat**, **Perusall**, **Packback**, **Hawkes Learning**, **Vista Higher Learning**, **Sapling**, **Expert TA**, **Knewton Alta**, **PrairieLearn**, **Vocareum**, **GoReact**, **LabFlow**, **BeyondLabz**, **Circuit** and **Variate** (the last two recognized by the link's title)

**Syllabus:** Simple Syllabus, and syllabus PDFs or web pages in course Content. Dates found there are shown as suggestions you can add or hide.

**Recognized, no due dates** (shown as course shortcuts): Piazza, Ed, Campuswire, iClicker, Google Forms, Turnitin.

**Never opened** (so DueBoard can't start a timed or proctored attempt): ExamSoft, Respondus (LockDown Browser), Honorlock, Examity, and any link whose title says quiz, exam, midterm or test.

**Any other platform** Brightspace launches: DueBoard names the site and asks for access to it; with access, the same hidden-frame reader tries it, and whether it finds a date depends on the page. **Anything else** can be added by hand and stays until you remove it.

If your course uses one of the "sample pages only" platforms, an export of the visit log (Settings → Diagnostics → Download visit log) shows whether it reads correctly; please attach it to an issue.

A date from Brightspace always wins over one read on a platform page, and a date from WileyPLUS's or Achieve's own data wins over one taken from the title, and every platform date says where it was read ("Read from ALEKS", shown when you hover over the item in the to-do list). The same sources say whether the work was handed in; a score of 0 on its own doesn't count, since platforms show 0 for missing work.

## Install

- **Chrome Web Store:** [Add to Chrome](https://chromewebstore.google.com/detail/lbmhglpjaedaijknkngdpoacagdgmoji) (also works in Microsoft Edge, Brave, Arc and Opera).
- **Firefox Add-ons:** link coming soon (needs Firefox 140 or later).
- **Manual install (testers, about two minutes):** follow the [illustrated install guide](https://yokiwa.github.io/dueboard/install.html). The same steps are in [docs/guide/01-install.md](docs/guide/01-install.md).
- **Focus edition:** a special build of 1.6.0 with a Pomodoro timer (its own *Timer* tab, below To-do) and a music player (a *Music* tab below it, ambient sounds, your own files and YouTube Music links). It is not on the stores; download `dueboard-1.6.0-focus-*.zip` from the [releases page](https://github.com/Yokiwa/dueboard/releases) and install it the manual way. Don't install it next to the regular version.

DueBoard currently supports `purdue.brightspace.com`.

## Privacy

- Everything stays in your browser. Nothing is uploaded, collected or analyzed; the only thing that ever leaves it is feedback you choose to send, after you have seen what it contains.
- DueBoard never sees your password; it only reuses sessions your browser already has, and only sends read requests.
- Background reading creates no tabs or windows. WileyPLUS and Achieve dates are read with the same requests their own pages make, using your existing session. Hidden pages use your Brightspace links and existing sessions; readers may follow assignment launch links, but never type answers or submit work. A failed read preserves previously saved dates.
- Timed or proctored exam tools (ExamSoft, Respondus LockDown Browser, Honorlock, Examity) are never opened automatically, so DueBoard never starts an exam attempt.
- Hidden frames can't open tabs or windows. While reading, DueBoard removes the "do not embed" headers only from its own hidden frame requests on homework sites; your own tabs are never affected.
- Your MyPurdue class schedule is read about once a day and stored in your browser. Settings offers the official Scheduling Assistant if the last read needs a new sign-in. Only you can enter your password or approve Duo. You can turn off class schedule sync in Settings.
- On Windows, the Chrome build's *background* permission only keeps Chrome running in the tray so the 30-minute sync continues; it reads nothing extra. Turn it off in Chrome: Settings → System → "Continue running background apps when Google Chrome is closed".
- Uninstalling removes all data.
- Details: [privacy policy](https://yokiwa.github.io/dueboard/privacy.html).

## Development

Working on DueBoard with the team? Read [CONTRIBUTING.md](CONTRIBUTING.md) first (branches, pull requests, who owns which folder).

Requires Node.js 22.

```bash
npm install
```

```bash
npm run dev      # start Chrome with the extension in development mode
```

```bash
npm run compile  # type-check
```

```bash
npm test         # run the test suite
```

```bash
npm run build    # production build in .output/ (build:firefox for Firefox)
```

```bash
npm run zip           # build the zip for the Chrome Web Store
```

```bash
npm run zip:firefox   # build the Firefox zip and the source zip for Firefox Add-ons
```

```bash
npm run lint:firefox  # lint the Firefox build with web-ext (run build:firefox first)
```

```bash
npm run e2e:visits    # end-to-end check of platform visits in Chromium (needs Playwright, Chromium and OpenSSL)
```

```bash
npm run e2e:frames    # end-to-end check of background reading in hidden frames (needs Playwright)
```

Code lives in `src/` and tests in `tests/`, mirroring it; the folder map is in [docs/team/README.md](docs/team/README.md). Design notes and implementation plans are in [`docs/superpowers/`](docs/superpowers/), and design decisions in [docs/decisions.md](docs/decisions.md). Guides for installing, exporting sample pages, publishing, the beta, Firefox and the 1.4/1.5 trial are in [`docs/guide/`](docs/guide/). Changes in each version are in [CHANGELOG.md](CHANGELOG.md).

## Feedback

Missing assignments, wrong dates or a homework platform DueBoard doesn't know yet? Use the feedback button in DueBoard (it can attach a read report of what DueBoard could and couldn't read), or open an [issue](../../issues).

## License

[MIT](LICENSE)
