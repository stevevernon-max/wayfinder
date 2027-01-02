# Weather Intelligence 2.0

Use this offline review only for changed weather decisions. Keep the app, user thresholds, providers and production data untouched. Use Python 3.9+ and only public station IDs or opaque aliases. Run `python3 -B weather.py < trial.json` from the script folder. Exit 0 permits human review, 2 holds, 1 indicates invalid input. Test with `python3 -B test_weather.py`.

## Evidence

Predeclare the sites, terrain tags, issue cycles, decision rules, units, model versions, forecast lead times and outcome criteria. Use the complete expected roster, including missed forecasts and absent reports. Keep a private manifest of original captures and timestamps. Independently check licence, source, station alignment, quality flags, times, altitude, units, missing fields and coverage before certifying the two booleans. The script cannot prove provenance or detect omitted cases.

Use one JSON document per homogeneous trial and mode. Each case joins the named forecasts and an independent report for the same station, height and exact UTC hour beginning at `start`. Wind is sustained speed at the end of the hour. Gust is the peak during the hour. Identify endpoint approximations separately and use them for research only. Never substitute a surface station for flight altitude or a neighbouring town. Never fill a missing reading with zero. Give an absent report or model a null value. Use timezone-aware timestamps. Issue and capture must precede the target hour. In these synthetic data the inputs are intentionally insufficient for review.

```json
{"mode":"wind-only","limit_mph":25,"baseline":"A","candidate":"B",
 "prospective":false,"independent":false,"cases":[
 {"station":"S1","terrain":"coastal","start":"2026-11-01T11:00Z",
  "observed":{"source":"external station","recorded":"2026-11-01T12:05Z","wind_mph":9,"gust_mph":28},
  "models":{
   "A":{"issued":"2026-11-01T00:00Z","captured":"2026-11-01T04:00Z","wind_mph":9,"gust_mph":23},
   "B":{"issued":"2026-11-01T00:00Z","captured":"2026-11-01T04:00Z","wind_mph":11,"gust_mph":null}}}]}
```

For `wind-only`, specify a positive research limit. Both readings must be present and within that limit for a favourable surface result. For `Drone`, `Photo` or `Weather`, omit the limit and add `suitable` to each forecast and observation. Supply true, false or null for unknown. Use actual recorded decisions and independently adjudicated outcomes with the same time, activity and profile. Mark incomplete, uncertain, stale or disputed evidence unknown. Drone trials require wind and gust values. A weather rating never establishes permission to fly.

## Interpretation

Read provider-specific coverage first. Compare only the paired cohort with known decisions on both sides and an observed outcome. Inspect station, terrain and lead results separately. Lead buckets use issue to start, upper bound included through 6, 24 and 72 hours. Different model leads appear in baseline then candidate order. Bias is forecast minus observation. MAE is mean absolute error in mph. False favourable rate divides incorrect offers by all offers. Missed exceedance rate divides incorrect offers by observed unsuitable hours. False rejection rate divides rejected suitable hours by all observed suitable hours. Missing denominators remain null.

Conservative review defaults require prospective independent evidence, complete pairs, at least 30 issue dates and 30 suitable and 30 unsuitable outcomes per assessed group. Hold if either decision error count or measured MAE worsens in any group. Require overall decision improvement that survives dropping any one baseline issue date. This sensitivity test cannot establish statistical significance or independence between hourly readings. Check provider disagreement, weather regimes, seasonal coverage, deployment representativeness and uncertainty before recommending a change. Surface screens always hold. No score changes production automatically.
