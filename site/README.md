# The app's page

<https://sammgelfond.github.io/citizen-telemetry/>: plain HTML and CSS, no build. `.github/workflows/pages.yml` puts this
folder online after each push to `main` that changes it. Nothing here goes into the app.

- To see it on this PC: `py -m http.server 8080 --directory site`, then <http://localhost:8080>.
- The version, the download links and the number of downloads (every version together, updates included) come from
  GitHub's releases, in the visitor's browser: nothing to change here at a release, unless a feature is added or its
  picture is out of date.
- Everything the page loads is in this folder, except those requests to `api.github.com`. No cookies, no trackers, no
  embedded video. The Content-Security-Policy in `index.html` refuses anything else.
- `privacy.html` and `privacy.fr.html` say what the servers keep: change both, and their date, when `feedback/`, `party/` or
  `gallery/` keeps something else.
- The pictures are the real app with made-up data (`tools/screenshots/shoot.py`), twice as sharp, in WebP.
- The fonts are the app's (`web/src/fonts`), with their license in `fonts/OFL.txt`. The voice lines are the app's
  (`web/public/voices/heart`), as MP3 so that every browser plays them.
