// Ship velocities are stored in metres per second. A scene grid supplies the
// distance represented by its pixel size, including on gridless scenes.
export function shipSceneScale(scene) {
  const unit = String(scene?.grid?.units ?? "m").trim() || "m";
  const metresPerUnit = { mm: 0.001, cm: 0.01, m: 1, km: 1000 }[unit.toLowerCase()];
  const distance = Number(scene?.grid?.distance);
  return { unit, metresPerUnit, metresPerGrid: distance * metresPerUnit };
}

export function shipVelocityForDestination({ start, target, pixelsPerGrid, metresPerGrid, seconds }) {
  const factor = metresPerGrid / (pixelsPerGrid * seconds);
  return { x: (target.x - start.x) * factor, y: (target.y - start.y) * factor };
}

export function shipCoastDestination({ start, velocity, pixelsPerGrid, metresPerGrid, seconds }) {
  const factor = pixelsPerGrid * seconds / metresPerGrid;
  return { x: start.x + velocity.x * factor, y: start.y + velocity.y * factor };
}

/** Uniform acceleration: displacement is the average of the initial and final velocities. */
export function shipMovementEnergy({ start, target, velocity, pixelsPerGrid, metresPerGrid, seconds, massTonnes }) {
  const average = shipVelocityForDestination({ start, target, pixelsPerGrid, metresPerGrid, seconds });
  const next = { x: 2 * average.x - velocity.x, y: 2 * average.y - velocity.y };
  const dx = next.x - velocity.x, dy = next.y - velocity.y;
  const deltaSquared = dx ** 2 + dy ** 2;
  const minimumAt = deltaSquared ? Math.min(1, Math.max(0, -(velocity.x * dx + velocity.y * dy) / deltaSquared)) : 0;
  const minimumSquared = (velocity.x + minimumAt * dx) ** 2 + (velocity.y + minimumAt * dy) ** 2;
  const initialSquared = velocity.x ** 2 + velocity.y ** 2;
  const finalSquared = next.x ** 2 + next.y ** 2;
  // Count braking and acceleration separately; tonnes to kg and joules to kWs cancel.
  const energyKws = Math.ceil(0.5 * Math.max(0, Number(massTonnes) || 0) * Math.max(0, initialSquared + finalSquared - 2 * minimumSquared));
  return { ...next, energyKws };
}
