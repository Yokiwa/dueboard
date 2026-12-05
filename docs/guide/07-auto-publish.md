# Guide 07: Publish to the Chrome Web Store automatically

`.github/workflows/release.yml` publishes each new version for you. When a pull request that changes `version` in `package.json` (a `release/X.Y.Z` PR) is merged into `main`, it:

1. runs the type check and tests, and builds `dueboard-X.Y.Z-chrome.zip`;
2. uploads the zip to the Chrome Web Store and submits it for review (the store publishes it once approved);
3. tags `vX.Y.Z` and creates the GitHub Release "DueBoard X.Y.Z" with that version's `CHANGELOG.md` section and the zip.

A merge that does not change the version does nothing. If the store secrets below are missing, step 2 is skipped with a warning and only the GitHub Release is made.

## One-time setup (about 15 minutes)

The workflow uses Chrome Web Store API v2 with a Google Cloud service account (API v1 stopped working on 15 October 2026).

1. **Enable the API.** Open https://console.cloud.google.com/, create a project (for example `dueboard-publish`), search for **Chrome Web Store API** and click **Enable**.
2. **Create a service account.** In the same project: **IAM & Admin → Service Accounts → Create service account**. Any name; it needs no roles. Open it → **Keys → Add key → Create new key → JSON**. A `.json` file downloads. Keep it private.
3. **Let it publish DueBoard.** Open the developer dashboard (https://chrome.google.com/webstore/devconsole) → **Account**, and add the service account's email (the `client_email` in the JSON file, ending in `.iam.gserviceaccount.com`). One service account per publisher.
4. **Copy your publisher ID** from the developer dashboard (**Publisher → Settings**, or the ID in the dashboard URL).
5. **Add three repository secrets.** On GitHub: **Settings → Secrets and variables → Actions → New repository secret**:

   | Name | Value |
   |---|---|
   | `CHROME_PUBLISHER_ID` | the publisher ID from step 4 |
   | `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` | `client_email` from the JSON file |
   | `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` | `private_key` from the JSON file, from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----` (with or without the `\n`s) |

   Then delete the downloaded JSON file.
6. **Check it.** **Actions → Release → Run workflow**, tick **dry_run**, **Run**. The "Submit to the Chrome Web Store" step should end without an error. Nothing is uploaded and no release is made.

## Releasing

Merge the `release/X.Y.Z` PR. Follow the run under **Actions → Release**. The store's review result arrives by email as before.

## When something fails

- **The store step failed** (for example, a review is already pending, or a secret is wrong): fix the cause, then **Actions → Release → Run workflow** (leave dry_run off). It uploads the current `main` again and creates the release if it is still missing. Or open the failed run and click **Re-run jobs**.
- **"version must be higher"**: that version is already in the store (uploaded by hand). Nothing to do; if the GitHub Release is missing, run the workflow with **store** unticked.
- **Only the GitHub Release is missing**: run the workflow with **store** unticked.
