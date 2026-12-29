# UX Engine 8.1 — Wayfinder v96 competitive review
29 December 2026 — scope: a fixed arrival deadline, multiple intermediate stops, and time spent away from the car.

## Evidence
23/23 Node regression checks passed. Hosted mobile-sized browser inspection (390×844 and 320×844, synthetic journey and GPS) and primary control walkthrough. Physical iPhone, outdoor luminance, VoiceOver, real provider accuracy and cold-start performance remain unverified. No Playwright.

## Relevant leading products (documented features, not a controlled live app usability study)
- Apple Maps: up to 14 stops, route reorder and native navigation. https://support.apple.com/en-ie/guide/iphone/-iph837d13d03/ios
- Google Maps: up to 9 stops including destination, live traffic/navigation, saved trips and departure reminders. https://support.google.com/maps/answer/144339/get-directions-amp-show-routes-android?co=GENIE.Platform%3DiOS&hl=en-GB ; https://support.google.com/maps/answer/3273406?co=GENIE.Platform%3DiOS&hl=en-en ; https://support.google.com/maps/answer/7565193?co=GENIE.Platform%3DiOS&hl=en
- Waze: arrival-time planning with traffic-aware departure reminders, but one intermediate stop on the active route; its documented planner cannot add stops during advance planning. https://support.google.com/waze/answer/6378906?co=GENIE.Platform%3DDesktop&hl=en ; https://support.google.com/waze/answer/6262564?hl=en-GB
- Wanderlog: itinerary travel times by mode and Pro route optimization. https://help.wanderlog.com/hc/en-us/articles/5159565134875-See-time-and-distance-between-places ; https://help.wanderlog.com/hc/en-us/articles/13545624787867-Optimize-route
- Roadtrippers: flexible waypoints, discovery, route control, dated itinerary. https://roadtrippers.com/get-started/
- Pixlpin reference catalog: https://pixlpin.com/designs/app/travel ; https://pixlpin.com/screens/map?platform=mobile
- Apple HIG: https://developer.apple.com/design/human-interface-guidelines/accessibility?changes=_6

## Evidence-limited score
Professional heuristic assessment, not objective measured user satisfaction or final 100-point score.
- Ease of use 17/20: clear dashboard and expandable content, route creation and controls; parking secondary information still scrolls, no complete field trial.
- Clarity 14/15: ETA, margin, deadline, confidence, next stop, planned timeline. Actual outdoor glanceability unmeasured.
- Visual excellence 13/15: reference hierarchy and responsive mobile-size check; native-device polish and accessibility settings untested.
- Competitive advantage 12/15: deadline-led multi-stop dwell planning, walk-back estimates; other leaders offer broader navigation, route discovery, alerts and optimization.
- Performance pending /10: cold start and runtime on iPhone not measured.
- Accessibility 8/10: text status alongside color, large key actions, reduced-motion CSS; no device VoiceOver, large-text or outdoor test.
- Consistency 9/10: planned/driving/parked/empty states share established presentation; some legacy route settings remain.
- Innovation 4/5: practical combination of deadline, dwell and walk-back tracking; not a claim no competitor offers these features.

Subtotal 77/90 = approximately 86% of assessed points. Final score pending the performance category and real device checks. Full competitor numerical scores not assigned without like-for-like testing.

## Priority next steps
1. Real iPhone cold-start, real GPS/traffic route and offline/recovery tests.
2. VoiceOver, Dynamic Type, sunlight, reduced-motion and touch-target audit.
3. Test departure reminders and safe low-distraction parked/driving workflows, respecting PWA notification limitations.
4. Improve route editing ergonomics and long-stop labels; measure actual user task completion.
