// Synthetic rounds only: no GRID data in the repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyFilters, groupRounds, findHabits, operatorProfile, tempoOf, habitSentence, evidenceStrength, habitNote,
} from "../web/model.js";

let seq = 0;
function round({ plant = null, site = 0, side = "atk", map = "lotus", won = true, casts = [], kills = [], sid = "s1", comp = [] } = {}) {
  seq += 1;
  return {
    sid, game: "g1", n: seq, map, patch: "12.11", date: "2026-07-13", event: "GC", opp: "Opp", oppId: "o1",
    side, won, end: 90, fk: null, comp, casts, kills,
    plant: plant === null ? null : [plant, site, 0, 0],
  };
}

test("tempo buckets follow plant time", () => {
  assert.equal(tempoOf(round({ plant: 20 })), "fast");
  assert.equal(tempoOf(round({ plant: 35 })), "fast");
  assert.equal(tempoOf(round({ plant: 50 })), "default");
  assert.equal(tempoOf(round({ plant: 80 })), "late");
  assert.equal(tempoOf(round()), "noplant");
});

test("groups carry n, share and win rate, and split by site only when a map is chosen", () => {
  const rs = [round({ plant: 20, site: 0 }), round({ plant: 25, site: 1, won: false }), round({ plant: 30, site: 1 }), round()];
  const all = groupRounds(rs, { map: "", side: "atk", siteNames: [] });
  const fast = all.find((g) => g.key === "fast");
  assert.equal(fast.n, 3);
  assert.equal(fast.share, 0.75);
  assert.equal(Math.round(fast.winRate * 100), 67);

  const lotus = groupRounds(rs, { map: "lotus", side: "atk", siteNames: ["Top site", "Bottom site"] });
  assert.deepEqual(lotus.map((g) => [g.label, g.n]), [["Fast hit · Bottom site", 2], ["Fast hit · Top site", 1], ["No plant", 1]]);
});

test("defense groups describe where the opponent planted", () => {
  const rs = [round({ side: "def", plant: 40, site: 1 }), round({ side: "def" })];
  const g = groupRounds(rs, { map: "lotus", side: "def", siteNames: ["Top site", "Bottom site"] });
  assert.deepEqual(g.map((x) => x.label).sort(), ["No plant against them", "They plant Bottom site"]);
});

test("a habit counts each round once and reports its evidence", () => {
  const smoke = (x, y, t = 5) => [t, "omen", "dark-cover", x, y, "p1"];
  const rs = [
    ...Array.from({ length: 6 }, (_, i) => round({ sid: `s${i % 3}`, casts: [smoke(1000 + i * 20, 2000), smoke(1010, 2010)] })),
    round({ casts: [smoke(6000, 6000)] }),   // somewhere else
    round({ casts: [smoke(1000, 2000, 40)] }), // right spot, too late
  ];
  const [h] = findHabits(rs, { window: [0, 20] });
  assert.equal(h.agent, "omen");
  assert.equal(h.count, 6);
  assert.equal(h.n, 8);
  assert.equal(h.rate, 0.75);
  assert.equal(h.matches, 3);
  assert.equal(h.evidence.length, 6);
  assert.ok(Math.abs(h.x - 1040) < 60 && Math.abs(h.y - 2000) < 20);
});

test("a spot used in fewer than half the rounds is not a habit", () => {
  const rs = Array.from({ length: 10 }, (_, i) => round({ casts: i < 4 ? [[3, "sova", "recon-bolt", 0, 0, "p"]] : [] }));
  assert.equal(findHabits(rs).length, 0);
});

test("operator profile counts only this team's Operator kills", () => {
  const rs = [
    round({ kills: [[10, true, "operator", 1, 1, "p9", "x"], [12, false, "operator", 2, 2, "e1", "p9"], [15, true, "vandal", 0, 0, "p2", "y"]] }),
    round({ kills: [[30, true, "operator", 1, 2, "p9", "z"], [31, true, "operator", 1, 2, "p9", "w"]] }),
  ];
  const [p] = operatorProfile(rs, { p9: "sniper" });
  assert.equal(p.player, "sniper");
  assert.equal(p.kills, 3);
  assert.equal(p.roundsWithKill, 2);
});

test("filters combine", () => {
  const rs = [round({ map: "lotus" }), round({ map: "haven" }), round({ map: "lotus", side: "def" })];
  assert.equal(applyFilters(rs, { map: "lotus", side: "atk" }).length, 1);
  assert.equal(applyFilters(rs, {}).length, 3);
});

test("agent filter matches rounds containing the agent", () => {
  const rs = [
    round({ comp: ["sova", "jett", "omen", "killjoy", "kayo"] }),
    round({ comp: ["cypher", "jett", "omen", "viper", "raze"] }),
    round({ comp: ["sova", "neon", "breach", "clove", "cypher"] }),
  ];
  assert.equal(applyFilters(rs, { agent: "sova" }).length, 2);
  assert.equal(applyFilters(rs, { agent: "jett" }).length, 2);
  assert.equal(applyFilters(rs, { agent: "viper" }).length, 1);
  assert.equal(applyFilters(rs, { agent: "sage" }).length, 0);
});

test("cards state the number of rounds behind them", () => {
  const h = { agent: "kayo", ability: "zero-point", rate: 0.64, medianT: 8 };
  const s = habitSentence("Team X", { label: "Fast hit · Top site" }, h, "atk");
  assert.match(s, /Team X KAY\/O uses Zero Point .* around 0:08 in 64% of Fast hit · Top site rounds/);
  assert.equal(evidenceStrength(25), "solid");
  assert.equal(evidenceStrength(12), "fair");
  assert.equal(evidenceStrength(4), "thin");
});

test("habit note is plain text with sample sizes and evidence rounds", () => {
  const h = {
    rate: 0.64, count: 12, n: 19, matches: 4, winRate: 0.583,
    evidence: [
      { date: "2026-07-13", opp: "Opp A", map: "lotus", n: 3, won: true },
      { date: "2026-07-14", opp: "Opp B", map: "ice-box", n: 11, won: false },
    ],
  };
  const note = habitNote("Team X Sova uses Recon from the marked spot around 0:08 in 64% of Fast hit rounds", h);
  assert.equal(note, [
    "Team X Sova uses Recon from the marked spot around 0:08 in 64% of Fast hit rounds.",
    "64% \u00b7 12 of 19 rounds \u00b7 4 matches \u00b7 those rounds won 58% \u00b7 evidence: fair",
    "Rounds:",
    "- 2026-07-13 vs Opp A, Lotus, round 3, WIN",
    "- 2026-07-14 vs Opp B, Ice Box, round 11, LOSS",
  ].join("\n"));
});

test("habit note with no evidence still lists the Rounds header", () => {
  const h = { rate: 0.5, count: 5, n: 10, matches: 1, winRate: 0, evidence: [] };
  const lines = habitNote("S", h).split("\n");
  assert.equal(lines[0], "S.");
  assert.match(lines[1], /evidence: thin$/);
  assert.equal(lines[2], "Rounds:");
  assert.equal(lines.length, 3);
});
