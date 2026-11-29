import { test } from "node:test";
import assert from "node:assert/strict";

test("ship design display rounds floating-point free tonnage to three decimals", async () => {
  globalThis.ActorSheet = class { async getData() { return {}; } };
  globalThis.game = { actors: new Map() };
  const { SciFiShipSheet } = await import(`../module/sheets/ship-sheet.mjs?test=${Date.now()}`);
  const sheet = Object.create(SciFiShipSheet.prototype);
  sheet.actor = {
    system: {
      design: { mode: "standard", baseMark: "I", length: 40, tonnageOverride: null },
      crew: { members: [] }, weapon: {}, movement: { velocityX: 0, velocityY: 0 },
    },
    items: [],
  };

  const context = await sheet.getData();

  assert.equal(context.specificationDisplay.freeTonnage, "0.512");
  assert.equal(context.damageInput, "");
  assert.equal(context.damagePenaltyDisplay, "0");
  assert.equal(context.hasDamagePenalty, false);
});

test("ship damage input rounds to one fractional digit", async () => {
  globalThis.ActorSheet = class { async getData() { return {}; } };
  globalThis.game = { actors: new Map() };
  const { SciFiShipSheet } = await import(`../module/sheets/ship-sheet.mjs?damage-display-test=${Date.now()}`);
  const sheet = Object.create(SciFiShipSheet.prototype);
  sheet.actor = {
    system: {
      damage: 1.25,
      design: { mode: "standard", baseMark: "I", length: 40, tonnageOverride: null },
      crew: { members: [] }, weapon: {}, movement: { velocityX: 0, velocityY: 0 },
    },
    items: [],
  };

  const context = await sheet.getData();

  assert.equal(context.damageInput, "1.3");
  assert.equal(context.damagePenaltyDisplay, "6");
  assert.equal(context.hasDamagePenalty, true);
});

test("saved firing times below one second display the minimum", async () => {
  globalThis.ActorSheet = class { async getData() { return {}; } };
  globalThis.game = { actors: new Map() };
  const { SciFiShipSheet } = await import(`../module/sheets/ship-sheet.mjs?firing-time-display-test=${Date.now()}`);
  const sheet = Object.create(SciFiShipSheet.prototype);
  sheet.actor = {
    system: {
      firing: { timeDimension: -5, energyMws: null },
      design: { mode: "standard", baseMark: "I", length: 40, tonnageOverride: null },
      crew: { members: [] }, weapon: {}, movement: { velocityX: 0, velocityY: 0 },
    },
    items: [],
  };

  const context = await sheet.getData();

  assert.equal(context.attack.seconds, "1");
  assert.equal(context.attack.timeBonus, "+0");
});

test("ship firing controls display the selected shot damage", async () => {
  globalThis.ActorSheet = class { async getData() { return {}; } };
  globalThis.game = { actors: new Map() };
  const { SciFiShipSheet } = await import(`../module/sheets/ship-sheet.mjs?firing-damage-display-test=${Date.now()}`);
  const sheet = Object.create(SciFiShipSheet.prototype);
  sheet.actor = {
    system: {
      firing: { timeDimension: 5, energyMws: 2 },
      design: { gunMassOverride: 0.25 },
      crew: { members: [] }, weapon: {}, movement: { velocityX: 0, velocityY: 0 },
    },
    items: [],
  };

  const context = await sheet.getData();

  assert.equal(context.attack.damage, "1.6");
  assert.equal(context.attack.hasWeapon, true);
});

test("clearing ship damage resets it to zero", async () => {
  globalThis.ActorSheet = class {};
  globalThis.foundry = { utils: { deepClone: (value) => ({ ...value }) } };
  const { SciFiShipSheet } = await import(`../module/sheets/ship-sheet.mjs?test=${Date.now()}`);
  let updateData;
  const sheet = Object.create(SciFiShipSheet.prototype);
  sheet.actor = { update: async (data) => { updateData = data; } };

  await sheet._updateObject({}, { "system.damage": "-" });

  assert.deepEqual(updateData, { "system.damage": 0 });
});

test("editing and clearing the damage penalty updates structural damage", async () => {
  globalThis.ActorSheet = class {};
  const { SciFiShipSheet } = await import(`../module/sheets/ship-sheet.mjs?penalty-edit-test=${Date.now()}`);
  const updates = [];
  const sheet = Object.create(SciFiShipSheet.prototype);
  sheet.actor = { system: { design: { tonnageOverride: 30 } }, update: async (value) => updates.push(value) };
  await sheet._onDamagePenaltyChange({ currentTarget: { value: "10" }, stopPropagation() {} });
  await sheet._onDamagePenaltyChange({ currentTarget: { value: "20" }, stopPropagation() {} });
  await sheet._onDamagePenaltyChange({ currentTarget: { value: "-10" }, stopPropagation() {} });
  await sheet._onDamagePenaltyChange({ currentTarget: { value: "" }, stopPropagation() {} });
  assert.deepEqual(updates, [{ "system.damage": 15 }, { "system.damage": 30 }, { "system.damage": 0 }, { "system.damage": 0 }]);
});
