// Builds the public demo: aggregates only, no per-round event data.
// The GRID data license allows charts and aggregate results but not the data itself, so the
// public site gets counts per group, binned utility maps, habit cards and evidence round labels.
// Input: web/data/ (from pipeline/aggregate.py). Output: build/demo-site/ (git-ignored).
//
//   node tools/build_demo.mjs [teamId ...]
import fs from "node:fs";
import path from "node:path";
import { applyFilters, groupRounds, findHabits, operatorProfile, roleOf } from "../web/model.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SRC = path.join(ROOT, "web/data");
const OUT = path.join(ROOT, "build/demo-site");
// Cloud9 GC and the four 2026 opponents with the most rounds in the data, plus Cloud9 (VCT).
const TEAMS = process.argv.slice(2).length ? process.argv.slice(2) : ["3429", "55796", "55261", "52324", "57049", "79"];
const WINDOWS = [[0, 20], [-40, 0], [20, 45]];
const ROLES = ["controller", "initiator", "duelist", "sentinel", "other"];
const CELLS = 48;              // utility map bins per side
const BIN = 4, T0 = -40, T1 = 100;
const NBINS = (T1 - T0) / BIN;
const EV_MAX = 8; // evidence rows per habit in the public demo
const OUTLINE = 96;            // map outline resolution (source is 192)

const idx = JSON.parse(fs.readFileSync(path.join(SRC, "index.json"), "utf8"));
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "data/team"), { recursive: true });

const r3 = (v) => Math.round(v * 1000) / 1000;

// Time profile of a group: events per 4-second bin, summed over its rounds.
function strip(rounds) {
  const ch = Object.fromEntries([...ROLES, "kill", "death", "plant"].map((k) => [k, new Array(NBINS).fill(0)]));
  const bin = (t) => Math.min(NBINS - 1, Math.max(0, Math.floor((t - T0) / BIN)));
  for (const r of rounds) {
    for (const [t, agent] of r.casts) if (t >= T0 && t <= T1) ch[roleOf(agent)][bin(t)]++;
    for (const [t, mine] of r.kills) if (t <= T1) ch[mine ? "kill" : "death"][bin(t)]++;
    if (r.plant && r.plant[0] <= T1) ch.plant[bin(r.plant[0])]++;
  }
  for (const k in ch) ch[k] = ch[k].join(",").replace(/(,0)+$/, "");
  return { n: rounds.length, ch };
}

function cellOf(frame, x, y) {
  const span = frame.x1 - frame.x0;
  const cx = Math.min(CELLS - 1, Math.max(0, Math.floor(((x - frame.x0) / span) * CELLS)));
  const cy = Math.min(CELLS - 1, Math.max(0, Math.floor(((y - frame.y0) / span) * CELLS)));
  return cy * CELLS + cx;
}

// Binned cast counts, one string per role: 3 characters per cell (2 for the cell index, 1 for
// the count, capped at 63) in the URL-safe base64 alphabet. Optional filter for one agent and ability.
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const enc = (m) => [...m].sort((a, b) => a[0] - b[0])
  .map(([c, n]) => B64[c >> 6] + B64[c & 63] + B64[Math.min(63, n)]).join("");
function cells(rounds, frame, [w0, w1], only) {
  const per = ROLES.map(() => new Map());
  for (const r of rounds) for (const [t, agent, ability, x, y] of r.casts) {
    if (t < w0 || t > w1 || x === null) continue;
    if (only && (agent !== only.agent || ability !== only.ability)) continue;
    const m = per[ROLES.indexOf(roleOf(agent))], c = cellOf(frame, x, y);
    m.set(c, (m.get(c) || 0) + 1);
  }
  return per.map(enc);
}

function opCells(rounds, frame) {
  const m = new Map();
  for (const r of rounds) for (const [, mine, weapon, x, y] of r.kills) {
    if (!mine || weapon !== "operator" || x === null) continue;
    const c = cellOf(frame, x, y);
    m.set(c, (m.get(c) || 0) + 1);
  }
  return enc(m);
}

const panelMap = (rounds, map) => {
  if (map) return map;
  const c = new Map();
  for (const r of rounds) c.set(r.map, (c.get(r.map) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0];
};

const teamsOut = [];
for (const id of TEAMS) {
  const team = JSON.parse(fs.readFileSync(path.join(SRC, `team/${id}.json`), "utf8"));
  const meta = idx.teams.find((t) => t.id === id);
  // Evidence labels only (date, opponent, map, round number, result), and only for rounds that a
  // habit card cites. No events, no positions, no list of every round.
  const ri = new Map(team.rounds.map((r, i) => [r, i]));
  const views = {}, panels = {};
  for (const side of ["atk", "def"]) {
    const sideRounds = applyFilters(team.rounds, { side });
    const maps = [""].concat([...new Set(sideRounds.map((r) => r.map))]);
    for (const map of maps) {
      const rounds = applyFilters(team.rounds, { side, map });
      if (!rounds.length) continue;
      const siteNames = (idx.maps[map]?.sites || []).map((s) => s.name);
      const groups = groupRounds(rounds, { map, side, siteNames });
      views[`${side}|${map}`] = {
        n: rounds.length,
        all: strip(rounds),
        groups: groups.map((g) => ({
          key: g.key, label: g.label, hint: g.hint, n: g.n, share: r3(g.share),
          winRate: r3(g.winRate), matches: g.matches, strip: strip(g.rounds),
        })),
      };
      for (const g of [null, ...groups]) {
        const sel = g ? g.rounds : rounds;
        const m = panelMap(sel, map);
        const onMap = sel.filter((r) => r.map === m);
        const frame = idx.maps[m]?.frame;
        if (!frame) continue;
        const ops = operatorProfile(onMap, team.players).slice(0, 5)
          .map((o) => ({ player: o.player, kills: o.kills, roundsWithKill: o.roundsWithKill }));
        for (const w of WINDOWS) {
          const habits = onMap.length ? findHabits(onMap, { window: w }).slice(0, 6) : [];
          panels[`${side}|${map}|${g ? g.key : ""}|${w.join(",")}`] = {
            map: m, n: onMap.length, cells: cells(onMap, frame, w),
            habits: habits.map((h) => ({
              agent: h.agent, ability: h.ability, x: h.x, y: h.y, radius: h.radius,
              count: h.count, n: h.n, rate: r3(h.rate), matches: h.matches, medianT: Math.round(h.medianT * 10) / 10,
              winRate: r3(h.winRate), cells: cells(onMap, frame, w, h)[ROLES.indexOf(roleOf(h.agent))],
              ev: [...h.evidence].sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n).slice(-EV_MAX).map((r) => ri.get(r)), // most recent cited rounds only
            })),
            ops, opCells: opCells(onMap, frame),
          };
        }
      }
    }
  }
  const cited = [...new Set(Object.values(panels).flatMap((p) => p.habits.flatMap((h) => h.ev)))].sort((a, b) => a - b);
  const slot = new Map(cited.map((i, k) => [i, k]));
  for (const p of Object.values(panels)) for (const h of p.habits) h.ev = h.ev.map((i) => slot.get(i));
  const opps = [...new Set(cited.map((i) => team.rounds[i].opp))];
  const labels = cited.map((i) => { const r = team.rounds[i]; return [r.date, opps.indexOf(r.opp), r.map, r.n, r.won ? 1 : 0]; });
  const out = { id, name: team.name, opps, labels, views, panels };
  const file = path.join(OUT, `data/team/${id}.json`);
  fs.writeFileSync(file, JSON.stringify(out));
  teamsOut.push({ id, name: team.name, rounds: meta.rounds, series: meta.series, events: meta.events });
  console.log(id, team.name, (fs.statSync(file).size / 1024).toFixed(0) + " KB");
}

// Map outlines at half resolution: a cell is walkable if any of its 2x2 source cells is.
const maps = {};
for (const [name, m] of Object.entries(idx.maps)) {
  const g = m.grid, f = g.length / OUTLINE, rows = [];
  for (let y = 0; y < OUTLINE; y++) {
    let row = "";
    for (let x = 0; x < OUTLINE; x++) {
      let on = false;
      for (let dy = 0; dy < f && !on; dy++) for (let dx = 0; dx < f && !on; dx++) on = g[y * f + dy][x * f + dx] === "1";
      row += on ? "1" : "0";
    }
    rows.push(row);
  }
  maps[name] = { frame: m.frame, sites: m.sites, grid: rows };
}
fs.writeFileSync(path.join(OUT, "data/index.json"),
  JSON.stringify({ teams: teamsOut, maps, cells: CELLS, bin: BIN, t0: T0, roles: ROLES, windows: WINDOWS }));
for (const f of ["index.html", "demo.js"]) fs.copyFileSync(path.join(ROOT, "demo", f), path.join(OUT, f));
fs.copyFileSync(path.join(ROOT, "web/style.css"), path.join(OUT, "style.css"));
fs.copyFileSync(path.join(ROOT, "web/model.js"), path.join(OUT, "model.js"));
let total = 0;
for (const f of fs.readdirSync(OUT, { recursive: true })) {
  const p = path.join(OUT, f);
  if (fs.statSync(p).isFile()) total += fs.statSync(p).size;
}
console.log("site total", (total / 1024).toFixed(0) + " KB");
