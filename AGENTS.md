# Wayfinder project instructions

## Project
- Active repository: stevevernon-max/wayfinder. Hosting: GitHub Pages, main branch.
- Static HTML, CSS and JavaScript. TomTom requests run in the browser.
- Preserve GPS tracking, routing, facility searches, saved trips, import/export and home-screen support.

## Minimise usage and costs
- Inspect only relevant files and read existing code before editing.
- Combine related requested changes into one tested commit and deployment.
- Do not deploy each small intermediate edit.
- Use focused checks appropriate to the change. Repeat only after new changes or failures.
- Keep tool output and progress reports concise. Avoid repeated polling of unchanged state.
- Reuse current dependencies and implementation. Avoid unnecessary packages and services.
- Do not create agents or paid agent runs unless the user explicitly requests them.
- Do not enable paid hosting, paid plans, automatic top-ups, new metered services, or billing changes without explicit approval.
- Do not use Netlify or Cloudflare deployments for this app. Work in this GitHub Pages repository.
- Instructions guide behaviour; they do not enforce account budgets or guarantee zero usage.

## API usage
- Reuse valid place coordinates and route results.
- Debounce autocomplete and cancel obsolete requests.
- GPS position updates must not automatically trigger routing or facility searches on every fix.
- Avoid continuous background API polling. Refresh routing when needed or requested.
- Bound facility searches and retain deduplication.
- Test external APIs with a small number of representative requests.

## Security and data
- tomtom-config.js contains an intentionally public browser key restricted to the approved GitHub Pages domain. Do not print it in logs or chat.
- Never commit private server credentials or unrelated account secrets.
- Keep device trips and settings intact during changes.
- Do not change repository visibility, permissions, or account settings without the necessary approval.

## Verification and publishing
- Check JavaScript syntax and affected behaviour before committing.
- Validate small-screen layout when changing UI.
- After publishing, verify the specific requested changes.
- Distinguish simulation results from real-device GPS testing.
- Report unresolved failures honestly and avoid speculative repeated fixes.
- Update asset/cache versions when client files change.

## UX Engine 9.0 and Engineering Reliability 1.0
- Use [UX Engine 9.0](.agents/skills/wayfinder-ux-engine/SKILL.md) for visible changes, audits, mockups and scoring. Keep the native iPhone checks from 8.3. Report evidence gaps and apply the 95/100 ceiling and sign-off block to unresolved significant or critical usability and accessibility defects. Use the included offline scorer per screen when scoring. Use the approved route overview and vertical timeline. Keep Wayfinder excluded from native retesting until requested.
- Preserve existing product/design rules. Reuse current competitive evidence, test task clarity, visible freshness and uncertainty, and evaluate against the 95/100 aspirational UX target with evidence (do not score untested dimensions).
- Free providers only; no Playwright or direct/headless Chrome launches. Use real iPhone checks when included in the requested test scope. Do not sacrifice quality just to reduce credits.
- Before publication run `node --test tests/*.test.cjs` and syntax checks. Confirm source commit, deployed shell version, installed version and actual device re-entry. Keep old plans/settings intact. Test time and day boundaries, resume, offline, denied GPS, incomplete feeds and stale data with fixtures. Never start a user's real journey or claim a stale all-clear during testing.
