"""UX 9.1. One JSON review on stdin. Eligibility never grants release permission."""
import datetime
import json
import math
import re
import sys

WEIGHTS = dict(ease=20, clarity=15, visual=15, competition=15, performance=10,
               accessibility=10, consistency=10, innovation=5)
DEVICE = ("voiceover", "large_text", "reduced_motion", "outdoors", "contrast", "touch")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def present(value):
    return isinstance(value, str) and value.strip().lower() not in (
        "", "tbd", "pending", "n/a", "unknown", "not tested", "unverified", "none", "skipped",
        "todo", "tbc", "placeholder", "not yet tested", "-", "?", "pass", "fail")


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def dated(value):
    try:
        return datetime.date.fromisoformat(value).isoformat() == value
    except (ValueError, TypeError):
        return False


def score(review):
    check(isinstance(review, dict), "Expected one review")
    for name in ("app", "build", "screen"):
        check(present(review.get(name)), "Missing " + name)
    mode = review.get("mode")
    if review["app"].lower() == "goforecast":
        check(mode in ("Photo", "Drone"), "Specify Photo or Drone separately")
    rows, issues, gaps = (review.get(k) for k in ("scores", "issues", "gaps"))
    check(isinstance(rows, dict) and set(rows) <= set(WEIGHTS), "Invalid categories")
    check(isinstance(issues, list) and isinstance(gaps, list) and all(
        isinstance(g, str) and g.strip() for g in gaps), "Supply issues and gaps")
    blocked, missing, points, details = [], [], {}, {}
    for i in issues:
        check(isinstance(i, dict) and i.get("severity") in ("critical", "significant", "minor")
              and present(i.get("finding")) and present(i.get("retest")), "Invalid issue")
        if i["severity"] != "minor":
            blocked.append(i["finding"])
    device = review.get("observed_build") == review["build"]
    if not device:
        missing.append("Verify the installed build")
    samples = None
    for key, limit in WEIGHTS.items():
        row = rows.get(key)
        if row is None:
            continue
        check(isinstance(row, dict), "Expected category object")
        value = row.get("points")
        check(number(value) and 0 <= value <= limit and value*2 == int(value*2),
              f"{key} needs whole or half points from 0 to {limit}")
        needs = []
        bound = limit
        def require(condition, note):
            if not condition:
                needs.append(note)
        def outcome(v, label):
            if not isinstance(v, dict):
                needs.append(label)
                return
            if v.get("status") == "fail":
                blocked.append(label + " failed")
            require(v.get("status") in ("pass", "fail") and present(v.get("observation")), label)
            if v.get("status") == "pass" and re.search(
                r"\b(?:fail(?:ed|ure)?|unverified|skipped|untested|pending|unchecked|tbd|todo|"
                r"placeholder|inconclusive|(?:not|never|isn['’]t|wasn['’]t|hasn['’]t been)\s+"
                r"(?:yet\s+)?(?:tested|checked|verified|run|performed|assessed|completed)|"
                r"(?:couldn['’]t|could not|unable to|didn['’]t|did not)\s+(?:check|test|verify|run))\b",
                str(v.get("observation")), re.I):
                needs.append(label + " has conflicting evidence")
        require(present(row.get("evidence")), "observation")
        if key in ("ease", "visual", "performance", "accessibility"):
            require(device, "installed build")
        if key == "ease":
            require(present(row.get("task")), "decision")
            require(type(row.get("steps")) is int and row["steps"] >= 0, "steps")
            require(number(row.get("seconds")) and row["seconds"] > 0, "observed time")
            outcome(row.get("completion"), "task completion")
            if isinstance(row.get("completion"),dict) and row["completion"].get("status")=="fail":
                bound = 0
        if key == "clarity":
            require(present(row.get("load")), "information load")
        if key == "competition":
            require(row.get("hands_on") is True and dated(row.get("date")) and
                    all(present(row.get(k)) for k in ("competitor", "task", "comparison")),
                    "dated hands-on same-task comparison")
        if key == "visual":
            require(present(row.get("baseline")) and present(row.get("viewport")), "same-size reference")
        if key == "performance":
            times = row.get("production_cold_seconds")
            valid = isinstance(times, list) and len(times)==5 and all(number(t) and t>0 for t in times)
            require(valid and row.get("runtime")=="production" and present(row.get("useful")),
                    "five production cold starts to usable controls")
            if valid and row.get("runtime")=="production":
                samples = times
                bound = 2 * sum(t < 2 for t in times)
                if max(times) >= 2:
                    blocked.append("Every production start must be under 2 seconds")
            outcome(row.get("responsive"), "responsiveness")
            if isinstance(row.get("responsive"), dict) and row["responsive"].get("status")=="fail":
                bound = 0
        if key == "accessibility":
            tests = row.get("checks")
            for name in DEVICE:
                outcome(tests.get(name) if isinstance(tests, dict) else None, name)
            if not needs:
                passed = sum(tests[n]["status"] == "pass" for n in DEVICE)
                bound = math.floor(20 * passed / len(DEVICE)) / 2
        if needs:
            missing.append(key + " needs " + ", ".join(needs))
        else:
            points[key] = min(value, bound)
            details[key] = row["evidence"]
    missing_keys = [k for k in WEIGHTS if k not in points]
    result = dict(engine="9.1", app=review["app"], build=review["build"], screen=review["screen"],
                  mode=mode, earned=points, evidence=details, unverified=missing_keys,
                  assessed_points=sum(WEIGHTS[k] for k in points), gaps=gaps+missing,
                  blocking_findings=blocked, sign_off_eligible=False)
    total = sum(points.values())
    if missing_keys or result["gaps"]:
        result["subtotal"] = total if points else None
    else:
        result.update(score_out_of_100=min(95, total) if blocked else total,
                      cap_applied=bool(blocked and total>95),
                      sign_off_eligible=not blocked and total>=95)
    if samples:
        result["production_cold_seconds"] = samples
        result["launches_under_two_seconds"] = sum(t<2 for t in samples)
    return result


if __name__ == "__main__":
    try:
        print(json.dumps(score(json.load(sys.stdin)), indent=2, ensure_ascii=False))
    except (ValueError, OverflowError) as error:
        sys.exit("Cannot score this evidence. " + str(error))
