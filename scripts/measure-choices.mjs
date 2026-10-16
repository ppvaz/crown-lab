import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { loadSim, cachePath } from './bundle-sim.mjs';
import { flag, listArg, valueArg } from './lib/args.mjs';

const aimCompare = flag('aim-compare');

const seedsOf = (name, defaults) => {
  const seeds = listArg(name, defaults).map(Number);
  if (!seeds.length || seeds.some(seed => !Number.isSafeInteger(seed) || seed < 1) ||
    new Set(seeds).size !== seeds.length) throw new Error(`--${name}: expected distinct positive integer seeds`);
  return seeds;
};
const training = seedsOf('seeds', ['1', '2', '3', '4']);
const holdout = seedsOf('holdout-seeds', aimCompare ? ['401', '402', '403', '404'] : ['301', '302', '303', '304']);
if (training.some(seed => holdout.includes(seed))) throw new Error('development and holdout seeds overlap');
const encounters = listArg('encounters', ['court_45s', 'overlap_court']);
const skills = listArg('skills', ['steady']);
for (const values of [encounters, skills]) {
  if (!values.length || new Set(values).size !== values.length) throw new Error('encounters/skills must be nonempty and distinct');
}
const combatId = valueArg('combat', 'Default');
const integer = (name, fallback) => {
  const value = Number(valueArg(name, String(fallback)));
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer`);
  return value;
};
const budget = { maxMs: integer('max-ms', 75000), maxAnchors: integer('anchors', 2),
  decisionTicks: integer('decision-ticks', 24), horizonTicks: integer('horizon-ticks', 180) };
const startedAt = new Date().toISOString();
const bundleName = `choice-probe-${process.pid}`;
const { probeChoices, CHOICE_CRITERIA, CHOICES, INPUT_POLICIES } = await loadSim('scripts/choice-probe.ts', bundleName);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const measuredSourceDigest = digest(await readFile(cachePath(`${bundleName}.mjs`)));
const runnerDigest = digest(await readFile(new URL(import.meta.url)));
const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
const provenance = { commit: git(['rev-parse', 'HEAD']), dirty: git(['status', '--porcelain']).length > 0,
  measuredSourceDigest, runnerDigest };
const rows = [];
for (const encounterId of encounters) for (const skillId of skills) {
  for (const [split, seeds] of [['training', training], ['holdout', holdout]]) {
    console.log(`Branching ${encounterId} / ${skillId} / ${split}`);
    for (const seed of seeds) rows.push({ split,
      ...probeChoices({ encounterId, skillId, seed, combatId, ...budget, aimCompare }) });
  }
}
const groups = [];
for (const encounterId of encounters) for (const skillId of skills) for (const split of ['training', 'holdout']) {
  const runs = rows.filter(row => row.encounterId === encounterId && row.skillId === skillId && row.split === split);
  const openings = runs.flatMap(row => row.openings);
  const branches = openings.flatMap(opening => opening.branches);
  const group = { encounterId, skillId, split, runs: runs.length,
    baselineClears: runs.filter(row => row.baselineOutcome === 'cleared').length,
    runsWithoutOpenings: runs.filter(row => row.openings.length === 0).length,
    runsBelowAnchorBudget: runs.filter(row => row.openings.length < budget.maxAnchors).length,
    projectileParriesExcluded: runs.reduce((sum, row) => sum + row.projectileParriesExcluded, 0),
    sampledOpenings: openings.length, testedBranches: branches.length,
    acceptedCandidates: branches.filter(branch => branch.choice !== 'baseline' && branch.accepted).length,
    ignoredCandidates: branches.filter(branch => branch.choice !== 'baseline' && !branch.accepted).length,
    openingsWithMultipleTradeoffs: openings.filter(opening => opening.multipleTradeoffs).length,
    frontierProfileCounts: openings.map(opening => opening.distinctProfiles),
    exactReplayFailures: branches.filter(branch => !branch.exactReplayOk).length };
  groups.push(group);
  console.log(`${encounterId} ${skillId} ${split}: baseline ${group.baselineClears}/${group.runs}, ` +
    `multiple trade-offs ${group.openingsWithMultipleTradeoffs}/${group.sampledOpenings}, ` +
    `ignored ${group.ignoredCandidates}, missing openings ${group.runsWithoutOpenings}`);
}
const aimGroups = [];
const fromSpawnGroups = [];
const aimDeltas = [];
if (aimCompare) for (const group of groups) {
  const runs = rows.filter(row => row.encounterId === group.encounterId && row.skillId === group.skillId && row.split === group.split);
  const comparisons = runs.flatMap(row => row.aimComparisons);
  const context = { encounterId: group.encounterId, skillId: group.skillId, split: group.split };
  const referenceClears = comparisons.filter(comparison =>
    comparison.conditions[1].opening.branches[0].outcome === 'cleared').length;
  const deltas = { ...context, openings: comparisons.length, referenceClears,
    lostViableChoiceInstances: comparisons.reduce((sum, comparison) => sum + comparison.lostViableChoices.length, 0),
    gainedViableChoiceInstances: comparisons.reduce((sum, comparison) => sum + comparison.gainedViableChoices.length, 0),
    frontierDeltas: comparisons.map(comparison => comparison.frontierProfileDelta) };
  aimDeltas.push(deltas);
  console.log(`${group.encounterId} ${group.split} common reference ${referenceClears}/${comparisons.length}: ` +
    `auto-nearest lost ${deltas.lostViableChoiceInstances}, gained ${deltas.gainedViableChoiceInstances} viable choice instances`);
  for (const policy of INPUT_POLICIES) {
    const cases = comparisons.map(comparison => comparison.conditions.find(condition => condition.policy === policy));
    const branches = cases.flatMap(condition => condition.opening.branches);
    aimGroups.push({ ...context, policy, sampledOpenings: cases.length, referenceClears,
      ownBaselineClears: cases.filter(condition => condition.opening.branches[0].outcome === 'cleared').length,
      ownMultipleTradeoffs: cases.filter(condition => condition.opening.multipleTradeoffs).length,
      commonMultipleTradeoffs: cases.filter(condition => condition.commonFrontier.multipleTradeoffs).length,
      commonProfileCounts: cases.map(condition => condition.commonFrontier.distinctProfiles),
      commonViableChoices: cases.map(condition => condition.commonFrontier.viableChoices),
      testedBranches: branches.length,
      changedAimBranches: branches.filter(branch => branch.changedAimTicks > 0).length,
      changedAimTicks: branches.reduce((sum, branch) => sum + branch.changedAimTicks, 0),
      exactReplayFailures: branches.filter(branch => !branch.exactReplayOk).length });
    const traces = runs.map(row => row.fromSpawn.find(trace => trace.policy === policy));
    const summary = { ...context, policy, runs: traces.length,
      clears: traces.filter(trace => trace.outcome === 'cleared').length,
      deaths: traces.filter(trace => trace.outcome === 'dead').length,
      timeouts: traces.filter(trace => trace.outcome === 'timeout').length,
      unfinished: traces.filter(trace => trace.outcome === 'running').length,
      meanDamage: traces.reduce((sum, trace) => sum + trace.damageTaken, 0) / traces.length,
      parrySuccesses: traces.reduce((sum, trace) => sum + trace.parrySuccesses, 0),
      parryAttempts: traces.reduce((sum, trace) => sum + trace.parryAttempts, 0),
      meleeParries: traces.reduce((sum, trace) => sum + trace.meleeParries, 0),
      arcFailures: traces.reduce((sum, trace) => sum + trace.arcFailures, 0),
      changedAimTicks: traces.reduce((sum, trace) => sum + trace.changedAimTicks, 0),
      exactReplayFailures: traces.filter(trace => !trace.exactReplayOk).length };
    fromSpawnGroups.push(summary);
    console.log(`from spawn ${group.encounterId} ${group.split} ${policy}: clears ${summary.clears}/${summary.runs}, ` +
      `damage ${summary.meanDamage.toFixed(2)}, arc failures ${summary.arcFailures}, changed aim ticks ${summary.changedAimTicks}`);
  }
}
const report = { schemaVersion: 2, kind: aimCompare ? 'matched-state-aim-comparison' : 'matched-state-choice-proxy', startedAt,
  completedAt: new Date().toISOString(),
  ...provenance, config: { encounters, skills, combatId, training, holdout, ...budget,
    inputCondition: aimCompare ? 'paired-input-policies' : 'headless-explicit-facing',
    inputPolicies: aimCompare ? INPUT_POLICIES : ['raw-explicit'], aimCompare, choices: CHOICES, criteria: CHOICE_CRITERIA },
  limitations: [
    'Samples the first observed post-parry openings on one baseline trajectory per seed.',
    'Candidates share one continuation policy; this is not independent strategy search.',
    'Position is reported but omitted from resource dominance; subjective value is unmeasured.',
    'Local horizon stops at terminal outcome when earlier; truncation is explicitly reported.',
    'Integer objective bins and viability budgets are prospective engineering choices.',
    aimCompare ? 'Host aim/normalization/grid are shared; scripted edges and buffering do not emulate full hardware input.' :
      'Headless explicit facing differs from the host auto-nearest input policy; host accessibility is unverified.',
    'Matched anchors come from the raw explicit trajectory; from-spawn results are reported separately.',
  ], groups, aimGroups, fromSpawnGroups, aimDeltas, rows };
const output = resolve(valueArg('json', aimCompare ? 'runs/capacity/choices-aim-latest.json' : 'runs/capacity/choices-latest.json'));
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Matched-state choice report: ${output}`);
