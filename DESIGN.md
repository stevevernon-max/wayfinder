# Wayfinder design system

Wayfinder is an arrival-by journey planner. Its visual identity remains dark, with blue for interaction and schedule times, green for on-time progress, amber for warnings and red for delays. Prefer Apple-inspired hierarchy, system typography, tabular times, 4/8px spacing, consistent outline icons, visible keyboard focus, and clear text alongside status colours. Aim for 44px touch targets without obscuring route names; test narrow widths and larger text.

## Preserve behaviour
Routing, TomTom traffic, live GPS, proportional stay/drive progress, walk-back and parked-car estimates, manual stop controls, facilities, trip import/export, local storage and offline installation must continue working. No new runtime dependencies or paid services.

## Release checks
Check JavaScript syntax, asset version consistency and route editing. Test planned, underway, parked, overdue and completed states; use mobile Safari and desktop browsers. Check keyboard operation, contrast, reduced motion, narrow layouts and real-device GPS. Follow UX Engine 9.0 in AGENTS.md. Use fixture-based tests and authorised manual checks. No Playwright, browser installation or automated Chrome launch. Record excluded device checks as unverified. Avoid introducing new network calls for cosmetic changes.
