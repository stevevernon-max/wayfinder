from contrast import ratio
import unittest


class TestContrast(unittest.TestCase):
    def test_bounds(self):
        self.assertEqual(ratio("000000", "#ffffff"), 21)
        self.assertEqual(ratio("#abcdef", "ABCDEF"), 1)
        with self.assertRaises(ValueError):
            ratio("FFFFFFFF", "000000")

    def test_edges(self):
        self.assertLess(ratio("777777", "ffffff"), 4.5)
        self.assertGreater(ratio("767676", "ffffff"), 4.5)
        self.assertAlmostEqual(ratio("#34495E", "#1D405B"), 1.17, places=2)


if __name__ == "__main__":
    unittest.main()
