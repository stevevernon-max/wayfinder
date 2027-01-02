import datetime as dt
import unittest

from weather import UTC, assess

NOW = dt.datetime(2026, 9, 1, tzinfo=UTC)


def fixture(days=1, mode="Drone"):
    trial = dict(mode=mode, baseline="A", candidate="B", prospective=True, independent=True, cases=[])
    for d in range(days):
        issue = NOW - dt.timedelta(days=d+1)
        for suitable in (True, False):
            start = issue + dt.timedelta(hours=1 if suitable else 2)
            obs = dict(source="station archive", recorded=(start+dt.timedelta(hours=1)).isoformat(),
                       suitable=suitable, wind_mph=9, gust_mph=12 if suitable else 33)
            def model(better):
                return dict(issued=issue.isoformat(), captured=issue.isoformat(),
                            suitable=suitable if better else not suitable, wind_mph=9 if better else 11,
                            gust_mph=obs["gust_mph"] if better else (30 if suitable else 11))
            trial["cases"].append(dict(station="W", terrain="coastal", start=start.isoformat(),
                                       observed=obs, models={"A":model(False), "B":model(True)}))
    return trial


class TestWeather(unittest.TestCase):
    def test_bias_error_and_matched_decisions(self):
        report = assess(fixture(), NOW)
        old = report["paired"]["all"]["models"]["A"]
        self.assertEqual(old["wind_mph"]["mae"], 2)
        self.assertEqual(old["gust_mph"], dict(n=2, mae=20, bias=-2))
        self.assertEqual(old["false_rejection_rate"], 1)
        self.assertEqual(old["false_favourable_rate"], 1)
        self.assertEqual(set(report["paired"]), {"station/W","terrain/coastal","lead/0-6h","all"})
        self.assertFalse(report["review_ready"])

    def test_missing_is_unknown(self):
        trial = fixture()
        trial["cases"][0]["models"].pop("B")
        report = assess(trial, NOW)
        self.assertEqual(report["coverage"]["B"]["unknown"], 1)
        self.assertEqual(report["paired"]["all"]["matched_hours"], 1)
        self.assertIsNone(report["coverage"]["B"]["false_favourable_rate"])
        trial["cases"][1]["observed"] = None
        report = assess(trial, NOW)
        self.assertEqual(report["unknown_observation"], 1)
        self.assertEqual(report["paired"]["all"]["matched_hours"], 0)
        self.assertFalse(report["review_ready"])

    def test_surface_only(self):
        trial = fixture(30, "wind-only")
        trial["limit_mph"] = 20
        trial["cases"][0]["models"]["B"]["gust_mph"] = None
        trial["cases"][1]["observed"]["wind_mph"] = 0
        report = assess(trial, NOW)
        self.assertEqual(report["coverage"]["B"]["unknown"], 1)
        self.assertEqual(report["coverage"]["B"]["wind_mph"]["n"], 60)
        self.assertIn("Surface proxy only, no app decision validation", report["blockers"])

    def test_reject_lookahead_invalid_values_and_duplicates(self):
        for key, value in (("captured", NOW.isoformat()), ("issued","2026-01-01T09:00"),
                           ("gust_mph",-1), ("wind_mph",True), ("wind_mph",float("nan")), ("suitable",1)):
            trial = fixture()
            trial["cases"][0]["models"]["B"][key] = value
            with self.assertRaises(ValueError):
                assess(trial, NOW)
        trial = fixture()
        trial["cases"].append(trial["cases"][0])
        with self.assertRaises(ValueError):
            assess(trial, NOW)

    def test_independence(self):
        trial = fixture(30)
        trial["independent"] = False
        self.assertFalse(assess(trial, NOW)["review_ready"])
        trial["cases"][0]["observed"]["source"] = "a"
        with self.assertRaises(ValueError):
            assess(trial, NOW)

    def test_health_gate_and_regression(self):
        trial = fixture(30)
        report = assess(trial, NOW)
        self.assertTrue(report["review_ready"])
        self.assertFalse(report["auto_promote"])
        trial["cases"][0]["models"]["B"]["gust_mph"] = None
        self.assertFalse(assess(trial, NOW)["review_ready"])
        trial = fixture(30, "Photo")
        trial.update(baseline="B", candidate="A")
        self.assertIn("all decision regression", assess(trial, NOW)["blockers"])

    def test_gain_depends_on_one_day(self):
        trial = fixture(30)
        for row in trial["cases"][2:]:
            row["models"]["A"] = row["models"]["B"]
        self.assertIn("Improvement depends on a single baseline date", assess(trial, NOW)["blockers"])

    def test_empty_missing_or_inconsistent(self):
        self.assertFalse(assess(fixture(0), NOW)["review_ready"])
        trial = fixture(30)
        trial["cases"][0]["terrain"] = "mountain"
        with self.assertRaises(ValueError):
            assess(trial, NOW)


if __name__ == "__main__":
    unittest.main()
