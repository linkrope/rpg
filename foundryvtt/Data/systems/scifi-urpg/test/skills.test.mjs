import { test } from "node:test";
import assert from "node:assert/strict";
import { actorSkillCheck, skillContribution, skillRollFormula } from "../module/rules/skills.mjs";

test("combined skill roll formula shows only the combined skill value", () => {
  const contributions = [
    { system: { skills: { Initiative: { value: 20 } }, health: { damage: 2 } } },
    { system: { skills: { Initiative: { value: 18 } } } }
  ].map((actor) => skillContribution(actor, "Initiative"));
  const roll = { plus: 4, minus: 1 };
  const formula = skillRollFormula(contributions, roll);

  assert.equal(formula, "23 + (4 - 1) (n5)");
  assert.doesNotMatch(formula, /20|18|damage|⊕/);
});

test("a crew member's personal damage applies once to their combined skill value", () => {
  const actor = {
    system: {
      skills: { Eingebettete: { value: 5 }, Energiewaffen: { value: 5 } },
      health: { damage: 12 }
    }
  };

  assert.deepEqual(actorSkillCheck(actor, "Eingebettete", "Energiewaffen"), {
    value: 10,
    damage: 12,
    adjustedValue: -2
  });
});
