# Engineering Reliability 1.1 and Performance 1.1

Run from the project root with the existing Node installation. Use only affected checks. Keep the existing release helper, authorisation, accessibility and safety requirements. Use fixtures for failures. Preserve real alerts, journeys, data and settings.

## Review the change

1. Run `node .agents/engines/reliability.mjs impact` for the working diff, or add a reviewed base SHA for a longer diff. Review suggested tests, direct consumers, untracked files and native, service or asset changes. Inspect runtime links, global scripts, generated bundles and skipped files by hand. A configuration or dependency change may require rebuilding even if the client label is unchanged.
2. After version preparation and review, stage just the intended batch. Capture `node .agents/engines/reliability.mjs review` as private JSON outside the tracked tree. Keep the original snapshot with the reviewed diff. Run focused checks and make the authorised commit.
3. Immediately before a normal fast-forward release to main, feed the snapshot to `node .agents/engines/reliability.mjs guard` through stdin. It checks the exact staged tree, single parent, tracked edits and current remote main via a read-only Git query. If unavailable, verify through the existing connector or leave unverified. Reconcile concurrent work and repeat only affected steps. Never force-push. An accepted guard cannot exclude a race after the check.
4. Follow the repository release steps. Verify source, provider, live service, local sync, then installed version separately as applicable. An existing Git release log or deployment receipt can supply evidence for its own stage only.

## Record observations

Pipe one JSON object to `node .agents/engines/reliability.mjs record`. Use the full intended commit in `sha`, anonymous `scenario`, `device`, `checkId` referring to actual evidence, and `runtime` of production, expo, source or fixture. Keep device class, relevant OS, network profile and scenario consistent for comparisons. Supply the affected names in `scope`. The following example uses invented figures for format only.

```json
{"sha":"<full intended commit>","scenario":"today-photo-wifi","device":"iphone-standard","checkId":"sample-1","runtime":"production","scope":["startup","offline","recovery"],"productionUsefulSeconds":[1.5,1.3,1.4,1.1,1.2],"build":"7","installed":"7","checks":{"responsive":"pass","offline":"pass","recovery":"pass"}}
```

- Select from the eight areas of correctness, data integrity, recovery, timing, accessibility, privacy, regression and release verification. Use `pass` or `fail` for scoped `checks` named `correctness`, `integrity`, `recovery`, `accessibility`, `privacy`, `regression`, `responsive`, `weakNetwork`, `offline`, `stale` or `interrupted`. Simulate dropped requests, old data and delayed responses. Verify preserved selection, visible age and uncertainty, retry and current data on recovery.
- For startup changes and performance reviews, include `startup` and record all five production cold launches until useful content and controls are usable. Each must be below two seconds. Include `responsive` and both expected `build` and observed `installed` labels. Separate optional `providerMs`, `interactionMs` and `endToEndMs`. Never count bundling, cached views or API timings as production launches.
- Include affected release stages in scope. The tool compares `local` HEAD automatically and user-supplied observed full SHAs `main`, `published` and `mac` against `sha`. Compare `installed` against `build`, and `observedWorker` against `worker` using the scope name `worker`. Use independent identifiers as strings. Match a Worker version with a health response and deployed content where possible. Omit unknown values. Never invent evidence or pass secrets, identifiers for people, raw coordinates or URLs.
- Results append to the private Git metadata file `engineering-1.1.jsonl`. Review changed verdicts, previous comparable launch median and worst change. A slowdown calls for focused investigation. Exit status 1 indicates failure, 2 missing evidence or verification error, and 0 only the declared checks passed. Recorded measurements are supplied by the tester. No command grants release or UX sign-off.

When changing this helper run `node --test .agents/engines/reliability.test.mjs`. Tests use only temporary Git fixtures.
