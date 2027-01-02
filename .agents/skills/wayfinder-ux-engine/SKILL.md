---
name: wayfinder-ux-engine
description: Apply UX Engine 9.1 to Wayfinder for screen design, wording, interaction, prototypes, accessibility, device testing and evidence-based UX scores.
---

# Wayfinder UX Engine 9.1

Apply the change-only scope in AGENTS.md first. Select just the criteria affected by this diff. Reuse approved components and existing evidence for routine changes. Skip routine mockups unless requested. Reserve extensive competitor research for major designs or requested comparisons. Use the project release steps when authorised. Keep unrelated flows, cold starts and rescoring out of routine retests.

Follow the project rules in AGENTS.md and the latest approved design. Use DESIGN.md for component rules. Keep the existing routing, location and offline behaviour. Historical benchmark reports are evidence for their dated builds only.

## UX Engine 9.1 review

Use this workflow for visible changes, prototypes, UX audits and release reviews. Keep the latest approved design and apply changes only within the requested scope. Keep Engineering Reliability 1.1 separate. Follow existing non-UX verification, data integrity, cost and deployment rules.

1. **Set the task.** Name the user’s decision, the screen and the success check. Identify the build, state and approved baseline. Reuse relevant dated evidence for small fixes. For a major new direction, compare the same task in 3–5 relevant products. Start with Pixlpin when a new reference is useful. Use free public product documentation, app listings or existing approved examples when unavailable. Record date, source, observed interaction, original adaptation and how to test it. A concept or screenshot cannot prove speed, accessibility or hands-on performance.
2. **Choose a design method.** Use Product Design for flow review, Figma for precise components or motion references, or MagicPath for an interactive prototype. Use one primary method. Show 3–5 genuinely different options and a recommendation when a substantial design is undecided. Use Goop only for optional layout ideas in a separate draft. Keep the approved brand. For a routine fix or approved design, go straight to the relevant checks.
3. **Review the implementation.** Compare approved and proposed states at the same size. Use Impeccable’s web or native review guidance for hierarchy, alignment, contrast, typography, redundant cards, wrapping and loading, empty, stale, offline, denied and failure states. Check tokens against the existing theme. Confirm alleged misalignment visually where possible. Use Expo Design Systems on Expo screens. Follow Apple HIG for native behaviour. If a tool is unavailable or requires payment, browser automation or uploads, use the same checks on source and authorised captures. Record the actual method.
4. **Check the phone experience.** Keep the primary decision and controls visible in approved one-screen layouts at normal size. Check compact and standard iPhones, safe areas, legibility outdoors, 44 pt native or 44 CSS px web touch areas, keyboard and VoiceOver order, status cues beyond colour, Dynamic Type, reduced motion and focus return. At enlarged text allow vertical reflow instead of clipping. Check tabs, Back, swipe, sheet dismissal, scroll position, interrupted requests, refresh and foreground return. Preserve selection across screens.
5. **Verify and report.** Compare the source, published build and installed version when applicable. Prefer the actual iPhone via Mirroring for authorised device checks. Identify source checks, simulations, recordings and direct observations separately. For each material finding record severity, evidence and a specific retest. On repeat review say which findings are resolved, remain or have appeared. Tie score changes to observations. Do not infer a fix from a changed file.

Use free resources only. No paid trials, Mobbin calls, automated Chrome launches, Playwright (including indirect scripts or CI), browser installs or scheduled scans. Keep private captures, coordinates, keys and account data out of external tools. Use fixtures for state changes. Do not start a real trip, send alerts, make purchases or alter saved data in a review.

### Scoring and release evidence

Award only points backed by evidence for the current build. Record earned points and supporting observations in each assessed category. Mark missing categories unverified, list the outstanding checks and report the subtotal over assessed points only. Never extrapolate a partial result to 100 or reuse an old score as a new observation.

| Category | Points | Evidence for assessment |
| --- | ---: | --- |
| Ease of use | 20 | Task completion, unnecessary steps, recovery and return path |
| Clarity | 15 | Identify the next action, time, status, uncertainty and data freshness |
| Visual design | 15 | Actual screen hierarchy, alignment, spacing, readability and overflow |
| Competitive advantage | 15 | Hands-on comparison of the same task, with dated evidence |
| Performance | 10 | Five measured production cold starts to useful content and controls, plus responsiveness. Report each time against the under-two-second target |
| Accessibility | 10 | VoiceOver, large text, reduced motion, outdoor readability, contrast and touch checks |
| Consistency | 10 | Shared controls, language, tokens and state across related screens |
| Innovation | 5 | Observed task benefit from a distinctive feature |

Apply the 95/100 target to each fully assessed screen. A significant issue makes a primary task confusing, unreliable, substantially harder or inaccessible. A critical issue blocks the task or risks a consequential wrong decision. With any unresolved significant or critical usability or accessibility issue, cap the screen at 95/100 and withhold sign-off even at the cap. Identify the issue and require a retest. Never average it away. Missing material checks also withhold sign-off. Keep the eight Engineering Reliability checks separate. A UX score never authorises release.

## Wayfinder

Test whether a driver can see the next stop, arrival time and margin at a glance. Preserve the adaptive vertical timeline with the most recent passed stop and upcoming stops, a single compact action row and no horizontal scrolling. Keep the journey overview on one screen at default size. Show snow gate information only for the planned route. Use synthetic journeys and GPS traces to check planned, moving, parked, resumed, off-route, stale and denied states, including the departure date boundary. Preserve manual corrections, saved trips and routing limits. Keep Wayfinder out of native iPhone retests unless explicitly requested. Mark device-only criteria unverified when excluded.

### Calculate a score

Run `python3 -B scripts/score.py` in this directory with one JSON object on stdin for each app, build, screen and mode. For GoForecast always separate Drone and Photo. Use this 9.1 scorer in preference to previous copies. Keep a dated, private observation log for this exact build. Store no credentials, personal coordinates, real reminders or screenshots in a public repository.

Begin with an observed task on the current device. Record the starting state, viewport, time to the correct decision, taps, extra actions, errors, limiting factor and recovery. Separate observer measurements from actual user comprehension. Compare the approved baseline at the same dimensions and text scale. Identify competing calls to action, repeated information and colour-only status. Check sunlight and accessibility separately. Inspect the actual theme before proposing UI changes. For opaque colours run `python3 -B ../../engines/contrast.py 34495E 1D405B --graphic`. Use 3:1 for meaningful graphics and 4.5:1 for ordinary text as review thresholds. Check transparency, maps, labels and alternatives on the device. A source ratio alone does not establish compliance.

Provide `app`, `build`, `screen`, `mode`, `scores`, `issues` and `gaps`. Record `observed_build` independently on the device. Omit untested categories. Use whole or half points with concrete evidence. Record every adverse finding with severity, finding and retest. Record outstanding material checks in gaps. This example uses fictional data.

```json
{"app":"Example","build":"sample","screen":"Summary","mode":"Default","scores":{"clarity":{"points":12,"evidence":"Selected time and status visible. Update age takes a tap.","load":"One action and a secondary status"}},"issues":[],"gaps":["Return after interruption"]}
```

Use these additional fields within each scored category. An outcome is an object with `status` set to pass, fail or unverified and a specific `observation`. A placeholder or boolean cannot demonstrate a pass.

- `ease` requires task, steps, seconds and a completion outcome. A failed primary task earns zero. For substantive changes compare the original and revised steps and decision time.
- `clarity` requires load, describing competing decisions and how quickly the next action is apparent.
- `visual` requires baseline and viewport. Verify layout, typography and wrapping against the approved reference.
- `competition` requires hands_on true, date in YYYY-MM-DD format, competitor, task and comparison for the same real journey. Documentation is background only.
- `performance` requires runtime production, useful describing the stopping condition, five production_cold_seconds and a responsive outcome. Use the same five starts across views of the same launch path where applicable, measuring each screen's interaction separately. Award at most two points per run under two seconds. Failed responsiveness earns zero. An Expo reload cannot count.
- `accessibility` requires checks with outcomes for voiceover, large_text, reduced_motion, outdoors, contrast and touch. Limit points to the passing fraction rounded down to the nearest half point.
- `consistency` and `innovation` require evidence of matched states or observed task benefits respectively.

Always inspect evidence manually. A missing check, an unverified build or an incomplete category precludes a full rating. Never convert a subtotal to a percentage. A failed essential check blocks sign-off even if the reviewer forgot to add an issue. Subtotals carry no approval. Compare prior findings by identifier, record regressions and keep the eight engineering checks separate. A release requires its own authorisation.
