"""Stream GRID VALORANT series feeds into compact per-round records.

One output file per series: build/rounds/<series_id>.json
Times are seconds after the barrier drops (end of freeze time); buy-phase casts are negative.

Usage: python pipeline/extract.py [--filter "Game Changers NA"] [--jobs 2] [--force]
"""
import argparse
import csv
import json
import os
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = pathlib.Path(os.environ.get("STL_DATA_DIR", ROOT.parent / "grid-data"))
OUT = ROOT / "build" / "rounds"

WANTED = (
    "series-started-game", "series-!started-game", "game-started-round", "game-!started-round",
    "round-ended-freezetime", "player-used-ability", "player-damaged-player",
    "player-killed-player", "player-completed-plantBomb", "player-completed-defuseBomb",
    "team-won-round",
)


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def read_zst(path):
    import zstandard
    with zstandard.open(path, "rt", encoding="utf-8") as f:
        yield from f


def xy(pos):
    return [round(pos["x"]), round(pos["y"])] if pos else None


def supplement_positions(sid):
    path = DATA / "val-ability-supplements" / f"{sid}.jsonl.zst"
    out = {}
    if not path.exists():
        return out
    for line in read_zst(path):
        c = json.loads(line)
        if c.get("in_grid") and c.get("quality") == "ok":
            out[c["grid_event_id"]] = xy(c["interpolated"]["position"])
    return out


def game_of(state, game_id):
    for g in state.get("games", []):
        if g["id"] == game_id:
            return g
    return None


def extract_series(row):
    sid = row["series_id"]
    supp = supplement_positions(sid)
    return process_series(row, read_zst(DATA / row["file"]), supp)


def process_series(row, lines, supp):
    rounds, rolled_back = [], set()
    game = None      # {id, map, patch}
    rnd = None       # round being built

    def close_round():
        nonlocal rnd
        if rnd and rnd.get("t0") is not None:
            rounds.append(rnd)
        rnd = None

    for line in lines:
        if not any(w in line for w in WANTED):
            continue
        env = json.loads(line)
        t = ts(env["occurredAt"])
        for ev in env["events"]:
            typ = ev["type"]
            if typ == "series-started-game":
                st = ev["target"]["state"]
                game = {"id": st["id"], "map": st["map"]["name"],
                        "patch": (st.get("titleVersion") or {}).get("name")}
            elif typ == "series-!started-game":
                rolled_back.add(ev["target"]["id"])
            elif game is None:
                continue
            elif typ == "game-!started-round":
                # a technical restore rolls rounds back; the replay comes later and wins
                rnd = None
            elif typ == "game-started-round":
                close_round()
                n = ev["target"]["state"]["sequenceNumber"]
                rounds[:] = [r for r in rounds if not (r["game"] == game["id"] and r["n"] >= n)]
                rnd = {"game": game["id"], "map": game["map"], "patch": game["patch"],
                       "n": ev["target"]["state"]["sequenceNumber"], "start": t, "t0": None,
                       "casts": [], "kills": [], "first_dmg": None, "plant": None,
                       "defuse": None, "winner": None, "win_type": None}
            elif rnd is None:
                continue
            elif typ == "round-ended-freezetime":
                rnd["t0"] = t
                g = game_of(ev.get("seriesState") or {}, game["id"])
                if g:
                    rnd["teams"] = {tm["side"]: {"id": tm["id"], "name": tm["name"]} for tm in g["teams"]}
                    rnd["agents"] = {p["id"]: (p.get("character") or {}).get("id")
                                     for tm in g["teams"] for p in tm["players"]}
            elif typ == "player-used-ability":
                a = ev["actor"]["state"]
                pos = supp.get(ev["id"]) or xy(a.get("game", {}).get("position"))
                rnd["casts"].append([t, a["id"], a.get("side"), ev["target"]["id"], pos])
            elif typ == "player-damaged-player":
                if rnd["first_dmg"] is None and rnd["t0"] is not None:
                    rnd["first_dmg"] = [t, ev["actor"]["state"].get("side")]
            elif typ == "player-killed-player":
                a, v = ev["actor"]["state"], ev["target"]["state"]
                weapons = ev["actor"]["stateDelta"].get("round", {}).get("weaponKills") or {}
                rnd["kills"].append([t, a.get("side"), v.get("side"),
                                     xy(a.get("game", {}).get("position")),
                                     xy(v.get("game", {}).get("position")),
                                     next(iter(weapons), None), a["id"], v["id"]])
            elif typ == "player-completed-plantBomb":
                a = ev["actor"]["state"]
                rnd["plant"] = [t, xy(a.get("game", {}).get("position"))]
            elif typ == "player-completed-defuseBomb":
                rnd["defuse"] = t
            elif typ == "team-won-round":
                rnd["winner"] = ev["actor"]["id"]
                rnd["win_type"] = ev["actor"]["stateDelta"].get("round", {}).get("winType")
                rnd["end"] = t
                close_round()
    close_round()

    kept = []
    for r in rounds:
        if r["game"] in rolled_back or "teams" not in r or r["winner"] is None:
            continue
        t0 = r.pop("t0")
        rel = lambda x: round(x - t0, 2)
        r["buy"] = round(t0 - r.pop("start"), 1)
        r["end"] = rel(r["end"])
        r["casts"] = [[rel(c[0])] + c[1:] for c in r["casts"]]
        r["kills"] = [[rel(k[0])] + k[1:] for k in r["kills"]]
        if r["first_dmg"]:
            r["first_dmg"][0] = rel(r["first_dmg"][0])
        if r["plant"]:
            r["plant"][0] = rel(r["plant"][0])
        if r["defuse"]:
            r["defuse"] = rel(r["defuse"])
        kept.append(r)
    meta = {k: row[k] for k in ("series_id", "event", "stage", "scheduled_start", "teams")}
    return {"series": meta, "rounds": kept}


def run(row):
    out = OUT / f"{row['series_id']}.json"
    data = extract_series(row)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":")))
    tmp.replace(out)
    return row["series_id"], len(data["rounds"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--filter", default="", help="substring of event name or teams")
    ap.add_argument("--jobs", type=int, default=2)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with open(DATA / "val" / "series.csv", newline="", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f)
                if args.filter in r["event"] or args.filter in r["teams"]]
    todo = [r for r in rows if args.force or not (OUT / f"{r['series_id']}.json").exists()]
    print(f"{len(rows)} series match, {len(todo)} to extract", flush=True)
    with ProcessPoolExecutor(args.jobs) as ex:
        for i, (sid, n) in enumerate(ex.map(run, todo), 1):
            print(f"[{i}/{len(todo)}] {sid}: {n} rounds", flush=True)


if __name__ == "__main__":
    sys.exit(main())
