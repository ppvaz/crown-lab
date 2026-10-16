
import type { CombatConfig, EncounterDef, SlowMoConfig } from '../sim/types';
import { NEUTRAL_INTENT, TICK_MS } from '../sim/types';
export { TICK_MS } from '../sim/types';
import { createWorld } from '../sim/encounter';
import { hashWorld, stepWorld } from '../sim/world';
import { fingerprintWorld } from '../sim/fingerprint';
import { COMBAT_PRESETS, DEFAULT_SLOWMO_ID, SLOWMO_PRESETS } from './config';
import { hashEncounterDef } from './content';
import { ENCOUNTER_CONTENT_HASH, encounterForSeed } from './encounters';
export { GENERATED_ENCOUNTER_IDS, encounterForSeed, invalidateEncounterCache } from './encounters';
export { ETERNAL_SIEGE_ID, ETERNAL_SIEGE_SPEC } from './eternal-siege';
import type { RunMetrics } from './metrics';
import { deriveMetrics } from './metrics';
import { DEFAULT_PILOT_SKILL_ID, PILOT_SKILLS, Pilot } from './pilot';
import { intentsEqual, verifyReplay } from './replay';
export { MODE_PROFILES } from './modes';
import type { RunRecord } from './telemetry';
import { CHECKPOINT_INTERVAL, Recorder, UNRECORDED } from './telemetry';

export interface PilotRunOptions {
  encounterId: string;
  seed: number;
  pilotSeed?: number;
  skillId?: string;
  combatId?: string;
  slowMoId?: string;
  attempt?: number;
  startedAt: string;
  maxMs?: number;
  withheldActions?: readonly WithheldAction[];
  noResponse?: boolean;
  inputBlackout?: { everyTicks: number; durationTicks: number; phaseTicks: number };
}

export type WithheldAction = 'lightPressed' | 'heavyPressed' | 'stepPressed' | 'powerPressed';

export interface PilotRunResult {
  record: RunRecord;
  metrics: RunMetrics;
  replayOk: boolean;
  divergedAtTick: number | null;
  withheldPresses: number;
  neutralInputTicks: number;
  changedIntentTicks: number;
  finalFingerprint: number;
}

const DEFAULT_MAX_MS = 180_000;

export const runPilotEncounter = (opts: PilotRunOptions): PilotRunResult => {
  const withheld = new Set(opts.withheldActions ?? []);
  for (const action of withheld) {
    if (!['lightPressed', 'heavyPressed', 'stepPressed', 'powerPressed'].includes(action)) {
      throw new Error(`unknown withheld action: ${action}`);
    }
  }
  let withheldPresses = 0;
  const blackout = opts.inputBlackout;
  if (blackout !== undefined && (
    !Number.isSafeInteger(blackout.everyTicks) || blackout.everyTicks <= 0 ||
    !Number.isSafeInteger(blackout.durationTicks) || blackout.durationTicks < 0 ||
    blackout.durationTicks > blackout.everyTicks ||
    !Number.isSafeInteger(blackout.phaseTicks) || blackout.phaseTicks < 0 ||
    blackout.phaseTicks >= blackout.everyTicks
  )) throw new Error('invalid input blackout tick schedule');
  let neutralInputTicks = 0;
  let changedIntentTicks = 0;
  const conditions: string[] = [];
  if (withheld.size > 0) conditions.push(`actuator:${[...withheld].sort().join(',')}`);
  if (opts.noResponse) conditions.push('no-response');
  if (blackout !== undefined) {
    conditions.push(`blackout:${blackout.durationTicks}/${blackout.everyTicks}@${blackout.phaseTicks}`);
  }
  const encounter: EncounterDef | undefined = encounterForSeed(opts.encounterId, opts.seed);
  if (encounter === undefined) throw new Error(`unknown encounter: ${opts.encounterId}`);

  const combatId = opts.combatId ?? 'Default';
  const slowMoId = opts.slowMoId ?? DEFAULT_SLOWMO_ID;
  const skillId = opts.skillId ?? DEFAULT_PILOT_SKILL_ID;
  const combatPreset: CombatConfig | undefined = COMBAT_PRESETS[combatId];
  const slowMo: SlowMoConfig | undefined = SLOWMO_PRESETS[slowMoId];
  const skill = PILOT_SKILLS[skillId];
  if (combatPreset === undefined) throw new Error(`unknown combat preset: ${combatId}`);
  if (slowMo === undefined) throw new Error(`unknown slow-motion preset: ${slowMoId}`);
  if (skill === undefined) throw new Error(`unknown pilot skill: ${skillId}`);

  const combat = structuredClone(combatPreset);
  const world = createWorld(encounter, combat, opts.seed);
  const pilot = new Pilot(skill, opts.pilotSeed ?? opts.seed);
  const recorder = new Recorder();

  recorder.begin({
    combatId,
    slowMoId,
    encounterId: opts.encounterId,
    seed: opts.seed,
    attempt: opts.attempt ?? 1,
    startedAt: opts.startedAt,
    presentationId: 'Full',
    aimMode: 'mouse',
    materialPack: 'headless',
    modelBank: 'headless',
    build: 'headless',
    inputDevice: 'headless',
    replayable: true,
    pilot: skill.id,
    participant: UNRECORDED,
    experimentId: UNRECORDED,
    conditionId: conditions.length === 0 ? UNRECORDED : conditions.join(';'),
    priorExposure: UNRECORDED,
    contentHash: ENCOUNTER_CONTENT_HASH,
    encounterHash: hashEncounterDef(encounter),
  });

  const maxTicks = Math.ceil((opts.maxMs ?? DEFAULT_MAX_MS) / TICK_MS);
  for (let i = 0; i < maxTicks && world.outcome === 'running'; i++) {
    const proposal = pilot.intent(world, combat);
    let intent = { ...proposal, move: { ...proposal.move } };
    for (const action of withheld) {
      if (intent[action]) withheldPresses += 1;
      intent[action] = false;
    }
    if (opts.noResponse || (blackout !== undefined &&
      (i - blackout.phaseTicks + blackout.everyTicks) % blackout.everyTicks < blackout.durationTicks)) {
      neutralInputTicks += 1;
      intent = { ...NEUTRAL_INTENT, move: { ...NEUTRAL_INTENT.move } };
    }
    if (!intentsEqual(proposal, intent)) changedIntentTicks += 1;
    stepWorld(world, [intent], combat, slowMo, encounter);

    recorder.recordIntent(intent);
    recorder.recordConditions(slowMo.intensity, 'Full');
    recorder.record(world.events, world.tick);
    recorder.recordPosition(world.tick, world.players[0].pos);
    if (world.tick % CHECKPOINT_INTERVAL === 0) {
      recorder.checkpoint(world.tick, hashWorld(world));
    }
  }

  recorder.end(world.outcome, world.encounter.elapsedMs, hashWorld(world));
  const record = recorder.toJSON();
  if (record === null) throw new Error('the recorder produced nothing');

  const metrics = deriveMetrics(record.events, {
    outcome: world.outcome,
    ticks: world.tick,
    pathLength: record.pathLength,
  });
  const replay = verifyReplay(record, { combat, slowMo, encounter });

  return {
    record, metrics, replayOk: replay.ok, divergedAtTick: replay.divergedAtTick,
    withheldPresses, neutralInputTicks, changedIntentTicks,
    finalFingerprint: fingerprintWorld(world),
  };
};
