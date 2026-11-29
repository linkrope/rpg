// PROTOTYPE: launched from the Movement tab for the selected ship token.
// Stores metres/second; y increases down the Foundry canvas. Dragging is continuous.
// The displayed energy cost is illustrative and is NOT deducted.
import { shipFiringSeconds } from "../module/rules/ship-combat.mjs";
import { shipSceneScale, shipCoastDestination, shipVelocityForDestination } from "../module/rules/ship-movement-units.mjs";

export function startShipGhostPrototype(actor, { onChange = () => {}, onEnd = () => {} } = {}) {
const ship = canvas.tokens.controlled[0];
if (canvas.tokens.controlled.length !== 1 || ship?.actor?.type !== "ship" || ship.actor.id !== actor.id) {
  ui.notifications.warn("Select this ship’s token on the canvas first.");
  return;
}
if (globalThis.scifiShipGhostPrototype) globalThis.scifiShipGhostPrototype();

const size = canvas.dimensions.size;
const scale = shipSceneScale(canvas.scene);
let seconds = shipFiringSeconds(ship.actor.system.firing?.timeDimension);
const start = { x: ship.document.x, y: ship.document.y };
const initialRotation = Number(ship.document.rotation) || 0;
const velocity = {
  x: Number(ship.actor.system.movement.velocityX),
  y: Number(ship.actor.system.movement.velocityY)
};
if (!Number.isFinite(velocity.x) || !Number.isFinite(velocity.y) || !Number.isFinite(size) || size <= 0 || !(scale.metresPerGrid > 0)) {
  ui.notifications.warn("Movement requires a positive scene distance and a metric unit (mm, cm, m, or km).");
  return;
}
let coast = shipCoastDestination({ start, velocity, pixelsPerGrid: size, metresPerGrid: scale.metresPerGrid, seconds });
const stage = canvas.stage;
let target = { ...coast };
let dragging = false;
let disposed = false;
let committing = false;
let lastTap = null;
let pointerStart = null;
let pointerMoved = false;
const previousEventMode = ship.eventMode;
ship.eventMode = "none";
const movementGuard = Hooks.on("preUpdateToken", (document, changes, options) => {
  if (document !== ship.document || options.scifiShipGhostCommit) return;
  if (changes.x !== undefined || changes.y !== undefined || changes.rotation !== undefined) {
    ui.notifications.warn("Cancel or confirm the ship movement plan first.");
    return false;
  }
});
const teardownGuard = Hooks.on("canvasTearDown", () => cleanup());
const actorUpdateGuard = Hooks.on("updateActor", (updatedActor, changes) => {
  if (updatedActor !== ship.actor) return;
  if (changes.system?.firing?.timeDimension !== undefined || changes["system.firing.timeDimension"] !== undefined) {
    setDuration(shipFiringSeconds(updatedActor.system.firing?.timeDimension));
  }
});

const ghost = new PIXI.Container();
const sprite = new PIXI.Sprite(ship.mesh.texture);
sprite.width = ship.document.width * size;
sprite.height = ship.document.height * size;
sprite.anchor.set(0.5);
sprite.position.set(sprite.width / 2, sprite.height / 2);
sprite.alpha = 0.55;
ghost.addChild(sprite);
const outline = new PIXI.Graphics();
outline.lineStyle(4, 0x44ddff, 1).drawRect(0, 0, sprite.width, sprite.height);
ghost.addChild(outline);
ghost.position.set(target.x, target.y);
ghost.eventMode = "static";
ghost.cursor = "grab";
stage.addChild(ghost);

function refresh() {
  const dx = (target.x - coast.x) / size;
  const dy = (target.y - coast.y) / size;
  const mass = Math.max(0, Number(ship.actor.system.mass) || 0);
  const cost = Math.ceil((Math.abs(dx) + Math.abs(dy)) * mass);
  const next = shipVelocityForDestination({ start, target, pixelsPerGrid: size, metresPerGrid: scale.metresPerGrid, seconds });
  onChange({ ...next, energyKws: cost });
  sprite.angle = predictedRotation();
  ghost.position.set(target.x, target.y);
}
function predictedRotation() {
  const dx = target.x - start.x;
  const dy = target.y - start.y;
  if (!game.settings.get("core", "tokenAutoRotate") || (!dx && !dy)) return initialRotation;
  // Foundry v14 rotates movement to ray.angle - 90 degrees.
  return ((Math.atan2(dy, dx) * 180 / Math.PI - 90) % 360 + 360) % 360;
}
function cleanup() {
  if (disposed) return;
  disposed = true;
  stage.off("globalpointermove", onMove);
  stage.off("pointerup", onUp);
  stage.off("pointerupoutside", onUp);
  Hooks.off("preUpdateToken", movementGuard);
  Hooks.off("canvasTearDown", teardownGuard);
  Hooks.off("updateActor", actorUpdateGuard);
  ship.eventMode = previousEventMode;
  ghost.destroy({ children: true });
  if (globalThis.scifiShipGhostPrototype === cleanup) delete globalThis.scifiShipGhostPrototype;
  onEnd();
}
function onMove(event) {
  if (!dragging) return;
  if (pointerStart && Math.hypot(event.global.x - pointerStart.x, event.global.y - pointerStart.y) > 6) {
    pointerMoved = true;
    lastTap = null;
  }
  const point = event.getLocalPosition(stage);
  target = {
    x: point.x - dragOffset.x,
    y: point.y - dragOffset.y
  };
  refresh();
}
function onUp() { dragging = false; ghost.cursor = "grab"; }
let dragOffset = { x: 0, y: 0 };
ghost.on("pointerdown", event => {
  event.stopPropagation();
  const point = event.getLocalPosition(stage);
  pointerStart = { x: event.global.x, y: event.global.y };
  pointerMoved = false;
  dragOffset = { x: point.x - target.x, y: point.y - target.y };
  dragging = true;
  ghost.cursor = "grabbing";
});
ghost.on("pointertap", event => {
  event.stopPropagation();
  if (event.button !== 0 || pointerMoved) { lastTap = null; return; }
  const now = event.timeStamp;
  const point = event.global;
  if (lastTap && now - lastTap.time <= 500 && now >= lastTap.time &&
      Math.hypot(point.x - lastTap.x, point.y - lastTap.y) <= 12) {
    lastTap = null;
    void confirm();
  } else lastTap = { time: now, x: point.x, y: point.y };
});
stage.on("globalpointermove", onMove);
stage.on("pointerup", onUp);
stage.on("pointerupoutside", onUp);
function setDuration(value) {
  if (disposed || committing || !Number.isFinite(value) || value <= 0 || value === seconds) return;
  const wasCoasting = target.x === coast.x && target.y === coast.y;
  seconds = value;
  coast = shipCoastDestination({ start, velocity, pixelsPerGrid: size, metresPerGrid: scale.metresPerGrid, seconds });
  if (wasCoasting) target = { ...coast };
  lastTap = null;
  refresh();
}
async function confirm() {
  if (committing || disposed) return;
  if (canvas.scene.id !== ship.document.parent.id || ship.document.x !== start.x || ship.document.y !== start.y ||
      (Number(ship.document.rotation) || 0) !== initialRotation ||
      shipFiringSeconds(ship.actor.system.firing?.timeDimension) !== seconds ||
      shipSceneScale(canvas.scene).metresPerGrid !== scale.metresPerGrid ||
      Number(ship.actor.system.movement.velocityX) !== velocity.x || Number(ship.actor.system.movement.velocityY) !== velocity.y) {
    ui.notifications.warn("Ship position, velocity, movement duration, or scene scale changed. Plan movement again.");
    cleanup();
    return;
  }
  committing = true;
  const next = target.x === coast.x && target.y === coast.y ? velocity
    : shipVelocityForDestination({ start, target, pixelsPerGrid: size, metresPerGrid: scale.metresPerGrid, seconds });
  try {
    await ship.document.update({ x: target.x, y: target.y, rotation: predictedRotation() }, { scifiShipGhostCommit: true });
    if (next.x !== velocity.x || next.y !== velocity.y) {
      await ship.actor.update({ "system.movement.velocityX": next.x, "system.movement.velocityY": next.y });
    }
    cleanup();
  } catch (error) {
    console.error("Ship ghost prototype:", error);
    ui.notifications.error("Movement update failed. Check the ship position and velocity before retrying.");
    cleanup();
  }
}
globalThis.scifiShipGhostPrototype = cleanup;
refresh();
return { confirm, cancel: cleanup, refresh, setDuration };

}
