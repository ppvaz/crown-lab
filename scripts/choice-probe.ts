import type { CombatConfig, EncounterDef, Intent, SlowMoConfig, World } from '../src/sim/types';
import { NEUTRAL_INTENT, TICK_MS } from '../src/sim/types';
import { fingerprintWorld } from '../src/sim/fingerprint';
import { createWorld } from '../src/sim/encounter';
import { stepWorld } from '../src/sim/world';
import { angleOf, sub, dist, angleDelta } from '../src/sim/vec';
import { quantizeIntent } from '../src/sim/intent';
import { autoAimFacing } from '../src/app/host-aim';
import { normalizeInputMove } from '../src/app/input';
import { sin, cos } from '../src/sim/trig';
import { COMBAT_PRESETS, SLOWMO_PRESETS } from '../src/lab/config';
import { encounterForSeed } from '../src/lab/encounters';
import { Pilot, PILOT_SKILLS } from '../src/lab/pilot';
import { runPilotEncounter } from '../src/lab/pilot-run';
import { decodeIntents, intentsEqual } from '../src/lab/replay';
import { deriveMetrics } from '../src/lab/metrics';

export const CHOICES = ['baseline', 'heavy', 'light', 'step-left', 'step-right', 'wait'] as const;
export type Choice = typeof CHOICES[number];
export const CHOICE_CRITERIA = {
  maxExtraDamage: 20, maxRemainingDurationRatio: 1.25,
  damageBinHp: 1, staminaBin: 5, durationBinTicks: 30,
};

const neutral = (): Intent => ({ ...NEUTRAL_INTENT, move: { ...NEUTRAL_INTENT.move } });

export const INPUT_POLICIES = ['raw-explicit', 'explicit-grid', 'host-auto-nearest'] as const;
export type InputPolicy = typeof INPUT_POLICIES[number];

export const resolveChoiceInput = (policy: InputPolicy, world: World, intent: Intent): Intent => {
  if (policy === 'raw-explicit') return intent;
  return quantizeIntent({ ...intent, move: normalizeInputMove(intent.move),
    facing: policy === 'host-auto-nearest' ? autoAimFacing(world, world.players[0], 'nearest') : intent.facing,
    aimDistance: policy === 'host-auto-nearest' ? null : intent.aimDistance });
};

const exactTraceCheck = (source: World, intents: Intent[],
  checkpoints: Array<{ tick: number; fingerprint: number }>, finalFingerprint: number,
  combat: CombatConfig, slowMo: SlowMoConfig, encounter: EncounterDef, label: string) => {
  const replay = structuredClone(source);
  const expected = new Map(checkpoints.map(checkpoint => [checkpoint.tick, checkpoint.fingerprint]));
  for (const intent of intents) {
    stepWorld(replay, [intent], combat, slowMo, encounter);
    if (expected.has(replay.tick) && fingerprintWorld(replay) !== expected.get(replay.tick)) {
      throw new Error(`${label} differs at tick ${replay.tick}`);
    }
  }
  if (fingerprintWorld(replay) !== finalFingerprint) throw new Error(`${label} fails exact replay`);
};

export const branchIntent = (choice: Choice, localTick: number, decisionTicks: number,
  facing: number, proposal: Intent): Intent => {
  if (choice === 'baseline' || localTick >= decisionTicks) return proposal;
  const out = neutral();
  out.facing = facing;
  if (choice === 'wait') return out;
  if (choice === 'heavy') out.heavyPressed = localTick === 0;
  if (choice === 'light') out.lightPressed = localTick === 0;
  if (choice === 'step-left' || choice === 'step-right') {
    const turn = choice === 'step-left' ? Math.PI / 2 : -Math.PI / 2;
    out.move = { x: cos(facing + turn), y: sin(facing + turn) };
    out.stepPressed = localTick === 0;
  }
  return out;
};

export const choiceFrontier = (branches: Array<{
  choice: Choice; accepted: boolean; outcome: string; damageTaken: number; remainingTicks: number;
  local: { damageTaken: number; enemyDamage: number; kills: number; stamina: number };
}>, criteria = CHOICE_CRITERIA) => {
  const control = branches.find(branch => branch.choice === 'baseline');
  if (control === undefined) throw new Error('choice probe requires a baseline branch');
  const candidates = branches.filter(branch => branch.choice !== 'baseline');
  const assessed = candidates.map(branch => {
    const viable = control.outcome === 'cleared' && branch.accepted && branch.outcome === 'cleared' &&
      branch.damageTaken <= control.damageTaken + criteria.maxExtraDamage &&
      branch.remainingTicks <= control.remainingTicks * criteria.maxRemainingDurationRatio;
    const costs = [Math.floor(branch.local.damageTaken / criteria.damageBinHp),
      -Math.floor(branch.local.enemyDamage / criteria.damageBinHp), -branch.local.kills,
      -Math.floor(branch.local.stamina / criteria.staminaBin),
      Math.floor(branch.remainingTicks / criteria.durationBinTicks)];
    return { choice: branch.choice, viable, costs };
  });
  const viable = assessed.filter(branch => branch.viable);
  const frontier = viable.filter(branch => !viable.some(other => other !== branch &&
    other.costs.every((cost, axis) => cost <= branch.costs[axis]) &&
    other.costs.some((cost, axis) => cost < branch.costs[axis])));
  const distinctProfiles = new Set(frontier.map(branch => JSON.stringify(branch.costs))).size;
  return { candidates: assessed, viableChoices: viable.map(branch => branch.choice),
    frontierChoices: frontier.map(branch => branch.choice), distinctProfiles,
    multipleTradeoffs: distinctProfiles >= 2 };
};

export interface OpeningOptions {
  endTick: number; decisionTicks: number; horizonTicks: number; targetId: number;
  inputPolicy?: InputPolicy;
}

export const evaluateOpening = (source: World, sourcePilot: Pilot, combat: CombatConfig,
  slowMo: SlowMoConfig, encounter: EncounterDef, opts: OpeningOptions) => {
  const initialFingerprint = fingerprintWorld(source);
  const inputPolicy = opts.inputPolicy ?? 'raw-explicit';
  const initialPilot = JSON.stringify(sourcePilot);
  const target = source.enemies.find(enemy => enemy.id === opts.targetId);
  const facing = target === undefined ? source.players[0].facing :
    angleOf(sub(target.pos, source.players[0].pos));
  const initialHp = new Map(source.enemies.map(enemy => [enemy.id, enemy.hp]));
  const branches = CHOICES.map(choice => {
    const world = structuredClone(source);
    const pilot = sourcePilot.fork();
    if (fingerprintWorld(world) !== initialFingerprint || JSON.stringify(pilot) !== initialPilot) {
      throw new Error('counterfactual snapshot differs at branch start');
    }
    const intents: Intent[] = [];
    const events: World['events'] = [];
    const checkpoints: Array<{ tick: number; fingerprint: number }> = [];
    let accepted = choice === 'baseline';
    let overrideTicks = 0;
    let changedInputTicks = 0;
    let changedAimTicks = 0;
    let initialRequestedFacing: number | null = null;
    let initialResolvedFacing: number | null = null;
    let local: { tick: number; elapsedTicks: number; damageTaken: number; enemyDamage: number;
      kills: number; stamina: number; displacement: number; pos: { x: number; y: number } } | null = null;
    const sampleLocal = () => {
      const metrics = deriveMetrics(events, { outcome: world.outcome,
        ticks: world.tick - source.tick, pathLength: 0 });
      return { tick: world.tick, elapsedTicks: world.tick - source.tick,
        damageTaken: metrics.damageTaken, kills: metrics.enemiesKilled + metrics.friendlyFireKills,
        enemyDamage: world.enemies.reduce((sum, enemy) => sum +
          Math.max(0, (initialHp.get(enemy.id) ?? enemy.hp) - Math.max(0, enemy.hp)), 0),
        stamina: world.players[0].stamina,
        displacement: dist(source.players[0].pos, world.players[0].pos),
        pos: { ...world.players[0].pos } };
    };
    while (world.tick < opts.endTick && world.outcome === 'running') {
      const localTick = world.tick - source.tick;
      const proposal = pilot.intent(world, combat);
      const requested = branchIntent(choice, localTick, opts.decisionTicks, facing, proposal);
      const intent = resolveChoiceInput(inputPolicy, world, requested);
      if (!intentsEqual(requested, intent)) changedInputTicks += 1;
      if (inputPolicy === 'host-auto-nearest') {
        const explicit = resolveChoiceInput('explicit-grid', world, requested);
        if (Math.abs(angleDelta(intent.facing ?? world.players[0].facing,
          explicit.facing ?? world.players[0].facing)) >= 0.01) changedAimTicks += 1;
      }
      if (localTick === 0) {
        initialRequestedFacing = requested.facing;
        initialResolvedFacing = intent.facing;
      }
      if (choice !== 'baseline' && localTick < opts.decisionTicks) overrideTicks += 1;
      stepWorld(world, [intent], combat, slowMo, encounter);
      if (localTick === 0) {
        if (choice === 'heavy' || choice === 'light') accepted = world.events.some(event =>
          event.type === 'attack_started' && event.actor === world.players[0].id && event.data?.attack === choice);
        if (choice === 'step-left' || choice === 'step-right') accepted = world.events.some(event =>
          event.type === 'player_state_change' && event.actor === world.players[0].id && event.data?.to === 'step');
      }
      intents.push(structuredClone(intent));
      events.push(...world.events);
      if (world.tick % 120 === 0 || world.tick - source.tick === opts.horizonTicks) {
        checkpoints.push({ tick: world.tick, fingerprint: fingerprintWorld(world) });
      }
      if (world.tick - source.tick === opts.horizonTicks) local = sampleLocal();
    }
    if (choice === 'wait') accepted = overrideTicks === opts.decisionTicks;
    local ??= sampleLocal();
    const finalFingerprint = fingerprintWorld(world);
    exactTraceCheck(source, intents, checkpoints, finalFingerprint, combat, slowMo, encounter,
      `choice ${inputPolicy}/${choice}`);
    const metrics = deriveMetrics(events, { outcome: world.outcome, ticks: intents.length, pathLength: 0 });
    return { choice, accepted, overrideTicks, initialFingerprint, finalFingerprint,
      inputPolicy, changedInputTicks, changedAimTicks, initialRequestedFacing, initialResolvedFacing,
      exactReplayOk: true, checkpointsChecked: checkpoints.length + 1,
      outcome: world.outcome, remainingTicks: intents.length, damageTaken: metrics.damageTaken,
      local, horizonReached: local.elapsedTicks === opts.horizonTicks,
      finalHp: world.players[0].hp, kills: metrics.enemiesKilled + metrics.friendlyFireKills };
  });
  if (fingerprintWorld(source) !== initialFingerprint || JSON.stringify(sourcePilot) !== initialPilot) {
    throw new Error('counterfactual changed its source world or pilot');
  }
  return { tick: source.tick, initialFingerprint, targetId: opts.targetId, inputPolicy,
    riposteWindowMs: source.players[0].riposteWindowMs, branches, ...choiceFrontier(branches) };
};

export const evaluateAimComparison = (source: World, sourcePilot: Pilot, combat: CombatConfig,
  slowMo: SlowMoConfig, encounter: EncounterDef, opts: OpeningOptions,
  rawOpening?: ReturnType<typeof evaluateOpening>) => {
  const conditions = INPUT_POLICIES.map(policy => ({ policy,
    opening: policy === 'raw-explicit' && rawOpening !== undefined ? rawOpening :
      evaluateOpening(source, sourcePilot, combat, slowMo, encounter, { ...opts, inputPolicy: policy }) }));
  if (conditions.some(condition => condition.opening.initialFingerprint !== fingerprintWorld(source))) {
    throw new Error('aim comparison did not use one matched snapshot');
  }
  const reference = conditions[1].opening.branches[0];
  const scored = conditions.map(condition => ({ ...condition,
    commonFrontier: choiceFrontier([reference,
      ...condition.opening.branches.filter(branch => branch.choice !== 'baseline')]) }));
  const explicit = scored[1].commonFrontier;
  const automatic = scored[2].commonFrontier;
  return { tick: source.tick, initialFingerprint: fingerprintWorld(source),
    referencePolicy: 'explicit-grid', conditions: scored,
    lostViableChoices: explicit.viableChoices.filter(choice => !automatic.viableChoices.includes(choice)),
    gainedViableChoices: automatic.viableChoices.filter(choice => !explicit.viableChoices.includes(choice)),
    frontierProfileDelta: automatic.distinctProfiles - explicit.distinctProfiles };
};

export const traceInputPolicy = (encounter: EncounterDef, combat: CombatConfig, slowMo: SlowMoConfig,
  skillId: string, seed: number, policy: InputPolicy, endTick: number) => {
  const source = createWorld(encounter, combat, seed);
  const world = structuredClone(source);
  const pilot = new Pilot(PILOT_SKILLS[skillId], seed);
  const intents: Intent[] = [];
  const events: World['events'] = [];
  const checkpoints: Array<{ tick: number; fingerprint: number }> = [];
  let changedInputTicks = 0;
  let changedAimTicks = 0;
  let meleeParries = 0;
  while (world.tick < endTick && world.outcome === 'running') {
    const proposal = pilot.intent(world, combat);
    const intent = resolveChoiceInput(policy, world, proposal);
    if (!intentsEqual(proposal, intent)) changedInputTicks += 1;
    if (policy === 'host-auto-nearest') {
      const explicit = resolveChoiceInput('explicit-grid', world, proposal);
      if (Math.abs(angleDelta(intent.facing ?? world.players[0].facing,
        explicit.facing ?? world.players[0].facing)) >= 0.01) changedAimTicks += 1;
    }
    stepWorld(world, [intent], combat, slowMo, encounter);
    intents.push(structuredClone(intent));
    events.push(...world.events);
    for (const event of world.events) {
      if (event.type === 'parry_success' && world.enemies.some(enemy => enemy.id === event.target)) meleeParries += 1;
    }
    if (world.tick % 120 === 0) checkpoints.push({ tick: world.tick, fingerprint: fingerprintWorld(world) });
  }
  const finalFingerprint = fingerprintWorld(world);
  exactTraceCheck(source, intents, checkpoints, finalFingerprint, combat, slowMo, encounter, `from spawn ${policy}`);
  const metrics = deriveMetrics(events, { outcome: world.outcome, ticks: intents.length, pathLength: 0 });
  return { policy, outcome: world.outcome, ticks: world.tick, damageTaken: metrics.damageTaken,
    kills: metrics.enemiesKilled + metrics.friendlyFireKills,
    parryAttempts: metrics.parryAttempts, parrySuccesses: metrics.parrySuccesses, meleeParries,
    arcFailures: events.filter(event => event.type === 'parry_failed' && event.data?.reason === 'arc').length,
    changedInputTicks, changedAimTicks, finalFingerprint, exactReplayOk: true,
    checkpointsChecked: checkpoints.length + 1 };
};

export const probeChoices = (opts: { encounterId: string; seed: number; skillId: string;
  combatId?: string; maxMs?: number; maxAnchors?: number; decisionTicks?: number; horizonTicks?: number;
  aimCompare?: boolean }) => {
  const combatId = opts.combatId ?? 'Default';
  const maxMs = opts.maxMs ?? 75000;
  const maxAnchors = opts.maxAnchors ?? 2;
  const decisionTicks = opts.decisionTicks ?? 24;
  const horizonTicks = opts.horizonTicks ?? 180;
  if (!Number.isSafeInteger(maxAnchors) || maxAnchors < 1 ||
    !Number.isSafeInteger(decisionTicks) || decisionTicks < 1 ||
    !Number.isSafeInteger(horizonTicks) || horizonTicks < decisionTicks ||
    !Number.isFinite(maxMs) || maxMs <= 0) throw new Error('invalid choice probe budget');
  const preset = COMBAT_PRESETS[combatId];
  const skill = PILOT_SKILLS[opts.skillId];
  const encounter = encounterForSeed(opts.encounterId, opts.seed);
  if (preset === undefined || skill === undefined || encounter === undefined) throw new Error('unknown choice probe condition');
  if (preset.player.chain !== undefined) throw new Error('choice probe requires distinct light/heavy actions');
  const combat = structuredClone(preset);
  if (opts.aimCompare && combat.power !== 'none') throw new Error('aim comparison requires no equipped power to isolate facing');
  const slowMo = structuredClone(SLOWMO_PRESETS.none);
  const baseline = runPilotEncounter({ ...opts, combatId, slowMoId: 'none', maxMs,
    startedAt: '1970-01-01T00:00:00.000Z' });
  if (!baseline.replayOk) throw new Error('source baseline fails replay');
  const inputs = decodeIntents(baseline.record.intents);
  const world = createWorld(encounter, combat, opts.seed);
  const pilot = new Pilot(skill, opts.seed);
  const openings: ReturnType<typeof evaluateOpening>[] = [];
  const aimComparisons: ReturnType<typeof evaluateAimComparison>[] = [];
  let pendingTarget: number | null = null;
  let parriesObserved = 0;
  let projectileParriesExcluded = 0;
  for (const input of inputs) {
    if (pendingTarget !== null && world.hitstopMs <= 0 && world.players[0].riposteWindowMs > 0 &&
      openings.length < maxAnchors) {
      const openingOptions = {
        endTick: Math.ceil(maxMs / TICK_MS), decisionTicks, horizonTicks, targetId: pendingTarget,
      };
      const opening = evaluateOpening(world, pilot, combat, slowMo, encounter, openingOptions);
      openings.push(opening);
      if (opts.aimCompare) aimComparisons.push(evaluateAimComparison(world, pilot, combat, slowMo,
        encounter, openingOptions, opening));
      pendingTarget = null;
    }
    const proposal = pilot.intent(world, combat);
    if (!intentsEqual(proposal, input)) throw new Error(`source pilot differs at tick ${world.tick}`);
    stepWorld(world, [input], combat, slowMo, encounter);
    for (const event of world.events) {
      if (event.type === 'parry_success' && event.actor === world.players[0].id && event.target !== undefined) {
        parriesObserved += 1;
        if (world.enemies.some(enemy => enemy.id === event.target)) pendingTarget = event.target;
        else projectileParriesExcluded += 1;
      }
    }
  }
  const baselineFingerprint = fingerprintWorld(world);
  if (baselineFingerprint !== baseline.finalFingerprint) {
    throw new Error('recorded source prefix differs from original live world bit for bit');
  }
  for (const opening of openings) {
    if (opening.branches[0].finalFingerprint !== baselineFingerprint) throw new Error('forked baseline differs from original continuation');
  }
  const fromSpawn = opts.aimCompare ? INPUT_POLICIES.map(policy => traceInputPolicy(encounter, combat,
    slowMo, opts.skillId, opts.seed, policy, Math.ceil(maxMs / TICK_MS))) : [];
  if (opts.aimCompare && fromSpawn[0].finalFingerprint !== baselineFingerprint) {
    throw new Error('raw from-spawn trace differs from recorded source baseline');
  }
  return { encounterId: opts.encounterId, seed: opts.seed, skillId: opts.skillId,
    combatId, inputCondition: 'headless-explicit-facing', baselineOutcome: world.outcome, baselineFingerprint,
    contentHash: baseline.record.meta.contentHash, encounterHash: baseline.record.meta.encounterHash,
    maxMs, maxAnchors, decisionTicks, horizonTicks, parriesObserved, projectileParriesExcluded,
    openings, aimComparisons, fromSpawn };
};
