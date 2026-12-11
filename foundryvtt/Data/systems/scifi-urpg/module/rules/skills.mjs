import { n5Formula } from "./dice.mjs";
import { combineValues } from "./five-addition.mjs";

/** Resolve a character's skill value before using it in a check. */
export function actorSkillCheck(actor, ...keys) {
  const values = keys.map((key) => finiteNumber(actor?.system?.skills?.[key]?.value));
  const value = values.length === 1 ? values[0] : combineValues(values);
  const damage = Math.max(0, finiteNumber(actor?.system?.health?.damage));
  return { value, damage, adjustedValue: value - damage };
}

export function skillContribution(actor, key) {
  if (!actor.system.skills?.[key]) return null;

  return {
    actorId: actor.id,
    actorName: actor.name,
    key,
    ...actorSkillCheck(actor, key)
  };
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

/**
 * A single skill roll shows its damage penalty. For combined rolls, expose
 * only the calculated combined skill value so the individual contributions
 * remain private.
 */
export function skillRollFormula(contributions, roll) {
  if (contributions.length > 1) {
    const combinedValue = combineValues(contributions.map((contribution) => contribution.adjustedValue));
    return `${combinedValue} ${n5Formula(roll)}`;
  }

  const terms = contributions.map((contribution) => {
    const value = Number(contribution.value) || 0;
    const damage = Math.max(0, Number(contribution.damage) || 0);
    return damage > 0 ? `${value} - ${damage} (damage)` : String(value);
  });
  const base = terms[0] ?? "0";

  return `${base} ${n5Formula(roll)}`;
}
