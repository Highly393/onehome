# OneHome website

The marketing site for OneHome. Plain HTML, CSS and JavaScript with no build step.

- `index.html`, `styles.css`, `app.js`: the page
- `glass.js`: the gallery's glass cards (WebGL 2, no library). Without WebGL the page shows a CSS ring instead
- `assets/`: screens, film, fonts, icons
- `assets/pixel/`: sprites from the "Mom?" pixel art film (family, cat, sock)
- `assets/hero/`: the house (13 angles, by day and by night) and the objects that fly past, rendered by `scripts/render-website-hero.py`
- `vercel.json`: caching, security headers and short links (`/app`, `/android`, `/privacy`, `/terms`)

Preview locally: `python3 -m http.server -d website 8080`.

Deployed as its own Vercel project (`onehome-website`) with the root directory set to `website`.

When the Android APK is published, restore the download button in the "Get" section of `index.html`
and point `/android` in `vercel.json` at the release asset.

## Visitor counts

Vercel Web Analytics counts page views, with no cookies. See them in Vercel under `onehome-website`, Analytics. The privacy policy describes what it records; update it if that changes. It is only on the website, not in the app.

## Being found in search

- `robots.txt` lets every search and AI crawler in and points at `sitemap.xml`. Add each new page to the sitemap.
- The title, description, share picture and structured data are at the top of `index.html`. Keep the description under 155 characters.
- Google Search Console and Bing Webmaster Tools ask you to prove you own the site. Paste the `<meta name="google-site-verification">` or `<meta name="msvalidate.01">` tag they give you under the canonical link in `index.html`.
- If the site moves to its own domain, change `onehome-website.vercel.app` in `index.html`, `robots.txt`, `sitemap.xml`, `vercel.json` and `scripts/check-live.sh`. Add both the plain and the `www` name in Vercel, with `www` redirecting to the plain one.
