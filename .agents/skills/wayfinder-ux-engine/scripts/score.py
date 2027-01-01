"""Score one observed screen. Read JSON from stdin. No file writes or network calls."""
import json
import math
import sys

WEIGHTS = dict(ease=20, clarity=15, visual=15, competition=15, performance=10,
               accessibility=10, consistency=10, innovation=5)
DEVICE = ("voiceover", "large_text", "reduced_motion", "outdoors", "contrast", "touch")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def present(value):
    return isinstance(value, str) and bool(value.strip())


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def score(review):
    check(isinstance(review, dict), "Expected one review object")
    for name in ("app", "build", "screen"):
        check(present(review.get(name)), "Missing " + name)
    rows = review.get("scores")
    check(isinstance(rows, dict), "Provide scores as a JSON object")
    check(set(rows) <= set(WEIGHTS), "Unknown score key")
    missing = []
    points = []
    coverage = 0
    for key, limit in WEIGHTS.items():
        row = rows.get(key)
        if row is None:
            missing.append(key)
            continue
        check(isinstance(row, dict), "Expected an object for " + key)
        value = row.get("points")
        check(number(value) and 0 <= value <= limit and value * 2 == int(value * 2),
              f"{key} must use 0 to {limit} in whole or half points")
        check(present(row.get("evidence")), "Missing evidence for " + key)
        if key == "competition":
            check(row.get("hands_on") is True, "Hands-on comparison required")
        if key == "performance":
            times = row.get("production_cold_seconds")
            check(isinstance(times, list) and len(times) == 5 and
                  all(number(t) and t > 0 for t in times), "Record five production launches")
        if key == "accessibility":
            tests = row.get("checks")
            check(isinstance(tests, dict) and all(present(tests.get(t)) for t in DEVICE),
                  "Record each accessibility check")
        coverage += limit
        points.append(value)
    issues = review.get("issues")
    gaps = review.get("gaps")
    check(isinstance(issues, list) and isinstance(gaps, list) and all(map(present, gaps)),
          "Supply issues and outstanding material checks as lists")
    blocked = []
    for issue in issues:
        check(isinstance(issue, dict) and issue.get("severity") in ("critical","significant","minor")
              and present(issue.get("finding")) and present(issue.get("retest")),
              "Each open issue needs severity, finding and retest")
        if issue["severity"] != "minor":
            blocked.append(issue["finding"])
    total = sum(points)
    complete = not missing and not gaps
    result = {k:review[k] for k in ("app","build","screen")}
    result.update(assessed_points=coverage, unverified=missing, gaps=gaps,
                  blocking_findings=blocked, sign_off_eligible=False)
    if not missing:
        result["score_out_of_100"] = min(95, total) if blocked else total
        result["cap_applied"] = bool(blocked and total > 95)
        result["sign_off_eligible"] = complete and not blocked and total >= 95
    else:
        result["subtotal"] = total if coverage else None
    if rows.get("performance"):
        times = rows["performance"]["production_cold_seconds"]
        result["launches_under_two_seconds"] = sum(t < 2 for t in times)
    return result


if __name__ == "__main__":
    try:
        print(json.dumps(score(json.load(sys.stdin)), indent=2, ensure_ascii=False))
    except (ValueError, OverflowError) as error:
        sys.exit("Cannot score this evidence. " + str(error))
