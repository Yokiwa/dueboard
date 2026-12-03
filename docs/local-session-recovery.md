# Local silent-session recovery preview

This experiment stays local for testing. It includes main `05f677c` and the previously tested homework fixes at `58f023b`. Automatic homework completion still requires exactly 100% or the student's manual choice.

## Behavior

- When a source read identifies Brightspace as signed out, try its home page in the existing hidden-frame reader. Follow browser redirects without pressing login, account-selection, or MFA controls. The Brightspace frame has a 20-second loading/read budget.
- Read the connectors again after that attempt. A landing page alone never clears an error or creates a successful sync timestamp. If Brightspace recovers, continue the existing Gradescope/Pearson renewal and data reading in the same run.
- Persist attempted renewal state before opening the frame. Failed automatic renewals use the existing six-hour cooldown and stop after three failures until a manual retry or verified sign-in. Honor the visits setting.
- Observe completed Brightspace home-page loads in tabs the student is already using. A successful JSON identity check can trigger a sync without moving the tab or requiring Refresh. Failed probes are not treated as authentication.
- Recreate the normal 30-minute sync alarm if it is missing when the worker starts. This does not wake a sleeping device or guarantee that a server session stays valid.
- After Brightspace has returned data once, show connection problems in the compact header status. Keep source-specific details and last-success ages in its tooltip. Show one user-invoked Reconnect Brightspace action when fresh authentication is needed. Retain cached assignments when reads fail.

Modern Microsoft/Purdue identity redirects and explicit sign-in forms are classified as authentication failures. Ordinary HTML errors and network failures remain separate. Source requests time out rather than hanging indefinitely; identity endpoints retain their embedding protections. No new browser permissions, credentials storage, cloud service, or automatic visible-tab/window fallback was added.

## Validation

Type checking and 1,265 tests pass. Isolated Chromium against local mock HTTPS platforms verifies:

1. Expired Brightspace, Gradescope and Pearson sessions recover through hidden frames; Pearson assignments arrive in the same sync.
2. A sign-in that requires interaction retains snapshots and their last-success times, presents the compact reconnect action, and creates no visible tab/window or dashboard navigation.
3. A verified login in an existing tab automatically retries sources without a Refresh click or taking over that tab.
4. A server/network failure is reported as stale data without starting an authentication loop.

The development UI and production build were checked. These simulations exercise real extension/frame/browser behavior, but do not establish Purdue's live SSO/cookie policies. If Purdue requires fresh authentication, MFA, account selection, or vendor account linking, user interaction can still be necessary. This preview does not bypass those requirements or promise permanent login.
