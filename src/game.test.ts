import assert from "node:assert/strict";
import { test } from "node:test";
import { CEILING, LATER, PLAYER, RUNWAY, createGame, hits, isTypingKey, speedAt, press, release, shouldExpand, step, type Game, type Thing } from "./game.ts";

const run = (g: Game, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) g = step(g, 1 / 60);
  return g;
};
const calm = (kind: Game["kind"]) => ({ ...createGame(kind, 600, () => 0.5), wait: 999 });
const at = (type: Thing["type"], y: number): Thing => ({ type, x: PLAYER.x, y, w: 18, h: 18 });

test("runner jumps and lands", () => {
  let g = press(calm("runner"));
  g = run(g, 0.3);
  assert.ok(g.y > 60);
  g = run(g, 0.6);
  assert.equal(g.y, 0);
});
test("floor obstacle ends the round, floating one passes overhead", () => {
  const base = { ...press(calm("runner")), vy: 0 };
  assert.equal(step({ ...base, things: [at("ghost", 0)] }, 0.001).phase, "over");
  assert.equal(step({ ...base, things: [at("ghost", 30)] }, 0.001).phase, "play");
});
test("press after a crash starts a new round", () => {
  const g = press({ ...calm("runner"), phase: "over", score: 50 });
  assert.equal(g.phase, "play");
  assert.equal(g.score, 0);
});
test("glide: floor and ceiling are safe", () => {
  let g = run(press(calm("glide")), 2);
  assert.equal(g.y, CEILING);
  g = run(release(g), 2);
  assert.equal(g.y, 0);
  assert.equal(g.phase, "play");
});
test("glide: coins score, zappers end the round", () => {
  const base = release(press(calm("glide")));
  const got = step({ ...base, things: [at("coin", 0)] }, 0.001);
  assert.equal(got.coins, 1);
  assert.ok(got.score >= 10);
  assert.equal(step({ ...base, things: [at("zap", 0)] }, 0.001).phase, "over");
});
test("box expands only after the delay, empty, while thinking", () => {
  assert.equal(shouldExpand(true, "", 2999, 3000), false);
  assert.equal(shouldExpand(true, "", 3000, 3000), true);
  assert.equal(shouldExpand(true, "a", 5000, 3000), false);
  assert.equal(shouldExpand(false, "", 5000, 3000), false);
});
test("typing keys", () => {
  assert.equal(isTypingKey({ key: "a" }), true);
  assert.equal(isTypingKey({ key: " " }), false);
  assert.equal(isTypingKey({ key: "Shift" }), false);
  assert.equal(isTypingKey({ key: "v", metaKey: true }), false);
});
test("opening is calm: clear runway, no floating obstacles early", () => {
  let g = press(createGame("runner", 600, () => 0.99));
  g = run(g, RUNWAY - 0.1);
  assert.equal(g.things.length, 0);
  g = run(g, 0.2);
  assert.equal(g.things.length, 1);
  assert.equal(g.things[0]!.y, 0);
});
test("glide opens with coins", () => {
  const g = run(press(createGame("glide", 600, () => 0.5)), 0.7);
  assert.ok(g.things.length >= 5 && g.things.every((o) => o.type === "coin"));
});
const peak = (g: Game) => { let top = 0; for (let i = 0; i < 60; i++) { g = step(g, 1 / 60); top = Math.max(top, g.y); } return top; };

test("holding jumps higher than tapping", () => {
  const full = peak(press(calm("runner")));
  const tap = peak(release(press(calm("runner"))));
  assert.ok(full > 65 && tap > 28 && tap < 45, `${full} ${tap}`);
});
test("speed keeps rising", () => {
  assert.ok(speedAt("runner", 120) > speedAt("runner", 60));
  assert.ok(speedAt("glide", 120) > speedAt("glide", 60));
});
test("floating obstacles only after the later score", () => {
  const spawn = (dist: number) => step({ ...press(calm("runner")), rand: () => 0.99, dist, score: dist / 10, wait: 0 }, 0.001).things[0]!;
  assert.equal(spawn(0).y, 0);
  assert.ok(spawn(LATER * 10 + 10).y > 0);
});
test("no restart until space is pressed again", () => {
  const over = { ...calm("runner"), phase: "over" as const };
  assert.equal(run(over, 1).phase, "over");
  assert.equal(press(over).phase, "play");
});
test("every zapper leaves a way past", () => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    const g = { ...createGame("glide", 600, rand), phase: "play" as const, t: 90, spawned: 1, wait: 0 };
    const z = step(g, 0.001).things.find((o) => o.type === "zap")!;
    const free = Array.from({ length: CEILING + 1 }, (_, y) => y).some((y) => !hits(y, { ...z, x: PLAYER.x }));
    assert.ok(free, `${z.y} ${z.h}`);
  }
});
