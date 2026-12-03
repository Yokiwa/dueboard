# Local silent-session recovery preview

This revision combines main `f282d8b` with the previous recovery preview `002c42e`. The student has confirmed the Brightspace-only recovery test works and authorized publishing the branch for review. Automatic homework completion still requires exactly 100% or the student's manual choice.

## Live-test finding and campus handoff

The December 3 test recorded `brightspace:session` reaching `/d2l/login` and ending `signed_out`; the subsequent access check failed. The student then clicked the campus button and entered Brightspace without further verification. The first preview only followed automatic redirects, so it stopped before that necessary handoff. Its earlier browser fixture also skipped the campus chooser.

Purdue's public login page publishes campus anchors inside `d2l-html-block` shadow content. This revision observes a trusted, top-level user click on one of the known public SAML entries during normal login. It remembers only a provider enum in local extension storage. West Lafayette/Indianapolis and Northwest share one entry; Fort Wayne uses another. It never reads form field values, stores SAML assertions, or assumes a campus. A missing choice still requires a normal sign-in.

Future renewal visits the corresponding public entry directly in the existing hidden reader, then verifies access through a fresh source read. Purdue's identity-provider hosts are excluded from embedding-header changes. Protected identity pages and MFA are not bypassed.

For a new live test, load this revision first and complete one normal sign-in with a campus click so the choice can be learned. Diagnostics now shows **Remembered Brightspace sign-in**. After that, close Brightspace tabs, remove site data only for `purdue.brightspace.com`, and click the dashboard's **Refresh**. Preserve `sso.purdue.edu`, other Purdue identity-provider entries, and Microsoft sign-in data. Deleting identity-provider data tests a fresh school login and can require MFA again. Check actual access and the new session visit afterward. The successful student test and browser simulations do not guarantee that every Purdue session can be renewed without interaction.

## Behavior

- When a source read identifies Brightspace as signed out, try the public campus entry the student selected, or its home page if none is known, in the existing hidden-frame reader. Follow browser redirects without pressing login, account-selection, or MFA controls. The Brightspace frame has a 20-second loading/read budget.
- Read the connectors again after that attempt. A landing page alone never clears an error or creates a successful sync timestamp. If Brightspace recovers, continue the existing Gradescope/Pearson renewal and data reading in the same run.
- Persist attempted renewal state before opening the frame. Failed automatic renewals use the existing six-hour cooldown and stop after three failures until a manual retry or verified sign-in. Honor the visits setting.
- Observe completed Brightspace home-page loads in tabs the student is already using. A successful JSON identity check can trigger a sync without moving the tab or requiring Refresh. Failed probes are not treated as authentication.
- Recreate the normal 30-minute sync alarm if it is missing when the worker starts. This does not wake a sleeping device or guarantee that a server session stays valid.
- After any source has returned data once, show connection problems in the compact header status. Keep source-specific details and last-success ages in its tooltip. Show one user-invoked Reconnect Brightspace action when fresh authentication is needed. This also covers dashboards with only Gradescope/Pearson data and no Brightspace snapshot, which previously showed a duplicate sign-in banner. Retain cached assignments when reads fail.

Modern Microsoft/Purdue identity redirects and explicit sign-in forms are classified as authentication failures. Ordinary HTML errors and network failures remain separate. Source requests time out rather than hanging indefinitely; identity endpoints retain their embedding protections. No new browser permissions, credentials storage, cloud service, or automatic visible-tab/window fallback was added.

## Validation

Type checking and 1,454 tests pass. The merged website build and site checks also pass; its privacy page matches the legacy policy. Isolated Chromium against local mock HTTPS platforms verifies:

1. Expired Brightspace, Gradescope and Pearson sessions recover through hidden frames; Pearson assignments arrive in the same sync.
2. A sign-in that requires interaction retains snapshots and their last-success times, presents the compact reconnect action, and creates no visible tab/window or dashboard navigation.
3. A verified login in an existing tab automatically retries sources without a Refresh click or taking over that tab.
4. A server/network failure is reported as stale data without starting an authentication loop.

The additional browser regression `tests/e2e/brightspaceSession.cjs` reproduces the real campus-chooser shape, including its open shadow root. It fails against `002c42e`, which never remembers the campus choice. The new build passes learning the public entry, hidden renewal with a fresh source read, protected identity/MFA handling with no credential-form submission, Fort Wayne routing, and rejection of unknown provider data. Both production and development builds were checked. Chromium's unrelated Google background POSTs are excluded from the credential-form assertion; the fixture's password/MFA form endpoints are explicitly monitored.

The development UI and production build were checked. These simulations exercise real extension/frame/browser behavior, but do not establish Purdue's live SSO/cookie policies. If Purdue requires fresh authentication, MFA, account selection, or vendor account linking, user interaction can still be necessary. This preview does not bypass those requirements or promise permanent login.
