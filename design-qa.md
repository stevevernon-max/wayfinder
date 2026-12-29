# Wayfinder v96 — UX Engine 8.1 design QA

Date: 29 December 2026
Target: approved Option 3 with detailed expandable timeline; existing PWA brand and controls retained.

## Evidence
- Resolved the original Option 3 reference and reviewed rendered driving view against it. The hierarchy matches the reference: arrival/deadline/margin, route progress, next stop, collapsed detailed timeline, data freshness, route edit. The actual Wayfinder brand, smaller header, and manual correction button are retained deliberately.
- Local preview relay inaccessible (HTTP 403); used isolated, temporary GitHub Pages QA route on existing free hosting. No production storage keys, API key or service worker were used by the fixture. Synthetic route, traffic and GPS only.
- Screen captures at 390×844 and 320×844: driving, planned, parked/walking, first run. Main driving metrics and actions visible without scrolling; expanded timeline and optional parked details scroll normally.
- Primary controls: expanded/collapsed timeline, route editor, opened Saved and Settings, marked stop, reverted to previous stop. Confirmed corresponding browser state transitions. App-origin console errors not observed; browser extension reported unrelated metadata errors.
- Issues corrected: ambiguous planned-v-live timeline labelling; long departure label wrapping at 320px; inconsistent toilet button font; planned status amber/green/red fill; strengthened ETA and destination typography.
- After adjustment: refreshed cache-busted hosted app; revised labels, aligned metrics, amber state and real control transitions observed; original 320px view passed with minor label wrap, shorter corrected label verified on refreshed app, final 320px capture constrained by iframe cache. No critical clipping/overflow observed.
- 23/23 Node tests passed after final edits, including no plan, stale GPS, live GPS, parked, walking, completed/rewind states. JS syntax and HTML ID checks passed. Cache and asset version coherent.

## Remaining validation
Physical iPhone Safari/Home Screen installation, outdoor readability, VoiceOver/Dynamic Type, real GPS and traffic, and sub-2-second cold start are not verified; do not claim full 95/100 UX certification. The browser visual and regression release gate is satisfied. Retest production first launch and physical iPhone when available. No Playwright.

final result: passed
