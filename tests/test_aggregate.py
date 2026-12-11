import unittest
from pipeline.aggregate import team_view, build_maps

class TestAggregate(unittest.TestCase):
    def test_build_maps_and_team_view(self):
        # Create synthetic rounds
        rounds = [
            {
                "series": {"series_id": "s1", "event": "E1", "scheduled_start": "2026-12-11T12:00:00Z"},
                "game": "g1", "map": "Haven", "patch": "1.0", "n": 1,
                "teams": {
                    "attacker": {"id": "t1", "name": "Team A"},
                    "defender": {"id": "t2", "name": "Team B"}
                },
                "agents": {"p1": "jett", "p2": "omen"},
                "casts": [
                    [10.0, "p1", "attacker", "ability1", [100, 200]]
                ],
                "kills": [
                    [15.0, "attacker", "defender", [101, 201], [300, 400], "vandal", "p1", "p2"]
                ],
                "first_dmg": [5.0, "attacker"],
                "plant": [20.0, [500, 600]],
                "defuse": None,
                "winner": "t1",
                "win_type": "elimination",
                "buy": 30.0,
                "end": 90.0
            }
        ]
        
        # Build maps (needs at least one plant to avoid empty sites if we want to test sites)
        maps = build_maps(rounds)
        self.assertIn("Haven", maps)
        self.assertEqual(maps["Haven"]["rounds"], 0) # incremented in main, not build_maps
        
        # Team view for attackers
        view = team_view(rounds[0], "attacker", maps)
        self.assertEqual(view["opp"], "Team B")
        self.assertEqual(view["side"], "atk")
        self.assertEqual(view["won"], True)
        self.assertEqual(view["fk"], [15.0, True]) # fk is [time, is_me]
        self.assertEqual(len(view["casts"]), 1)
        self.assertEqual(view["casts"][0][1], "jett")
        
        # Team view for defenders
        view_def = team_view(rounds[0], "defender", maps)
        self.assertEqual(view_def["opp"], "Team A")
        self.assertEqual(view_def["side"], "def")
        self.assertEqual(view_def["won"], False)
        self.assertEqual(view_def["fk"], [15.0, False])

    def test_site_clustering(self):
        # Many rounds with plants at two distinct spots
        rounds = []
        for i in range(20):
            rounds.append({
                "map": "Ascent", "casts": [[0, "p", "side", "ab", [500, 500]]], "kills": [],
                "plant": [10.0, [100, 100] if i < 10 else [900, 900]]
            })
        maps = build_maps(rounds)
        self.assertEqual(len(maps["Ascent"]["sites"]), 2)
        # Sort sites by x to be sure
        sites = sorted(maps["Ascent"]["sites"], key=lambda s: s["x"])
        self.assertAlmostEqual(sites[0]["x"], 100, delta=10)
        self.assertAlmostEqual(sites[1]["x"], 900, delta=10)

    def test_single_point_map(self):
        # All points in one place: span becomes 0
        rounds = [
            {
                "map": "Bind", "casts": [[0, "p", "side", "ab", [1000, 1000]]], "kills": [],
                "plant": None
            }
        ]
        # This should not raise RuntimeWarning (invalid value encountered in divide)
        maps = build_maps(rounds)
        self.assertIn("Bind", maps)
        frame = maps["Bind"]["frame"]
        self.assertGreater(frame["x1"] - frame["x0"], 0)

if __name__ == "__main__":
    unittest.main()
