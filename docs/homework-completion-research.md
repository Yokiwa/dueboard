# Homework completion: evidence and limits

Research date: December 2, 2026. Scope: official documentation and a read-only code audit; no live student-account inspection or runtime changes. Documentation branch baseline: `origin/main` at `05f677c`. Code references below explicitly describe the tested trial `58f023b` in PR #84, which differs from main.

## Finding

DueBoard can confirm **a recorded submission** on supported platforms when an authenticated response identifies the assignment and its accepted submission. It can separately report a grade. Neither a passed due date nor an arbitrary grade establishes that the student has finished: Pearson documents grades from unfinished work, and Brightspace documents zeros for missing work. A receipt plus an explicit submission status is strong evidence of hand-in, bounded to that attempt and observation time. It does not establish that every question was answered, retries are exhausted, feedback needs no response, or the result cannot change. [Pearson homework player](https://help.pearsoncmg.com/mfdl/student/Content/player_activity_html.htm), [D2L automatic zeros](https://community.d2l.com/brightspace/kb/articles/26154-automatically-assign-zeros-for-missing-work)

Preserve the current product choice: **only exactly 100% automatically checks homework; every other score requires the student's manual choice**. Submission evidence should be an additional status, independent of that checkbox. This research does not authorize changing the policy. Full credit is the chosen checkbox rule, not a universal definition of completion.

## Distinguish these meanings

The following is proposed product vocabulary, not a shared vendor state machine:

| Meaning | What the evidence can establish | What it cannot establish |
| --- | --- | --- |
| Saved / in progress | Work or answers persisted; an attempt began. | The student handed it in. |
| Submitted / handed in | The system accepted an identified attempt or response. | Every required component is present, or further submissions are impossible. |
| Graded | A score exists; ideally an explicit grading state identifies its scope. | The score covers all questions or is permanent. |
| All questions completed | Each required question reached that platform's completion state. | Correctness, full credit, or exhausted assignment retries. |
| Closed / unavailable | Student submission is currently restricted by known policy. | Work was submitted or successfully completed. |
| No remaining student work | Required work and any required follow-up are satisfied under known course rules. | Usually cannot be proved from a gradebook row alone. |
| “I'm finished” | The student chooses to stop tracking the task. | Any particular server-side submission or grading fact. |

“Final grade” should mean the current completed grading result unless a platform expressly guarantees more. “Immutable” is a stronger claim requiring evidence that later resubmissions, resets, regrades, and instructor changes cannot alter it. The sources reviewed do not establish that guarantee across these platforms.

## Per-platform evidence

| Platform | Stronger student-visible evidence | Important counterexample / limit | Read-only access boundary |
| --- | --- | --- | --- |
| WileyPLUS | Assignment identity, explicit question submission states, progress, score, and applicable policies, if exposed. | Historical Wiley guides distinguish saving from submitting and permit configurable late resubmission; current UI equivalence is unverified. | No supported public student-completion API established here; instructor analytics do not prove student access. [Wiley student guide, pp. 6–7](https://www.wileydigitalsolutions.com.au/support/wp-content/uploads/sites/2/2017/10/WileyPLUS-ORION-How-to-get-the-most-of-your-course-Students.pdf) |
| Pearson MyLab XL | Homework overview question states; explicit test submission and attempt information. | A homework grade can grow question by question before the rest is done. | Identify the MyLab product/player before interpreting labels. [Pearson XL homework](https://help.pearsoncmg.com/xl/student/mml_global/Content/do_homework.htm) |
| MyLab Foundational Skills family | Explicit Submit Activity transition and per-question counts. | Save for Later can already place a current score in the gradebook. | This workflow is documented for a particular MyLab family, not every Pearson product. [Player guide](https://help.pearsoncmg.com/mfdl/student/Content/player_activity_html.htm) |
| Brightspace / D2L | Own submission records with IDs and submission dates; published feedback. | Completion can follow a configured rule; an automatic zero can indicate no submission. | Own-submissions API is documented, with scope and permission requirements. [D2L Dropbox API](https://docs.valence.desire2learn.com/res/dropbox.html) |
| Gradescope | Submitted status, accepted submission page/history, and receipt; separate grading status. | Published or autograder scores can coexist with later resubmission or regrading. | Student pages are documented; no general public student-completion API established here. [Status guide](https://gradescope.zendesk.com/hc/en-us/articles/46998069476749-How-can-I-check-the-submission-and-grading-status-of-my-assignment) |

### WileyPLUS

Wiley's current platform description promises automated assessment and feedback controlled by instructor policies. That does not specify a student-facing finality flag. Wiley's own older student guide explicitly distinguishes Save for Later from Submit Answer, and separates question progress from scores. Its 2018 assignment-policy guide allows late editing and resubmission, potentially with score reductions, or restricts access to viewing. These are historical counterexamples to treating a due date as a universal cutoff, **not proof of the current education.wiley.com behavior in this student's course**. [Current platform overview](https://www.wileyplus.com/platforms/), [2017 student guide, pp. 6–7](https://www.wileydigitalsolutions.com.au/support/wp-content/uploads/sites/2/2017/10/WileyPLUS-ORION-How-to-get-the-most-of-your-course-Students.pdf), [2018 policy guide, p. 6](https://www.wileydigitalsolutions.com.au/support/wp-content/uploads/sites/2/2018/04/WP-Password-Protected-Assignments.pdf)

The official support portal could not be read with the research tool. Current student-visible question status, remaining attempts, receipt semantics, automatic submission, and grade release behavior remain unverified. Request a sanitized fixture through a separately authorized investigation before advertising those capabilities. Wiley documents LMS grade synchronization, but that alone supplies no completion API contract for DueBoard. [Wiley LMS integration](https://www.wileyplus.com/lms-integration/)

### Pearson: distinguish MyLab products

The XL homework guide says a question reaches completion through a correct answer or exhausted tries, and the gradebook updates as individual questions finish. Personalized homework may already have a score from a prerequisite test before the student works on that homework. Therefore, even a positive score is insufficient evidence of an assignment-wide hand-in. [XL homework](https://help.pearsoncmg.com/xl/student/mml_global/Content/do_homework.htm), [Personalized homework](https://help.pearsoncmg.com/xl/student/mml_global/Content/do_personalized_hw.htm)

In the Foundational Skills player guide, saving can post a current grade before the later Submit Activity step; the overview exposes scored/correct/partial/incorrect counts and question attempts. Treat these as separate progress and submission evidence. Pearson identifies this documentation family as applicable to Foundational Skills, Nursing, Reading, Reading & Writing Skills, Student Success, and Writing. Do not import its submit-button semantics into MyLab Math without checking the actual player. [Player guide](https://help.pearsoncmg.com/mfdl/student/Content/player_activity_html.htm), [Product coverage](https://help.pearsoncmg.com/mfdl/student/Content/how_to_work_assign.htm)

Instructor settings can permit work and score changes after the due date, impose an ending date, require a password, and apply late penalties. Manage Incompletes also permits posting partial current scores or zeros for students who never started. These are concrete reasons that past-due plus grade can misclassify unfinished work. Mastering, Revel, and other Pearson products require their own evidence rules. [Assignment settings](https://support.pearson.com/getsupport/s/document-item?bundleId=xl-instructor&language=en_US&topicId=Content%2Fchoose_assignment_settings_step3.htm), [Incomplete-assignment scores](https://help.pearsoncmg.com/mfdl/instructor/Content/submit_scores_incompletes.htm)

### Brightspace / D2L

The due date and end date serve different purposes: the end date determines the final submission availability. Submission history and published feedback are stronger than the calendar date. Group submissions can apply to all group members; multiple submissions may be allowed. Instructors can assign special-access dates, so the general course deadline may not be this student's deadline. [Learner assignments guide](https://community.d2l.com/brightspace/kb/articles/18122-submit-and-manage-assignments), [Assignment configuration](https://community.d2l.com/brightspace/kb/articles/2776-create-an-assignment)

Automatic Zero for Missing Submissions can assign zero after the applicable due date when supported work lacks qualifying submission, completion, or score. It can cover an in-progress unsubmitted quiz or incomplete LTI activity. A late submission can replace that status while the activity remains available. Thus zero is potentially evidence of missing work, not evidence of completion. [Automatic zero behavior](https://community.d2l.com/brightspace/kb/articles/26154-automatically-assign-zeros-for-missing-work)

The documented own-submissions GET returns submission IDs/dates and published feedback; a forbidden response is different from an empty result. `CompletionDate` represents a completion state. Interpret it alongside `CompletionType`: D2L supports completion on submission, due date, learner action, or evaluation. For paper/observed assignments, completion can occur automatically on the due date without a digital hand-in. **Inference:** a completion date alone is not a general submission receipt. [Dropbox API](https://docs.valence.desire2learn.com/res/dropbox.html), [Activity Feed completion settings](https://community.d2l.com/brightspace/kb/articles/3443-create-and-view-your-course-activity-feed)

### Gradescope

The official status guide distinguishes Submitted, No submission, and a published score. Within a submission, Ungraded and Graded identify different grading states. A failed final upload confirmation can leave No submission. For file/code submissions, an on-screen success message plus emailed receipt is documented confirmation; the troubleshooting guide explicitly distinguishes Online Assignments from that receipt workflow. DueBoard should read evidence on the submission page rather than require access to email. [Status meanings](https://gradescope.zendesk.com/hc/en-us/articles/46998069476749-How-can-I-check-the-submission-and-grading-status-of-my-assignment), [Upload confirmation](https://guides.gradescope.com/hc/en-us/articles/22017399141389-Troubleshooting-Submission-Upload-Issues)

Gradescope documents immediate autograder results followed by possible manual grading, and resubmission before the applicable cutoff. Late submissions may remain open after the due date; instructors can sometimes upload on the student's behalf afterward. Published grades can also change through regrade requests. A receipt establishes an accepted attempt, and an explicit Graded state establishes completed grading at that time; neither establishes immutable results or the student's intention to stop improving them. [Submission/autograding workflow](https://www.gradescope.com/help), [Late submissions](https://guides.gradescope.com/hc/en-us/articles/22012593945997-Submitting-after-a-Deadline), [Regrades](https://guides.gradescope.com/hc/en-us/articles/22237994239885-Managing-Regrade-Requests)

## LTI Advantage: useful vocabulary, limited access

AGS separates `activityProgress` from `gradingProgress`. `Submitted` allows resubmission; `Completed` reports activity completion. `Pending`/`PendingManual` may accompany partial scores; `FullyGraded` means the current final grade. These are tool-supplied assertions; platforms may ignore unsupported states. Score-change timestamps differ from optional submission timing. [AGS §§3.4.7–3.4.10](https://www.imsglobal.org/spec/lti-ags/v2p0/)

The **write-only Score Service** carries those flags. The read-only Result Service supplies grades without them, restricted to the tool's deployment. **Protocol inference:** `result.readonly` does not promise publisher progress, attempt history, or all LMS grades. [AGS §§1, 3.3–3.4](https://www.imsglobal.org/spec/lti-ags/v2p0/)

Using institutional services requires a registered integration and authorized service tokens/scopes. A student's browser session does not automatically make DueBoard the registered publisher tool. Brightspace's own supported OAuth API similarly requires app registration and respects user permissions. Do not assume that either route is available without institution involvement. [1EdTech security framework](https://www.imsglobal.org/spec/security/v1p1/), [D2L OAuth](https://docs.valence.desire2learn.com/basic/oauth2.html)

## Current DueBoard capabilities and gaps

In trial `58f023b`, Brightspace already reads own submissions, completion dates, and released grades; Gradescope reads submission statuses and score cells. Pearson reads MyLab rows and score callbacks, but its past-due/unworkable-row inference is **not** an explicit known submission. Passive Wiley observation currently watches the due date. [Brightspace reader](https://github.com/Yokiwa/dueboard/blob/58f023b/src/connectors/brightspace/index.ts), [Gradescope parser](https://github.com/Yokiwa/dueboard/blob/58f023b/src/connectors/gradescope/parse.ts), [Pearson parser](https://github.com/Yokiwa/dueboard/blob/58f023b/src/connectors/pearson/parse.ts), [Wiley observer](https://github.com/Yokiwa/dueboard/blob/58f023b/src/entrypoints/wiley.content.ts)

The generic finder combines score/status evidence into `CheckAnswer`. Records retain state, provenance, score, and check time, but lack separate submission/grading/finality fields, attempt IDs, receipt times, and remaining-work policies. Stored done states and check timestamps also need explicit freshness/reset semantics before claiming current completion evidence. These are design gaps for a future authorized change, not a diagnosis of platform behavior. The trial's exact-full-credit homework gate and manual precedence remain the policy under discussion. Main `05f677c` applies the gate to assignments; the trial extends it to calendar homework. [Generic finder](https://github.com/Yokiwa/dueboard/blob/58f023b/src/visits/finders/completion.ts), [Record types](https://github.com/Yokiwa/dueboard/blob/58f023b/src/core/types.ts), [State folding](https://github.com/Yokiwa/dueboard/blob/58f023b/src/core/completion.ts), [Trial dashboard policy](https://github.com/Yokiwa/dueboard/blob/58f023b/src/core/dashboard.ts), [Main dashboard](https://github.com/Yokiwa/dueboard/blob/05f677c/src/core/dashboard.ts)

## Ranked recommendations

1. **Preserve the checkbox policy.** Show evidence such as “Submitted,” “Grading pending,” “Score 72%,” or “Closed” separately; a score below 100% remains a manual decision. Manual choices retain precedence.
2. **Prefer identified acceptance records.** Match account, institution, course, assignment, and attempt; retain accepted submission ID/time and observation time when available. An explicit current submission record outranks a grade or disabled link. A question submission must not silently become an assignment submission.
3. **Represent unknowns honestly.** Missing permissions, expired authentication, hidden grades, unsupported pages, and unreadable policies produce unknown evidence. Absence of a visible grade is not absence of a submission. Keep the last successful observation distinct from a new unsuccessful check.
4. **Explain opportunity separately.** Show late-work/retry availability only when known for this student, including extensions, end dates, grace rules, and remaining attempts. “Unavailable” describes opportunity; it does not assert completion. Allow evidence to change after resets, reopening, resubmission, or regrading without silently rewriting a student's personal decision.
5. **Validate each reader before expanding claims.** Use sanitized fixtures covering partial work, successful submission, ungraded submission, automatic/manual zero, retries, late penalties, extension, reopened work, and denied access. Keep institutional APIs as a separate access option, not a presumed prerequisite for browser-visible evidence.

## Decision examples under the current policy

These are proposed display decisions, not implemented behavior:

| Observation | Evidence label | Homework checkbox |
| --- | --- | --- |
| MyLab 40%, two of ten questions finished | In progress; score recorded | Manual choice |
| Past due; Brightspace automatic zero; no submission | Missing / late opportunity if known | Manual choice |
| Accepted Gradescope submission, grading pending | Submitted at recorded time; ungraded | Manual choice |
| All required answers submitted, 85%, retries remain | Submitted / completed attempt; retry available | Manual choice |
| 85%, end date passed, accepted attempt verified | Submitted; currently closed | Manual choice |
| Exactly 100%, matched homework score | Full credit observed | Automatic, unless manually overridden |
| Past due; assignment link disabled; no receipt | Closed or unavailable; submission unknown | Manual choice |
| Saved answers or question-level receipt only | Saved / partial submission | Manual choice |
| Previously submitted, now reset or reopened | New evidence; current attempt needs recheck | Preserve manual intent; apply existing policy |
| Student says “I'm finished” at 60% | Student-marked complete; score retained | Manual complete |

Remaining unknowns are the current WileyPLUS student UI, exact MyLab product/player combinations, institutional visibility settings, effective individual deadlines, and any undocumented endpoints. Some XL student help retains older copyright dates; it documents a workflow without verifying today's exact player or DOM. No platform documentation establishes that a generic gradebook row can reveal all required remaining student work. The defensible capability is **confirming specific observed evidence with its source and time**, while leaving the personal completion decision under the existing policy.
