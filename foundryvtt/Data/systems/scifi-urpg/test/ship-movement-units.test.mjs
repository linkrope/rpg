import test from "node:test";
import assert from "node:assert/strict";
import { shipSceneScale, shipVelocityForDestination, shipCoastDestination, shipMovementEnergy } from "../module/rules/ship-movement-units.mjs";

test("30 tonnes accelerating from rest one kilometre on each axis in one second spends 120000 MWs", () => {
  const result = shipMovementEnergy({ start: { x: 0, y: 0 }, target: { x: 100, y: 100 }, velocity: { x: 0, y: 0 }, pixelsPerGrid: 100, metresPerGrid: 1000, seconds: 1, massTonnes: 30 });
  assert.deepEqual(result, { x: 2000, y: 2000, energyKws: 120_000_000 });
});

test("reversing direction spends energy on braking and acceleration", () => {
  const result = shipMovementEnergy({ start: { x: 0, y: 0 }, target: { x: 0, y: 0 }, velocity: { x: 100, y: 0 }, pixelsPerGrid: 100, metresPerGrid: 1000, seconds: 1, massTonnes: 30 });
  assert.equal(result.x, -100);
  assert.equal(result.energyKws, 300_000);
});

test("four kilometres in four seconds gives one kilometre per second", () => {
  const scale = shipSceneScale({ grid: { distance: 1, units: "km" } });
  const args = { start: { x: 0, y: 0 }, pixelsPerGrid: 100, metresPerGrid: scale.metresPerGrid, seconds: 4 };
  const velocity = shipVelocityForDestination({ ...args, target: { x: 400, y: 0 } });
  assert.deepEqual(velocity, { x: 1000, y: 0 });
  assert.deepEqual(shipCoastDestination({ ...args, velocity }), { x: 400, y: 0 });
});

test("velocity is independent of scene scale and interval", () => {
  const velocity = { x: 250, y: -125 };
  for (const [units, distance, seconds] of [["km", 1, 4], ["m", 100, 8]]) {
    const scale = shipSceneScale({ grid: { distance, units } });
    const args = { start: { x: 300, y: 100 }, pixelsPerGrid: 100, metresPerGrid: scale.metresPerGrid, seconds };
    const target = shipCoastDestination({ ...args, velocity });
    assert.deepEqual(shipVelocityForDestination({ ...args, target }), velocity);
  }
});
