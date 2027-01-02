"""Weather Intelligence 2.0. Read an offline JSON trial on stdin. Never changes app policy."""
import datetime as dt
import json
import math
import sys
from collections import defaultdict

UTC = dt.timezone.utc
HOUR = dt.timedelta(hours=1)


def require(ok, why):
    if not ok:
        raise ValueError(why)


def instant(value):
    t = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    require(t.tzinfo is not None, "Timezone required")
    return t.astimezone(UTC)


def text(value):
    require(isinstance(value, str) and value.strip() == value and value, "Expected a nonempty label")
    return value


def speed(x):
    require(x is None or (type(x) in (float, int) and math.isfinite(x) and x >= 0),
            "Use non-negative finite mph or null")
    return x


def decision(record, limit):
    wind, gust = speed(record.get("wind_mph")), speed(record.get("gust_mph"))
    if limit is None:
        value = record.get("suitable")
        require(value is None or type(value) is bool, "Use boolean or null for suitable")
        return value
    if wind is not None and gust is not None:
        return max(wind, gust) <= limit


def ratio(n, d):
    return round(n / d, 5) if d else None


def metrics(pairs):
    result = {"n": len(pairs)}
    for field in ("wind_mph", "gust_mph"):
        errors = [f[field] - o[field] for f, o, _, _ in pairs
                  if f.get(field) is not None and o.get(field) is not None]
        result[field] = dict(n=len(errors), bias=ratio(sum(errors), len(errors)),
                             mae=ratio(sum(map(abs, errors)), len(errors)))
    outcomes = [(p, y) for _, _, p, y in pairs if p is not None and y is not None]
    bad = sum(p and not y for p, y in outcomes)
    missed = sum(not p and y for p, y in outcomes)
    positives = sum(y for _, y in outcomes)
    offers = sum(p for p, _ in outcomes)
    result.update(unknown=len(pairs) - len(outcomes), decisions=len(outcomes),
                  recommended=offers, observed_suitable=positives, observed_unsuitable=len(outcomes)-positives,
                  false_favourable=bad, false_favourable_rate=ratio(bad, offers),
                  missed_exceedance_rate=ratio(bad, len(outcomes)-positives),
                  false_rejection=missed, false_rejection_rate=ratio(missed, positives))
    return result


def horizon(t):
    h = t.total_seconds() / 3600
    return "0-6h" if h <= 6 else "6-24h" if h <= 24 else "24-72h" if h <= 72 else "72h+"


def sensitivity(rows, base, candidate):
    # Remove a whole issue date together. Nearby stations and hours can be correlated.
    # Return worst candidate-minus-baseline changes in error counts, not a confidence interval.
    daily = defaultdict(lambda: [0, 0])
    for r in rows:
        day = instant(r[base][0]["issued"]).date()
        truth = r[base][3]
        daily[day][int(truth)] += int(r[candidate][2] != truth) - int(r[base][2] != truth)
    if len(daily) < 2:
        return None
    return {name: sum(changes) - min(changes)
            for name, changes in zip(("false_favourable", "false_rejection"), zip(*daily.values()))}


def assess(trial, now=None):
    now = now or dt.datetime.now(UTC)
    base, candidate = text(trial["baseline"]), text(trial["candidate"])
    require(base.casefold() != candidate.casefold(), "Two distinct forecasts required")
    names = (base, candidate)
    require(isinstance(trial["cases"], list), "Supply a list of cases")
    mode = trial["mode"]
    require(mode in ("wind-only", "Drone", "Photo", "Weather"), "Select one trial mode")
    limit = speed(trial.get("limit_mph"))
    require((mode == "wind-only" and limit and limit > 0) or
            (mode != "wind-only" and limit is None), "Use a limit only for wind-only trials")
    seen, groups, by_provider = set(), defaultdict(list), defaultdict(list)
    terrain_tags = {}
    unknown_obs = 0
    for row in trial["cases"]:
        station, terrain = text(row["station"]), text(row["terrain"])
        require(terrain_tags.setdefault(station, terrain) == terrain, "Inconsistent station terrain")
        start = instant(row["start"])
        require(start.minute == start.second == start.microsecond == 0 and start + HOUR <= now,
                "Use complete UTC hours in the past")
        key = (station, start)
        require(key not in seen, "Duplicate station hour")
        seen.add(key)
        require(isinstance(row["models"], dict), "Supply models by name")
        obs = row.get("observed") or {}
        if obs:
            require(text(obs["source"]).casefold() not in [n.casefold() for n in names], "Observation source must be independent")
            require(start + HOUR <= instant(obs["recorded"]) <= now, "Invalid observation time")
        truth = decision(obs, limit)
        unknown_obs += truth is None
        entries, leads = {}, {}
        for name in names:
            forecast = row["models"].get(name) or {}
            if forecast:
                issued, captured = instant(forecast["issued"]), instant(forecast["captured"])
                require(issued <= captured < start, "Forecast must have been recorded before the hour")
                leads[name] = horizon(start - issued)
            entries[name] = (forecast, obs, decision(forecast, limit), truth)
            by_provider[name].append(entries[name])
        if truth is None or not all(entries[n][2] is not None for n in names):
            continue
        lead = leads[base] if leads[base] == leads[candidate] else leads[base]+" vs "+leads[candidate]
        for group in ("all", "station/"+station, "terrain/"+terrain, "lead/"+lead):
            groups[group].append(entries)

    blockers = []
    if trial.get("prospective") is not True or trial.get("independent") is not True:
        blockers.append("Require prospective forecasts and verified independent observations")
    if len(groups["all"]) != len(seen):
        blockers.append("Incomplete matched decisions")
    if mode == "wind-only":
        blockers.append("Surface proxy only, no app decision validation")
    reports = {}
    for group, rows in sorted(groups.items()):
        summary = {n: metrics([r[n] for r in rows]) for n in names}
        days = min(len({instant(r[n][0]["issued"]).date() for r in rows}) for n in names)
        a, b = summary[base], summary[candidate]
        worst = sensitivity(rows, base, candidate)
        reports[group] = {"matched_hours": len(rows), "issue_days": days,
                          "worst_delta_excluding_one_baseline_day": worst,
                          "disagreements": sum(r[base][2] != r[candidate][2] for r in rows),
                          "models": summary}
        if days < 30 or min(a["observed_suitable"], a["observed_unsuitable"]) < 30:
            blockers.append(group + " lacks 30 issue days or 30 examples of each outcome")
        if any(b[k] > a[k] for k in ("false_favourable", "false_rejection")):
            blockers.append(group + " decision regression")
        if group == "all" and worst and (max(worst.values()) > 0 or min(worst.values()) >= 0):
            blockers.append("Improvement depends on a single baseline date")
        for field in ("wind_mph", "gust_mph"):
            if (mode == "Drone" or a[field]["n"] or b[field]["n"]) and min(a[field]["n"], b[field]["n"]) < len(rows):
                blockers.append(group + " missing " + field)
            if a[field]["n"] == b[field]["n"] == len(rows) and rows and b[field]["mae"] > a[field]["mae"]:
                blockers.append(group + " worse " + field + " MAE")
    overall = reports["all"]["models"]
    if not any(overall[candidate][k] < overall[base][k] for k in ("false_favourable", "false_rejection")):
        blockers.append("No paired decision improvement")
    return dict(engine="Weather Intelligence 2.0", mode=mode, limit_mph=limit,
                expected=len(seen), unknown_observation=unknown_obs,
                coverage={n: metrics(by_provider[n]) for n in names}, paired=reports,
                blockers=blockers, review_ready=not blockers, auto_promote=False)


if __name__ == "__main__":
    try:
        report = assess(json.load(sys.stdin))
        print(json.dumps(report, indent=2, allow_nan=False))
        sys.exit(0 if report["review_ready"] else 2)
    except (ValueError, KeyError, TypeError, OverflowError, AttributeError) as exc:
        sys.exit("Invalid trial: " + str(exc))
