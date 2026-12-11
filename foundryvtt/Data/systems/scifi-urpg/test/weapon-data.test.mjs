import { test } from "node:test";
import assert from "node:assert/strict";

test("weapon migration removes legacy range and rate and retains muzzle velocity in m/s", async () => {
  globalThis.foundry = {
    abstract: {
      TypeDataModel: class {
        static migrateData(source) { return source; }
      }
    },
    data: { fields: {} }
  };
  const { WeaponDataModel } = await import(`../module/data/character-data.mjs?test=${Date.now()}`);
  const source = { range: 40, rate: 2, nozzle: "600m/s", clip: 30 };

  assert.deepEqual(WeaponDataModel.migrateData(source), {
    rangeModifier: 0,
    clip: 30,
    muzzleVelocity: "600"
  });
});

test("weapon migration preserves Light and respects an explicitly blank muzzle velocity", async () => {
  const { WeaponDataModel } = await import("../module/data/character-data.mjs");

  assert.equal(WeaponDataModel.migrateData({ nozzle: "Light" }).muzzleVelocity, "Light");
  assert.equal(WeaponDataModel.migrateData({ nozzle: "Light", muzzleVelocity: "" }).muzzleVelocity, "");
});

test("weapon migration preserves an already configured range modifier", async () => {
  const { WeaponDataModel } = await import(`../module/data/character-data.mjs?test=preserve-${Date.now()}`);
  const source = { range: 20, rate: 4, rangeModifier: -3 };

  assert.deepEqual(WeaponDataModel.migrateData(source), { rangeModifier: -3 });
});
