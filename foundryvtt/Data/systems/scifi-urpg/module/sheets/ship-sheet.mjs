import { actorNameElement, postRollCard } from "../chat.mjs";
import { distanceToTarget } from "../rules/distance.mjs";
import {
  generateReactorEnergy,
  setShieldCharge,
  resolveShipAttack,
  shipDamagePenalty,
  shipCrewRoleTotal,
  shipFiringDimension,
  shipFiringProfile,
  shipWeaponEnergyCost,
  shipWeaponOutput,
  shipWeaponShotOutput,
} from "../rules/ship-combat.mjs";
import { calculateShipSpecification, SHIP_PROFILES, standardShipDesign } from "../rules/ship-design.mjs";
import { n5Formula, rollN5 } from "../rules/dice.mjs";
import { bepToKBep, kBepToBep, kwsToMws, mwsToKws } from "../rules/ship-units.mjs";
import { startShipGhostPrototype } from "../ship-ghost-movement.mjs";
import { shipSceneScale } from "../rules/ship-movement-units.mjs";

const CREW_SKILL_ROLLS = {
  gunner: { skill: "Eingebettete ⊕ Energiewaffen", roleName: "gunner" },
  pilot: { skill: "Raumfahrzeuge", roleName: "pilot" },
};

function number(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function movementDisplay(x, y) {
  const scale = shipSceneScale(globalThis.canvas?.scene);
  const metresPerUnit = scale.metresPerUnit || 1;
  const vx = number(x) / metresPerUnit, vy = number(y) / metresPerUnit;
  const format = value => (Math.abs(value) < 0.05 ? 0 : value).toFixed(1);
  return { x: format(vx), y: format(vy), unit: scale.metresPerUnit ? scale.unit : "m" };
}

function designInput(design = {}) {
  const standard = standardShipDesign(design.baseMark);
  const massOverride = (value) => value === null || value === undefined || value === ""
    ? null
    : Math.max(0, number(value));
  return {
    mode: design.mode === "custom" ? "custom" : "standard",
    baseMark: SHIP_PROFILES[design.baseMark] ? design.baseMark : standard.baseMark,
    length: Math.max(0, number(design.length ?? standard.length)),
    tonnageOverride: design.tonnageOverride === null || design.tonnageOverride === undefined
      ? null
      : Math.max(0, number(design.tonnageOverride)),
    hullThicknessOverride: design.hullThicknessOverride === null || design.hullThicknessOverride === undefined || design.hullThicknessOverride === ""
      ? null
      : Math.max(1, number(design.hullThicknessOverride)),
    batteryMassOverride: massOverride(design.batteryMassOverride),
    generatorMassOverride: massOverride(design.generatorMassOverride),
    shieldMassOverride: massOverride(design.shieldMassOverride),
    gunMassOverride: massOverride(design.gunMassOverride),
  };
}

function displayShipNumber(value, fractionDigits = 3) {
  const factor = 10 ** fractionDigits;
  const rounded = Math.round((number(value) + Number.EPSILON) * factor) / factor;
  return String(rounded);
}

function firingEnergyPercent(ship, firing) {
  if (ship.system.firing?.energyPercent != null) return Math.min(100, Math.max(0, Math.round(number(ship.system.firing.energyPercent) / 5) * 5));
  const full = shipFiringProfile(ship, { timeDimension: firing.timeDimension, energyPercent: 100 });
  return full.energyMws > 0 ? Math.min(100, Math.max(0, Math.round(firing.energyMws / full.energyMws * 20) * 5)) : 100;
}

function displayFiringSeconds(seconds) {
  const value = Math.max(0, number(seconds));
  if (value > 0 && value < 1) return `1/${Math.round(1 / value)}`;
  return displayShipNumber(value, 0);
}

function inputShipNumber(value) {
  return number(value) === 0 ? "" : displayShipNumber(value, 1);
}

function displaySpecification(specification) {
  return Object.fromEntries(Object.entries(specification).map(([key, value]) => [key, displayShipNumber(value)]));
}

function resolvedCrewMembers(ship) {
  return (ship?.system?.crew?.members ?? []).flatMap((member) => {
    const actor = game.actors?.get(member.actorId);
    return actor?.type === "character" ? [{
      actor,
      pilot: !!member.pilot,
      gunner: !!member.gunner,
    }] : [];
  });
}

export async function rollShipCrewSkill(actor, role) {
  const configuration = CREW_SKILL_ROLLS[role];
  if (!configuration) return;

  const crewMembers = resolvedCrewMembers(actor);
  const assignedCrew = crewMembers.filter((member) => member[role]);
  if (!assignedCrew.length) {
    ui.notifications.warn(`Assign at least one ${configuration.roleName} before rolling ${configuration.skill}.`);
    return;
  }

  const crewSkill = shipCrewRoleTotal(crewMembers, role, configuration.skill);
  const damagePenalty = shipDamagePenalty(actor);
  const base = crewSkill - damagePenalty;
  const roll = rollN5();
  const result = base + roll.total;
  const crewNames = [...new Set(assignedCrew.map((member) => member.actor.name))].join(", ");
  const formula = damagePenalty
    ? `${crewSkill} (${configuration.skill}) − ${displayShipNumber(damagePenalty, 0)} (damage) ${n5Formula(roll)}`
    : `${base} ${n5Formula(roll)}`;
  const content = `
    <div class="scifi-urpg-chat-card" data-scifi-urpg-roll-result="${Number(result)}" data-scifi-urpg-actor-id="${foundry.utils.escapeHTML(actor.id)}">
      <h3>${configuration.skill}</h3>
      <p>${actorNameElement(actor)}: ${foundry.utils.escapeHTML(crewNames)}</p>
      <div class="roll-formula">${foundry.utils.escapeHTML(formula)}</div>
      <div class="roll-result">${result}</div>
    </div>
  `;
  const publicContent = `
    <div class="scifi-urpg-chat-card" data-scifi-urpg-roll-result="${Number(result)}" data-scifi-urpg-actor-id="${foundry.utils.escapeHTML(actor.id)}">
      <h3>${configuration.skill}</h3>
      <p>${actorNameElement(actor)}: ${foundry.utils.escapeHTML(crewNames)}</p>
      <div class="roll-result">${result}</div>
    </div>
  `;

  await postRollCard(actor, {
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    publicContent,
    result,
  });
}

export async function shipAttack(actor, { bonus = 0, firingProfile = null } = {}) {
  if (shipWeaponOutput(actor).damage <= 0) {
    ui.notifications.warn("This ship has no gun output.");
    return;
  }
  const targetToken = game.user?.targets?.size === 1 ? [...game.user.targets][0] : null;
  const target = targetToken?.actor;
  if (target?.type !== "ship") {
    ui.notifications.warn("Target exactly one SciFi ship before firing.");
    return;
  }
  const distance = distanceToTarget(actor, targetToken);
  if (distance === null) {
    ui.notifications.warn("Place both ships on the scene before firing.");
    return;
  }
  const crewMembers = resolvedCrewMembers(actor);
  if (!crewMembers.some((member) => member.gunner)) {
    ui.notifications.warn("Assign at least one gunner before firing.");
    return;
  }
  const selectedProfile = firingProfile ?? shipFiringProfile(actor, actor.system.firing);
  const energyCost = shipWeaponEnergyCost(actor, selectedProfile);
  if (energyCost > number(actor.system.energy?.value)) {
    ui.notifications.warn(`Insufficient energy: firing the ship weapon needs ${displayShipNumber(kwsToMws(energyCost))} MWs.`);
    return;
  }

  const outcome = resolveShipAttack({
    attacker: actor,
    target,
    crewMembers,
    targetCrewMembers: resolvedCrewMembers(target),
    bonus,
    distance,
    firingProfile: selectedProfile,
    timeBonus: number(selectedProfile.timeDimension),
  });
  if (Object.keys(outcome.attackerUpdateData).length) {
    await game.scifiUrpg.updateShip(actor, outcome.attackerUpdateData);
  }
  await game.scifiUrpg.updateShip(target, outcome.updateData, {
    token: targetToken,
    beforeApply: (updateRequest) => postShipAttackMessage(actor, outcome, { updateRequest }),
  });
}

export async function postShipAttackMessage(actor, outcome, { updateRequest = null } = {}) {
  const gunneryBeforeDamage = outcome.gunneryBeforeDamage ?? outcome.gunnery;
  const evasionBeforeDamage = outcome.evasionBeforeDamage ?? outcome.evasion;
  const formula = [
    `${gunneryBeforeDamage} (Eingebettete ⊕ Energiewaffen)`,
    outcome.attackerDamage ? `− ${displayShipNumber(outcome.attackerDamage, 0)} (damage)` : null,
    outcome.bonus ? `${outcome.bonus >= 0 ? "+" : "−"} ${Math.abs(outcome.bonus)} (Modifier)` : null,
    outcome.timeBonus ? `${outcome.timeBonus >= 0 ? "+" : "−"} ${Math.abs(outcome.timeBonus)} (duration)` : null,
    outcome.rangePenalty ? `${outcome.rangePenalty >= 0 ? "+" : "−"} ${Math.abs(outcome.rangePenalty).toFixed(1)} (range ${(outcome.distance / 1_000).toFixed(1)} km)` : null,
    outcome.defenderDamage
      ? `− ${evasionBeforeDamage} (Raumfahrzeuge) + ${displayShipNumber(outcome.defenderDamage, 0)} (damage)`
      : `− ${outcome.evasion} (Raumfahrzeuge)`,
    `+ ${n5Formula(outcome.roll, { leadingPlus: false })}`,
  ].filter(Boolean).join(" ");
  const weaponName = foundry.utils.escapeHTML(outcome.weapon?.name ?? "ship weapon");
  const damage = outcome.hit
    ? `<p>Damage ${displayShipNumber(bepToKBep(outcome.rawDamage), 1)} kBEP: ${[
      `shields absorb ${displayShipNumber(bepToKBep(outcome.shieldDamage), 1)} kBEP`,
      outcome.hullArmorDamage ? `hull armor absorbs ${displayShipNumber(outcome.hullArmorDamage, 1)} BEP` : null,
      outcome.shipDamage ? `ship takes ${displayShipNumber(outcome.shipDamage, 1)} t damage` : null,
    ].filter(Boolean).join("; ")}.</p>`
    : "";
  const content = `
    <div class="scifi-urpg-chat-card attack-card">
      <h3>Eingebettete ⊕ Energiewaffen</h3>
      <p>${actorNameElement(actor)} attacks ${actorNameElement(outcome.target)} with ${weaponName}</p>
      <div class="roll-formula">${foundry.utils.escapeHTML(formula)}</div>
      <div class="roll-result">${outcome.result.toFixed(1)}</div>
      ${outcome.energyCost ? `<p>${displayShipNumber(kwsToMws(outcome.energyCost))} MWs expended.</p>` : ""}
      ${damage}
    </div>`;
  const publicContent = `
    <div class="scifi-urpg-chat-card attack-card">
      <h3>Eingebettete ⊕ Energiewaffen</h3>
      <p>${actorNameElement(actor)} attacks ${actorNameElement(outcome.target)} with ${weaponName}</p>
      <div class="roll-result">${outcome.result.toFixed(1)}</div>
      ${outcome.energyCost ? `<p>${displayShipNumber(kwsToMws(outcome.energyCost))} MWs expended.</p>` : ""}
      ${damage}
    </div>`;
  const flags = updateRequest ? { "scifi-urpg": { shipUpdate: updateRequest } } : undefined;
  await postRollCard(actor, {
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    publicContent,
    result: outcome.result,
    flags,
    actorIds: [outcome.target.id],
  });
}

export class SciFiShipSheet extends ActorSheet {
  constructor(...args) {
    super(...args);
    this._attackBonus = 0;
    this._editingDesign = false;
    this._pendingDesign = null;
    this._shipGhostPlan = null;
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["scifi-urpg", "sheet", "actor", "ship"],
      template: "systems/scifi-urpg/templates/actor/ship-sheet.hbs",
      width: 760,
      height: 700,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "overview" }],
    });
  }

  get template() {
    return "systems/scifi-urpg/templates/actor/ship-sheet.hbs";
  }

  async getData(options = {}) {
    const context = await super.getData(options);
    const system = this.actor.system;

    context.system = system;
    context.design = designInput(system.design);
    context.specification = calculateShipSpecification(context.design);
    context.specificationDisplay = context.specification ? displaySpecification(context.specification) : null;
    context.batteryDisplay = displayShipNumber(kwsToMws(system.energy?.value), 1);
    context.batteryMaxDisplay = displayShipNumber(kwsToMws(system.energy?.max), 1);
    context.batteryPercent = number(system.energy?.max) > 0
      ? Math.min(100, Math.max(0, number(system.energy?.value) / number(system.energy.max) * 100)) : 0;
    context.shieldsDisplay = displayShipNumber(bepToKBep(system.shields?.value), 1);
    context.shieldsMaxDisplay = displayShipNumber(bepToKBep(system.shields?.max));
    context.damageInput = inputShipNumber(system.damage);
    context.damageTonnageDisplay = displayShipNumber(system.damage, 1);
    const damagePenalty = shipDamagePenalty(this.actor);
    context.damagePenaltyDisplay = displayShipNumber(damagePenalty, 0);
    context.damagePenaltyInput = damagePenalty ? String(damagePenalty) : "";
    context.hasDamagePenalty = damagePenalty > 0;
    context.isCustomDesign = context.design.mode === "custom";
    context.editingDesign = this._editingDesign;
    context.designEdit = this._pendingDesign ?? context.design;
    context.designEditTonnage = context.designEdit.tonnageOverride
      ?? calculateShipSpecification(context.designEdit).tonnage;
    context.designEditSpecification = calculateShipSpecification(context.designEdit);
    context.tonnageIsOverridden = context.design.tonnageOverride !== null;
    context.crewMembers = (system.crew?.members ?? []).flatMap((member, index) => {
      const actor = game.actors?.get(member.actorId);
      return actor?.type === "character" ? [{
        index,
        id: actor.id,
        name: actor.name,
        img: actor.img,
        pilot: !!member.pilot,
        gunner: !!member.gunner,
      }] : [];
    });
    const firingProfile = shipFiringProfile(this.actor, system.firing);
    context.attack = {
      bonusInput: this._attackBonus || "",
      timeDimension: firingProfile.timeDimension,
      seconds: displayFiringSeconds(firingProfile.seconds),
      timeBonus: firingProfile.timeDimension >= 0 ? `+${firingProfile.timeDimension}` : String(firingProfile.timeDimension),
      energyMws: displayShipNumber(firingProfile.energyMws),
      energyPercent: firingEnergyPercent(this.actor, firingProfile),
      maximumEnergyMws: firingProfile.maximumEnergyMws,
      damage: displayShipNumber(bepToKBep(shipWeaponShotOutput(this.actor, firingProfile).damage), 1),
      hasWeapon: shipWeaponOutput(this.actor).damage > 0,
    };
    context.movementDisplay = movementDisplay(system.movement?.velocityX, system.movement?.velocityY);
    return context;
  }

  async _updateObject(event, formData) {
    const updateData = foundry.utils.deepClone(formData);
    if (updateData["system.damage"] === "" || updateData["system.damage"] === "-") {
      updateData["system.damage"] = 0;
    }
    if (updateData["system.shields.value"] !== undefined) {
      updateData["system.shields.value"] = kBepToBep(updateData["system.shields.value"]);
    }
    if (updateData["system.energy.value"] !== undefined) {
      updateData["system.energy.value"] = mwsToKws(updateData["system.energy.value"]);
    }
    return this.actor.update(updateData);
  }

  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find("[data-action='delete-crew-member']").on("click", this._onDeleteCrewMember.bind(this));
    html.find("[data-action='toggle-crew-role']").on("change", this._onToggleCrewRole.bind(this));
    html.find("[data-action='roll-crew-skill']").on("click", this._onRollCrewSkill.bind(this));
    html.find("[data-action='attack-target']").on("click", this._onAttackTarget.bind(this));
    html.find("[data-macro-action]").on("dragstart", this._onDragRollMacro.bind(this));
    html.find("[data-field='attack-bonus']").on("input change", this._onAttackBonusChange.bind(this));
    html.find("[data-field='damage-penalty']").on("change", this._onDamagePenaltyChange.bind(this));
    html.find("[data-field='attack-time-dimension']").on("input", this._previewAttackTimeDimension.bind(this));
    html.find("[data-field='attack-time-dimension']").on("change", this._onAttackTimeDimensionChange.bind(this));
    html.find("[data-action='nudge-attack-time']").on("click", this._onAttackTimeNudge.bind(this));
    html.find("[data-field='attack-energy-mws']").on("input", this._previewAttackEnergy.bind(this));
    html.find("[data-field='attack-energy-mws']").on("change", this._onAttackEnergyChange.bind(this));
    html.find("[data-action='nudge-attack-energy']").on("click", this._onAttackEnergyNudge.bind(this));
    html.find("[data-field='shield-charge']").on("input", this._previewShieldCharge.bind(this));
    html.find("[data-field='shield-charge']").on("change", this._onShieldChargeChange.bind(this));
    html.find("[data-action='nudge-shield-charge']").on("click", this._onShieldChargeNudge.bind(this));
    html.find("[data-action='generate-reactor-energy']").on("click", this._onGenerateReactorEnergy.bind(this));
    html.find("[data-action='toggle-design-edit']").on("click", this._onToggleDesignEdit.bind(this));
    html.find("[data-field='design-mark']").on("change", this._onPendingDesignMarkChange.bind(this));
    html.find("[data-field='design-length']").on("input change", this._onPendingDesignLengthChange.bind(this));
    html.find("[data-field='design-tonnage-override']").on("input change", this._onPendingDesignTonnageOverrideChange.bind(this));
    html.find("[data-field='design-hull-thickness']").on("input change", this._onPendingHullThicknessChange.bind(this));
    html.find("[data-field='design-component-mass']").on("input change", this._onPendingComponentMassChange.bind(this));
    html.find("input[inputmode='decimal']").on("focus", this._onSelectNumericInput.bind(this));
    html.find("input[name='system.energy.value']").on("input", this._previewBatteryCharge.bind(this));
    html.find("[data-action='plan-ship-movement']").on("click", () => {
      this._shipGhostPlan = startShipGhostPrototype(this.actor, {
        onChange: velocity => { this._shipGhostVelocity = velocity; this._syncShipGhostPlan(); },
        onEnd: () => { this._shipGhostPlan = null; this._shipGhostVelocity = null; this._syncShipGhostPlan(); },
      });
      this._syncShipGhostPlan();
    });
    html.find("[data-action='confirm-ship-movement']").on("click", () => this._shipGhostPlan?.confirm());
    html.find("[data-action='cancel-ship-movement']").on("click", () => this._shipGhostPlan?.cancel());
    html.find("[data-action='reset-ship-movement']").on("click", () => this.actor.update({ "system.movement.velocityX": 0, "system.movement.velocityY": 0 }));
    this._syncShipGhostPlan();
  }

  _syncShipGhostPlan() {
    const html = this.element;
    html?.find("[data-ship-ghost-plan]").prop("hidden", !this._shipGhostPlan);
    html?.find("[data-ship-ghost-start]").prop("hidden", !!this._shipGhostPlan);
    const velocity = this._shipGhostPlan && this._shipGhostVelocity
      ? this._shipGhostVelocity
      : { x: this.actor.system.movement?.velocityX, y: this.actor.system.movement?.velocityY };
    const display = movementDisplay(velocity.x, velocity.y);
    html?.find("[data-ship-velocity-x]").text(display.x);
    html?.find("[data-ship-velocity-y]").text(display.y);
    html?.find("[data-ship-velocity-unit]").text(`${display.unit}/s`);
    const energy = this._shipGhostPlan ? kwsToMws(this._shipGhostVelocity?.energyKws ?? 0) : 0;
    html?.find("[data-ship-propulsion-energy]").text(displayShipNumber(energy, 0));
    html?.find("[data-action='confirm-ship-movement']").prop("disabled", this._shipGhostVelocity?.affordable === false);
  }

  async close(options) {
    this._shipGhostPlan?.cancel();
    return super.close(options);
  }

  async _onDrop(event) {
    const data = TextEditor.getDragEventData(event);
    if (data?.type === "Item") return false;
    // Foundry's DragDrop controller can retarget a drop to the form instead of
    // the element under the pointer. In that case, use the visible Crew tab.
    const crewTab = event.target?.closest?.(".sheet-body .tab[data-tab='crew']")
      ?? this.element?.find(".sheet-body .tab[data-tab='crew'].active")?.[0];
    if (!crewTab) return super._onDrop(event);

    if (data?.type !== "Actor") return super._onDrop(event);
    const actor = data.uuid ? await fromUuid(data.uuid) : game.actors?.get(data.id);
    if (actor?.type !== "character") {
      ui.notifications.warn("Only SciFi character actors can be assigned as ship crew.");
      return false;
    }

    const members = [...(this.actor.system.crew?.members ?? []), {
      actorId: actor.id,
      pilot: false,
      gunner: false,
    }];
    await this.actor.update({ "system.crew.members": members });
    return false;
  }

  _onSelectNumericInput(event) {
    event.currentTarget.select();
  }

  _previewBatteryCharge(event) {
    const maximum = number(this.actor.system.energy?.max);
    const percent = maximum > 0 ? Math.min(100, Math.max(0, mwsToKws(event.currentTarget.value) / maximum * 100)) : 0;
    event.currentTarget.style.setProperty("--battery-charge", `${percent}%`);
  }

  async _onDeleteCrewMember(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.crewIndex);
    if (!Number.isInteger(index) || index < 0) return;
    const members = [...(this.actor.system.crew?.members ?? [])];
    members.splice(index, 1);
    await this.actor.update({ "system.crew.members": members });
  }

  async _updateDesign(design) {
    const normalized = designInput(design);
    const specification = calculateShipSpecification(normalized);
    await this.actor.update({
      "system.mark": normalized.baseMark,
      "system.design.mode": normalized.mode,
      "system.design.baseMark": normalized.baseMark,
      "system.design.length": normalized.length,
      "system.design.tonnageOverride": normalized.tonnageOverride,
      "system.design.hullThicknessOverride": normalized.hullThicknessOverride,
      "system.design.batteryMassOverride": normalized.batteryMassOverride,
      "system.design.generatorMassOverride": normalized.generatorMassOverride,
      "system.design.shieldMassOverride": normalized.shieldMassOverride,
      "system.design.gunMassOverride": normalized.gunMassOverride,
      // Persist a reduced operational state. Derived maxima are calculated by
      // ShipDataModel, so a refit cannot be used to refill a depleted ship.
      "system.shields.value": Math.min(number(this.actor.system.shields?.value), specification.shieldCapacityBep),
      "system.energy.value": Math.min(number(this.actor.system.energy?.value), specification.batteryCapacityKws),
    });
  }

  async _onToggleDesignEdit(event) {
    event.preventDefault();
    if (this._editingDesign) {
      const design = this._pendingDesign ?? designInput(this.actor.system.design);
      this._setDesignEditing(false);
      this._pendingDesign = null;
      await this._updateDesign(design);
      return;
    }
    const design = designInput(this.actor.system.design);
    this._pendingDesign = design;
    this._setDesignEditing(true);
  }

  _setDesignEditing(editing) {
    this._editingDesign = editing;
    const editor = this.element?.find(".ship-design-editor");
    editor?.prop?.("hidden", !editing);
    this.element?.find(".ship-design-summary")?.prop?.("hidden", editing);
    const button = this.element?.find("[data-action='toggle-design-edit']");
    const toggledButton = button?.toggleClass?.("active", editing) ?? button;
    toggledButton?.text?.(editing ? "Done" : "Edit");
  }

  _onPendingDesignMarkChange(event) {
    const mark = event.currentTarget.value;
    if (!SHIP_PROFILES[mark]) return;
    this._pendingDesign = standardShipDesign(mark);
    this._refreshPendingDesignInputs(event.type === "input");
  }

  _onPendingDesignLengthChange(event) {
    const length = number(event.currentTarget.value);
    if (length < 0) return;
    this._pendingDesign = {
      ...(this._pendingDesign ?? designInput(this.actor.system.design)),
      mode: "custom",
      length,
      // A new length gets a fresh calculated tonnage. It becomes an override
      // only if the user subsequently edits the Tonnage input.
      tonnageOverride: null,
      batteryMassOverride: null,
      generatorMassOverride: null,
      shieldMassOverride: null,
      gunMassOverride: null,
    };
    this._refreshPendingDesignInputs(event.type === "input");
  }

  _onPendingDesignTonnageOverrideChange(event) {
    const value = String(event.currentTarget.value ?? "").trim();
    const tonnageOverride = value === "" ? null : number(value);
    if (tonnageOverride !== null && tonnageOverride < 0) return;
    this._pendingDesign = {
      ...(this._pendingDesign ?? designInput(this.actor.system.design)),
      mode: "custom",
      tonnageOverride,
      batteryMassOverride: null,
      generatorMassOverride: null,
      shieldMassOverride: null,
      gunMassOverride: null,
    };
    this._refreshPendingDesignInputs(event.type === "input");
  }

  _onPendingHullThicknessChange(event) {
    const value = String(event.currentTarget.value ?? "").trim();
    const hullThicknessOverride = value === "" ? null : number(value);
    if (hullThicknessOverride !== null && hullThicknessOverride < 1) return;
    this._pendingDesign = {
      ...(this._pendingDesign ?? designInput(this.actor.system.design)),
      mode: "custom",
      hullThicknessOverride,
    };
    this._refreshPendingDesignInputs(event.type === "input");
  }

  _onPendingComponentMassChange(event) {
    const key = event.currentTarget.dataset.designOverride;
    if (!["batteryMassOverride", "generatorMassOverride", "shieldMassOverride", "gunMassOverride"].includes(key)) return;
    const value = String(event.currentTarget.value ?? "").trim();
    const override = value === "" ? null : number(value);
    if (override !== null && override < 0) return;
    this._pendingDesign = { ...(this._pendingDesign ?? designInput(this.actor.system.design)), mode: "custom", [key]: override };
    this._refreshPendingDesignInputs(true);
  }

  _refreshPendingDesignInputs(preserveInputs = false) {
    const specification = calculateShipSpecification(this._pendingDesign ?? designInput(this.actor.system.design));
    const units = { length: " m", tonnage: " t", hullThickness: " mm", hullMass: " t", hullProtection: " BEP", batteryMass: " t", batteryCapacity: " MWs", generatorMass: " t", generatorOutput: " kW", shieldMass: " t", shieldCapacity: " kBEP", gunMass: " t", gunRate: " kBEP/s", gunPower: " MW", gunCount: "", crew: "", freeTonnage: " t" };
    for (const [key, unit] of Object.entries(units)) {
      this.element?.find(`[data-specification='${key}']`)?.text?.(`${displayShipNumber(specification[key])}${unit}`);
    }
    if (preserveInputs) return;
    this.element?.find("[data-field='design-length']")?.val(specification.length);
    this.element?.find("[data-field='design-tonnage-override']")?.val(specification.tonnage);
    this.element?.find("[data-field='design-hull-thickness']")?.val(specification.hullThickness);
    this.element?.find("[data-design-override='batteryMassOverride']")?.val(specification.batteryMass);
    this.element?.find("[data-design-override='generatorMassOverride']")?.val(specification.generatorMass);
    this.element?.find("[data-design-override='shieldMassOverride']")?.val(specification.shieldMass);
    this.element?.find("[data-design-override='gunMassOverride']")?.val(specification.gunMass);
  }

  async _onToggleCrewRole(event) {
    const index = Number(event.currentTarget.dataset.crewIndex);
    const role = event.currentTarget.dataset.crewRole;
    if (!Number.isInteger(index) || index < 0 || !["pilot", "gunner"].includes(role)) return;
    const members = [...(this.actor.system.crew?.members ?? [])];
    if (!members[index]) return;
    members[index] = { ...members[index], [role]: !!event.currentTarget.checked };
    await this.actor.update({ "system.crew.members": members });
  }

  async _onRollCrewSkill(event) {
    event.preventDefault();
    const role = event.currentTarget.dataset.crewRole;
    await this.submit({ preventClose: true });
    await rollShipCrewSkill(this.actor, role);
  }

  _onAttackBonusChange(event) {
    this._attackBonus = number(event.currentTarget.value);
  }

  async _onDamagePenaltyChange(event) {
    event.stopPropagation();
    const penalty = Math.max(0, number(event.currentTarget.value));
    const tonnage = calculateShipSpecification(this.actor.system.design).tonnage;
    await this.actor.update({ "system.damage": penalty * tonnage / 20 });
  }

  _firingRoot(element) {
    return $(element).closest(".scifi-urpg-ship-sheet");
  }

  _showFiringProfile(root, firing) {
    root.find("[data-output='attack-seconds']").text(`${displayFiringSeconds(firing.seconds)} s`);
    root.find("[data-output='attack-time-bonus']").text(firing.timeDimension >= 0 ? `+${firing.timeDimension}` : firing.timeDimension);
    root.find("[data-output='attack-energy-mws']").text(`${displayShipNumber(firing.energyMws)} MWs`);
    root.find("[data-output='attack-damage']").text(`${displayShipNumber(bepToKBep(shipWeaponShotOutput(this.actor, firing).damage), 1)} kBEP`);
    const full = shipFiringProfile(this.actor, { timeDimension: firing.timeDimension, energyPercent: 100 });
    root.find("[data-field='attack-energy-mws']").val(full.energyMws > 0 ? Math.round(firing.energyMws / full.energyMws * 20) * 5 : 100);
  }

  _previewAttackTimeDimension(event) {
    const firing = shipFiringProfile(this.actor, { timeDimension: event.currentTarget.value });
    this._showFiringProfile(this._firingRoot(event.currentTarget), firing);
    this._shipGhostPlan?.setDuration(firing.seconds);
  }

  _previewAttackEnergy(event) {
    const firing = shipFiringProfile(this.actor, {
      timeDimension: this.actor.system.firing?.timeDimension,
      energyPercent: event.currentTarget.value,
    });
    this._showFiringProfile(this._firingRoot(event.currentTarget), firing);
  }

  async _saveAttackTimeDimension(value) {
    const timeDimension = shipFiringDimension(value);
    const firing = shipFiringProfile(this.actor, { timeDimension });
    this._shipGhostPlan?.setDuration(firing.seconds);
    await this.actor.update({
      "system.firing.timeDimension": timeDimension,
      "system.firing.energyPercent": 100,
    });
  }

  async _onAttackTimeDimensionChange(event) {
    await this._saveAttackTimeDimension(event.currentTarget.value);
  }

  async _onAttackTimeNudge(event) {
    event.preventDefault();
    if (event.detail !== 0) event.currentTarget.blur?.();
    await this._saveAttackTimeDimension(shipFiringDimension(this.actor.system.firing?.timeDimension) + number(event.currentTarget.dataset.delta));
  }

  async _saveAttackEnergy(value) {
    await this.actor.update({ "system.firing.energyPercent": Math.min(100, Math.max(0, Math.round(number(value) / 5) * 5)) });
  }

  async _onAttackEnergyChange(event) {
    await this._saveAttackEnergy(event.currentTarget.value);
  }

  async _onAttackEnergyNudge(event) {
    event.preventDefault();
    if (event.detail !== 0) event.currentTarget.blur?.();
    const firing = shipFiringProfile(this.actor, this.actor.system.firing);
    await this._saveAttackEnergy(firingEnergyPercent(this.actor, firing) + number(event.currentTarget.dataset.delta));
  }

  _onDragRollMacro(event) {
    const action = event.currentTarget.dataset.macroAction;
    if (!action) return;

    const dragData = {
      type: "scifi-urpg.roll",
      actorId: this.actor.id,
      action,
    };
    if (action === "shipCrewSkill") dragData.crewRole = event.currentTarget.dataset.crewRole;
    if (action === "shipAttack") {
      const root = $(event.currentTarget).closest(".scifi-urpg-ship-sheet");
      dragData.bonus = number(root.find("[data-field='attack-bonus']").val());
    }

    event.originalEvent?.dataTransfer?.setData("text/plain", JSON.stringify(dragData));
  }

  async _onAttackTarget(event) {
    event.preventDefault();
    await this.submit({ preventClose: true });
    await shipAttack(this.actor, {
      bonus: this._attackBonus,
    });
  }

  _previewShieldCharge(event) {
    const transfer = setShieldCharge(this.actor, event.currentTarget.value);
    const value = transfer.updateData["system.shields.value"] ?? this.actor.system.shields.value;
    event.currentTarget.value = value;
    this.element.find("[data-output='shield-charge']").text(displayShipNumber(bepToKBep(value), 1));
  }

  async _onShieldChargeChange(event) {
    const requested = event.currentTarget.value;
    await this.submit({ preventClose: true });
    const transfer = setShieldCharge(this.actor, requested);
    if (transfer.transfer) await this.actor.update(transfer.updateData);
  }

  async _onShieldChargeNudge(event) {
    event.preventDefault();
    if (event.detail !== 0) event.currentTarget.blur?.();
    await this.submit({ preventClose: true });
    const requested = number(this.actor.system.shields?.value) + number(event.currentTarget.dataset.delta);
    const transfer = setShieldCharge(this.actor, requested);
    if (transfer.transfer) await this.actor.update(transfer.updateData);
  }

  async _onGenerateReactorEnergy(event) {
    event.preventDefault();
    await this.submit({ preventClose: true });
    const firing = shipFiringProfile(this.actor, this.actor.system.firing);
    const generation = generateReactorEnergy(this.actor, firing.seconds);
    if (!generation.generated) {
      ui.notifications.info("Battery is full or the reactor has no output.");
      return;
    }
    await this.actor.update(generation.updateData);
  }

  async _postAttackMessage(outcome, { updateRequest = null } = {}) {
    return postShipAttackMessage(this.actor, outcome, { updateRequest });
  }
}
