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

// ===================== AUDIO (Web Audio, no files needed) =====================
let AC = null, sfxG, musG, sfxOn = true, musOn = true, sfxVol = 0.7, musVol = 0.4, musicStarted = false;
function initAudio() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    sfxG = AC.createGain(); musG = AC.createGain();
    sfxG.connect(AC.destination); musG.connect(AC.destination);
    applyVol(); startMusic();
  } catch (e) { AC = null; }
}
function applyVol() { if (!AC) return; sfxG.gain.value = sfxOn ? sfxVol : 0; musG.gain.value = musOn ? musVol * 0.5 : 0; }
function tone(f, d, type, v, when, slide, dest) {
  if (!AC) return;
  const t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain();
  o.type = type || "sine"; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(v || 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(dest || sfxG); o.start(t); o.stop(t + d + 0.02);
}
function noise(d, v) {
  if (!AC) return;
  const n = Math.floor(AC.sampleRate * d), buf = AC.createBuffer(1, n, AC.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = buf; g.gain.value = v;
  s.connect(g); g.connect(sfxG); s.start();
}
const SFX = {
  click: () => tone(520, 0.06, "square", 0.1),
  move: () => tone(330, 0.12, "triangle", 0.25, 0, 220),
  good: () => { tone(660, 0.15, "sine", 0.3); tone(880, 0.25, "sine", 0.3, 0.1); },
  warn: () => tone(200, 0.3, "sawtooth", 0.18, 0, -70),
  crack: () => tone(1100, 0.05, "square", 0.12),
  shatter: () => noise(0.5, 0.5),
  hit: () => tone(140, 0.4, "sawtooth", 0.35, 0, -90),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.45, "sine", 0.3, i * 0.13)),
  lose: () => [392, 311, 233, 156].forEach((f, i) => tone(f, 0.4, "sawtooth", 0.25, i * 0.18))
};

function startMusic() {                       // soft ambient drone + sparse crystal chimes
  if (musicStarted || !AC) return; musicStarted = true;
  [55, 82.4, 110, 164.8].forEach((f, i) => {
    const o = AC.createOscillator(), g = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain();
    o.type = i % 2 ? "sine" : "triangle"; o.frequency.value = f; g.gain.value = 0.1;
    lfo.frequency.value = 0.07 + i * 0.03; lg.gain.value = 0.07; lfo.connect(lg); lg.connect(g.gain);
    o.connect(g); g.connect(musG); o.start(); lfo.start();
  });
  const sc = [329.6, 392, 440, 523.3, 587.3, 659.3];
  setInterval(() => { if (AC && musOn && state !== "paused") tone(sc[Math.floor(Math.random() * sc.length)], 2.2, "sine", 0.12, 0, 0, musG); }, 2600);
}
function syncAudioUI() {
  const s = sfxOn ? "ON" : "OFF", m = musOn ? "ON" : "OFF";
  $("btnSoundMenu").textContent = "SOUND: " + (sfxOn || musOn ? "ON" : "OFF");
  $("btnSoundHud").style.opacity = sfxOn || musOn ? 1 : 0.4;
  $("btnPSound").textContent = "SOUND: " + s; $("btnPMusic").textContent = "MUSIC: " + m;
  $("sSound").textContent = "SOUND FX: " + s; $("sMusic").textContent = "MUSIC: " + m;
  $("sSfxVol").value = sfxVol * 100; $("sMusVol").value = musVol * 100;
  applyVol();
}
function toggleAll() { const on = !(sfxOn || musOn); sfxOn = musOn = on; syncAudioUI(); }

// ===================== LAYOUT (full-screen, responsive) =====================
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); VW = innerWidth; VH = innerHeight;
  cv.width = VW * DPR; cv.height = VH * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  crystals = Array.from({ length: Math.ceil(VW / 90) }, (_, i) => ({ x: i * 90 + rnd(-20, 20), h: rnd(0.12, 0.34) * VH, w: rnd(50, 100), ph: rnd(0, 6), hue: rnd(255, 290) }));
  embers = Array.from({ length: 80 }, () => ({ x: rnd(0, VW), y: rnd(0, VH), s: rnd(0.15, 0.7), ph: rnd(0, 6), r: rnd(1, 2.6) }));
  layout(true);
}
function layout(snap) {
  if (!nodes.length) return;
  const L = LEVELS[levelIndex], gapC = 1.3, totalCols = L.nodeCount * L.cols + (L.nodeCount - 1) * gapC;
  const availW = VW - 80, availH = VH - TOP_H - BOT_H - 140;
  const cell = Math.max(36, Math.min(availW / totalCols, availH / L.rows, 150));
  const ox = (VW - totalCols * cell) / 2, oy = TOP_H + 75 + Math.max(0, (availH - L.rows * cell) / 2);
  nodes.forEach((nd, n) => {
    nd.cell = cell; nd.x = ox + n * (L.cols + gapC) * cell; nd.y = oy;
    if (snap) nd.grid.forEach((row, r) => row.forEach((b, c) => { if (b) { b.x = nd.x + c * cell; b.y = nd.y + r * cell; } }));
  });
}

// ===================== LEVEL SETUP =====================
function startLevel(i) {
  levelIndex = i; const L = LEVELS[i]; nodes = [];
  for (let n = 0; n < L.nodeCount; n++) {
    const nd = { x: 0, y: 0, cell: 80, rows: L.rows, cols: L.cols, grid: [], targets: [] };
    for (let r = 0; r < L.rows; r++) nd.grid.push(new Array(L.cols).fill(null));
    const spots = []; for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) spots.push([r, c]);
    shuffle(spots);
    for (let k = 0; k < L.rows * L.cols - L.empties; k++) { const [r, c] = spots[k]; nd.grid[r][c] = { v: 1 + Math.floor(Math.random() * L.maxV), x: 0, y: 0 }; }
    nd.targets = columnSums(nd);                    // targets come from a solved layout => always solvable
    let tries = 0, off;
    do {                                            // scramble with legal slides only
      for (let k = 0; k < 40; k++) {
        const r = Math.floor(Math.random() * L.rows), c = Math.floor(Math.random() * L.cols), d = DIRS[Math.floor(Math.random() * 4)];
        const nr = r + d[0], nc = c + d[1];
        if (nr >= 0 && nc >= 0 && nr < L.rows && nc < L.cols && nd.grid[r][c] && !nd.grid[nr][nc]) moveBead(nd, r, c, nr, nc);
      }
      off = columnSums(nd).some((v, c) => v !== nd.targets[c]);
    } while (!off && ++tries < 50);
    nodes.push(nd);
  }
  moves = 0; lives = 3; timeLeft = L.time * 1000; gameTime = 0; hitCooldown = 0; flash = 0; shake = 0;
  grabbed = false; drag = null; planes = []; shards = []; spawnTimer = 2500; shadow = null; shadowPos = null; hint = null;
  cursor = { n: 0, r: 0, c: 0 }; hist = [{ t: 0, n: 0, r: 0, c: 0 }]; warnedShadow = false;
  layout(true); prevBal = stats().balanced;
  fade = 1; banner = 2600; state = "play";
  document.body.dataset.mode = "game"; document.body.classList.toggle("l2", L.shadow || L.planes);
  show(null); computeHint();
}

// Level 1 helper: search for a short move sequence that balances the board, highlight its first move
function computeHint() {
  hint = null;
  if (levelIndex !== 0 || state !== "play") return;
  const nd = nodes[0], g = nd.grid.map(row => row.map(b => (b ? b.v : 0)));
  const dev = () => { let d = 0; for (let c = 0; c < nd.cols; c++) { let s = 0; for (let r = 0; r < nd.rows; r++) s += g[r][c]; d += Math.abs(s - nd.targets[c]); } return d; };
  if (dev() === 0) return;
  let budget = 300000, maxD = 1;
  function search(d, last) {
    if (dev() === 0) return true;
    if (d === 0 || --budget < 0) return false;
    for (let r = 0; r < nd.rows; r++) for (let c = 0; c < nd.cols; c++) {
      if (!g[r][c]) continue;
      for (const [dr, dc] of DIRS) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= nd.rows || nc >= nd.cols || g[nr][nc]) continue;
        if (last && last.fr === nr && last.fc === nc && last.tr === r && last.tc === c) continue;
        g[nr][nc] = g[r][c]; g[r][c] = 0;
        const ok = search(d - 1, { fr: r, fc: c, tr: nr, tc: nc });
        g[r][c] = g[nr][nc]; g[nr][nc] = 0;
        if (ok) { if (d === maxD) hint = { r, c, dr, dc }; return true; }
      }
    }
    return false;
  }
  for (maxD = 1; maxD <= 9 && !hint && budget > 0; maxD++) search(maxD, null);
}

// ===================== PLAYER ACTIONS =====================
function setCursor(n, r, c) {
  if (cursor.n === n && cursor.r === r && cursor.c === c) return;
  cursor = { n, r, c }; hist.push({ t: gameTime, n, r, c });   // path memory for the shadow
}
function moveCursor(dr, dc) {
  let { n, r, c } = cursor; const nd = nodes[n];
  r = clamp(r + dr, 0, nd.rows - 1); c += dc;
  if (c < 0) { if (n > 0) { n--; c = nodes[n].cols - 1; } else c = 0; }
  else if (c >= nd.cols) { if (n < nodes.length - 1) { n++; c = 0; } else c = nd.cols - 1; }
  setCursor(n, r, c);
}
function trySlide(n, r, c, dr, dc) {
  const nd = nodes[n], nr = r + dr, nc = c + dc;
  if (nr < 0 || nc < 0 || nr >= nd.rows || nc >= nd.cols) return false;
  if (!nd.grid[r][c] || nd.grid[nr][nc]) return false;
  if (isBroken(n, r, c) || isBroken(n, nr, nc)) return false;   // shattered glass blocks beads
  moveBead(nd, r, c, nr, nc); moves++; SFX.move();
  const s = stats(); if (s.balanced > prevBal) SFX.good(); prevBal = s.balanced;
  computeHint(); checkWin();
  return true;
}
function checkWin() {
  const s = stats(); if (s.balanced < s.total) return;
  const L = LEVELS[levelIndex], used = L.time * 1000 - timeLeft;
  const gain = s.total * 50 + Math.ceil(timeLeft / 1000) * 5 + lives * 50;
  carried += gain; totalTime += used; grabbed = false; drag = null; hint = null; SFX.win();
  if (levelIndex + 1 > unlocked) { unlocked = Math.min(levelIndex + 1, LEVELS.length - 1); try { localStorage.setItem("oa_unlocked", unlocked); } catch (e) {} }
  const box = (k, v) => "<div>" + k + "<b>" + v + "</b></div>";
  if (levelIndex < LEVELS.length - 1) {
    state = "levelcomplete";
    $("lcStats").innerHTML = box("Columns", s.balanced + "/" + s.total) + box("Time", fmt(used)) + box("Bonus", "+" + gain) + box("Score", carried);
    show("complete");
  } else {
    state = "victory";
    $("vStats").innerHTML = box("Levels", LEVELS.length + "/" + LEVELS.length) + box("Total time", fmt(totalTime)) + box("Final score", carried);
    show("victory");
  }
}
function endGame(reason) {
  state = "gameover"; grabbed = false; drag = null; SFX.lose();
  $("reason").textContent = reason;
  $("goStats").innerHTML = "<div>Score<b>" + (carried + stats().balanced * 50) + "</b></div><div>Level<b>" + (levelIndex + 1) + "</b></div>";
  show("gameover");
}
function damage(cause) {
  lives--; hitCooldown = 1400; flash = 1; grabbed = false; lastCause = cause; SFX.hit();
  if (lives <= 0) endGame(cause === "shadow" ? "The shadow retraced your path and caught you one time too many!" : "The shattering glass cut through your last life!");
}
function pause() { if (state !== "play") return; state = "paused"; drag = null; show("pause"); }
function resume() { if (state !== "paused") return; state = "play"; show(null); }
function toMenu() { state = "menu"; document.body.dataset.mode = "menu"; show("menu"); }

// ===================== SCREENS & BUTTONS =====================
function show(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.add("hidden"));
  if (id) $(id).classList.remove("hidden");
}
function buildLevelList() {
  const box = $("levelList"); box.innerHTML = "";
  LEVELS.forEach((L, i) => {
    const b = document.createElement("button"); b.className = "btn";
    b.textContent = "LEVEL " + (i + 1) + " \u2013 " + L.name + (i > unlocked ? "  [LOCKED]" : "");
    b.disabled = i > unlocked;
    b.onclick = () => { carried = 0; totalTime = 0; startLevel(i); };
    box.appendChild(b);
  });
}
function buildMenuAbacus() {                    // glowing abacus illustration (SVG)
  let s = '<svg viewBox="0 0 520 230" xmlns="http://www.w3.org/2000/svg"><defs>';
  COLORS.forEach((c, i) => { s += '<radialGradient id="mg' + i + '" cx="35%" cy="30%"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="' + c + '"/><stop offset="1" stop-color="#1a0f33"/></radialGradient>'; });
  s += '<linearGradient id="fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe082"/><stop offset="1" stop-color="#9a7400"/></linearGradient></defs>';
  s += '<rect x="8" y="8" width="504" height="214" rx="20" fill="#0d0820" stroke="url(#fr)" stroke-width="7"/><rect x="20" y="104" width="480" height="8" fill="url(#fr)" opacity=".8"/>';
  for (let i = 0; i < 6; i++) {
    const x = 60 + i * 80; s += '<line x1="' + x + '" y1="22" x2="' + x + '" y2="208" stroke="#a79bd6" stroke-width="4"/>';
    for (let k = 0; k < 4; k++) {
      const y = k < 2 ? 38 + k * 30 + (i % 2) * 8 : 128 + (k - 2) * 30 - (i % 3) * 6, v = (i * 2 + k) % 6;
      s += '<circle class="mb" style="animation-delay:' + ((i + k) * 0.35).toFixed(2) + 's" cx="' + x + '" cy="' + y + '" r="14" fill="url(#mg' + v + ')"/>';
    }
  }
  $("menuAbacus").innerHTML = s + "</svg>";
}
function toggleFS() {
  if (!document.fullscreenElement) { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => {}); }
  else if (document.exitFullscreen) document.exitFullscreen();
}
$("btnStart").onclick = () => { initAudio(); carried = 0; totalTime = 0; startLevel(0); };
$("btnHow").onclick = () => show("howto");
$("btnLevels").onclick = () => { buildLevelList(); show("levels"); };
$("btnSettings").onclick = () => { settingsFrom = "menu"; show("settings"); };
document.querySelectorAll("[data-back]").forEach(b => b.onclick = () => show(b.dataset.back));
$("btnSetBack").onclick = () => show(settingsFrom);
$("btnSoundMenu").onclick = () => { initAudio(); toggleAll(); };
$("btnSoundHud").onclick = () => { initAudio(); toggleAll(); };
$("btnFs").onclick = toggleFS;
$("btnPause").onclick = pause;
$("btnResume").onclick = resume;
$("btnRestart").onclick = () => startLevel(levelIndex);
$("btnPSound").onclick = () => { sfxOn = !sfxOn; syncAudioUI(); };
$("btnPMusic").onclick = () => { musOn = !musOn; syncAudioUI(); };
$("btnPSettings").onclick = () => { settingsFrom = "pause"; show("settings"); };
$("btnPMenu").onclick = toMenu;
$("sSound").onclick = $("btnPSound").onclick; $("sMusic").onclick = $("btnPMusic").onclick;
$("sSfxVol").oninput = e => { sfxVol = e.target.value / 100; applyVol(); };
$("sMusVol").oninput = e => { musVol = e.target.value / 100; applyVol(); };
$("btnNext").onclick = () => startLevel(levelIndex + 1);
$("btnAgain").onclick = () => { carried = 0; totalTime = 0; startLevel(0); };
$("btnVMenu").onclick = toMenu; $("btnGMenu").onclick = toMenu;
$("btnRetry").onclick = () => startLevel(levelIndex);
document.addEventListener("click", e => { if (e.target.closest("button")) { initAudio(); SFX.click(); } });

// ===================== INPUT =====================
document.addEventListener("keydown", e => {
  const k = e.key;
  if (k === "f" || k === "F") { toggleFS(); return; }
  if (k === "m" || k === "M") { initAudio(); toggleAll(); return; }
  if (k === "Escape" || k === "p" || k === "P") { state === "play" ? pause() : state === "paused" ? resume() : 0; return; }
  if (k === "r" || k === "R") { if (state === "play" || state === "paused" || state === "gameover") startLevel(levelIndex); return; }
  if (state !== "play") return;
  initAudio();
  if (k === " ") {                              // Space: grab a bead / confirm (drop) it
    e.preventDefault();
    if (grabbed) grabbed = false;
    else if (nodes[cursor.n].grid[cursor.r][cursor.c] && !isBroken(cursor.n, cursor.r, cursor.c)) grabbed = true;
    return;
  }
  const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
  if (!d) return;
  e.preventDefault();
  if (grabbed) { const { n, r, c } = cursor; if (trySlide(n, r, c, d[0], d[1]) && state === "play") setCursor(n, r + d[0], c + d[1]); }
  else moveCursor(d[0], d[1]);
});
function cellAt(x, y) {
  for (let n = 0; n < nodes.length; n++) {
    const nd = nodes[n], c = Math.floor((x - nd.x) / nd.cell), r = Math.floor((y - nd.y) / nd.cell);
    if (c >= 0 && r >= 0 && c < nd.cols && r < nd.rows) return { n, r, c };
  }
  return null;
}
cv.addEventListener("mousedown", e => {
  if (state !== "play") return;
  initAudio();
  const cell = cellAt(e.clientX, e.clientY); if (!cell) return;
  grabbed = false; setCursor(cell.n, cell.r, cell.c);
  if (nodes[cell.n].grid[cell.r][cell.c] && !isBroken(cell.n, cell.r, cell.c)) drag = { ...cell, sx: e.clientX, sy: e.clientY, mx: e.clientX, my: e.clientY };
});
window.addEventListener("mousemove", e => { if (drag) { drag.mx = e.clientX; drag.my = e.clientY; } });
window.addEventListener("mouseup", () => {
  if (!drag) return;
  const nd = nodes[drag.n], dx = drag.mx - drag.sx, dy = drag.my - drag.sy;
  if (state === "play" && Math.max(Math.abs(dx), Math.abs(dy)) > nd.cell * 0.3) {
    const h = Math.abs(dx) > Math.abs(dy), dr = h ? 0 : Math.sign(dy), dc = h ? Math.sign(dx) : 0, { n, r, c } = drag;
    if (trySlide(n, r, c, dr, dc) && state === "play") setCursor(n, r + dr, c + dc);
  }
  drag = null;
});
window.addEventListener("resize", resize);

// ===================== UPDATE =====================
function shadowEta() {                          // ms until the shadow reaches the player's current cell
  let best = 1e9;
  for (const h of hist) if (h.n === cursor.n && h.r === cursor.r && h.c === cursor.c) { const e = h.t + SHADOW_DELAY - gameTime; if (e > 0 && e < best) best = e; }
  return best;
}
function update(dt) {
  const L = LEVELS[levelIndex];
  gameTime += dt; timeLeft -= dt; hitCooldown = Math.max(0, hitCooldown - dt);
  if (L.planes) {
    spawnTimer -= dt;
    if (spawnTimer <= 0 && planes.length < 2) {
      const n = Math.floor(Math.random() * nodes.length), r = Math.floor(Math.random() * L.rows), c = Math.floor(Math.random() * L.cols);
      if (!planes.some(p => p.n === n && p.r === r && p.c === c)) { planes.push({ n, r, c, phase: "warn", t: 1700, max: 1700, ang: Array.from({ length: 7 }, () => rnd(0, 6.28)), tick: 0 }); SFX.warn(); }
      spawnTimer = 2800;
    }
    planes.forEach(p => {
      p.t -= dt;
      if (p.phase === "warn") {
        p.tick -= dt; if (p.tick <= 0) { SFX.crack(); p.tick = 380; }
        if (p.t <= 0) {                         // SHATTER
          p.phase = "broken"; p.t = 1500; SFX.shatter(); shake = 1;
          const nd = nodes[p.n], cx = nd.x + (p.c + 0.5) * nd.cell, cy = nd.y + (p.r + 0.5) * nd.cell;
          for (let k = 0; k < 26; k++) shards.push({ x: cx, y: cy, vx: rnd(-0.45, 0.45), vy: rnd(-0.55, 0.2), life: 900, rot: rnd(0, 6), sz: rnd(4, 11) });
          if (cursor.n === p.n && cursor.r === p.r && cursor.c === p.c) grabbed = false;
        }
      }
    });
    planes = planes.filter(p => !(p.phase === "broken" && p.t <= 0));
    if (isBroken(cursor.n, cursor.r, cursor.c) && hitCooldown <= 0) {   // standing on broken glass: lose a life, hop away
      damage("glass"); if (state !== "play") return;
      for (const d of shuffle(DIRS.slice())) {
        const nr = cursor.r + d[0], nc = cursor.c + d[1], nd = nodes[cursor.n];
        if (nr >= 0 && nc >= 0 && nr < nd.rows && nc < nd.cols && !isBroken(cursor.n, nr, nc)) { setCursor(cursor.n, nr, nc); break; }
      }
    }
  }
  if (L.shadow) {                               // shadow = where the player stood exactly 3 s ago
    let cut = -1;
    for (let i = 0; i < hist.length; i++) { if (hist[i].t <= gameTime - SHADOW_DELAY) cut = i; else break; }
    if (cut > 0) hist.splice(0, cut);
    shadow = cut >= 0 ? hist[0] : null;
    if (shadow && shadow.n === cursor.n && shadow.r === cursor.r && shadow.c === cursor.c && hitCooldown <= 0) {
      damage("shadow"); if (state !== "play") return;
      hist = [{ t: gameTime, n: cursor.n, r: cursor.r, c: cursor.c }]; shadow = null; shadowPos = null;
    }
    const eta = shadowEta();
    if (eta < 1500 && !warnedShadow) { warnedShadow = true; SFX.warn(); } else if (eta > 1700) warnedShadow = false;
  }
  if (timeLeft <= 0) { timeLeft = 0; endGame("The ledger locked before every column was balanced!"); }
}

function fxUpdate(dt) {                         // visual effects run in every state
  T += dt; flash = Math.max(0, flash - dt / 400); shake = Math.max(0, shake - dt / 450);
  fade = Math.max(0, fade - dt / 700); banner = Math.max(0, banner - dt);
  if (state !== "paused") {
    nodes.forEach(nd => nd.grid.forEach((row, r) => row.forEach((b, c) => {
      if (!b) return; const k = Math.min(1, dt * 0.018);
      b.x += (nd.x + c * nd.cell - b.x) * k; b.y += (nd.y + r * nd.cell - b.y) * k;
    })));
    shards.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.0011 * dt; s.life -= dt; s.rot += dt * 0.008; });
    shards = shards.filter(s => s.life > 0);
    if (shadow && nodes[shadow.n]) {            // smooth shadow glide
      const nd = nodes[shadow.n], tx = nd.x + (shadow.c + 0.5) * nd.cell, ty = nd.y + (shadow.r + 0.5) * nd.cell;
      if (!shadowPos) shadowPos = { x: tx, y: ty }; else { const k = Math.min(1, dt * 0.012); shadowPos.x += (tx - shadowPos.x) * k; shadowPos.y += (ty - shadowPos.y) * k; }
    }
  }
  if (state === "victory" && Math.random() < 0.8) conf.push({ x: rnd(0, VW), y: -10, vx: rnd(-0.05, 0.05), vy: rnd(0.1, 0.35), c: COLORS[Math.floor(rnd(0, 6))], r: rnd(0, 6), s: rnd(5, 11) });
  conf.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 0.006; });
  conf = conf.filter(p => p.y < VH + 20);
}

// ===================== DRAWING =====================
function rr(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawBackground() {
  const l2 = state !== "menu" && levelIndex === 1, g = ctx.createLinearGradient(0, 0, 0, VH);
  if (l2) { g.addColorStop(0, "#14040f"); g.addColorStop(1, "#030106"); } else { g.addColorStop(0, "#1d1040"); g.addColorStop(1, "#06030f"); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
  if (l2) {                                     // lava glow from below
    const lg = ctx.createRadialGradient(VW / 2, VH * 1.05, 10, VW / 2, VH * 1.05, VH * 0.8), p = 0.5 + 0.2 * Math.sin(T / 700);
    lg.addColorStop(0, "rgba(255,90,30," + p * 0.6 + ")"); lg.addColorStop(1, "rgba(255,90,30,0)");
    ctx.fillStyle = lg; ctx.fillRect(0, 0, VW, VH);
  }
  crystals.forEach(c => {                       // glowing volcanic-glass spires
    const a = 0.5 + 0.5 * Math.sin(T / 900 + c.ph);
    ctx.fillStyle = l2 ? "#0a0410" : "#0e0822";
    ctx.beginPath(); ctx.moveTo(c.x, VH); ctx.lineTo(c.x + c.w * 0.35, VH - c.h); ctx.lineTo(c.x + c.w * 0.6, VH - c.h * 0.7); ctx.lineTo(c.x + c.w, VH); ctx.fill();
    ctx.strokeStyle = "hsla(" + c.hue + ",90%,70%," + (0.15 + a * 0.35) + ")"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(c.x + c.w * 0.35, VH - c.h); ctx.lineTo(c.x + c.w * 0.5, VH); ctx.stroke();
  });
  embers.forEach(e => {                         // floating magical particles
    e.y -= e.s; e.x += Math.sin(T / 1200 + e.ph) * 0.2; if (e.y < -5) { e.y = VH + 5; e.x = rnd(0, VW); }
    ctx.fillStyle = "rgba(" + (l2 ? "255,170,120" : "190,150,255") + "," + (0.25 + 0.5 * Math.abs(Math.sin(T / 500 + e.ph))) + ")";
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7); ctx.fill();
  });
}

function drawBead(b, x, y, cs, pulse) {
  const cx = x + cs / 2, cy = y + cs / 2, rad = cs * 0.37, col = COLORS[b.v - 1];
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 16 + (pulse ? 14 : 0);
  const g = ctx.createRadialGradient(cx - rad / 3, cy - rad / 3, 2, cx, cy, rad);
  g.addColorStop(0, "#fff"); g.addColorStop(0.35, col); g.addColorStop(1, "#1a0f33");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.fill(); ctx.restore();
  ctx.fillStyle = "#12091f"; ctx.font = "bold " + Math.floor(cs * 0.34) + "px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(b.v, cx, cy + 1);
}
function drawCracks(cx, cy, size, prog, seeds) {
  ctx.strokeStyle = "rgba(240,235,255," + (0.4 + prog * 0.6) + ")"; ctx.lineWidth = 2; ctx.beginPath();
  seeds.forEach(a => {
    const len = size * prog, mx = cx + Math.cos(a) * len * 0.5, my = cy + Math.sin(a) * len * 0.5;
    ctx.moveTo(cx, cy); ctx.lineTo(mx + Math.sin(a * 9) * 5, my + Math.cos(a * 9) * 5); ctx.lineTo(cx + Math.cos(a + 0.2) * len, cy + Math.sin(a + 0.2) * len);
  });
  ctx.stroke();
}
function drawNode(nd, n) {
  const cs = nd.cell, w = nd.cols * cs, h = nd.rows * cs, sums = columnSums(nd), fs = Math.max(12, Math.min(22, cs * 0.2));
  ctx.fillStyle = "rgba(16,10,34,0.9)"; rr(nd.x - 16, nd.y - 16, w + 32, h + 32, 18); ctx.fill();
  ctx.save(); ctx.shadowColor = "#7c4dff"; ctx.shadowBlur = 24; ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (let r = 1; r < nd.rows; r++) { ctx.strokeStyle = "rgba(160,140,230,0.15)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(nd.x, nd.y + r * cs); ctx.lineTo(nd.x + w, nd.y + r * cs); ctx.stroke(); }
  for (let c = 0; c < nd.cols; c++) {
    const cx = nd.x + c * cs + cs / 2, ok = sums[c] === nd.targets[c], over = sums[c] > nd.targets[c], pu = 0.5 + 0.5 * Math.sin(T / 250);
    if (ok) { ctx.fillStyle = "rgba(105,240,174," + (0.1 + pu * 0.1) + ")"; rr(nd.x + c * cs + 3, nd.y - 6, cs - 6, h + 12, 10); ctx.fill(); }
    ctx.save(); if (ok) { ctx.shadowColor = "#69f0ae"; ctx.shadowBlur = 16; }
    ctx.strokeStyle = ok ? "#69f0ae" : "#9a8fd0"; ctx.lineWidth = ok ? 5 : 3;
    ctx.beginPath(); ctx.moveTo(cx, nd.y - 10); ctx.lineTo(cx, nd.y + h + 10); ctx.stroke(); ctx.restore();
    ctx.font = "bold " + fs + "px sans-serif"; ctx.fillStyle = "#ffd54f"; ctx.fillText("TARGET " + nd.targets[c], cx, nd.y - 34);
    ctx.fillStyle = ok ? "#69f0ae" : over ? "#ff5c7a" : "#d6d0f2";
    ctx.fillText("SUM " + sums[c] + (ok ? "  \u2713" : over ? "  \u25B2" : ""), cx, nd.y + h + 36);
  }
  for (let r = 0; r < nd.rows; r++) for (let c = 0; c < nd.cols; c++) {
    const x = nd.x + c * cs, y = nd.y + r * cs, cx = x + cs / 2, cy = y + cs / 2;
    ctx.fillStyle = "rgba(255,255,255,0.045)"; rr(x + 4, y + 4, cs - 8, cs - 8, 9); ctx.fill();
    const p = planes.find(q => q.n === n && q.r === r && q.c === c);
    if (!p) continue;
    if (p.phase === "warn") {                   // flicker + growing cracks
      const prog = 1 - p.t / p.max;
      ctx.fillStyle = "rgba(255,70,110," + (0.15 + 0.35 * Math.abs(Math.sin(T / (140 - prog * 90)))) + ")"; rr(x + 4, y + 4, cs - 8, cs - 8, 9); ctx.fill();
      drawCracks(cx, cy, cs * 0.55, prog, p.ang);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.8)"; rr(x + 4, y + 4, cs - 8, cs - 8, 9); ctx.fill(); drawCracks(cx, cy, cs * 0.6, 1, p.ang);
    }
  }
  nd.grid.forEach((row, r) => row.forEach((b, c) => {
    if (!b) return; let bx = b.x, by = b.y;
    if (drag && drag.n === n && drag.r === r && drag.c === c) {
      const dx = drag.mx - drag.sx, dy = drag.my - drag.sy;
      if (Math.abs(dx) > Math.abs(dy)) { bx = nd.x + c * cs + clamp(dx, -cs, cs); by = nd.y + r * cs; } else { bx = nd.x + c * cs; by = nd.y + r * cs + clamp(dy, -cs, cs); }
    }
    drawBead(b, bx, by, cs, hint && n === 0 && hint.r === r && hint.c === c);
  }));
}

function drawHint() {                           // Level 1: highlight the bead to move and where
  if (!hint || state !== "play") return;
  const nd = nodes[0], cs = nd.cell, x = nd.x + hint.c * cs, y = nd.y + hint.r * cs, p = 0.5 + 0.5 * Math.sin(T / 220);
  ctx.save(); ctx.strokeStyle = "rgba(255,213,79," + (0.5 + p * 0.5) + ")"; ctx.lineWidth = 4; ctx.setLineDash([8, 6]); ctx.shadowColor = "#ffd54f"; ctx.shadowBlur = 14;
  rr(x + 2, y + 2, cs - 4, cs - 4, 12); ctx.stroke(); ctx.setLineDash([]);
  const tx = x + cs / 2 + hint.dc * cs * (0.55 + p * 0.15), ty = y + cs / 2 + hint.dr * cs * (0.55 + p * 0.15), a = Math.atan2(hint.dr, hint.dc);
  ctx.fillStyle = "#ffd54f"; ctx.beginPath(); ctx.moveTo(tx + Math.cos(a) * 14, ty + Math.sin(a) * 14);
  ctx.lineTo(tx + Math.cos(a + 2.5) * 14, ty + Math.sin(a + 2.5) * 14); ctx.lineTo(tx + Math.cos(a - 2.5) * 14, ty + Math.sin(a - 2.5) * 14); ctx.fill(); ctx.restore();
}
function drawShadow() {
  if (!shadow || !shadowPos || !nodes[shadow.n]) return;
  const cs = nodes[shadow.n].cell, pts = hist.concat([{ ...cursor }]);
  ctx.save(); ctx.strokeStyle = "rgba(190,110,255,0.65)"; ctx.lineWidth = 3; ctx.setLineDash([7, 7]); ctx.lineDashOffset = -T / 40; ctx.beginPath();
  pts.forEach((h, i) => { const nd = nodes[h.n], x = nd.x + (h.c + 0.5) * nd.cell, y = nd.y + (h.r + 0.5) * nd.cell; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.stroke(); ctx.setLineDash([]);
  const r = cs * 0.36, x = shadowPos.x, y = shadowPos.y + Math.sin(T / 300) * 4;   // ghost body
  ctx.shadowColor = "#b000ff"; ctx.shadowBlur = 30; ctx.fillStyle = "rgba(4,0,12,0.95)"; ctx.beginPath(); ctx.arc(x, y - r * 0.2, r, Math.PI, 0);
  for (let i = 0; i < 4; i++) ctx.lineTo(x + r - (i + 0.5) * r / 2, y + r * (i % 2 ? 0.6 : 0.95)); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = "#e6b8ff"; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.3, 4, 0, 7); ctx.arc(x + r * 0.35, y - r * 0.3, 4, 0, 7); ctx.fill(); ctx.restore();
}
function drawCursor() {
  if (hitCooldown > 0 && Math.floor(gameTime / 90) % 2) return;
  const nd = nodes[cursor.n], cs = nd.cell, x = nd.x + cursor.c * cs, y = nd.y + cursor.r * cs, danger = shadowEta() < 1500;
  ctx.save(); ctx.strokeStyle = danger ? "#ff4d6d" : grabbed ? "#00e5ff" : "#ffd54f"; ctx.lineWidth = grabbed || danger ? 5 : 3;
  ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 16; rr(x + 2, y + 2, cs - 4, cs - 4, 12); ctx.stroke(); ctx.restore();
}
function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, VW, VH);
  ctx.save(); if (shake > 0) ctx.translate(rnd(-1, 1) * shake * 9, rnd(-1, 1) * shake * 9);
  drawBackground();
  if (state !== "menu" && nodes.length) { nodes.forEach(drawNode); drawHint(); drawShadow(); drawCursor(); }
  shards.forEach(s => {
    ctx.save(); ctx.globalAlpha = Math.max(0, s.life / 900); ctx.translate(s.x, s.y); ctx.rotate(s.rot); ctx.fillStyle = "#e4defa";
    ctx.beginPath(); ctx.moveTo(0, -s.sz); ctx.lineTo(s.sz * 0.7, s.sz * 0.6); ctx.lineTo(-s.sz * 0.7, s.sz * 0.4); ctx.fill(); ctx.restore();
  });
ctx.restore();
  conf.forEach(p => { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
  if (state === "play" || state === "paused") {
    const eta = shadowEta();
    if (eta < 1500) {                           // red vignette = shadow approaching
      const a = (1 - eta / 1500) * (0.35 + 0.2 * Math.sin(T / 80)), v = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.35, VW / 2, VH / 2, VH * 0.9);
      v.addColorStop(0, "rgba(120,0,40,0)"); v.addColorStop(1, "rgba(160,0,60," + a + ")"); ctx.fillStyle = v; ctx.fillRect(0, 0, VW, VH);
    }
  }
  if (flash > 0) { ctx.fillStyle = "rgba(255,40,80," + flash * 0.35 + ")"; ctx.fillRect(0, 0, VW, VH); }
  if (banner > 0 && state === "play") {         // level title banner
    const a = Math.min(1, banner / 600, (2600 - banner) / 400);
    ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.textAlign = "center"; ctx.fillStyle = "#ffd54f"; ctx.shadowColor = "#7c4dff"; ctx.shadowBlur = 24;
    ctx.font = "bold " + Math.max(22, VH * 0.05) + "px Georgia, serif"; ctx.fillText("LEVEL " + (levelIndex + 1) + " \u2014 " + LEVELS[levelIndex].name.toUpperCase(), VW / 2, TOP_H + 38); ctx.restore();
  }
  if (fade > 0) { ctx.fillStyle = "rgba(5,3,12," + fade + ")"; ctx.fillRect(0, 0, VW, VH); }
}
// ===================== HUD =====================
function tipText() {
  const L = LEVELS[levelIndex], s = stats();
  if (levelIndex === 0) {
    if (moves === 0) return "Welcome! Drag the glowing bead into the empty slot (or press Space on it, then an Arrow key).";
    if (s.balanced === 0) return "Make every SUM equal its golden TARGET. Sliding sideways moves value between columns. Follow the glow!";
    return "Nice! " + s.balanced + " of " + s.total + " columns balanced. Keep following the glowing bead.";
  }
  return "Keep moving! The shadow walks your path 3 seconds later. Leave flickering glass before it shatters. " + s.balanced + "/" + s.total + " balanced.";
}
function updateHud() {
  const s = stats(), L = LEVELS[levelIndex];
  $("lvlName").textContent = (levelIndex + 1) + ". " + L.name;
  $("score").textContent = carried + s.balanced * 50;
  $("time").textContent = fmt(timeLeft); $("time").style.color = timeLeft < 15000 ? "#ff5c7a" : "";
  $("lives").textContent = "\u2665".repeat(Math.max(0, lives));
  $("ledgerFill").style.width = (s.total ? s.balanced / s.total * 100 : 0) + "%";
  $("ledgerText").textContent = s.balanced + "/" + s.total;
  $("tip").textContent = tipText();
  $("wShadow").classList.toggle("active", L.shadow && shadowEta() < 1500);
  $("wGlass").classList.toggle("active", planes.length > 0);
}

// ===================== MAIN LOOP =====================
function loop(t) {
  const dt = Math.min(50, t - lastT || 16); lastT = t;
  if (state === "play") update(dt);
  fxUpdate(dt); draw();
  if (nodes.length && state !== "menu") updateHud();
  requestAnimationFrame(loop);
}
buildMenuAbacus(); syncAudioUI(); resize(); show("menu");
requestAnimationFrame(loop);
