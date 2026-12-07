# Guild Quartermaster — checkpoint 2026-12-07

## Current baseline
Commit at checkpoint: df034d138d7f25f68ac8aea258e53e90ebf80125. Latest feature version: team-builder-10 (verify deployed Worker separately).
Architecture: Discord guild commands and interactive private dashboards; Cloudflare Worker and D1 MARKET_DB; GitHub Actions for dashboard publishing, command registration, weekly official game data import, game news/events and scheduled market notifications.

Implemented in code: market and crafting calculators; official blueprint/skill lookup and autocomplete; guided dashboards; community asking-price reports, historical medians and sparklines, trends, personal watchlists, one-time opt-in DM alerts and daily digest; hero class/skill eligibility heuristics, build wizard, persistent private roster (50 heroes per user), team suggestions for 2–5 heroes, manual selection and roster review.
Deployment and end-to-end testing of newest features remain to be confirmed. Existing hero edits, levels, equipment, champions, elemental barriers and multi-team optimization are not implemented. Team advice is heuristic, not a simulator.

## Next priority: external market data
User wants a useful actual in-game market feed, preferably near-live, hourly acceptable; keep costs minimal. Pause further hero feature expansion while validating sources. Existing market reports are unverified community asking prices, not transactions. Do not mix external observations with these reports or create synthetic independent reporters.

Research 2026-12-07:
- Union Titans had documented historical market data and API, but direct English documentation and homepage now redirect to davybay.com; do not integrate the stale indexed API.
- TitansDB (https://titansdb.com/) is described as Union Titans' successor. Third-party shoptitans.org describes API key, 25 lookup credits/day and free guild/player reads, not a verified market feed. Direct site access blocked by robots in research tool; market endpoint, cadence, permission, limits and pricing unverified.
- Smarty Titans advertised live market data in 2021; current site inaccessible in research tool. No working feed verified.
- Makeshift/shop-titans-market-api is historical source code, not verified live service; provenance questionable.
- Official game spreadsheet provides static blueprint values, not listings. Published game terms restrict unauthorized automation/scraping; seek permitted API/data partnership, no game account automation or reverse engineering.

Next action: obtain TitansDB documentation or contact maintainers to confirm actual market coverage, access and allowed automated use. If approved, prototype 50–100 high-interest item/quality/currency combinations with hourly or on-demand refresh, source timestamps, listing/request separation and explicit staleness. Store external market observations separately. No scheduled importer activated until a real authorized source is verified.
