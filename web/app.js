import {
  applyFilters, groupRounds, findHabits, habitSentence, habitNote, operatorProfile,
  evidenceStrength, roleOf, titleCase, fmtT,
} from "./model.js";

const $ = (id) => document.getElementById(id);
const T_MAX = 100;            // barcode spans 0:00–1:40
const BUY = 0.06;             // share of the strip used for buy-phase casts
const ROW_LIMIT = 60;
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const COLORS = {};

const state = {
  index: null, team: null,
  f: { side: "atk", map: "", opp: "", event: "", patch: "", agent: "" },
  group: null, habit: null, window: [0, 20], showOp: false, allRows: false,
};

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

async function init() {
  for (const k of ["controller", "initiator", "duelist", "sentinel", "other", "kill", "death", "plant", "accent"]) {
    COLORS[k] = css(`--${k}`);
  }
  state.index = await getJSON("data/index.json");
  const params = new URLSearchParams(location.search);
  const teamSel = $("f-team");
  teamSel.innerHTML = state.index.teams
    .map((t) => `<option value="${t.id}">${esc(t.name)} · ${t.series} matches</option>`).join("");
  teamSel.value = params.get("team") || state.index.teams[0].id;
  if (params.get("map")) state.f.map = params.get("map");
  if (params.get("side")) state.f.side = params.get("side");
  if (params.get("agent")) state.f.agent = params.get("agent");
  teamSel.onchange = () => loadTeam(teamSel.value, true);
  for (const k of ["map", "opp", "event", "patch", "agent"]) {
    $(`f-${k}`).onchange = (e) => { state.f[k] = e.target.value; resetSelection(); render(); };
  }
  $("f-side").onclick = (e) => {
    if (!e.target.dataset.v) return;
    state.f.side = e.target.dataset.v;
    state.window = state.f.side === "def" ? [-40, 0] : [0, 20];
    $("f-window").value = state.window.join(",");
    for (const b of $("f-side").children) b.classList.toggle("on", b.dataset.v === state.f.side);
    resetSelection(); render();
  };
  $("f-window").onchange = (e) => { state.window = e.target.value.split(",").map(Number); state.habit = null; render(); };
  $("f-op").onchange = (e) => { state.showOp = e.target.checked; drawMap(); };
  $("more").onclick = () => { state.allRows = true; renderBars(); };
  if (state.f.side === "def") { state.window = [-40, 0]; $("f-window").value = "-40,0"; }
  await loadTeam(teamSel.value, false);
}

function resetSelection() { state.group = null; state.habit = null; state.allRows = false; }

async function loadTeam(id, reset) {
  state.team = await getJSON(`data/team/${id}.json`);
  if (reset) { state.f = { ...state.f, map: "", opp: "", event: "", patch: "", agent: "" }; }
  resetSelection();
  fillFilters();
  render();
}

function fillFilters() {
  const rs = state.team.rounds;
  const opts = (key, label, fmt = (v) => v) => {
    const counts = new Map();
    for (const r of rs) counts.set(r[key], (counts.get(r[key]) || 0) + 1);
    return [`<option value="">All ${label}</option>`]
      .concat([...counts].sort((a, b) => b[1] - a[1]).map(([v, n]) => `<option value="${esc(v)}">${esc(fmt(v))} (${n})</option>`));
  };
  $("f-map").innerHTML = opts("map", "maps", titleCase).join("");
  const oppNames = new Map(rs.map((r) => [r.oppId, r.opp]));
  $("f-opp").innerHTML = opts("oppId", "opponents", (v) => oppNames.get(v)).join("");
  $("f-event").innerHTML = opts("event", "events").join("");
  $("f-patch").innerHTML = opts("patch", "patches").join("");
  const agentCounts = new Map();
  for (const r of rs) if (r.comp) for (const a of r.comp) agentCounts.set(a, (agentCounts.get(a) || 0) + 1);
  $("f-agent").innerHTML = [`<option value="">All agents</option>`]
    .concat([...agentCounts].sort((a, b) => b[1] - a[1]).map(([v, n]) => `<option value="${esc(v)}">${esc(titleCase(v))} (${n})</option>`)).join("");
  for (const k of ["map", "opp", "event", "patch", "agent"]) $(`f-${k}`).value = state.f[k];
  for (const b of $("f-side").children) b.classList.toggle("on", b.dataset.v === state.f.side);
}

// ---------- derived data ----------
function filtered() { return applyFilters(state.team.rounds, state.f); }

function siteNamesFor(map) { return (state.index.maps[map]?.sites || []).map((s) => s.name); }

function currentGroups(rounds) {
  return groupRounds(rounds, { map: state.f.map, side: state.f.side, siteNames: siteNamesFor(state.f.map) });
}

function selectedRounds(rounds, groups) {
  const g = groups.find((x) => x.key === state.group);
  return g ? g.rounds : rounds;
}

// The map panel needs one map: the filter, or the most played map in the selection.
function panelMap(rounds) {
  if (state.f.map) return state.f.map;
  const c = new Map();
  for (const r of rounds) c.set(r.map, (c.get(r.map) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// ---------- render ----------
function render() {
  const rounds = filtered();
  const groups = currentGroups(rounds);
  const sel = selectedRounds(rounds, groups);
  renderGroups(rounds, groups);
  renderBars();
  const m = panelMap(sel);
  const onMap = sel.filter((r) => r.map === m);
  const habits = onMap.length ? findHabits(onMap, { window: state.window }) : [];
  state.view = { rounds, groups, sel, map: m, onMap, habits };
  renderHabits();
  renderOps();
  drawMap();
  renderEvidence();
}

function renderGroups(rounds, groups) {
  const side = state.f.side === "atk" ? "attack" : "defense";
  $("groups-title").textContent = state.f.side === "atk" ? "Tempo groups" : "Where opponents plant on them";
  $("groups-sub").textContent = `${state.team.name}, ${rounds.length} ${side} rounds` +
    (state.f.map ? "" : " · pick a map to split by site");
  if (!rounds.length) { $("groups").innerHTML = `<div class="empty">No rounds match these filters.</div>`; return; }
  $("groups").innerHTML = groups.map((g) => `
    <button class="group ${g.key === state.group ? "on" : ""}" data-k="${g.key}" title="${esc(g.hint)}">
      <div class="name">${esc(g.label)}</div>
      <div><span class="big">${Math.round(g.share * 100)}%</span> <span class="muted">of ${side} rounds</span></div>
      <div class="bar"><i style="width:${(g.share * 100).toFixed(1)}%"></i></div>
      <div class="muted">n=${g.n} rounds · ${g.matches} matches · won ${Math.round(g.winRate * 100)}%
        <span class="badge ${evidenceStrength(g.n)}">${evidenceStrength(g.n)}</span></div>
    </button>`).join("");
  for (const el of $("groups").children) {
    el.onclick = () => { state.group = state.group === el.dataset.k ? null : el.dataset.k; state.habit = null; state.allRows = false; render(); };
  }
}

function renderBars() {
  const rounds = filtered();
  const groups = currentGroups(rounds);
  const g = groups.find((x) => x.key === state.group);
  const list = g ? g.rounds : rounds;
  $("bars-title").textContent = g ? `Rounds · ${g.label} (n=${g.n})` : `Rounds (n=${list.length})`;
  const shown = state.allRows ? list : list.slice(-ROW_LIMIT).reverse();
  $("more").hidden = state.allRows || list.length <= ROW_LIMIT;
  $("more").textContent = `Show all ${list.length} rounds`;
  const ticks = [0, 20, 40, 60, 80, 100];
  $("axis").innerHTML = `<span></span><div class="ticks">${ticks.map((t) =>
    `<span style="left:${(BUY + (1 - BUY) * t / T_MAX) * 100}%">${fmtT(t)}</span>`).join("")}</div><span></span>`;
  const sites = siteNamesFor(state.f.map);
  $("bars").innerHTML = shown.map((r, i) => `
    <div class="bar-row" data-i="${i}">
      <div class="lbl"><b>${r.date.slice(2)}</b> vs ${esc(r.opp)} · ${titleCase(r.map)} R${r.n}</div>
      <canvas></canvas>
      <div class="res ${r.won ? "w" : "l"}">${r.won ? "WIN" : "LOSS"}</div>
    </div>`).join("");
  [...$("bars").children].forEach((row, i) => {
    const r = shown[i];
    drawBarcode(row.querySelector("canvas"), r);
    row.onmousemove = (e) => tip(e, barTip(r, sites));
    row.onmouseleave = () => tip(null);
  });
}

function barTip(r, sites) {
  const p = r.plant ? `plant ${fmtT(r.plant[0])}${r.plant[1] !== null && sites[r.plant[1]] ? " · " + sites[r.plant[1]] : ""}` : "no plant";
  const fk = r.fk ? `first kill ${fmtT(r.fk[0])} (${r.fk[1] ? "theirs" : "against them"})` : "no kills";
  return `<b>${esc(r.event)}</b><br>${r.date} · vs ${esc(r.opp)} · ${titleCase(r.map)} round ${r.n}<br>${p} · ${fk}<br>` +
    `${r.casts.length} utility casts · ${r.comp.map(titleCase).join(", ")}`;
}

function drawBarcode(cv, r) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 600, h = 18;
  cv.width = w * dpr; cv.height = h * dpr;
  const c = cv.getContext("2d");
  c.scale(dpr, dpr);
  const X = (t) => t < 0 ? (BUY * w) * (1 + Math.max(t, -40) / 40) : BUY * w + (1 - BUY) * w * Math.min(t, T_MAX) / T_MAX;
  c.fillStyle = "#0b0e13"; c.fillRect(0, 0, w, h);
  c.fillStyle = "#151b23"; c.fillRect(0, 0, BUY * w, h);
  c.fillStyle = "#1f2731";
  for (const t of [20, 40, 60, 80]) c.fillRect(X(t), 0, 1, h);
  c.fillStyle = "rgba(74,168,255,.12)";
  const [w0, w1] = state.window;
  c.fillRect(X(w0), 0, X(w1) - X(w0), h);
  for (const [t, agent] of r.casts) {
    c.fillStyle = COLORS[roleOf(agent)];
    c.fillRect(X(t), 4, 1.6, 10);
  }
  for (const [t, mine] of r.kills) {
    if (t > T_MAX) continue;
    c.fillStyle = mine ? COLORS.kill : COLORS.death;
    c.fillRect(X(t) - 1, mine ? 0 : h - 4, 3, 4);
  }
  if (r.plant && r.plant[0] <= T_MAX) {
    const x = X(r.plant[0]);
    c.fillStyle = COLORS.plant;
    c.beginPath(); c.moveTo(x, 2); c.lineTo(x + 5, 9); c.lineTo(x, 16); c.lineTo(x - 5, 9); c.fill();
  }
  if (r.end <= T_MAX) { c.fillStyle = "#e6edf3"; c.fillRect(X(r.end), 0, 1, h); }
}

function habitScope() {
  const { map, sel } = state.view;
  const g = state.view.groups.find((x) => x.key === state.group) ||
    { label: state.f.side === "atk" ? "all attack" : "all defense", n: sel.length };
  const scope = map && !state.f.map ? ` on ${titleCase(map)}` : "";
  return { g, scope };
}

function renderHabits() {
  const { habits, onMap } = state.view;
  const { g, scope } = habitScope();
  if (!onMap.length) { $("habits").innerHTML = `<div class="empty">No rounds to read.</div>`; return; }
  if (!habits.length) {
    $("habits").innerHTML = `<div class="empty">No spot repeats in half the rounds${scope} (n=${onMap.length}). Try another window or group.</div>`;
    return;
  }
  $("habits").innerHTML = habits.slice(0, 6).map((h, i) => `
    <div class="habit ${state.habit === i ? "on" : ""}" data-i="${i}" style="border-left-color:${COLORS[roleOf(h.agent)]}">
      <div class="s">${esc(habitSentence(state.team.name, g, h, state.f.side, scope))}.</div>
      <div class="meta">
        <span class="pct">${Math.round(h.rate * 100)}%</span>
        <span>${h.count} of ${h.n} rounds · ${h.matches} matches</span>
        <span>spot (${h.x}, ${h.y})</span>
        <span>those rounds won ${Math.round(h.winRate * 100)}%</span>
        <span class="badge ${evidenceStrength(h.count)}">${evidenceStrength(h.count)}</span>
      </div>
    </div>`).join("");
  for (const el of $("habits").children) {
    el.onclick = () => { const i = +el.dataset.i; state.habit = state.habit === i ? null : i; renderHabits(); drawMap(); renderEvidence(); };
  }
}

function renderOps() {
  const { onMap, map } = state.view;
  const ops = operatorProfile(onMap, state.team.players);
  $("op-sub").textContent = map ? `${titleCase(map)}, ${onMap.length} rounds in view` : "";
  if (!ops.length) { $("ops").innerHTML = `<div class="empty">No Operator kills in these rounds.</div>`; return; }
  $("ops").innerHTML = `<table><tr><th>Player</th><th class="num">Op kills</th><th class="num">Rounds with an Op kill</th></tr>` +
    ops.slice(0, 5).map((o) => `<tr><td>${esc(o.player)}</td><td class="num">${o.kills}</td>
      <td class="num">${o.roundsWithKill} of ${onMap.length} (${Math.round(o.perRound * 100)}%)</td></tr>`).join("") + `</table>`;
}

function renderEvidence() {
  const h = state.habit !== null ? state.view.habits[state.habit] : null;
  $("evidence-panel").hidden = !h;
  if (!h) return;
  $("evidence").innerHTML = `<table><tr><th>Date</th><th>Opponent</th><th>Map</th><th class="num">Round</th><th>Result</th></tr>` +
    h.evidence.map((r) => `<tr><td>${r.date}</td><td>${esc(r.opp)}</td><td>${titleCase(r.map)}</td>
      <td class="num">${r.n}</td><td class="res ${r.won ? "w" : "l"}">${r.won ? "WIN" : "LOSS"}</td></tr>`).join("") + `</table>`;
  const btn = $("copy-note");
  btn.textContent = "Copy note";
  clearTimeout(copyTimer);
  btn.onclick = async () => {
    const { g, scope } = habitScope();
    const note = habitNote(habitSentence(state.team.name, g, h, state.f.side, scope), h);
    let label;
    try { await navigator.clipboard.writeText(note); label = "Copied"; } catch { label = "Copy failed"; }
    btn.textContent = label;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { btn.textContent = "Copy note"; }, 1500);
  };
}
let copyTimer = 0;

// ---------- map ----------
function drawMap() {
  const cv = $("map"), c = cv.getContext("2d");
  const S = cv.width;
  c.clearRect(0, 0, S, S);
  const { map, onMap, habits } = state.view;
  const meta = map && state.index.maps[map];
  if (!meta) { $("map-sub").textContent = "no map"; return; }
  const f = meta.frame, span = f.x1 - f.x0;
  const P = (x, y) => [((x - f.x0) / span) * S, S - ((y - f.y0) / span) * S];
  c.imageSmoothingEnabled = true;
  c.drawImage(outline(map, meta.grid), 0, 0, S, S);
  const [w0, w1] = state.window;
  const habit = state.habit !== null ? habits[state.habit] : null;
  let dots = 0;
  for (const r of onMap) {
    for (const [t, agent, ability, x, y] of r.casts) {
      if (t < w0 || t > w1 || x === null) continue;
      if (habit && (agent !== habit.agent || ability !== habit.ability)) continue;
      const [px, py] = P(x, y);
      c.fillStyle = COLORS[roleOf(agent)];
      c.globalAlpha = habit ? 0.85 : 0.45;
      c.beginPath(); c.arc(px, py, habit ? 3.5 : 2.4, 0, Math.PI * 2); c.fill();
      dots++;
    }
  }
  c.globalAlpha = 1;
  if (state.showOp) {
    for (const r of onMap) for (const [, mine, weapon, x, y] of r.kills) {
      if (!mine || weapon !== "operator" || x === null) continue;
      const [px, py] = P(x, y);
      c.strokeStyle = "#fff"; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(px - 4, py - 4); c.lineTo(px + 4, py + 4); c.moveTo(px + 4, py - 4); c.lineTo(px - 4, py + 4); c.stroke();
    }
  }
  for (const s of meta.sites) {
    const [px, py] = P(s.x, s.y);
    c.fillStyle = "rgba(250,204,21,.9)"; c.font = "600 14px system-ui";
    c.textAlign = "center"; c.fillText(s.name.replace(" site", ""), px, py + 5);
  }
  if (habit) {
    const [px, py] = P(habit.x, habit.y);
    c.strokeStyle = COLORS.accent; c.lineWidth = 2.5;
    c.beginPath(); c.arc(px, py, (habit.radius / span) * S, 0, Math.PI * 2); c.stroke();
  }
  $("map-sub").textContent = `${titleCase(map)} · ${onMap.length} rounds · ${dots} casts ${fmtWindow()}` +
    (!state.f.map ? " · most played map in view" : "");
}

// Walkable area drawn from where players stood: a small bitmap, scaled up smoothly.
const outlines = new Map();
function outline(map, grid) {
  if (outlines.has(map)) return outlines.get(map);
  const G = grid.length, cv = document.createElement("canvas");
  cv.width = cv.height = G;
  const ctx = cv.getContext("2d"), img = ctx.createImageData(G, G);
  grid.forEach((row, gy) => {
    for (let gx = 0; gx < G; gx++) {
      if (row[gx] !== "1") continue;
      const i = ((G - 1 - gy) * G + gx) * 4;
      img.data.set([40, 50, 63, 255], i);
    }
  });
  ctx.putImageData(img, 0, 0);
  outlines.set(map, cv);
  return cv;
}

const fmtWindow = () => state.window[0] < 0 ? "in buy phase" : `${fmtT(state.window[0])}–${fmtT(state.window[1])}`;

function tip(e, html) {
  const t = $("tip");
  if (!e) { t.hidden = true; return; }
  t.innerHTML = html; t.hidden = false;
  t.style.left = Math.min(e.clientX + 14, innerWidth - 330) + "px";
  t.style.top = e.clientY + 14 + "px";
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

init().catch((err) => { document.body.insertAdjacentHTML("afterbegin", `<p style="color:#f87171;padding:12px">${esc(err.message)}</p>`); });
