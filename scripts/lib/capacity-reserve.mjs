export const RESERVE_CRITERIA = {
  minRuns: 4,
  minBaselineClearFraction: 0.75,
  minRetainedClearFraction: 0.75,
  maxMeanExtraDamage: 20,
  maxMedianDurationRatio: 1.25,
};

export const reservePolicies = tickMs => {
  const ticks = ms => {
    const value = Math.round(ms / tickMs);
    if (Math.abs(value * tickMs - ms) > 1e-8) throw new Error('probe duration is not an exact tick count');
    return value;
  };
  const expectedPhases = [0, 250, 500, 750].map(ticks);
  return {
    expectedPhases,
    policies: [
      { id: 'baseline', withheldActions: [] },
      { id: 'no-response', withheldActions: [], noResponse: true },
      ...[50, 100, 200].flatMap(ms => expectedPhases.map(phaseTicks => ({
        id: `blackout-${ms}ms-phase-${phaseTicks}`,
        withheldActions: [],
        inputBlackout: { everyTicks: ticks(1000), durationTicks: ticks(ms), phaseTicks },
      }))),
    ],
  };
};

const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export const qualifyReserve = (rows, criteria, expectedPhases) => {
  const identities = new Set();
  for (const row of rows) {
    const key = JSON.stringify([row.encounterId, row.skillId, row.split, row.seed, row.policy]);
    if (identities.has(key)) throw new Error('duplicate reserve run identity');
    identities.add(key);
  }
  const keys = [...new Set(rows.map(row => JSON.stringify([row.encounterId, row.skillId, row.split])))];
  const phases = [];
  for (const key of keys) {
    const [encounterId, skillId, split] = JSON.parse(key);
    const cells = rows.filter(row => row.encounterId === encounterId && row.skillId === skillId && row.split === split);
    const baseline = cells.filter(row => row.policy === 'baseline');
    const neutral = cells.filter(row => row.policy === 'no-response');
    const controlClears = baseline.filter(row => row.outcome === 'cleared');
    const policies = [...new Set(cells.filter(row => row.inputBlackout !== undefined).map(row => row.policy))];
    for (const policy of policies) {
      const runs = cells.filter(row => row.policy === policy);
      const paired = baseline.map(control => {
        const candidate = runs.find(row => row.seed === control.seed);
        const noResponse = neutral.find(row => row.seed === control.seed);
        if (candidate === undefined || noResponse === undefined) throw new Error('reserve run lacks a paired control');
        return { control, candidate, noResponse };
      });
      if (paired.length !== runs.length || neutral.length !== baseline.length) throw new Error('unbalanced reserve cells');
      const eligible = paired.filter(pair => pair.control.outcome === 'cleared');
      const retained = eligible.filter(pair => pair.candidate.outcome === 'cleared');
      const retainedClearFraction = eligible.length ? retained.length / eligible.length : null;
      const meanExtraDamage = mean(eligible.map(pair => pair.candidate.damageTaken - pair.control.damageTaken));
      const medianDurationRatio = median(retained.map(pair => pair.candidate.durationMs / pair.control.durationMs));
      const checks = {
        replayIntegrity: cells.every(row => row.replayOk),
        sufficientRuns: baseline.length >= criteria.minRuns,
        baselineReliable: baseline.length > 0 && controlClears.length / baseline.length >= criteria.minBaselineClearFraction,
        noResponseLethal: paired.length > 0 && paired.every(pair => pair.noResponse.outcome === 'dead' &&
          pair.noResponse.enemyAttacks > 0 && pair.noResponse.hitsTaken > 0),
        activeInterruption: runs.length > 0 && runs.every(row => row.changedIntentTicks > 0 && row.neutralInputTicks > 0),
        retainedClears: retainedClearFraction !== null && retainedClearFraction >= criteria.minRetainedClearFraction,
        damageBudget: meanExtraDamage !== null && meanExtraDamage <= criteria.maxMeanExtraDamage,
        durationBudget: medianDurationRatio !== null && medianDurationRatio <= criteria.maxMedianDurationRatio,
      };
      phases.push({
        encounterId, skillId, split, policy, inputBlackout: runs[0].inputBlackout,
        baselineRuns: baseline.length, baselineClears: controlClears.length,
        retainedClears: retained.length, pairedClearDenominator: eligible.length,
        retainedClearFraction, meanExtraDamage, medianDurationRatio,
        checks, qualifies: Object.values(checks).every(Boolean),
      });
    }
  }
  const durations = [];
  const durationKeys = [...new Set(phases.map(row => JSON.stringify([
    row.encounterId, row.skillId, row.split, row.inputBlackout.everyTicks, row.inputBlackout.durationTicks,
  ])))];
  for (const key of durationKeys) {
    const [encounterId, skillId, split, everyTicks, durationTicks] = JSON.parse(key);
    const cases = phases.filter(row => row.encounterId === encounterId && row.skillId === skillId && row.split === split &&
      row.inputBlackout.everyTicks === everyTicks && row.inputBlackout.durationTicks === durationTicks);
    const observed = new Set(cases.map(row => row.inputBlackout.phaseTicks));
    const completePhases = cases.length === expectedPhases.length && observed.size === expectedPhases.length &&
      expectedPhases.every(phase => observed.has(phase));
    durations.push({ encounterId, skillId, split, everyTicks, durationTicks,
      qualifyingPhases: cases.filter(row => row.qualifies).length,
      expectedPhases: expectedPhases.length, completePhases,
      qualifies: completePhases && cases.every(row => row.qualifies),
    });
  }
  return { criteria, expectedPhases, phases, durations };
};
