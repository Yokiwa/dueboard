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
6. Store the token: `npx wrangler secret put GITHUB_TOKEN --config src/feedback-worker/wrangler.toml`.
7. Deploy: `npx wrangler deploy --config src/feedback-worker/wrangler.toml`. Copy the URL it prints, add `/report`, and
   put it in `FEEDBACK_ENDPOINT` in `src/ui/config.ts`.

## Limits

- Body at most 64 KB; invalid reports get 400, larger ones 413.
- 5 reports per 10 minutes and 20 per day from one address (429). Counters live in Workers KV, which is eventually
  consistent, so a burst can slip a little past the limit.
- Only `chrome-extension://<allowed id>` and `moz-extension://…` origins (403 otherwise). An Origin header can be
  forged, so this stops casual misuse only.
- Any GitHub error becomes 502 `unavailable`; nothing from GitHub is passed back.
