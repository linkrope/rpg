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
