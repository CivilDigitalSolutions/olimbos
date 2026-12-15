// Skills matrix: rank-specific frameworks (TRN-23) of levels (TRN-22), each needing
// combinations or minimum numbers of qualifications (TRN-88).
import { heldSet } from './quals.js';

export function frameworkFor(frameworks, rank) {
  return frameworks.find((f) => f.ranks.includes(rank)) || null;
}

export function ruleProgress(rule, held) {
  const have = rule.qualIds.filter((q) => held.has(q));
  return { rule, have, missing: rule.qualIds.filter((q) => !held.has(q)), met: have.length >= rule.min };
}

export function levelProgress(level, held) {
  const rules = level.rules.map((r) => ruleProgress(r, held));
  return { level, rules, met: rules.every((r) => r.met) };
}

/** Highest level whose requirements, and every lower level's, are met. */
export function eligibleLevel(framework, held) {
  let n = 0;
  for (const lvl of [...framework.levels].sort((a, b) => a.n - b.n)) {
    if (!levelProgress(lvl, held).met) break;
    n = lvl.n;
  }
  return n;
}

export function currentLevel(decisions, officerId, date) {
  const d = decisions
    .filter((x) => x.officerId === officerId && x.effectiveDate <= date)
    .sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : a.effectiveDate > b.effectiveDate ? 1 : a.seq - b.seq))
    .at(-1);
  return d ? d.toLevel : 0;
}

export function levelName(framework, n) {
  if (!n) return 'No level';
  const l = framework?.levels.find((x) => x.n === n);
  return l ? `Level ${n} · ${l.name}` : `Level ${n}`;
}

/**
 * Everything the officer view and dashboards need about one officer's skills.
 */
export function skillsSummary({ framework, awards, decisions, officerId, date }) {
  if (!framework) return null;
  const held = heldSet(awards, date);
  const current = currentLevel(decisions, officerId, date);
  const eligible = eligibleLevel(framework, held);
  const levels = [...framework.levels].sort((a, b) => a.n - b.n).map((l) => levelProgress(l, held));
  const next = levels.find((l) => l.level.n === current + 1) || null;
  // TRN-90: levels already granted whose requirements are no longer met
  const lapsed = levels.filter((l) => l.level.n <= current && !l.met);
  return {
    framework,
    held,
    current,
    eligible,
    levels,
    next,
    readyForProgression: eligible > current,
    lapsed,
  };
}
