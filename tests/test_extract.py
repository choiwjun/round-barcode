import unittest
import json
from pipeline.extract import process_series

class TestExtract(unittest.TestCase):
    def setUp(self):
        self.row = {
            "series_id": "s1",
            "event": "Event 1",
            "stage": "Finals",
            "scheduled_start": "2026-12-11T12:00:00Z",
            "teams": "Team A vs Team B"
        }

    def make_env(self, occurred_at, events):
        return json.dumps({
            "occurredAt": occurred_at,
            "events": events
        })

    def test_basic_round(self):
        # A simple series with one round
        lines = [
            self.make_env("2026-12-11T12:00:00Z", [{"type": "series-started-game", "target": {"state": {"id": "g1", "map": {"name": "Haven"}, "titleVersion": {"name": "1.0"}}}}]),
            self.make_env("2026-12-11T12:00:01Z", [{"type": "game-started-round", "target": {"state": {"sequenceNumber": 1}}}]),
            self.make_env("2026-12-11T12:00:30Z", [{
                "type": "round-ended-freezetime",
                "seriesState": {
                    "games": [{
                        "id": "g1",
                        "teams": [
                            {"id": "t1", "name": "Team A", "side": "attacker", "players": [{"id": "p1", "character": {"id": "jett"}}]},
                            {"id": "t2", "name": "Team B", "side": "defender", "players": [{"id": "p2", "character": {"id": "omen"}}]}
                        ]
                    }]
                }
            }]),
            self.make_env("2026-12-11T12:00:40Z", [{"type": "player-used-ability", "id": "ev-cast", "actor": {"state": {"id": "p1", "side": "attacker", "game": {"position": {"x": 100, "y": 200}}}}, "target": {"id": "ability1"}}]),
            self.make_env("2026-12-11T12:01:00Z", [{"type": "team-won-round", "actor": {"id": "t1", "stateDelta": {"round": {"winType": "elimination"}}}}])
        ]
        
        result = process_series(self.row, lines, {})
        self.assertEqual(len(result["rounds"]), 1)
        r = result["rounds"][0]
        self.assertEqual(r["n"], 1)
        self.assertEqual(r["map"], "Haven")
        self.assertEqual(r["winner"], "t1")
        self.assertEqual(r["win_type"], "elimination")
        # t0 is 12:00:30, start is 12:00:01. buy = 30 - 1 = 29.0
        self.assertEqual(r["buy"], 29.0)
        # end is 12:01:00 - 12:00:30 = 30.0
        self.assertEqual(r["end"], 30.0)
        # cast at 12:00:40 is 10.0s after t0
        self.assertEqual(len(r["casts"]), 1)
        self.assertEqual(r["casts"][0][0], 10.0)
        self.assertEqual(r["casts"][0][4], [100, 200])

    def test_plant_and_first_kill(self):
        lines = [
            self.make_env("2026-12-11T12:00:00Z", [{"type": "series-started-game", "target": {"state": {"id": "g1", "map": {"name": "Haven"}}}}]),
            self.make_env("2026-12-11T12:00:01Z", [{"type": "game-started-round", "target": {"state": {"sequenceNumber": 1}}}]),
            self.make_env("2026-12-11T12:00:10Z", [{
                "type": "round-ended-freezetime",
                "seriesState": {"games": [{"id": "g1", "teams": [
                    {"id": "t1", "name": "A", "side": "attacker", "players": [{"id": "p1"}]},
                    {"id": "t2", "name": "B", "side": "defender", "players": [{"id": "p2"}]}
                ]}]}
            }]),
            # First damage
            self.make_env("2026-12-11T12:00:15Z", [{"type": "player-damaged-player", "actor": {"state": {"side": "attacker"}}}]),
            # Plant
            self.make_env("2026-12-11T12:00:20Z", [{"type": "player-completed-plantBomb", "actor": {"state": {"game": {"position": {"x": 500, "y": 600}}}}}]),
            # Kill
            self.make_env("2026-12-11T12:00:25Z", [{
                "type": "player-killed-player",
                "actor": {"state": {"id": "p1", "side": "attacker", "game": {"position": {"x": 1, "y": 2}}}, "stateDelta": {"round": {"weaponKills": {"vandal": 1}}}},
                "target": {"state": {"id": "p2", "side": "defender", "game": {"position": {"x": 3, "y": 4}}}}
            }]),
            self.make_env("2026-12-11T12:00:30Z", [{"type": "team-won-round", "actor": {"id": "t1", "stateDelta": {"round": {"winType": "bomb-detonated"}}}}])
        ]
        result = process_series(self.row, lines, {})
        r = result["rounds"][0]
        # t0 = 12:00:10
        # first_dmg at 12:00:15 -> 5.0
        self.assertEqual(r["first_dmg"], [5.0, "attacker"])
        # plant at 12:00:20 -> 10.0
        self.assertEqual(r["plant"], [10.0, [500, 600]])
        # kill at 12:00:25 -> 15.0
        self.assertEqual(len(r["kills"]), 1)
        self.assertEqual(r["kills"][0][0], 15.0)
        self.assertEqual(r["kills"][0][5], "vandal")

    def test_supplement(self):
        lines = [
            self.make_env("2026-12-11T12:00:00Z", [{"type": "series-started-game", "target": {"state": {"id": "g1", "map": {"name": "H"}}}}]),
            self.make_env("2026-12-11T12:00:01Z", [{"type": "game-started-round", "target": {"state": {"sequenceNumber": 1}}}]),
            self.make_env("2026-12-11T12:00:02Z", [{"type": "round-ended-freezetime", "seriesState": {"games": [{"id": "g1", "teams": [{"id":"t1","name":"A","side":"attacker","players":[]}, {"id":"t2","name":"B","side":"defender","players":[]}]}]}}]),
            self.make_env("2026-12-11T12:00:03Z", [{"type": "player-used-ability", "id": "ev-supp", "actor": {"state": {"id": "p1", "side": "attacker"}}, "target": {"id": "a"}}]),
            self.make_env("2026-12-11T12:00:04Z", [{"type": "team-won-round", "actor": {"id": "t1", "stateDelta": {"round": {"winType": "w"}}}}])
        ]
        supp = {"ev-supp": [999, 888]}
        result = process_series(self.row, lines, supp)
        self.assertEqual(result["rounds"][0]["casts"][0][4], [999, 888])

if __name__ == "__main__":
    unittest.main()
