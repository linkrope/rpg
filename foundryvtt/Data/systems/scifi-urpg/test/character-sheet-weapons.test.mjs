import { test } from "node:test";
import assert from "node:assert/strict";

class Items extends Map {
  filter(predicate) {
    return Array.from(this.values()).filter(predicate);
  }
}

async function createSheet(actor) {
  globalThis.ActorSheet = class {
    constructor(sheetActor) { this.actor = sheetActor; }
  };
  globalThis.Application = class {};
  globalThis.foundry = { utils: { escapeHTML: (value) => String(value) } };
  const { SciFiCharacterSheet } = await import(`../module/sheets/character-sheet.mjs?weapons=${Date.now()}-${Math.random()}`);
  return new SciFiCharacterSheet(actor);
}

test("clicking a weapon row equips that weapon", async () => {
  const updates = [];
  const actor = {
    system: { weapon: { selected: "Unarmed" }, skills: {}, health: {} },
    items: new Items([["laser", { id: "laser", type: "weapon", name: "Laser", system: {} }]]),
    update: async (change) => { updates.push(change); }
  };
  const sheet = await createSheet(actor);

  await sheet._onEquipWeapon({
    preventDefault() {},
    currentTarget: { dataset: { weaponId: "laser" } }
  });

  assert.deepEqual(updates, [{ "system.weapon.selected": "laser" }]);
});

test("aim state exposes a penalty only when aiming narrows the target", async () => {
  const actor = {
    system: { weapon: { selected: "Unarmed" }, skills: { Waffenlos: { value: 12 } }, health: {} },
    items: new Items(),
    update: async () => {}
  };
  const sheet = await createSheet(actor);

  assert.equal(sheet._buildAttackContext(actor.system).hasAimPenalty, false);
  sheet._attackAimZones = new Set(["head"]);
  const aimed = sheet._buildAttackContext(actor.system);
  assert.equal(aimed.hasAimPenalty, true);
  assert.equal(aimed.aimPen, 17);
});

test("clearing damage on the character sheet removes unconscious after saving", async () => {
  const calls = [];
  const actor = {
    system: { health: { damage: 8 } },
    statuses: new Set(["unconscious"]),
    async update(change) {
      calls.push(change);
      this.system.health.damage = change["system.health.damage"];
      return this;
    },
    async toggleStatusEffect(status, options) {
      calls.push([status, options]);
    }
  };
  const sheet = await createSheet(actor);
  foundry.utils.deepClone = structuredClone;
  foundry.utils.expandObject = () => ({});

  await sheet._updateObject({}, { "system.health.damage": 2 });
  await sheet._updateObject({}, { "system.health.damage": "" });
  await sheet._updateObject({}, { "system.health.damage": "" });

  assert.deepEqual(calls, [
    { "system.health.damage": 2 },
    { "system.health.damage": 0 },
    ["unconscious", { active: false }],
    { "system.health.damage": 0 }
  ]);
});
