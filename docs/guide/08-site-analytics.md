# Guide 08: Counting website visits and where they come from

The extension never counts anything. The **website** counts page visits with Cloudflare Web Analytics, which sets no
cookies and keeps no personal data, so we can see which promotion channel brings people. Code:
`src/site/analytics.ts`.

## One-time setup (about 5 minutes)

1. Sign in to the Cloudflare dashboard (the same account as the feedback Worker).
2. Go to **Analytics & Logs → Web Analytics → Add a site**.
3. Hostname: `yokiwa.github.io`. Choose the **manual / JS snippet** setup (the site is on GitHub Pages, not proxied by
   Cloudflare).
4. Copy the token from the snippet it shows (`data-cf-beacon='{"token": "…"}'`, 32 letters and digits).
5. Put it in `CF_WEB_ANALYTICS_TOKEN` in `src/site/analytics.ts` and open a pull request. When it merges, every page
   gets the counter. With the token empty, no page loads anything from Cloudflare.

## A different link for each place

Cloudflare counts pages, not `?ref=` parameters. So each place gets its own short page that counts the visit and then
opens the home page:

| Where you post | Link to use |
|---|---|
| Reddit | https://yokiwa.github.io/dueboard/go/reddit.html |
| Discord servers | https://yokiwa.github.io/dueboard/go/discord.html |
| WeChat groups | https://yokiwa.github.io/dueboard/go/wechat.html |
| Instagram (bio, stories) | https://yokiwa.github.io/dueboard/go/instagram.html |
| Posters and flyers (QR code) | https://yokiwa.github.io/dueboard/go/poster.html |
| "Copy link for classmates" in the extension | https://yokiwa.github.io/dueboard/go/share.html |
| The Chrome Web Store listing's website field | https://yokiwa.github.io/dueboard/go/store.html |

To add a place: add its id to `CHANNELS` in `src/site/analytics.ts` and copy one of the `src/site/go/*.html` pages
under the new name (a test checks that every channel has its page).

## Reading the numbers

- **Visits per channel:** Web Analytics → the site → **Top paths**: `/dueboard/go/reddit.html` and so on. Compare with
  the same week before the post.
- **Installs:** the Chrome Web Store developer dashboard → DueBoard → **Analytics**: installs, uninstalls and weekly
  users per day. Line up the days you posted with the jumps.
- **Why people leave:** issues labelled `uninstall` in the private feedback repository (the page that opens after
  DueBoard is removed).
