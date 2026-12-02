"use strict";
(() => {
  // src/game.ts
  var SCENE_H = 140;
  var GROUND = SCENE_H - 14;
  var PLAYER = { x: 44, size: 28 };
  var CEILING = GROUND - 26 - PLAYER.size;
  function createGame(kind2, width = 600, rand = Math.random) {
    return { kind: kind2, width, rand, phase: "ready", y: 0, vy: 0, held: false, t: 0, dist: 0, coins: 0, score: 0, wait: kind2 === "runner" ? RUNWAY : 0.6, spawned: 0, things: [] };
  }
  function press(g) {
    if (g.phase === "over") g = createGame(g.kind, g.width, g.rand);
    const jump = g.kind === "runner" && g.y === 0;
    return { ...g, phase: "play", held: true, vy: jump ? 470 : g.vy };
  }
  var release = (g) => ({ ...g, held: false, vy: g.kind === "runner" ? Math.min(g.vy, SHORT_HOP) : g.vy });
  var speedAt = (kind2, t) => kind2 === "runner" ? Math.min(520, 200 + t * 2.4) : Math.min(420, 180 + t * 1.8);
  var RUNWAY = 1.5;
  var SHORT_HOP = 330;
  var LATER = 450;
  var bar = (x, y, w, h) => ({ type: "bar", x, y, w, h });
  var post = (x) => ({ type: "post", x, y: 0, w: 12, h: 28 });
  var ghost = (x, y) => ({ type: "ghost", x, y, w: 18, h: 18 });
  function runnerThing(g, x) {
    const list = [post(x), ghost(x, 0), bar(x, 0, 46, 8)];
    if (g.score >= LATER) list.push(ghost(x, 30), bar(x, 30, 52, 8));
    return list[Math.floor(g.rand() * list.length)];
  }
  function coinTrail(g, x) {
    const n = 5 + Math.floor(g.rand() * 4);
    const arc = g.rand() < 0.5 ? 34 : 0;
    const base = 6 + g.rand() * (CEILING + PLAYER.size - 22 - arc);
    return Array.from({ length: n }, (_, i) => ({
      type: "coin",
      x: x + i * 15,
      y: base + Math.sin(i / (n - 1) * Math.PI) * arc,
      w: 10,
      h: 10
    }));
  }
  function zapper(g, x) {
    const top = CEILING + PLAYER.size;
    if (g.score >= LATER && g.rand() < 0.3) return ghost(x, g.rand() * (top - 18));
    const len = Math.round(32 + g.rand() * (10 + 20 * Math.min(1, g.t / 45)));
    const flat = g.rand() < 0.5;
    const w = flat ? len : 10;
    const h = flat ? 10 : len;
    const r = g.rand();
    let y = r < 0.35 ? 0 : r < 0.7 ? top - h : g.rand() * (top - h);
    if (y < PLAYER.size - 4 && y + h > CEILING + 1) y = 0;
    return { type: "zap", x, y, w, h };
  }
  function spawn(g) {
    const x = g.width + 20;
    const ramp = Math.min(1, g.t / 60);
    if (g.kind === "runner") return { things: [runnerThing(g, x)], wait: 1.7 - ramp * 0.6 + g.rand() * (0.9 - ramp * 0.3) };
    const coinsTurn = g.spawned % 2 === 0;
    return { things: coinsTurn ? coinTrail(g, x) : [zapper(g, x)], wait: 1.7 - ramp * 0.35 };
  }
  function hits(y, o) {
    const left = PLAYER.x + 4;
    const right = PLAYER.x + PLAYER.size - 4;
    return o.x < right && o.x + o.w > left && o.y < y + PLAYER.size - 4 && o.y + o.h > y + 1;
  }
  function step(g, dt) {
    if (g.phase !== "play") return g;
    const t = g.t + dt;
    const speed = speedAt(g.kind, t);
    let { y, vy, wait, coins, spawned } = g;
    const accel = g.kind === "runner" ? -1500 : g.held ? 1900 - 900 : -900;
    vy += accel * dt;
    if (g.kind === "glide") vy = Math.max(-320, Math.min(320, vy));
    y += vy * dt;
    if (y <= 0) {
      y = 0;
      vy = Math.max(0, vy);
    }
    if (g.kind === "glide" && y >= CEILING) {
      y = CEILING;
      vy = Math.min(0, vy);
    }
    let things = g.things.map((o) => ({ ...o, x: o.x - speed * dt })).filter((o) => o.x + o.w > -10);
    wait -= dt;
    if (wait <= 0) {
      const next = spawn({ ...g, t, spawned });
      things = things.concat(next.things);
      wait = next.wait;
      spawned++;
    }
    let over = false;
    things = things.filter((o) => {
      if (!hits(y, o)) return true;
      if (o.type === "coin") {
        coins++;
        return false;
      }
      over = true;
      return true;
    });
    const dist = g.dist + speed * dt;
    return { ...g, t, y, vy, wait, spawned, coins, things, dist, score: Math.floor(dist / 10) + coins * 10, phase: over ? "over" : "play" };
  }
  var isTypingKey = (e) => e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey;

  // src/content.ts
  var DELAY = 3e3;
  var REOPEN = 500;
  var ORANGE = "#d46b51";
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var store = {
    get: (k) => {
      try {
        return localStorage.getItem("time-killer:" + k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem("time-killer:" + k, v);
      } catch {
      }
    }
  };
  var editor = () => document.querySelector('[data-testid="chat-input"], div.ProseMirror[contenteditable="true"]');
  var working = () => !!document.querySelector('[data-is-streaming="true"], button[aria-label^="Stop response" i], button[data-testid="stop-button"]');
  var isEmpty = (e) => (e.textContent ?? "").replace(/​/g, "").length === 0;
  function boxOf(e) {
    for (let n = e.parentElement, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
      const s = getComputedStyle(n);
      if (parseFloat(s.borderTopLeftRadius) >= 12 && (parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== "none")) return n;
    }
    return null;
  }
  var kind = store.get("kind") === "glide" ? "glide" : "runner";
  var game = createGame(kind);
  var since = 0;
  var dismissed = false;
  var opened = false;
  var sound = store.get("sound") !== "0";
  var audio = null;
  var flashUntil = 0;
  var clock = 0;
  var last = 0;
  var host = document.createElement("div");
  host.id = "time-killer";
  var root = host.attachShadow({ mode: "open" });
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
  var canvas = root.querySelector("canvas");
  var hint = root.getElementById("hint");
  var score = root.getElementById("score");
  var bestEl = root.getElementById("best");
  var nowEl = root.getElementById("now");
  var DIGITS = {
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
  function pixelText(text) {
    let cells = "";
    [...text].forEach((ch, n) => [...DIGITS[ch] ?? ""].forEach((bit, i) => {
      if (bit === "1") cells += `<rect x="${n * 8 + i % 3 * 2}" y="${Math.floor(i / 3) * 2}" width="2" height="2"/>`;
    }));
    return `<svg width="${text.length * 8 - 2}" height="10" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
  }
  var shownScore = "";
  var OPEN_H = 26 + SCENE_H + 36;
  var soundButton = root.getElementById("sound");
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
  var LETTERS = {
    G: "01110 10000 10111 10001 01110",
    A: "01110 10001 11111 10001 10001",
    M: "10001 11011 10101 10001 10001",
    E: "11111 10000 11110 10000 11111",
    O: "01110 10001 10001 10001 01110",
    V: "10001 10001 10001 01010 00100",
    R: "11110 10001 11110 10010 10001"
  };
  function gameOver(c, width) {
    let x = Math.round(width / 2) - 54;
    for (const ch of "GAME OVER") {
      if (ch === " ") {
        x += 8;
        continue;
      }
      LETTERS[ch].split(" ").forEach((row, j) => [...row].forEach((bit, i) => {
        if (bit === "1") c.fillRect(x + i * 2, 46 + j * 2, 2, 2);
      }));
      x += 12;
    }
  }
  var open = false;
  var best = () => Number(store.get("best:" + kind)) || 0;
  var record = () => {
    if (game.score > best()) store.set("best:" + kind, String(game.score));
  };
  function setKind(k) {
    record();
    kind = k;
    store.set("kind", k);
    game = createGame(k, canvas.clientWidth || 600);
    flashUntil = 0;
    root.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === k)));
  }
  function setOpen(next) {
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
  function rects(c, x, y, s, color, list) {
    c.fillStyle = color;
    for (const [a, b, w, h] of list) c.fillRect(Math.round(x + a * s), Math.round(y + b * s), w * s, h * s);
  }
  var POST = ["XXXXXX", "XXXXXX", ".XXXX.", ".XXXX.", ".XooX.", ".XXXX.", ".XXXX.", ".XXXX.", ".XooX.", ".XXXX.", ".XXXX.", ".XXXX.", "XXXXXX", "XXXXXX"];
  var COIN = [
    [".XXX.", "XXoXX", "XXoXX", "XXoXX", ".XXX."],
    ["..X..", ".XXX.", ".XXX.", ".XXX.", "..X.."],
    ["..X..", "..X..", "..X..", "..X..", "..X.."],
    ["..X..", ".XXX.", ".XXX.", ".XXX.", "..X.."]
  ];
  function pixels(c, map, x, y, main, accent) {
    map.forEach((row, j) => [...row].forEach((p, i) => {
      if (p !== ".") rects(c, x + i * 2, y + j * 2, 1, p === "o" ? accent : main, [[0, 0, 2, 2]]);
    }));
  }
  function zap(c, x, y, w, h, grey, frame2) {
    const upright = h > w;
    for (let i = 0; i * 2 < (upright ? h : w) - 20; i++) {
      const off = [-2, 0, 2, 0][(i + frame2) % 4];
      rects(c, x, y, 1, ORANGE, [upright ? [4 + off, 10 + i * 2, 2, 2] : [10 + i * 2, 4 + off, 2, 2]]);
    }
    for (const [nx, ny] of [[x, y], upright ? [x, y + h - 10] : [x + w - 10, y]]) {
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
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, SCENE_H);
    const grey = "#8a8b8f";
    const f = (rate) => still ? 0 : Math.floor(clock * rate) % 2;
    c.globalAlpha = 0.4;
    c.fillStyle = grey;
    const dashes = [90, 40, 140, 24, 110, 60, 170, 32];
    let gx = -(game.dist % 746);
    for (let i = 0; gx < w; i++) {
      const d = dashes[i % 8];
      c.fillRect(gx, GROUND + 1, d, 1);
      gx += d + 10;
    }
    c.globalAlpha = 1;
    for (const o of game.things) {
      const top = GROUND - o.y - o.h;
      if (o.type === "coin") pixels(c, COIN[still ? 0 : Math.floor(clock * 7) % 4], o.x, top, ORANGE, "#f3b9a5");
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
    const pad = (n) => String(n).padStart(5, "0");
    const high = pad(Math.max(best(), game.score));
    const current = pad(game.score);
    if (shownScore !== high + current) {
      shownScore = high + current;
      bestEl.innerHTML = pixelText("HI " + high);
      nowEl.innerHTML = pixelText(current);
      score.setAttribute("aria-label", `Score ${game.score}, best ${Number(high)}`);
    }
  }
  function frame(now) {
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
  var closeNow = () => {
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
    const b = ev.target.closest("button");
    if (!b) return;
    ev.preventDefault();
    if (b.dataset.kind) setKind(b.dataset.kind);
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
})();
