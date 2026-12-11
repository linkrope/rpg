import test from "node:test";
import assert from "node:assert/strict";
import { startShipGhostPrototype } from "../module/ship-ghost-movement.mjs";

test("movement preview enforces battery limits and confirmation spends energy", async () => {
  let ghost, preview, sprite;
  const listeners = {};
  class Container {
    constructor() { this.position = { set: (x, y) => { this.x = x; this.y = y; } }; this.events = {}; }
    addChild() {} on(name, fn) { this.events[name] = fn; } destroy() {}
  }
  class Sprite { constructor() { sprite = this; this.scale = { x: 1, y: 1 }; this.anchor = { set() {} }; this.position = { set: (x, y) => { this.x = x; this.y = y; } }; } }
  class Graphics { lineStyle() { return this; } drawRect() { return this; } }
  const previous = { PIXI: globalThis.PIXI, Hooks: globalThis.Hooks, game: globalThis.game, canvas: globalThis.canvas, ui: globalThis.ui };
  globalThis.PIXI = { Container, Sprite, Graphics };
  globalThis.Hooks = { on: () => 1, off() {} };
  globalThis.game = { settings: { get: () => false } };
  globalThis.ui = { notifications: { warn() {}, error() {} } };
  const stage = { addChild: value => { ghost = value; }, on: (name, fn) => { listeners[name] = fn; }, off() {} };
  let actorUpdate, tokenUpdate;
  const actor = { id: "a", type: "ship", system: { movement: { velocityX: 1000, velocityY: 0 }, firing: { timeDimension: 0 }, energy: { value: 0 }, mass: 10 }, update: async value => { actorUpdate = value; } };
  const ship = { actor, document: { x: 0, y: 0, width: 1, height: 1, parent: { id: "scene" }, texture: { scaleX: 0.5, scaleY: -1.5 }, update: async value => { tokenUpdate = value; } }, mesh: { texture: {} } };
  globalThis.canvas = { tokens: { controlled: [ship] }, dimensions: { size: 100 }, scene: { id: "scene", grid: { distance: 1, units: "km" } }, stage };
  try {
    const plan = startShipGhostPrototype(actor, { onChange: value => { preview = value; } });
    assert.equal(sprite.width, 50);
    assert.equal(sprite.height, 150);
    assert.equal(sprite.scale.y, -1);
    assert.equal(sprite.x, 50);
    assert.equal(sprite.y, 50);
    assert.equal(ghost.x, 100);
    plan.setDuration(4);
    assert.equal(ghost.x, 400);
    assert.equal(preview.x, 1000);
    assert.equal(preview.energyKws, 0);
    ghost.events.pointerdown({ stopPropagation() {}, global: { x: 400, y: 0 }, getLocalPosition: () => ({ x: 400, y: 0 }) });
    listeners.globalpointermove({ global: { x: 500, y: 0 }, getLocalPosition: () => ({ x: 500, y: 0 }) });
    listeners.pointerup();
    assert.equal(preview.x, 1500);
    plan.setDuration(8);
    assert.equal(ghost.x, 500);
    assert.equal(preview.x, 250);
    assert.equal(preview.energyKws, 4_687_500);
    assert.equal(preview.affordable, false);
    actor.system.firing.timeDimension = 15;
    await plan.confirm();
    assert.equal(tokenUpdate, undefined);
    actor.system.energy.value = 5_000_000;
    await plan.confirm();
    assert.equal(tokenUpdate.x, 500);
    assert.deepEqual(actorUpdate, { "system.movement.velocityX": 250, "system.movement.velocityY": 0, "system.energy.value": 312_500 });
  } finally {
    Object.assign(globalThis, previous);
  }
});
