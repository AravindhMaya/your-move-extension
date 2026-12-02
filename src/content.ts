// Content script: puts the game in the claude.ai reply box while a response is being written.
import { GROUND, PLAYER, SCENE_H, createGame, isTypingKey, press, release, step, type Kind } from "./game.ts";

let DELAY = 3e3;
let REOPEN = 500;
let ORANGE = "#d46b51";
let still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let store = {
  get: (k: string) => {
    try {
      return localStorage.getItem("time-killer:" + k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem("time-killer:" + k, v);
    } catch {
    }
  }
};
let editor = () => document.querySelector<HTMLElement>('[data-testid="chat-input"], div.ProseMirror[contenteditable="true"]');
let working = () => !!document.querySelector('[data-is-streaming="true"], button[aria-label^="Stop response" i], button[data-testid="stop-button"]');
let isEmpty = (e: Element) => (e.textContent ?? "").replace(/​/g, "").length === 0;
function boxOf(e: Element) {
  for (let n = e.parentElement, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
    const s = getComputedStyle(n);
    if (parseFloat(s.borderTopLeftRadius) >= 12 && (parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== "none")) return n;
  }
  return null;
}
let kind: Kind = store.get("kind") === "glide" ? "glide" : "runner";
let game = createGame(kind);
let since = 0;
let dismissed = false;
let opened = false;
let sound = store.get("sound") !== "0";
let audio: AudioContext | null = null;
let flashUntil = 0;
let clock = 0;
let last = 0;
let host = document.createElement("div");
host.id = "time-killer";
let root = host.attachShadow({ mode: "open" });
root.innerHTML = `<style>
:host{display:block;overflow:hidden;height:0;transition:height .55s cubic-bezier(.22,1,.36,1);font:12px system-ui,sans-serif;flex:none;width:100%}
@media (prefers-reduced-motion:reduce){:host{transition:none}}
.top,.tabs{display:flex;align-items:center;gap:8px;padding:0 8px}
.top{justify-content:space-between;height:26px;font-variant-numeric:tabular-nums}
#hint,#best{opacity:.55}
#score{display:flex;align-items:center;gap:12px;margin-right:8px}
#score svg{display:block;fill:currentColor}
#score i{width:1px;height:14px;background:currentColor;opacity:.2}
#score.flash #now{color:${ORANGE};animation:blink .25s steps(1) 4}
@keyframes blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){#score.flash #now{animation:none}}
.right{display:flex;align-items:center;gap:6px}
.icon{display:grid;place-items:center;width:24px;height:24px;padding:0}
.icon:hover{background:rgba(128,128,128,.15)}
.seg{display:flex;padding:3px;border-radius:999px;background:rgba(128,128,128,.12)}
.tabs{justify-content:center;height:36px}
canvas{display:block;width:100%;height:${SCENE_H}px;cursor:pointer;touch-action:none}
button{border:0;border-radius:999px;padding:4px 12px;background:transparent;color:inherit;font:inherit;cursor:pointer}
button[aria-pressed=true]{background:rgba(128,128,128,.2)}
</style>
<div class="top"><span id="hint"></span><span class="right"><span id="score" role="img"><span id="best"></span><i></i><span id="now"></span></span>
<button class="icon" id="sound"></button>
<button class="icon" id="close" aria-label="Close game" title="Close"><svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button></span></div>
<canvas aria-label="Time Killer game. Space plays, typing closes it." role="img"></canvas>
<div class="tabs"><div class="seg" role="group" aria-label="Game"><button data-kind="runner">Runner</button><button data-kind="glide">Glider</button></div></div>`;
let canvas = root.querySelector("canvas")!;
let hint = root.getElementById("hint")!;
let score = root.getElementById("score")!;
let bestEl = root.getElementById("best")!;
let nowEl = root.getElementById("now")!;
let DIGITS: Record<string, string> = {
  0: "111101101101111",
  1: "010110010010111",
  2: "111001111100111",
  3: "111001111001111",
  4: "101101111001001",
  5: "111100111001111",
  6: "111100111101111",
  7: "111001001001001",
  8: "111101111101111",
  9: "111101111001111",
  H: "101101111101101",
  I: "111010010010111"
};
function pixelText(text: string) {
  let cells = "";
  [...text].forEach((ch, n) => [...DIGITS[ch] ?? ""].forEach((bit, i) => {
    if (bit === "1") cells += `<rect x="${n * 8 + i % 3 * 2}" y="${Math.floor(i / 3) * 2}" width="2" height="2"/>`;
  }));
  return `<svg width="${text.length * 8 - 2}" height="10" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
}
let shownScore = "";
let OPEN_H = 26 + SCENE_H + 36;
let soundButton = root.getElementById("sound")!;
function showSound() {
  soundButton.setAttribute("aria-label", sound ? "Sound on" : "Sound off");
  soundButton.setAttribute("aria-pressed", String(sound));
  soundButton.title = sound ? "Mute" : "Unmute";
  soundButton.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M2 6h2.5L8 3v10l-3.500-3H2z"/><path d="${sound ? "M10.500 5.500a3.500 3.500 0 010 5M12.500 3.500a6.300 6.300 0 010 9" : "M10.500 6l4 4M14.500 6l-4 4"}"/></svg>`;
}
showSound();
function wake() {
  if (!sound) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
  }
}
function beep() {
  if (!sound || !audio || audio.state !== "running") return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(880, t);
  osc.frequency.setValueAtTime(1320, t + 0.07);
  gain.gain.setValueAtTime(0.04, t);
  gain.gain.exponentialRampToValueAtTime(1e-4, t + 0.16);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.17);
}
function crashSound() {
  if (!sound || !audio || audio.state !== "running") return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(220, t);
  osc.frequency.setValueAtTime(147, t + 0.1);
  gain.gain.setValueAtTime(0.05, t);
  gain.gain.exponentialRampToValueAtTime(1e-4, t + 0.28);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.3);
}
let LETTERS: Record<string, string> = {
  G: "01110 10000 10111 10001 01110",
  A: "01110 10001 11111 10001 10001",
  M: "10001 11011 10101 10001 10001",
  E: "11111 10000 11110 10000 11111",
  O: "01110 10001 10001 10001 01110",
  V: "10001 10001 10001 01010 00100",
  R: "11110 10001 11110 10010 10001"
};
function gameOver(c: CanvasRenderingContext2D, width: number) {
  let x = Math.round(width / 2) - 54;
  for (const ch of "GAME OVER") {
    if (ch === " ") {
      x += 8;
      continue;
    }
    LETTERS[ch]!.split(" ").forEach((row, j) => [...row].forEach((bit, i) => {
      if (bit === "1") c.fillRect(x + i * 2, 46 + j * 2, 2, 2);
    }));
    x += 12;
  }
}
let open = false;
let best = () => Number(store.get("best:" + kind)) || 0;
let record = () => {
  if (game.score > best()) store.set("best:" + kind, String(game.score));
};
function setKind(k: Kind) {
  record();
  kind = k;
  store.set("kind", k);
  game = createGame(k, canvas.clientWidth || 600);
  flashUntil = 0;
  root.querySelectorAll<HTMLElement>("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === k)));
}
function setOpen(next: boolean) {
  if (next === open) return;
  open = next;
  host.style.height = next ? OPEN_H + "px" : "0";
  host.inert = !next;
  if (next) {
    setKind(kind);
    last = 0;
    requestAnimationFrame(frame);
  } else record();
}
function rects(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, list: number[][]) {
  c.fillStyle = color;
  for (const [a, b, w, h] of list as [number, number, number, number][]) c.fillRect(Math.round(x + a * s), Math.round(y + b * s), w * s, h * s);
}
let POST = ["XXXXXX", "XXXXXX", ".XXXX.", ".XXXX.", ".XooX.", ".XXXX.", ".XXXX.", ".XXXX.", ".XooX.", ".XXXX.", ".XXXX.", ".XXXX.", "XXXXXX", "XXXXXX"];
let COIN = [
  [".XXX.", "XXoXX", "XXoXX", "XXoXX", ".XXX."],
  ["..X..", ".XXX.", ".XXX.", ".XXX.", "..X.."],
  ["..X..", "..X..", "..X..", "..X..", "..X.."],
  ["..X..", ".XXX.", ".XXX.", ".XXX.", "..X.."]
];
function pixels(c: CanvasRenderingContext2D, map: string[], x: number, y: number, main: string, accent: string) {
  map.forEach((row, j) => [...row].forEach((p, i) => {
    if (p !== ".") rects(c, x + i * 2, y + j * 2, 1, p === "o" ? accent : main, [[0, 0, 2, 2]]);
  }));
}
function zap(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, grey: string, frame2: number) {
  const upright = h > w;
  for (let i = 0; i * 2 < (upright ? h : w) - 20; i++) {
    const off = [-2, 0, 2, 0][(i + frame2) % 4]!;
    rects(c, x, y, 1, ORANGE, [upright ? [4 + off, 10 + i * 2, 2, 2] : [10 + i * 2, 4 + off, 2, 2]]);
  }
  for (const [nx, ny] of [[x, y], upright ? [x, y + h - 10] : [x + w - 10, y]] as [number, number][]) {
    rects(c, nx, ny, 1, grey, [[2, 0, 6, 2], [0, 2, 10, 6], [2, 8, 6, 2]]);
    rects(c, nx, ny, 1, ORANGE, [[4, 4, 2, 2]]);
  }
}
function draw() {
  const w = canvas.clientWidth;
  const dpr = devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(SCENE_H * dpr);
  }
  const c = canvas.getContext("2d")!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, SCENE_H);
  const grey = "#8a8b8f";
  const f = (rate: number) => still ? 0 : Math.floor(clock * rate) % 2;
  c.globalAlpha = 0.4;
  c.fillStyle = grey;
  const dashes = [90, 40, 140, 24, 110, 60, 170, 32];
  let gx = -(game.dist % 746);
  for (let i = 0; gx < w; i++) {
    const d = dashes[i % 8]!;
    c.fillRect(gx, GROUND + 1, d, 1);
    gx += d + 10;
  }
  c.globalAlpha = 1;
  for (const o of game.things) {
    const top = GROUND - o.y - o.h;
    if (o.type === "coin") pixels(c, COIN[still ? 0 : Math.floor(clock * 7) % 4]!, o.x, top, ORANGE, "#f3b9a5");
    else if (o.type === "post") pixels(c, POST, o.x, top, grey, ORANGE);
    else if (o.type === "zap") zap(c, o.x, top, o.w, o.h, grey, still ? 0 : Math.floor(clock * 10) % 4);
    else if (o.type === "ghost") {
      const hem = f(4) ? [[1, 15, 2, 2], [5, 15, 3, 2], [10, 15, 3, 2], [15, 15, 2, 2]] : [[2, 15, 3, 2], [7, 15, 4, 2], [13, 15, 3, 2]];
      rects(c, o.x, top, 1, grey, [[6, 1, 6, 1], [4, 2, 10, 1], [3, 3, 12, 1], [2, 4, 14, 2], [1, 6, 16, 9], ...hem]);
      rects(c, o.x, top, 1, "#222", [[5, 7, 2, 3], [11, 7, 2, 3]]);
    } else {
      const n = Math.floor((o.w + 2) / 6);
      const lit = still ? -1 : Math.floor(clock * 0.8 % 1 * n);
      for (let i = 0; i < n; i++) rects(c, o.x, top, 1, i === lit ? ORANGE : grey, [[i * 6, 0, 4, o.h]]);
    }
  }
  const crash = game.phase === "over";
  const fly = game.kind === "glide" && game.held && !crash;
  const air = game.y > 0;
  const x = PLAYER.x;
  const y = GROUND - game.y - PLAYER.size + 2;
  const run = game.phase === "play" && !air ? f(8) : 0;
  const wing = fly ? 4 + f(10) : air && game.kind === "glide" ? 5 : 7;
  if (fly) rects(c, x, y, 2, "rgba(212,107,81,.55)", [[5, 13, 4, 4 + f(16)]]);
  rects(c, x, y, 2, ORANGE, [
    [run ? 6 : 7, 0, 1, 1],
    [7, 1, 1, 1],
    [run ? 7 : 8, run ? 1 : 0, 1, 1],
    [5, 2 + run * 0.5, 4, 1],
    [4, 3, 6, 1],
    [3, 4, 8, 6],
    [4, 10, 6, 1],
    [1, wing, 2, 1],
    [11, wing, 2, 1],
    [4, 11, 2, air || run ? 1 : 2],
    [8, 11, 2, air || !run ? air ? 1 : 2 : 1]
  ]);
  const blink = !still && clock % 3.4 > 3.25;
  rects(c, x, y, 2, "#2a1712", crash ? [4, 8].flatMap((e) => [[e, 5, 1, 1], [e + 2, 5, 1, 1], [e + 1, 6, 1, 1], [e, 7, 1, 1], [e + 2, 7, 1, 1]]) : [[5, blink ? 6 : 5, 1, blink ? 1 : 2], [9, blink ? 6 : 5, 1, blink ? 1 : 2]]);
  if (crash) {
    c.fillStyle = grey;
    gameOver(c, w);
  }
  hint.textContent = crash ? "space to restart" : kind === "runner" ? "hold longer to jump higher" : "hold space to fly";
  score.classList.toggle("flash", clock < flashUntil);
  const pad = (n: number) => String(n).padStart(5, "0");
  const high = pad(Math.max(best(), game.score));
  const current = pad(game.score);
  if (shownScore !== high + current) {
    shownScore = high + current;
    bestEl.innerHTML = pixelText("HI " + high);
    nowEl.innerHTML = pixelText(current);
    score.setAttribute("aria-label", `Score ${game.score}, best ${Number(high)}`);
  }
}
function frame(now: number) {
  if (!open) return;
  const dt = last ? Math.min(0.05, (now - last) / 1e3) : 0;
  last = now;
  clock += dt;
  const was = game.phase;
  const hundreds = Math.floor(game.score / 100);
  game = step({ ...game, width: canvas.clientWidth || game.width }, dt);
  if (Math.floor(game.score / 100) > hundreds) {
    flashUntil = clock + 1;
    beep();
  }
  if (was === "play" && game.phase === "over") {
    record();
    crashSound();
  }
  draw();
  requestAnimationFrame(frame);
}
setInterval(() => {
  const e = editor();
  const busy = !!e && working();
  if (!busy) {
    since = 0;
    if (!e || isEmpty(e)) {
      dismissed = false;
      opened = false;
    }
  } else if (!isEmpty(e) || !since) since = Date.now();
  const box = e && boxOf(e);
  const show = !dismissed && !!box && busy && isEmpty(e) && Date.now() - since >= (opened ? REOPEN : DELAY) && !document.querySelector('[role="dialog"]');
  if (show && box.firstChild !== host) box.prepend(host);
  if (show) opened = true;
  setOpen(show);
}, 200);
let closeNow = () => {
  since = Date.now();
  setOpen(false);
};
document.addEventListener("input", closeNow, true);
addEventListener("keydown", (ev) => {
  if (!open || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
  const e = editor();
  const target = ev.composedPath()[0];
  if (!e || !(target === document.body || target instanceof Node && e.contains(target))) return;
  if (ev.code === "Space" && isEmpty(e)) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    wake();
    if (!ev.repeat) game = press(game);
  } else if (isTypingKey(ev)) {
    e.focus();
    closeNow();
  }
}, true);
addEventListener("keyup", (ev) => {
  if (ev.code === "Space") game = release(game);
}, true);
addEventListener("blur", () => {
  game = release(game);
});
canvas.addEventListener("pointerdown", (ev) => {
  ev.preventDefault();
  ev.stopPropagation();
  canvas.setPointerCapture(ev.pointerId);
  wake();
  game = press(game);
});
canvas.addEventListener("pointerup", () => {
  game = release(game);
});
root.addEventListener("click", (ev) => {
  ev.stopPropagation();
  const b = (ev.target as Element).closest("button");
  if (!b) return;
  ev.preventDefault();
  if (b.dataset.kind) setKind(b.dataset.kind as Kind);
  else if (b.id === "sound") {
    sound = !sound;
    store.set("sound", sound ? "1" : "0");
    showSound();
    wake();
  } else {
    dismissed = true;
    setOpen(false);
  }
  editor()?.focus();
});
root.querySelectorAll("button").forEach((b) => b.type = "button");
host.addEventListener("click", (ev) => ev.stopPropagation());
