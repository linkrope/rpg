import test from "node:test";
import assert from "node:assert/strict";
import { startShipGhostPrototype } from "../prototypes/ship-ghost-movement.mjs";

test("duration changes move a coasting ghost but retain a chosen destination", () => {
  let ghost, preview;
  const listeners = {};
  class Container {
    constructor() { this.position = { set: (x, y) => { this.x = x; this.y = y; } }; this.events = {}; }
    addChild() {} on(name, fn) { this.events[name] = fn; } destroy() {}
  }
  class Sprite { constructor() { this.anchor = { set() {} }; this.position = { set() {} }; } }
  class Graphics { lineStyle() { return this; } drawRect() { return this; } }
  const previous = { PIXI: globalThis.PIXI, Hooks: globalThis.Hooks, game: globalThis.game, canvas: globalThis.canvas };
  globalThis.PIXI = { Container, Sprite, Graphics };
  globalThis.Hooks = { on: () => 1, off() {} };
  globalThis.game = { settings: { get: () => false } };
  const stage = { addChild: value => { ghost = value; }, on: (name, fn) => { listeners[name] = fn; }, off() {} };
  const actor = { id: "a", type: "ship", system: { movement: { velocityX: 1000, velocityY: 0 }, firing: { timeDimension: 0 }, mass: 10 } };
  const ship = { actor, document: { x: 0, y: 0, width: 1, height: 1 }, mesh: { texture: {} } };
  globalThis.canvas = { tokens: { controlled: [ship] }, dimensions: { size: 100 }, scene: { grid: { distance: 1, units: "km" } }, stage };
  try {
    const plan = startShipGhostPrototype(actor, { onChange: value => { preview = value; } });
    assert.equal(ghost.x, 100);
    plan.setDuration(4);
    assert.equal(ghost.x, 400);
    assert.equal(preview.x, 1000);
    assert.equal(preview.energyKws, 0);
    ghost.events.pointerdown({ stopPropagation() {}, global: { x: 400, y: 0 }, getLocalPosition: () => ({ x: 400, y: 0 }) });
    listeners.globalpointermove({ global: { x: 500, y: 0 }, getLocalPosition: () => ({ x: 500, y: 0 }) });
    listeners.pointerup();
    assert.equal(preview.x, 1250);
    plan.setDuration(8);
    assert.equal(ghost.x, 500);
    assert.equal(preview.x, 625);
    assert.equal(preview.energyKws, 30);
    plan.cancel();
  } finally {
    Object.assign(globalThis, previous);
  }
});
