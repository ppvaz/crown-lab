import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cachePath, loadSim } from './bundle-sim.mjs';
import { listArg, valueArg } from './lib/args.mjs';
import { qualifyReserve, reservePolicies, RESERVE_CRITERIA } from './lib/capacity-reserve.mjs';

const suite = valueArg('suite', 'capacity');
if (!['capacity', 'reserve'].includes(suite)) throw new Error('--suite must be capacity or reserve');
const encounters = listArg('encounters', suite === 'reserve' ? ['court_45s', 'overlap_court'] : ['court_45s', 'overlap_court', 'siege_10']);
const skills = listArg('skills', suite === 'reserve' ? ['steady'] : ['raw', 'steady', 'bold']);
const parseSeeds = (name, defaults) => {
  const seeds = listArg(name, defaults).map(Number);
  if (!seeds.length || seeds.some(seed => !Number.isSafeInteger(seed) || seed < 1)) {
    throw new Error(`--${name}: expected positive integer seeds separated by commas`);
  }
  if (new Set(seeds).size !== seeds.length) throw new Error(`--${name}: duplicate seeds`);
  return seeds;
};
const training = parseSeeds('seeds', ['1', '2', '3', '4']);
const holdout = parseSeeds('holdout-seeds', suite === 'reserve' ? ['201', '202', '203', '204'] : ['101', '102', '103', '104']);
if (training.some(seed => holdout.includes(seed))) throw new Error('training and holdout seeds must be disjoint');
if (!encounters.length || !skills.length) throw new Error('encounters and skills must be nonempty');
const combatId = valueArg('combat', 'Default');
const maxMs = Number(valueArg('max-ms', '75000'));
if (!Number.isFinite(maxMs) || maxMs <= 0) throw new Error('--max-ms must be positive and finite');
const { runPilotEncounter, TICK_MS } = await loadSim('src/lab/pilot-run.ts', 'capacity-pilot');
const reserveDesign = reservePolicies(TICK_MS);
/** @type {Array<{id: string, withheldActions: string[], noResponse?: boolean, inputBlackout?: {everyTicks: number, durationTicks: number, phaseTicks: number}}>} */
const policies = suite === 'reserve' ? reserveDesign.policies : [
  { id: 'baseline', withheldActions: [] },
  { id: 'no-heavy', withheldActions: ['heavyPressed'] },
  { id: 'no-step', withheldActions: ['stepPressed'] },
  { id: 'no-light', withheldActions: ['lightPressed'] },
];
const positive = (name, fallback) => {
  const value = Number(valueArg(name, String(fallback)));
  if (!Number.isFinite(value) || value <= 0) throw new Error(`--${name} must be positive and finite`);
  return value;
};
const reserveCriteria = {
  ...RESERVE_CRITERIA,
  minBaselineClearFraction: positive('min-baseline-clear-fraction', RESERVE_CRITERIA.minBaselineClearFraction),
  minRetainedClearFraction: positive('min-retained-clear-fraction', RESERVE_CRITERIA.minRetainedClearFraction),
  maxMeanExtraDamage: positive('max-extra-damage', RESERVE_CRITERIA.maxMeanExtraDamage),
  maxMedianDurationRatio: positive('max-duration-ratio', RESERVE_CRITERIA.maxMedianDurationRatio),
};
if (reserveCriteria.minBaselineClearFraction > 1 || reserveCriteria.minRetainedClearFraction > 1) {
  throw new Error('clear-fraction thresholds cannot exceed 1');
}
const startedAt = new Date().toISOString();
const rows = [];
for (const encounterId of encounters) {
  console.log(`Measuring ${suite}: ${encounterId}`);
  for (const skillId of skills) {
    for (const [split, seeds] of [['training', training], ['holdout', holdout]]) {
      for (const seed of seeds) {
        for (const policy of policies) {
          const result = runPilotEncounter({
            encounterId, skillId, seed, pilotSeed: seed, combatId, slowMoId: 'none',
            maxMs, startedAt, withheldActions: policy.withheldActions,
            noResponse: policy.noResponse, inputBlackout: policy.inputBlackout,
          });
          const m = result.metrics;
          rows.push({
            encounterId, skillId, split, seed, policy: policy.id,
            outcome: m.outcome, durationMs: m.durationMs, damageTaken: m.damageTaken,
            parrySuccesses: m.parrySuccesses, parryAttempts: m.parryAttempts,
            kills: m.enemiesKilled, friendlyFireKills: m.friendlyFireKills,
            withheldPresses: result.withheldPresses,
            neutralInputTicks: result.neutralInputTicks, changedIntentTicks: result.changedIntentTicks,
            inputBlackout: policy.inputBlackout,
            enemyAttacks: result.record.events.filter(event => event.type === 'enemy_attack').length,
            hitsTaken: m.hitsTaken,
            replayOk: result.replayOk, divergedAtTick: result.divergedAtTick,
            contentHash: result.record.meta.contentHash,
            encounterHash: result.record.meta.encounterHash,
            intentDigest: createHash('sha256').update(JSON.stringify(result.record.intents)).digest('hex'),
          });
        }
      }
    }
  }
}
for (const row of rows.filter(row => row.policy !== 'baseline' && row.changedIntentTicks === 0)) {
  const control = rows.find(other => other.policy === 'baseline' && other.encounterId === row.encounterId &&
    other.skillId === row.skillId && other.seed === row.seed && other.split === row.split);
  if (row.intentDigest !== control.intentDigest) throw new Error('inactive restriction changed control intents');
}
const groups = [];
for (const encounterId of encounters) for (const skillId of skills) {
  for (const split of ['training', 'holdout']) for (const policy of policies) {
    const runs = rows.filter(row => row.encounterId === encounterId && row.skillId === skillId &&
      row.split === split && row.policy === policy.id);
    const group = {
      encounterId, skillId, split, policy: policy.id, runs: runs.length,
      clears: runs.filter(row => row.outcome === 'cleared').length,
      deaths: runs.filter(row => row.outcome === 'dead').length,
      timeouts: runs.filter(row => row.outcome === 'timeout').length,
      unfinished: runs.filter(row => row.outcome === 'running').length,
      meanDamage: runs.reduce((sum, row) => sum + row.damageTaken, 0) / runs.length,
      meanKills: runs.reduce((sum, row) => sum + row.kills, 0) / runs.length,
      meanFriendlyFireKills: runs.reduce((sum, row) => sum + row.friendlyFireKills, 0) / runs.length,
      meanDurationMs: runs.reduce((sum, row) => sum + row.durationMs, 0) / runs.length,
      changedRuns: runs.filter(row => row.changedIntentTicks > 0).length,
      neutralInputTicks: runs.reduce((sum, row) => sum + row.neutralInputTicks, 0),
      changedIntentTicks: runs.reduce((sum, row) => sum + row.changedIntentTicks, 0),
      enemyAttacks: runs.reduce((sum, row) => sum + row.enemyAttacks, 0),
      hitsTaken: runs.reduce((sum, row) => sum + row.hitsTaken, 0),
      parrySuccesses: runs.reduce((sum, row) => sum + row.parrySuccesses, 0),
      parryAttempts: runs.reduce((sum, row) => sum + row.parryAttempts, 0),
    };
    groups.push(group);
    console.log(`${encounterId} ${skillId} ${split} ${policy.id}: clear ${group.clears}/${group.runs}, ` +
      `dead ${group.deaths}, timeout ${group.timeouts}, unfinished ${group.unfinished}, damage ${group.meanDamage.toFixed(1)}, ` +
      `kills ${group.meanKills.toFixed(1)} + ${group.meanFriendlyFireKills.toFixed(1)} friendly, ` +
      `changed ${group.changedRuns}/${group.runs}, parry ${group.parrySuccesses}/${group.parryAttempts}`);
  }
}
const commandOutput = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
const reserve = suite === 'reserve' ? qualifyReserve(rows, reserveCriteria, reserveDesign.expectedPhases) : null;
if (reserve !== null) for (const cell of reserve.durations) {
  console.log(`${cell.encounterId} ${cell.skillId} ${cell.split}: blackout ${cell.durationTicks * TICK_MS}ms ` +
    `${cell.qualifyingPhases}/${cell.expectedPhases} phases qualify; ${cell.qualifies ? 'QUALIFIED' : 'not qualified'}`);
}
const report = {
  schemaVersion: 2, startedAt, kind: 'automated-mechanical-proxy',
  limitations: [
    'No human feeling or learning was measured; skill presets are fixed scripts.',
    'Restrictions ablate actuators, not adaptive strategies; failure is not proof of impossibility.',
    'Clear counts do not establish style diversity; zero changed runs means an inactive arm.',
    'Holdout seeds are a generalization check, not an independent policy or evaluator.',
    'Replay verification uses the existing quantized replay hash, not bitwise world equality.',
    'Neutral-input interruptions measure fixed-policy robustness, not cognitive spare capacity.',
    'Reserve qualification uses provisional engineering targets; phase results may be nonmonotonic.',
  ],
  commit: commandOutput(['rev-parse', 'HEAD']),
  dirty: commandOutput(['status', '--porcelain']).length > 0,
  measuredSourceDigest: createHash('sha256').update(await readFile(cachePath('capacity-pilot.mjs'))).digest('hex'),
  runnerDigest: createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex'),
  reserveEvaluatorDigest: createHash('sha256').update(await readFile(new URL('./lib/capacity-reserve.mjs', import.meta.url))).digest('hex'),
  config: { suite, combatId, slowMoId: 'none', maxMs, training, holdout, encounters, skills, policies, tickMs: TICK_MS },
  groups, rows, reserve,
};
const output = resolve(valueArg('json', suite === 'reserve' ? 'runs/capacity/reserve-latest.json' : 'runs/capacity/latest.json'));
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Mechanical proxy report: ${output}`);
if (rows.some(row => !row.replayOk)) process.exitCode = 1;
