"""Turn build/rounds/*.json into the bundles the web app reads.

web/data/index.json        teams, maps (outline grid, bomb sites), agents
web/data/team/<id>.json    one team's rounds, seen from that team

Usage: python pipeline/aggregate.py [--teams 3429,57789]   (default: every team)
"""
import argparse
import csv
import json
import os
import pathlib
from collections import Counter, defaultdict

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = pathlib.Path(os.environ.get("STL_DATA_DIR", ROOT.parent / "grid-data"))
ROUNDS = ROOT / "build" / "rounds"
OUT = ROOT / "web" / "data"

GRID = 192                       # outline resolution per map
SITES_PER_MAP = {"haven": 3, "lotus": 3}   # everything else has 2
CAST_WINDOW = (-40, 100)         # seconds kept per round (buy phase included)


def load_rounds():
    for f in sorted(ROUNDS.glob("*.json")):
        d = json.loads(f.read_text())
        if any(len(k) < 8 for r in d["rounds"] for k in r["kills"]):
            print(f"skip {f.name}: extracted by an older version, rerun extract.py --force")
            continue
        for r in d["rounds"]:
            r["series"] = d["series"]
            yield r


def kmeans(pts, k, iters=50, seed=0):
    rng = np.random.default_rng(seed)
    c = pts[rng.choice(len(pts), k, replace=False)].astype(float)
    for _ in range(iters):
        lab = np.argmin(((pts[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
        new = np.array([pts[lab == i].mean(0) if (lab == i).any() else c[i] for i in range(k)])
        if np.allclose(new, c):
            break
        c = new
    return c


def site_names(centroids):
    """Name sites by where they sit on our drawn map (x right, y up), e.g. 'Left', 'Right', 'Middle'."""
    c = np.array(centroids)
    spread = c.max(0) - c.min(0)
    vertical = spread[1] > spread[0]           # sites stacked top to bottom on our drawing
    axis = c[:, 1] if vertical else c[:, 0]
    order = np.argsort(-axis if vertical else axis)
    labels = (["Top", "Middle", "Bottom"] if vertical else ["Left", "Middle", "Right"])
    if len(c) == 2:
        labels = [labels[0], labels[2]]
    names = [""] * len(c)
    for rank, i in enumerate(order):
        names[i] = labels[rank]
    return [f"{n} site" for n in names]


def build_maps(rounds):
    pts, plants = defaultdict(list), defaultdict(list)
    for r in rounds:
        for c in r["casts"]:
            if c[4]:
                pts[r["map"]].append(c[4])
        for k in r["kills"]:
            for p in (k[3], k[4]):
                if p:
                    pts[r["map"]].append(p)
        if r["plant"] and r["plant"][1]:
            plants[r["map"]].append(r["plant"][1])
    maps = {}
    for m, p in pts.items():
        a = np.array(p)
        lo, hi = np.percentile(a, 0.2, axis=0), np.percentile(a, 99.8, axis=0)
        span = max(float(max(hi - lo)) * 1.04, 1000)
        mid = (lo + hi) / 2
        frame = {"x0": float(mid[0] - span / 2), "y0": float(mid[1] - span / 2),
                 "x1": float(mid[0] + span / 2), "y1": float(mid[1] + span / 2)}
        gx = ((a[:, 0] - frame["x0"]) / span * GRID).astype(int)
        gy = ((a[:, 1] - frame["y0"]) / span * GRID).astype(int)
        ok = (gx >= 0) & (gx < GRID) & (gy >= 0) & (gy < GRID)
        grid = np.zeros((GRID, GRID), int)
        np.add.at(grid, (gy[ok], gx[ok]), 1)
        occ = (grid >= 2).astype(int)          # cells people actually stand in
        rows = ["".join(map(str, row)) for row in occ]
        k = SITES_PER_MAP.get(m, 2)
        pl = np.array(plants[m])
        cents = kmeans(pl, k) if len(pl) >= k * 10 else np.zeros((0, 2))
        names = site_names(cents.tolist()) if len(cents) else []
        maps[m] = {"frame": frame, "grid": rows, "rounds": 0,
                   "sites": [{"name": n, "x": round(c[0]), "y": round(c[1])} for n, c in zip(names, cents.tolist())]}
    return maps


def nearest_site(maps, m, pos):
    sites = maps[m]["sites"]
    if not pos or not sites:
        return None
    d = [(s["x"] - pos[0]) ** 2 + (s["y"] - pos[1]) ** 2 for s in sites]
    return int(np.argmin(d))


def read_names():
    names, teams = {}, {}
    with open(DATA / "meta" / "players.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["title"] == "val":
                names[r["player_id"]] = r["name"]
    with open(DATA / "meta" / "teams.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["title"] == "val":
                teams[r["team_id"]] = r
    return names, teams


def team_view(r, side, maps):
    """One round as seen by the team on `side`."""
    other = "defender" if side == "attacker" else "attacker"
    me = r["teams"][side]["id"]
    casts = [[c[0], r["agents"].get(c[1]), c[3], *(c[4] or [None, None]), c[1]]
             for c in r["casts"]
             if c[2] == side and CAST_WINDOW[0] <= c[0] <= CAST_WINDOW[1]]
    kills = [[k[0], k[1] == side, k[5], *(k[3] or [None, None]), k[6], k[7]] for k in r["kills"] if k[0] >= 0]
    first = next((k for k in kills), None)
    plant = None
    if r["plant"]:
        plant = [r["plant"][0], nearest_site(maps, r["map"], r["plant"][1]), *(r["plant"][1] or [None, None])]
    return {
        "sid": r["series"]["series_id"], "game": r["game"], "map": r["map"], "patch": r["patch"],
        "date": r["series"]["scheduled_start"][:10], "event": r["series"]["event"],
        "opp": r["teams"][other]["name"], "oppId": r["teams"][other]["id"],
        "side": "atk" if side == "attacker" else "def", "n": r["n"],
        "won": r["winner"] == me, "winType": r["win_type"], "end": r["end"],
        "plant": plant, "fk": [first[0], first[1]] if first else None,
        "kills": kills, "casts": casts,
        "comp": sorted({c[1] for c in casts if c[1]}),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--teams", default="", help="comma-separated team ids (default: all)")
    ap.add_argument("--min-rounds", type=int, default=48)
    args = ap.parse_args()
    rounds = list(load_rounds())
    maps = build_maps(rounds)
    names, meta_teams = read_names()

    by_team = defaultdict(list)
    for r in rounds:
        maps[r["map"]]["rounds"] += 1
        for side in ("attacker", "defender"):
            by_team[r["teams"][side]["id"]].append(team_view(r, side, maps))

    want = set(filter(None, args.teams.split(",")))
    (OUT / "team").mkdir(parents=True, exist_ok=True)
    index_teams = []
    for tid, rs in by_team.items():
        if (want and tid not in want) or (not want and len(rs) < args.min_rounds):
            continue
        rs.sort(key=lambda x: (x["date"], x["sid"], x["game"], x["n"]))
        players = {pid for x in rs for c in x["casts"] for pid in [c[5]]}
        players |= {k[5] for x in rs for k in x["kills"] if k[1]}
        bundle = {"id": tid, "name": meta_teams.get(tid, {}).get("name") or rs[-1]["opp"],
                  "players": {p: names.get(p, p) for p in players}, "rounds": rs}
        (OUT / "team" / f"{tid}.json").write_text(json.dumps(bundle, separators=(",", ":")))
        index_teams.append({"id": tid, "name": bundle["name"], "rounds": len(rs),
                            "series": len({x["sid"] for x in rs}),
                            "last": rs[-1]["date"], "events": sorted({x["event"] for x in rs})})
    index_teams.sort(key=lambda t: (-("Cloud9" in t["name"]), t["name"].lower()))
    index = {"teams": index_teams, "maps": maps,
             "agents": sorted(Counter(a for r in rounds for a in r["agents"].values() if a))}
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    print(f"{len(index_teams)} teams, {len(rounds)} rounds, maps: "
          + ", ".join(f"{m}({len(v['sites'])} sites)" for m, v in maps.items()))


if __name__ == "__main__":
    main()
