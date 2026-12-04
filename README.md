# DSO Catalog & Night Planner

Run: `python3 -m http.server` in this folder, then open http://localhost:8000 (the page loads its JSON with fetch, so it needs HTTP/HTTPS). Open `/tests.html` to run the self-test against the catalog.

Mobile: detected automatically. Add `?mobile=1` to the URL to force the mobile layout (or `?mobile=0` for desktop). A link at the top switches too.

Files: `index.html`, `css/styles.css`, `js/ephemeris.js` (offline sky and Moon math), `js/app.js` (UI, gear, rig logic), `data/master_catalog.json`, `data/monthly_visibility.json` (baseline for the default location, window and 30° minimum; used for months other than the current one while your settings match it, otherwise everything is computed live), `tests.html`.

Covered: Gear (5 scopes, 5 cameras, Guiding exclusion, FOV formula, Show FOV's), Curate for your need (Bortle, night window, minimum altitude, preferred hours, prime hours, lat/lon, Fetch location, reset, saved in the browser), collapsible settings, Day View, Calendar View (This Week / This Month / Next 6 Months / 1 Year or a year, mutually exclusive, accordions, Jump to Current Month, Expand All, Collapse All), search and object-type filter, best-target ranking, grouped expanded details, live 1 s azimuth/altitude on every row (blinking dot: green at or above your minimum altitude, orange above the horizon but below it, red below the horizon) and for any date and time you choose in an expanded row, full-month schedule table, Moon phase and separation, red night mode.

Notes: leave Guiding unticked on a scope that also images (SV165). Usable hours count only astronomical darkness unless you untick that box. Moon position is approximate (about 1°).
