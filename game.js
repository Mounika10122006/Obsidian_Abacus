"use strict";
/* ===================== OBSIDIAN ABACUS (G1007) =====================
   Slide beads into empty slots so every column sum equals its target
   before the ledger (timer) locks. Level 2 adds a 3-second path-retracing
   shadow and shattering cleavage planes. */
const $ = id => document.getElementById(id);
const cv = $("game"), ctx = cv.getContext("2d");

// ---------- Settings / constants ----------
const LEVELS = [
  { name: "Guided Starter Quarry", nodeCount: 1, rows: 3, cols: 3, empties: 2, time: 150, maxV: 5, shadow: false, planes: false },
  { name: "Advanced Volcanic Quarry", nodeCount: 2, rows: 4, cols: 3, empties: 3, time: 120, maxV: 6, shadow: true, planes: true }
];
const SHADOW_DELAY = 3000;                       // shadow retraces your path after exactly 3 seconds
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const COLORS = ["#b388ff", "#7c4dff", "#e0e0ff", "#ffd54f", "#ff8a65", "#4dd0e1"];
const TOP_H = 62, BOT_H = 78;

// ---------- Game state ----------
let VW = innerWidth, VH = innerHeight, DPR = 1;
let state = "menu";                // menu | play | paused | levelcomplete | victory | gameover
let levelIndex = 0, carried = 0, totalTime = 0, unlocked = 0, settingsFrom = "menu";
try { unlocked = +localStorage.getItem("oa_unlocked") || 0; } catch (e) {}
let nodes = [], cursor = { n: 0, r: 0, c: 0 }, grabbed = false, drag = null;
let moves = 0, lives = 3, timeLeft = 0, gameTime = 0, hitCooldown = 0, flash = 0, shake = 0, fade = 0, banner = 0;
let hist = [], shadow = null, shadowPos = null, planes = [], spawnTimer = 0, lastCause = "";
let hint = null, prevBal = 0, warnedShadow = false;
let shards = [], conf = [], crystals = [], embers = [], lastT = 0, T = 0;

// ---------- Helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function columnSums(nd) {
  const s = new Array(nd.cols).fill(0);
  for (let r = 0; r < nd.rows; r++) for (let c = 0; c < nd.cols; c++) if (nd.grid[r][c]) s[c] += nd.grid[r][c].v;
  return s;
}
function stats() {
  let balanced = 0, total = 0;
  nodes.forEach(nd => columnSums(nd).forEach((v, c) => { total++; if (v === nd.targets[c]) balanced++; }));
  return { balanced, total };
}
const moveBead = (nd, r, c, nr, nc) => { nd.grid[nr][nc] = nd.grid[r][c]; nd.grid[r][c] = null; };
const isBroken = (n, r, c) => planes.some(p => p.phase === "broken" && p.n === n && p.r === r && p.c === c);
const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

