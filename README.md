# Hyderabad Deep-Sky Master Catalog — Deploy-Ready Web App (v9)

A zero-dependency static web application for planning Deep-Sky Object (DSO) sessions across all 12 months, any planning year, and any exact calendar date (**Day View**), with separated JSON datasets (`data/master_catalog.json` and `data/monthly_visibility.json`).

## What's New in v9 (Added on Top of v8-deploy)
- **Calendar View & Day View Switcher:** Toggle seamlessly between **Calendar View (Month-Wise)** and **Day View (Date Planner)**.
- **Exact Date Selector + "Get Objects" in Day View:** Choose any **Year**, **Month**, **Day of Month**, and **Target Scope** (`Qualifying (≥ 3.0h in Night Window)`, `All Rising / Above Min Alt`, or `All 200 Catalog Objects`), plus quick **Today** / **Tomorrow** buttons, and click **Get Objects** to populate that night's schedule.
- **Per-Day Ephemeris on Every Day Row & Expanded Detail:** Shows **Rise Time (IST)**, **Rise Azimuth**, **Set Time (IST)**, **Peak Altitude**, **Ideal Photo Start & End** (above the target's minimum altitude floor within your night window), usable night hours, and live 1-second **Alt/Az** telemetry when expanded.
- **Works Seamlessly with Existing Filters & Search:** Object Type filter, Framing/Filter dropdown, Search box, and custom Observer Coordinates / Night Window apply to both Calendar View and Day View.

## Running & Deploying
1. Serve locally over HTTP (required for `fetch()` of local JSON files):
   ```bash
   python3 -m http.server 8080
   ```
2. Open `http://localhost:8080` in your browser, or push the `hyderabad_dso_catalog_app` folder to GitHub Pages / any static host.
# UrbanSkiesAstroGuide
# UrbanSkiesAstroGuide
