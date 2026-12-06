# DueBoard feedback Worker

Receives a report a student chose to send from DueBoard's feedback page and files it as an issue in the private
repository `Yokiwa/dueboard-feedback`. It stores nothing else: the only state is short-lived rate-limit counters, keyed
by a salted hash of the sender's address.

## One-time setup

1. Create the private repository `Yokiwa/dueboard-feedback` and its labels (`missing`, `wrong-date`, `wrong-done`,
   `broken`, `idea`, `unknown-platform`, `has-assignment-list`).
2. Create a fine-grained GitHub token for that repository only: **Issues: Read and write**, nothing else.
3. Log in to Cloudflare: `npx wrangler login`.
4. Create the counters: `npx wrangler kv namespace create RATE --config src/feedback-worker/wrangler.toml`, then put the
   printed id in `wrangler.toml`.
5. Put the Chrome Web Store extension id in `ALLOWED_EXTENSION_IDS` in `wrangler.toml`.
6. Store the token: `npx wrangler secret put GITHUB_TOKEN --config src/feedback-worker/wrangler.toml`, and a random salt
   for hashing addresses: `npx wrangler secret put RATE_SALT --config src/feedback-worker/wrangler.toml`.
7. Deploy: `npx wrangler deploy --config src/feedback-worker/wrangler.toml`. Copy the URL it prints, add `/report`, and
   put it in `FEEDBACK_ENDPOINT` in `src/ui/config.ts`.

## Limits

- Body at most 64 KB; invalid reports get 400, larger ones 413.
- 10 reports per 10 minutes and 50 per day from one sender (an IPv4 address, or an IPv6 /64), and 300 per day from
  everyone together (`DAILY_CAP` var to change it); over a limit the answer is 429. Counters live in Workers KV, which is
  eventually consistent, so a burst can slip a little past a limit. If KV fails or runs out of its free daily writes
  (1,000, i.e. about 330 reports), reports are let through rather than lost.
- Only `chrome-extension://<allowed id>` and `moz-extension://…` origins (403 otherwise). An Origin header can be
  forged, so this stops casual misuse only.
- Any GitHub error becomes 502 `unavailable`; nothing from GitHub is passed back.

## Website forms (`POST /site`)

The website's own forms post here: "Bring DueBoard to your school" (`src/site/school.html`) and the page that opens
after DueBoard is removed. Only origins in `SITE_ORIGINS` (`wrangler.toml`) may post. They have their own daily total
(`SITE_DAILY_CAP`, default 100), so a flood of website posts can't use up students' reports. Issues get the labels
`school-request` (plus `lms-<system>`) or `uninstall`. A filled-in hidden field marks a bot: the Worker answers OK and
files nothing. After changing the Worker, deploy it again (step 7).

