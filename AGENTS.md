# Wayfinder project instructions

## Default for every app change

- Apply UX Engine 9.1 and Engineering Reliability 1.1 in proportion to the change. Reuse approved UI, components, decisions and evidence. Use standard reasoning for routine edits and deeper reasoning for complex or risky work. Recommend a stronger model only when helpful. Skip routine mockups unless requested. Reserve extensive competitor research for major designs and requested comparisons.
- **Retest only what changed.** Map the diff to affected behaviour and directly affected dependencies. Select the smallest matching tests and states. Repeat only for failures or new edits. Treat later checklists as a menu. No unrelated suites, whole-app passes, rescoring or repeated cold starts. Keep necessary correctness, accessibility and safety checks on affected paths. For tools and docs test the changed workflow, never unrelated screens.
- Free tools and providers only. No Playwright, including indirect scripts or CI. No automated Chrome launches. Use fixtures and preserve saved data. No real journeys, alerts or purchases.
- Batch related approved edits into one reviewed commit and one authorised deployment. Follow [the release steps](.agents/RELEASE.md) by default. Automate version preparation and bounded status checks. Confirm the exact build before any in-scope phone test. Record actual times, affected checks and any unknowns. A recommendation or preview request alone grants no permission to publish.

### Current defaults for app development

Use **UX Engine 9.1**, **Engineering Reliability 1.1**, **Performance & Reliability 1.1** and, wherever weather influences a recommendation, **Weather Intelligence 2.0**. These replace previous versions. Retain the approved product decisions and protection of real data. Apply only relevant checks for the current change. No paid tools, trials, Playwright, automated Chrome or surprise production actions.

- Use [the reliability guide](.agents/engines/reliability.md) and the existing [release steps](.agents/RELEASE.md). Run `node .agents/engines/reliability.mjs impact` before selecting targeted checks. Reconcile direct consumers, dynamic dependencies and actual device states. Record baseline, evidence and unresolved regressions. Before a direct release bind the staged review to the intended parent and use the concurrency guard.
- Check source, local sync, deployed code, service assets and observed phone build independently where applicable. Record missed or unverified stages honestly. For startup work and full launch reviews require five production cold starts under two seconds each to usable content and controls. Report provider latency, isolated component loads and end-to-end timings separately. Exercise weak network, interrupted requests, stale responses and recovery in fixtures when affected.
- For formal ratings use the repository's 9.1 scorer. Measure decision steps and elapsed time, information load, same-size visual changes, accessibility and dated real comparisons where available. Preserve unanswered checks and withhold sign-off on significant defects. No routine rescoring.
- Use [the weather protocol](.agents/engines/weather.md) for weather-dependent rule changes. Match captured forecasts with independent observed outcomes by source, station, terrain and lead. Report uncertainty, bias, mean absolute error and both types of decision error. Use the documented 30-day review defaults for candidate changes and keep partial evidence exploratory. Never alter production weights, thresholds or recommendations automatically.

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

## UX Engine 9.1 and Engineering Reliability 1.1
- Use [UX Engine 9.1](.agents/skills/wayfinder-ux-engine/SKILL.md) for visible changes, audits, mockups and scoring. Keep the native iPhone checks from 8.3. Report evidence gaps and apply the 95/100 ceiling and sign-off block to unresolved significant or critical usability and accessibility defects. Use the included offline scorer per screen when scoring. Use the approved route overview and vertical timeline. Keep Wayfinder excluded from native retesting until requested.
- Preserve existing product/design rules. Reuse current competitive evidence, test task clarity, visible freshness and uncertainty, and evaluate against the 95/100 aspirational UX target with evidence (do not score untested dimensions).
- Free providers only; no Playwright or direct/headless Chrome launches. Use real iPhone checks when included in the requested test scope. Do not sacrifice quality just to reduce credits.
- Run syntax checks on changed code and select relevant files or cases with `node --test --test-name-pattern="affected case" tests/affected.test.cjs` using actual case and file names. Confirm the source and deployed build. Only check device re-entry on request. Keep old plans/settings intact. Test time and day boundaries, resume, offline, denied GPS, incomplete feeds and stale data with fixtures. Never start a user's real journey or claim a stale all-clear during testing.
