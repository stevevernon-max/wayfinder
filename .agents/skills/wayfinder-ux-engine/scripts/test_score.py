"""Artificial inputs only. These checks never exercise the live app."""
import unittest
from score import score, WEIGHTS, DEVICE


def fixture():
    rows = {k:dict(points=v,evidence="test observation") for k,v in WEIGHTS.items()}
    ok = dict(status="pass", observation="test action completed")
    rows["ease"].update(task="read",steps=0,seconds=1.4,completion=ok.copy())
    rows["clarity"].update(load="One decision")
    rows["competition"].update(competitor="reference",date="2026-01-02",task="read",
                               hands_on=True,comparison="fewer taps")
    rows["performance"].update(production_cold_seconds=[1,1,1,1,1],runtime="production",
                               useful="usable content",responsive=ok.copy())
    rows["visual"].update(viewport="390pt",baseline="approved layout")
    rows["accessibility"].update(checks={k:ok.copy() for k in DEVICE})
    return dict(app="example",build="fixture",observed_build="fixture",
                screen="Home",scores=rows,issues=[],gaps=[])


class ScoreTest(unittest.TestCase):
    def test_complete(self):
        self.assertTrue(score(fixture())["sign_off_eligible"])

    def test_slow(self):
        for times in [[4]*5,[1,1,1,1,2]]:
            r=fixture()
            r["scores"]["performance"]["production_cold_seconds"]=times
            s=score(r)
            self.assertFalse(s["sign_off_eligible"])
            self.assertLessEqual(s["score_out_of_100"],95)
            self.assertEqual(s["earned"]["performance"],2*times.count(1))
            self.assertEqual(s["launches_under_two_seconds"],times.count(1))

    def test_accessibility(self):
        for name in DEVICE:
            for value in [None,"pass","not tested",dict(status="fail",observation="No focus"),
                          dict(status="pass",observation="Failed to reach tab")]:
                r=fixture()
                r["scores"]["accessibility"]["checks"][name]=value
                self.assertFalse(score(r)["sign_off_eligible"])

    def test_conflicting_pass(self):
        for phrase in ["VoiceOver not yet tested", "Not verified", "VoiceOver pending", "TBD",
                       "VoiceOver wasn’t tested", "Could not verify", "Pass", "placeholder"]:
            with self.subTest(phrase=phrase):
                r=fixture()
                r["scores"]["accessibility"]["checks"]["voiceover"]["observation"]=phrase
                s=score(r)
                self.assertFalse(s["sign_off_eligible"])
                self.assertIn("accessibility", s["unverified"])
                self.assertNotIn("score_out_of_100", s)

    def test_incomplete(self):
        for change in [dict(runtime="expo"),dict(production_cold_seconds=[1]*4),
                       dict(production_cold_seconds=[True]*5),dict(responsive=None)]:
            r=fixture()
            r["scores"]["performance"].update(change)
            s=score(r)
            self.assertEqual(s["assessed_points"],90)
            self.assertNotIn("score_out_of_100",s)

    def test_no_extrapolation(self):
        r=fixture()
        r["scores"]["competition"]["hands_on"]=False
        self.assertEqual(score(r)["subtotal"],85)
        r["observed_build"]="different"
        self.assertFalse(score(r)["sign_off_eligible"])

    def test_threshold(self):
        r=fixture()
        r["scores"]["ease"]["points"]=14.5
        self.assertFalse(score(r)["sign_off_eligible"])
        r["scores"]["ease"]["points"]=15
        self.assertTrue(score(r)["sign_off_eligible"])
        r["issues"]=[dict(severity="significant",finding="wrong time",retest="repeat")]
        self.assertFalse(score(r)["sign_off_eligible"])

    def test_mode(self):
        r=fixture()
        r["app"]="GoForecast"
        with self.assertRaises(ValueError):
            score(r)
        for mode in ["Photo","Drone"]:
            self.assertEqual(score(dict(r,mode=mode))["mode"],mode)


if __name__=="__main__":
    unittest.main()
