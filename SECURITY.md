# Security

Taiyari is a static study app hosted on GitHub Pages. It has **no server, no login, no API keys and no third-party scripts**.

## What protects it
- **Content Security Policy** (in `index.html`): scripts, styles, images and data load only from this site (`'self'`). There is no inline JavaScript, `eval`, or external CDN. Plugins, `<base>` and form submission are blocked.
- **No referrer** is sent when leaving the page (`no-referrer`).
- **HTTPS only**: Pages has HTTPS enforced, and the CSP has `upgrade-insecure-requests`.
- **Sanitised content**: lesson files are turned into JSON by `scripts/build.py`. All text is HTML-escaped. Diagrams must pass an SVG allowlist (only drawing tags and attributes; no scripts, event handlers, external links or entities), or the build fails.
- **Service worker** caches only same-origin GET requests and never touches other sites.
- **Private by design**: progress is stored in the browser's `localStorage` on your phone. Nothing is uploaded. A backup is a JSON file that you export yourself. Imported files are size-limited and validated field by field.
- **Repository**: secret scanning and push protection are enabled; `.gitignore` excludes key and env files.

## Reporting
If you find a problem, open a GitHub issue (do not include personal data).
