#!/usr/bin/env node
// Builds the audit report for the app-design-audit skill.
//
// Reads  <dir>/findings.json            (written by Claude; format in references/report-template.md)
//        <dir>/evidence.json            (optional, from audit.mjs)
//        <dir>/motion/motion.json       (optional, from motion.mjs)
// Writes <dir>/report.html              (visual report with screenshots: the user's home base)
//        <dir>/REPORT.md                (same content as Markdown, for developers and git)
//        <dir>/scores.json              (score breakdown, so before/after comparisons are reproducible)
// Prints a short chat summary to paste into the conversation.
//
// Scores are calculated from findings with a fixed formula, never estimated:
//   each area starts at 10; open findings subtract P0 3 · P1 1.5 · P2 0.5 (max 3 total) · P3 0.15 (max 1 total);
//   any P0 caps that area at 3; "partial" fixes count one severity lower; fixed findings don't count;
//   an optional adjustment of at most ±1 per area needs a written reason.
//   Overall = average of in-scope areas, capped at (lowest area + 3), and at 3 if any blocker is open anywhere.
//   Labels: 10 Excellent · 8–9 Good · 6–7 Fair · 4–5 Needs work · 0–3 Poor.
//
// Usage: node report.mjs [--dir ./design-audit] [--single-file]   No dependencies.
//   --single-file also writes report-standalone.html with every image embedded, to email or share as one file.

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { dir: { type: 'string', default: './design-audit' }, 'single-file': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } } });
if (values.help) { console.log('Usage: node report.mjs [--dir ./design-audit] [--single-file]\n  --single-file  also write report-standalone.html with images embedded (for sharing as one file)'); process.exit(0); }
const dir = path.resolve(values.dir);

const readJson = async (file, required = false) => {
  try { return JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')); } catch (e) {
    if (required) { console.error(`Error: could not read ${path.join(dir, file)} (${e.message.split('\n')[0]}).`); process.exit(1); }
    return null;
  }
};
const data = await readJson('findings.json', true);
const evidence = await readJson('evidence.json');
const motion = await readJson('motion/motion.json');

const AREAS = {
  ux: 'Usability and flows',
  ia: 'Navigation and structure',
  a11y: 'Accessibility',
  motion: 'Motion and interactions',
  visual: 'Visual polish',
  consistency: 'Consistency',
  responsive: 'Mobile and responsive',
  performance: 'Speed and stability',
  content: 'Content and wording',
  i18n: 'Languages and RTL',
};
const WCAG_AA_TOTAL = 55; // WCAG 2.2 level A (31) + AA (24) success criteria
const SEV = ['P0', 'P1', 'P2', 'P3'];
const GROUPS = [
  { id: 'must', name: 'Must fix', blurb: 'Blocks people or causes real mistakes.', sev: ['P0', 'P1'] },
  { id: 'should', name: 'Should fix', blurb: 'Friction and inconsistency people notice.', sev: ['P2'] },
  { id: 'polish', name: 'Polish', blurb: 'Small refinements. Optional.', sev: ['P3'] },
  { id: 'later', name: 'Ideas for later', blurb: 'Product ideas that need their own decision. Not part of the fixes.', sev: ['idea'] },
];
const LABELS = [[10, 'Excellent'], [8, 'Good'], [6, 'Fair'], [4, 'Needs work'], [0, 'Poor']];
const label = s => (s == null ? 'Not checked' : LABELS.find(([min]) => s >= min)[1]);

// ---------- validate ----------
const allFindings = Array.isArray(data.findings) ? data.findings : [];
const problems = [];
const warnings = [];
const LEVELS = { measured: 'Measured', observed: 'Seen in the app', inferred: 'Not verified' };
for (const f of allFindings) {
  if (f.evidenceLevel && !LEVELS[f.evidenceLevel]) problems.push(`${f.id}: evidenceLevel must be measured, observed or inferred`);
  if (!f.evidenceLevel && f.severity !== 'idea') warnings.push(`${f.id}: no evidenceLevel (measured, observed or inferred)`);
  if (f.evidenceLevel === 'inferred' && ['P0', 'P1'].includes(f.severity)) warnings.push(`${f.id}: ${f.severity} is only inferred; verify it in the browser before reporting it as must-fix`);
  if (!f.id || !f.title) problems.push(`finding without id/title: ${JSON.stringify(f).slice(0, 80)}`);
  if (!AREAS[f.area]) problems.push(`${f.id}: unknown area "${f.area}" (use ${Object.keys(AREAS).join(', ')})`);
  if (![...SEV, 'idea'].includes(f.severity)) problems.push(`${f.id}: severity must be P0–P3 or "idea"`);
}
if (problems.length) { console.error('findings.json problems:\n- ' + problems.join('\n- ')); process.exit(1); }
if (warnings.length) console.error('findings.json warnings:\n- ' + warnings.join('\n- ') + '\n');

// ---------- accepted issues (design-audit/ignore.md) ----------
// Lines like "- MOTION-01 — we like the instant menu" or "- trial banner — marketing requirement".
// A line matches a finding by exact ID, or by words contained in its title. Matches aren't scored or listed as issues.
let ignoreRules = [];
try {
  ignoreRules = (await fs.readFile(path.join(dir, 'ignore.md'), 'utf8')).split('\n')
    .map(l => l.match(/^\s*[-*]\s+(.+?)\s*(?:—|--|:)\s*(.*)$/) || l.match(/^\s*[-*]\s+(.+?)\s*$/))
    .filter(Boolean)
    .map(m => ({ pattern: m[1].trim(), reason: (m[2] || '').trim() }))
    .filter(r => r.pattern.length >= 3);
} catch { /* no ignore file */ }
const matchRule = f => ignoreRules.find(r => r.pattern.toLowerCase() === String(f.id).toLowerCase() ||
  (r.pattern.length >= 4 && String(f.title).toLowerCase().includes(r.pattern.toLowerCase())));
const accepted = [];
const findings = [];
for (const f of allFindings) {
  const rule = matchRule(f);
  if (rule) accepted.push({ ...f, acceptedReason: rule.reason || 'Accepted by the team' });
  else findings.push(f);
}

const meta = data.meta || {};
const inScope = Array.isArray(meta.areas) && meta.areas.length
  ? meta.areas.filter(a => AREAS[a])
  : Object.keys(AREAS).filter(a => a !== 'i18n' || findings.some(f => f.area === 'i18n'));
const focused = Array.isArray(meta.areas) && meta.areas.length < Object.keys(AREAS).length - 1;

// ---------- scoring ----------
const effectiveSeverity = (f, mode) => {
  if (f.severity === 'idea') return null;
  if (mode === 'before') return f.severity;
  const st = f.status || 'open';
  if (st === 'fixed') return null;
  if (st === 'partial') return SEV[Math.min(3, SEV.indexOf(f.severity) + 1)];
  return f.severity; // open, deferred, wontfix still count
};
function scoreArea(area, mode) {
  const list = findings.filter(f => f.area === area);
  const n = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const f of list) { const s = effectiveSeverity(f, mode); if (s) n[s]++; }
  const penalty = n.P0 * 3 + n.P1 * 1.5 + Math.min(n.P2 * 0.5, 3) + Math.min(n.P3 * 0.15, 1);
  let raw = 10 - penalty;
  const adj = (data.scoreAdjustments || []).find(a => a.area === area && a.reason);
  const adjustment = adj ? Math.max(-1, Math.min(1, Number(adj.delta) || 0)) : 0;
  raw += adjustment;
  if (n.P0) raw = Math.min(raw, 3);
  // Round down: only an area with no open issues can score a perfect 10.
  const score = Math.max(0, Math.min(10, Math.floor(raw + 1e-9)));
  return { area, name: AREAS[area], score, label: label(score), counts: n, penalty: +penalty.toFixed(2), adjustment, adjustmentReason: adj?.reason || null };
}
function overall(areaScores, mode) {
  const scored = areaScores.filter(a => a.score != null);
  if (!scored.length) return { score: null, label: label(null) };
  const mean = scored.reduce((s, a) => s + a.score, 0) / scored.length;
  const lowest = Math.min(...scored.map(a => a.score));
  // Only blockers inside the chosen areas cap the score; others appear under "Also noticed".
  const anyBlocker = findings.some(f => inScope.includes(f.area) && effectiveSeverity(f, mode) === 'P0');
  let score = Math.min(mean, lowest + 3);
  if (anyBlocker) score = Math.min(score, 3);
  score = Math.floor(score + 1e-9);
  return { score, label: label(score), cappedBy: anyBlocker ? 'an open blocker' : (mean > lowest + 3 ? 'the weakest area' : null) };
}
const before = inScope.map(a => scoreArea(a, 'before'));
const after = inScope.map(a => scoreArea(a, 'after'));
const hasProgress = findings.some(f => (f.status || 'open') !== 'open');
const overallBefore = overall(before, 'before');
const overallAfter = overall(after, 'after');
const current = hasProgress ? after : before;
const overallNow = hasProgress ? overallAfter : overallBefore;

const sevRank = f => (f.severity === 'idea' ? 9 : SEV.indexOf(f.severity));
const openFirst = (a, b) => sevRank(a) - sevRank(b);
const reasonFor = area => {
  const top = findings.filter(f => f.area === area && f.severity !== 'idea' && effectiveSeverity(f, hasProgress ? 'after' : 'before')).sort(openFirst)[0];
  return top ? top.title : 'No issues found in what was checked.';
};

// ---------- groups ----------
const inScopeFindings = findings.filter(f => inScope.includes(f.area));
// Light baseline: outside the chosen areas, only must-fix issues (P0/P1) are reported, and they aren't scored.
const alsoNoticed = findings.filter(f => !inScope.includes(f.area) && ['P0', 'P1'].includes(f.severity));
const grouped = GROUPS.map(g => ({ ...g, items: inScopeFindings.filter(f => g.sev.includes(f.severity)).sort(openFirst) }));
// Fix sizes, not minutes: time depends on the codebase, testing and rework, so it isn't estimated.
const sizes = list => {
  const n = { S: 0, M: 0, L: 0, unset: 0 };
  for (const f of list) n[f.effort in n ? f.effort : 'unset']++;
  const parts = [[n.S, 'small'], [n.M, 'medium'], [n.L, 'large'], [n.unset, 'not sized']].filter(([c]) => c);
  if (!parts.length) return '';
  if (parts.length === 1) return list.length === 1 ? `1 ${parts[0][1]} job` : `all ${parts[0][1]}`;
  return parts.map(([c, w]) => `${c} ${w}`).join(', ');
};

// ---------- accessibility criteria ----------
let wcag = null;
if (inScope.includes('a11y')) {
  const failing = new Set([...(evidence?.summary?.wcag?.failingAutomated || []), ...findings.filter(f => f.area === 'a11y' && effectiveSeverity(f, hasProgress ? 'after' : 'before')).flatMap(f => f.wcag || [])]);
  const passing = (evidence?.summary?.wcag?.passingAutomated || []).filter(c => !failing.has(c));
  wcag = { failing: [...failing].sort(), passing, manual: Math.max(0, WCAG_AA_TOTAL - failing.size - passing.length) };
}

// ---------- write scores.json ----------
await fs.writeFile(path.join(dir, 'scores.json'), JSON.stringify({
  generated: new Date().toISOString(),
  formula: 'Per area: 10 − (P0×3 + P1×1.5 + min(P2×0.5, 3) + min(P3×0.15, 1)) ± adjustment (max 1, with reason); any P0 caps the area at 3. Overall: average of in-scope areas, capped at lowest area + 3, and at 3 if any blocker is open. Labels: 10 Excellent, 8–9 Good, 6–7 Fair, 4–5 Needs work, 0–3 Poor.',
  inScope, focused,
  accepted: accepted.map(f => ({ id: f.id, reason: f.acceptedReason })),
  before: { overall: overallBefore, areas: before },
  ...(hasProgress ? { after: { overall: overallAfter, areas: after } } : {}),
  wcag,
}, null, 2));

// ---------- HTML ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const exists = async rel => { try { await fs.access(path.join(dir, rel)); return true; } catch { return false; } };
const step = meta.step || (hasProgress ? 4 : 3);
const steps = ['Understand', 'Check', 'Decide', 'Fix'];
const scoreClass = s => (s == null ? 'na' : s >= 8 ? 'good' : s >= 6 ? 'mid' : 'bad');
const statusLabel = { open: '', fixed: 'Fixed', partial: 'Partly fixed', deferred: 'Deferred', wontfix: "Won't fix" };

async function findingCard(f, mode = 'full') {
  const groupName = GROUPS.find(g => g.sev.includes(f.severity))?.name || '';
  const ev = f.evidence || {};
  const shots = [];
  for (const s of [].concat(ev.screenshot || [], ev.screenshots || [])) if (await exists(s)) shots.push(s);
  const frames = [];
  for (const s of ev.frames || []) if (await exists(s)) frames.push(s);
  const sizeWord = { S: 'small', M: 'medium', L: 'large' }[f.effort];
  const st = f.status && f.status !== 'open' ? `<span class="chip st-${esc(f.status)}">${esc(statusLabel[f.status] || f.status)}</span>` : '';
  const evChip = f.evidenceLevel ? `<span class="chip ev-${esc(f.evidenceLevel)}" title="${esc({ measured: 'Measured by a tool or script', observed: 'Seen while using the app', inferred: 'Read from code or a static screen; not checked in the browser' }[f.evidenceLevel])}">${esc(LEVELS[f.evidenceLevel])}</span>` : '';
  const tech = [f.id && `ID ${esc(f.id)}`, f.severity !== 'idea' && esc(f.severity), f.file && `<code>${esc(f.file)}</code>`, (f.wcag || []).length && `WCAG ${esc(f.wcag.join(', '))}`, ev.axe && `axe: ${esc(ev.axe)}`].filter(Boolean).join(' · ');
  const media = `${shots.length ? `<div class="shots">${shots.slice(0, 2).map(s => `<a href="${esc(s)}" target="_blank" rel="noopener"><img src="${esc(s)}" alt="Screenshot for: ${esc(f.title)}"></a>`).join('')}</div>` : ''}
  ${frames.length ? `<div class="film" aria-label="Slow-motion frames">${frames.slice(0, 7).map(s => `<a href="${esc(s)}" target="_blank" rel="noopener"><img src="${esc(s)}" alt="Frame ${esc((s.match(/(\d+)ms/) || [])[1] || '')} ms"><span>${esc((s.match(/(\d+)ms/) || ['', ''])[1].replace(/^0+(?=\d)/, ''))} ms</span></a>`).join('')}</div>` : ''}`;
  const fixBlock = `<p class="fix"><span>Fix</span> ${esc(f.fix || 'Not specified.')}</p>${ev.notes ? `<p class="muted small">${esc(ev.notes)}</p>` : ''}<p class="tech">${tech}</p>`;

  if (mode === 'row') {
    const meta = [AREAS[f.area], sizeWord && `${sizeWord} fix`].filter(Boolean).map(esc).join(' · ');
    return `<details class="finding row sev-${esc(f.severity)}" data-area="${esc(f.area)}" id="${esc(f.id)}">
  <summary><span class="r-title">${esc(f.title)}</span><span class="r-meta">${meta}${f.evidenceLevel === 'inferred' ? ' · <span class="muted">not verified</span>' : ''}${st ? ` ${st}` : ''}</span></summary>
  <div class="r-body"><div class="f-body"><div class="chips">${evChip}${f.visual ? '<span class="chip">Visual change</span>' : ''}</div>
    ${f.impact ? `<p class="impact">${esc(f.impact)}</p>` : ''}
    ${f.where ? `<p class="where"><span>Where</span> ${esc(f.where)}</p>` : ''}
    ${fixBlock}</div>${media}</div>
</details>`;
  }
  return `<article class="finding sev-${esc(f.severity)}" data-area="${esc(f.area)}" id="${esc(f.id)}">
  <div class="f-body">
    <div class="chips"><span class="chip g-${esc(f.severity)}">${esc(groupName)}</span><span class="chip area">${esc(AREAS[f.area])}</span>${st}${evChip}${f.visual ? '<span class="chip">Visual change</span>' : ''}</div>
    <h3>${esc(f.title)}</h3>
    ${f.impact ? `<p class="impact">${esc(f.impact)}</p>` : ''}
    ${f.where ? `<p class="where"><span>Where</span> ${esc(f.where)}</p>` : ''}
    <details><summary>How to fix${sizeWord ? ` · ${esc(sizeWord)} job` : ''}</summary>${fixBlock}</details>
  </div>
  ${media}
</article>`;
}

const areaCards = current.map(a => {
  const b = before.find(x => x.area === a.area);
  const delta = hasProgress && b.score !== a.score ? `<span class="delta">was ${b.score}</span>` : '';
  return `<button class="area-card ${scoreClass(a.score)}" data-filter="${esc(a.area)}" aria-pressed="false">
  <span class="a-name">${esc(a.name)}</span>
  <span class="bar" aria-hidden="true"><i style="width:${a.score * 10}%"></i></span>
  <span class="a-score"><b>${a.score}</b>/10 <span class="a-label">${esc(a.label)}</span>${delta}</span>
  <span class="a-reason">${esc(reasonFor(a.area))}</span>
</button>`;
}).join('');

const inv = evidence?.summary?.styleInventory;
const swatch = c => `<span class="sw" style="background:${esc(c)}" title="${esc(c)}"></span>`;
const inventoryHtml = inv && (inScope.includes('consistency') || inScope.includes('visual')) ? `
<section aria-labelledby="inv-h"><h2 id="inv-h">Style inventory</h2>
<p class="muted">Every distinct value actually used on the checked pages (desktop). Fewer is more consistent.</p>
<div class="stats">${[['Colors', inv.distinct.colors], ['Grays', inv.distinct.grays], ['Font sizes', inv.distinct.fontSizes], ['Font weights', inv.distinct.fontWeights], ['Corner radii', inv.distinct.radii], ['Shadows', inv.distinct.shadows], ['Spacing values', inv.distinct.spacingValues], ['Button styles', inv.distinct.buttonStyles]].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
<h3>Most used colors</h3><div class="swatches">${[...inv.top.textColors, ...inv.top.backgrounds].slice(0, 18).map(c => `<span class="swi">${swatch(c.value)}<small>${esc(c.value.replace(/^rgba?\(|\)$/g, ''))} · ${c.count}</small></span>`).join('')}</div>
${inv.nearDuplicateColors.length ? `<h3>Almost the same color (probably should be one)</h3><div class="pairs">${inv.nearDuplicateColors.slice(0, 8).map(p => `<span class="pair">${swatch(p.a)}${swatch(p.b)}<small>${esc(p.a)} (${p.aCount}) vs ${esc(p.b)} (${p.bCount})</small></span>`).join('')}</div>` : ''}
<h3>Font sizes</h3><p class="mono">${inv.top.fontSizes.map(s => `${esc(s.value)} <span class="muted">×${s.count}</span>`).join(' · ')}</p>
<h3>Corner radii</h3><p class="mono">${inv.top.radii.map(s => `${esc(s.value)} <span class="muted">×${s.count}</span>`).join(' · ')}</p>
${inv.offScaleSpacing.length ? `<h3>Spacing off the 4 px grid</h3><p class="mono">${inv.offScaleSpacing.map(s => `${esc(s.value)} <span class="muted">×${s.count}</span>`).join(' · ')}</p>` : ''}
${(() => {
  const t = inv.aiTells;
  if (!t) return '';
  const rows = [
    ['gradientText', 'Gradient text'], ['largeGradients', 'Large gradient backgrounds'], ['glassBlur', 'Frosted-glass blur'],
    ['emojiAsIcons', 'Emoji used as icons'], ['nestedCards', 'Cards inside cards'],
  ].filter(([k]) => t[k]?.count).map(([k, name]) => `<li>${name} <span class="muted">×${t[k].count} on ${t[k].pages} page${t[k].pages === 1 ? '' : 's'}, e.g. ${esc(t[k].examples.slice(0, 2).join('; '))}</span></li>`);
  if (t.oneGenericFont?.value) rows.push(`<li>One generic font (${esc(t.oneGenericFont.value)}) for ${Math.round(t.oneGenericFont.share * 100)}% of text, no distinct heading face</li>`);
  return rows.length ? `<h3>Templated or "AI-look" signals</h3><p class="muted" style="font-size:13px">Patterns that often make an interface feel generic. Not wrong on their own; judged in context in the findings above.</p><ul>${rows.join('')}</ul>` : '';
})()}
<h3>Button styles</h3><ul class="btns">${inv.top.buttons.map(b => `<li><code>${esc(b.value)}</code> <span class="muted">×${b.count}</span></li>`).join('')}</ul>
<p class="muted">${inv.tokens.count ? `${inv.tokens.count} design tokens (CSS variables) found.` : 'No design tokens (CSS variables) found on :root.'}${data.reference ? ` Reference used: ${esc(data.reference)}.` : ''}</p>
</section>` : '';

const ev = evidence?.summary?.totals;
const measurements = [
  ev && ['Automated accessibility violations (serious or critical)', `${ev.axeViolations} (${ev.seriousOrCritical})`],
  ev && ['Pages that scroll sideways on phones', ev.mobileOverflowPages],
  ev && ['Small tap targets on phones', ev.smallTargetsMobile],
  ev && ['Pages with console errors / failed requests', `${ev.pagesWithErrors} / ${ev.pagesWithFailedRequests}`],
  ev && ['Pages with slow or heavy files', `${ev.pagesWithSlowResources} / ${ev.pagesWithHeavyResources}`],
  motion && ['Interactions tested / motion findings', `${motion.summary.triggersTested} / ${motion.summary.findings}`],
].filter(Boolean);

const groupSections = [];
const fullGroup = grouped.find(g => ['must', 'should'].includes(g.id) && g.items.length)?.id;
for (const g of grouped) {
  if (!g.items.length) continue;
  const cards = [];
  for (const f of g.items) cards.push(await findingCard(f, g.id === fullGroup ? 'full' : 'row'));
  groupSections.push(`<section class="group" aria-labelledby="g-${g.id}"><h2 id="g-${g.id}">${esc(g.name)} <span class="count">${g.items.length}</span></h2><p class="muted">${esc(g.blurb)}${g.id !== 'later' && sizes(g.items) ? ` Fix size: ${sizes(g.items)}.` : ''}${g.id !== fullGroup ? ' Select one to see details.' : ''}</p><div class="${g.id === fullGroup ? 'cards' : 'rows'}">${cards.join('\n')}</div></section>`);
}
const alsoCards = [];
for (const f of alsoNoticed.sort(openFirst).slice(0, 5)) alsoCards.push(await findingCard(f, 'row'));

const tasks = data.tasks || [];
const evCounts = Object.keys(LEVELS).map(k => [k, findings.filter(f => f.evidenceLevel === k && f.severity !== 'idea').length]).filter(([, n]) => n);
const evidenceLine = evCounts.map(([k, n]) => `${n} ${LEVELS[k].toLowerCase()}`).join(' · ');
const sum = data.summary || {};
const ov = overallNow;
const counts = grouped.filter(g => g.id !== 'later').map(g => `<span class="chip g-${g.sev[0]}">${g.name} ${g.items.length}</span>`).join('') + (grouped[3].items.length ? `<span class="chip">Ideas ${grouped[3].items.length}</span>` : '');

const ref = (id, title, summary, body) => `<details class="ref" id="${id}"><summary><span class="ref-t">${esc(title)}</span><span class="ref-s">${esc(summary)}</span></summary><div class="ref-b">${body}</div></details>`;
const refs = [];
if (tasks.length) {
  const by = r => tasks.filter(t => t.result === r).length;
  refs.push(ref('tasks', 'Tasks we tried', [by('completed') && `${by('completed')} completed`, by('struggled') && `${by('struggled')} struggled`, by('failed') && `${by('failed')} failed`].filter(Boolean).join(' · '),
    `<table><thead><tr><th>Task</th><th>Result</th><th>Notes</th></tr></thead><tbody>${tasks.map(t => `<tr><td>${esc(t.name)}</td><td class="${t.result === 'completed' ? 'good' : t.result === 'failed' ? 'bad' : 'mid'}">${esc({ completed: 'Completed', struggled: 'Struggled', failed: 'Failed' }[t.result] || t.result)}</td><td>${esc(t.notes || '')}${(t.findings || []).length ? ` <span class="muted">(${t.findings.map(id => `<a href="#${esc(id)}">${esc(id)}</a>`).join(', ')})</span>` : ''}</td></tr>`).join('')}</tbody></table>`));
}
if ((sum.whatWorks || []).length) refs.push(ref('works', 'What works well', `${sum.whatWorks.length} thing${sum.whatWorks.length === 1 ? '' : 's'} to keep`, `<ul>${sum.whatWorks.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`));
if (sum.critique) refs.push(ref('critique', 'Honest product view', 'Is the value clear, where people give up, what to simplify',
  Object.entries(sum.critique).map(([k, v]) => `<h3>${esc({ value: 'Is the value clear in 10 seconds?', risks: 'Biggest risks of people giving up', simplify: 'What to simplify or cut' }[k] || k)}</h3><p>${esc(v)}</p>`).join('')));
if (data.ia) {
  const n = t => (t || '').split('\n').filter(l => l.trim()).length;
  refs.push(ref('ia', 'Navigation structure', data.ia.proposed ? `${n(data.ia.current)} items now, ${n(data.ia.proposed)} proposed` : `${n(data.ia.current)} items`,
    `${data.ia.current ? `<h3>Now</h3><pre>${esc(data.ia.current)}</pre>` : ''}${data.ia.proposed ? `<h3>Proposed</h3><pre>${esc(data.ia.proposed)}</pre>` : ''}${data.ia.rationale ? `<p>${esc(data.ia.rationale)}</p>` : ''}`));
}
if (data.competitors?.items?.length) refs.push(ref('competitors', 'Competitors and what their users say', `${data.competitors.items.length} compared`,
  `<table><thead><tr><th>Competitor</th><th>Does well</th><th>Users complain about</th><th>Opportunity for you</th></tr></thead><tbody>${data.competitors.items.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.strengths)}</td><td>${esc(c.complaints)}</td><td>${esc(c.opportunity)}</td></tr>`).join('')}</tbody></table>${(data.competitors.sources || []).length ? `<p class="muted small">Sources: ${data.competitors.sources.map(u => /^https?:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>` : esc(u)).join(' · ')}</p>` : ''}`));
if (accepted.length) refs.push(ref('accepted', 'Accepted, not counted', `${accepted.length} issue${accepted.length === 1 ? '' : 's'} in ignore.md`,
  `<p class="muted small">Listed in design-audit/ignore.md. Remove a line there to count it again.</p><ul>${accepted.map(f => `<li><strong>${esc(f.title)}</strong> <span class="muted">(${esc(f.id)}) · ${esc(f.acceptedReason)}</span></li>`).join('')}</ul>`));
if (inventoryHtml) {
  const t = inv.aiTells || {};
  const tellCount = ['gradientText', 'largeGradients', 'glassBlur', 'emojiAsIcons', 'nestedCards'].filter(k => t[k]?.count).length + (t.oneGenericFont?.value ? 1 : 0);
  refs.push(ref('inventory', 'Style inventory', `${inv.distinct.colors} colors · ${inv.distinct.fontSizes} font sizes · ${inv.distinct.buttonStyles} button styles${tellCount ? ` · ${tellCount} AI-look signal${tellCount === 1 ? '' : 's'}` : ''}`,
    inventoryHtml.replace(/^\s*<section[^>]*><h2[^>]*>Style inventory<\/h2>/, '').replace(/<\/section>\s*$/, '')));
}
const measureSummary = [
  ev && `${ev.axeViolations} accessibility violation${ev.axeViolations === 1 ? '' : 's'}`,
  ev && ev.mobileOverflowPages && `${ev.mobileOverflowPages} page${ev.mobileOverflowPages === 1 ? '' : 's'} scroll sideways on phones`,
  motion && `${motion.summary.triggersTested} interactions tested`,
].filter(Boolean).join(' · ') || `${measurements.length} checks`;
if (measurements.length) refs.push(ref('measurements', 'Measurements', measureSummary,
  `<table><tbody>${measurements.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`));
const detailsHtml = refs.length ? `<section aria-labelledby="details-h"><h2 id="details-h">Details</h2><p class="muted">Background and measurements. Select a line to open it.</p><div class="refs">${refs.join('\n')}</div></section>` : '';

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Design audit · ${esc(meta.product || 'App')}</title>
<style>
:root{--bg:#fafaf9;--card:#fff;--text:#1c1c1a;--muted:#62625d;--line:#e6e4df;--good:#1f7a4d;--good-bg:#e5f4ec;--mid:#8a5a00;--mid-bg:#fbf0d9;--bad:#b42318;--bad-bg:#fdeceb;--accent:#2563eb;--na:#8b8b85;--radius:12px}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--card:#1f1f1d;--text:#ecebe7;--muted:#a3a29c;--line:#34332f;--good:#5cc792;--good-bg:#173527;--mid:#e9b65a;--mid-bg:#3a2c10;--bad:#f4807a;--bad-bg:#42191a;--accent:#7aa7ff}}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:1040px;margin:0 auto;padding:32px 20px 64px}h1{font-size:28px;margin:0;line-height:1.2}h2{font-size:20px;margin:40px 0 4px}h3{font-size:16px;margin:16px 0 4px}
.muted{color:var(--muted)}.mono,code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
.steps{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 26px;padding:0;list-style:none}.steps li{font-size:13px;padding:4px 12px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}.steps li.done{color:var(--text)}.steps li.now{background:var(--text);color:var(--bg);border-color:var(--text)}
.hero{display:grid;grid-template-columns:auto 1fr;gap:28px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:24px 28px}
.big{width:120px;height:120px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;border:6px solid currentColor}.big b{font-size:40px;line-height:1}.big span{font-size:12px;color:var(--muted)}
.good{color:var(--good)}.mid{color:var(--mid)}.bad{color:var(--bad)}.na{color:var(--na)}
.hero p{margin:6px 0}.headline{font-size:18px}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{font-size:12px;padding:2px 10px;border-radius:999px;background:var(--bg);border:1px solid var(--line);color:var(--muted)}
.ev-inferred{border-style:dashed}
.g-P0,.g-P1{background:var(--bad-bg);color:var(--bad);border-color:transparent}.g-P2{background:var(--mid-bg);color:var(--mid);border-color:transparent}.st-fixed{background:var(--good-bg);color:var(--good);border-color:transparent}
.areas{margin-top:12px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
.area-card{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:minmax(150px,1.1fr) 90px minmax(130px,.9fr) 2.6fr;gap:14px;align-items:center;width:100%;padding:10px 16px;border-top:1px solid var(--line);transition:background-color .15s}
.area-card:first-child{border-top:0}.area-card:hover{background:var(--bg)}
.a-reason{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.area-card:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}.area-card[aria-pressed=true]{background:var(--bg);box-shadow:inset 3px 0 0 var(--text)}
.a-name{font-weight:600;color:var(--text)}.a-score b{font-size:18px}.a-label{font-size:13px}.a-reason{font-size:13px;color:var(--muted);line-height:1.4}.delta{font-size:12px;color:var(--muted);margin-left:6px;font-weight:400}
.bar{height:6px;background:var(--line);border-radius:3px;overflow:hidden}.bar i{display:block;height:100%;background:var(--na)}
.area-card.good .bar i{background:var(--good)}.area-card.mid .bar i{background:var(--mid)}.area-card.bad .bar i{background:var(--bad)}
.area-card.good .a-score{color:var(--good)}.area-card.mid .a-score{color:var(--mid)}.area-card.bad .a-score{color:var(--bad)}
.wcag{display:flex;height:12px;border-radius:6px;overflow:hidden;margin:8px 0}.wcag i{display:block}
.finding{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:18px 20px;margin:12px 0;display:grid;grid-template-columns:1fr auto;gap:18px}
.finding[hidden]{display:none}.finding h3{margin:8px 0 2px;font-size:17px}.impact{margin:4px 0}.where{font-size:13px;color:var(--muted);margin:4px 0}.where span{font-weight:600;color:var(--text);margin-right:4px}
details{margin-top:8px;font-size:14px}summary{cursor:pointer;color:var(--accent);font-weight:500}summary:focus-visible{outline:2px solid var(--accent);border-radius:4px}.tech{font-size:12px;color:var(--muted)}
.shots{display:flex;gap:8px;align-items:flex-start}.shots img{width:180px;max-height:120px;object-fit:cover;object-position:top;border-radius:8px;border:1px solid var(--line);display:block}
.film{grid-column:1/-1;display:flex;gap:6px;overflow-x:auto;padding-bottom:4px}.film a{text-decoration:none;color:var(--muted);font-size:11px;text-align:center}.film img{height:90px;display:block;border-radius:6px;border:1px solid var(--line)}
.stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;margin:12px 0}.stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px}.stat b{font-size:22px;display:block}.stat span{font-size:12px;color:var(--muted)}
.swatches,.pairs{display:flex;flex-wrap:wrap;gap:10px}.swi,.pair{display:flex;align-items:center;gap:6px}.sw{width:22px;height:22px;border-radius:6px;border:1px solid var(--line);display:inline-block}.swi small,.pair small{font-size:11px;color:var(--muted)}
.btns{padding-left:18px}table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);font-size:14px}th{color:var(--muted);font-weight:500}
pre{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto;font-size:13px}
.filterbar{display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px;color:var(--muted)}.linkbtn{all:unset;cursor:pointer;color:var(--accent)}.linkbtn:focus-visible{outline:2px solid var(--accent)}
.count{font-size:14px;color:var(--muted);font-weight:400}
footer{margin-top:48px;font-size:13px;color:var(--muted);border-top:1px solid var(--line);padding-top:16px}
@media (max-width:700px){.area-card{grid-template-columns:1fr auto;gap:4px 10px;padding:10px 12px}.area-card .bar{grid-column:1/-1;grid-row:2}.a-reason{display:none}.r-meta{display:none}.hero{grid-template-columns:auto 1fr;gap:16px;padding:18px;align-items:start}.big{width:76px;height:76px;border-width:4px}.big b{font-size:28px}.big span{font-size:10px}.finding{grid-template-columns:1fr}.shots img{width:100%;max-height:150px}.r-body,.ref-b{padding-left:16px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
@media print{.area-card{break-inside:avoid}.finding{break-inside:avoid}}
.small{font-size:13px}.fix{margin:6px 0}.fix span,.where span{font-weight:600;color:var(--text);margin-right:4px}
.rows,.refs{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;margin-top:10px}
.finding.row{display:block;margin:0;padding:0;border:0;border-top:1px solid var(--line);border-radius:0;background:transparent}
.finding.row:first-child{border-top:0}
.finding.row>summary,.ref>summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:11px 16px;color:var(--text);font-weight:400}
.finding.row>summary::-webkit-details-marker,.ref>summary::-webkit-details-marker{display:none}
.finding.row>summary::before,.ref>summary::before{content:"";flex:none;width:7px;height:7px;border-right:1.5px solid var(--muted);border-bottom:1.5px solid var(--muted);transform:rotate(-45deg);transition:transform .15s;align-self:center;margin-right:2px}
.finding.row[open]>summary::before,.ref[open]>summary::before{transform:rotate(45deg)}
.finding.row>summary:hover,.ref>summary:hover{background:var(--bg)}
.r-title,.ref-t{flex:1;font-weight:500}.r-meta,.ref-s{font-size:13px;color:var(--muted);text-align:right}
.r-body{display:grid;grid-template-columns:1fr auto;gap:18px;padding:4px 16px 16px 37px}.r-body .film{grid-column:1/-1}
.ref{border-top:1px solid var(--line)}.ref:first-child{border-top:0}.ref-b{padding:4px 16px 16px 37px}.ref-b h3:first-child{margin-top:4px}
.cards .finding:first-child{margin-top:4px}
</style></head><body><div class="wrap">
<header>
<p class="muted" style="margin:0 0 4px">Design audit${focused ? ` · focused on ${esc(inScope.map(a => AREAS[a]).join(', '))}` : ''}</p>
<h1>${esc(meta.product || 'Your app')}</h1>
<p class="muted" style="margin:4px 0 0">${esc([meta.date || new Date().toISOString().slice(0, 10), meta.url, meta.scopeNote].filter(Boolean).join(' · '))}</p>
${meta.persona ? `<p style="margin:6px 0 0;font-size:14px"><span class="muted">Judged as</span> ${esc(meta.persona)}</p>` : ''}
<ol class="steps" aria-label="Progress">${steps.map((s, i) => `<li class="${i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''}"${i + 1 === step ? ' aria-current="step"' : ''}>${i + 1 < step ? '✓ ' : ''}${s}</li>`).join('')}</ol>
</header>
<section class="hero" aria-label="Overall score">
  <div class="big ${scoreClass(ov.score)}"><b>${ov.score ?? '–'}</b><span>out of 10</span></div>
  <div>
    <p class="headline"><strong>${esc(ov.label)}</strong>${hasProgress ? ` <span class="muted">· was ${overallBefore.score}/10 before fixes</span>` : ''}</p>
    ${sum.headline ? `<p>${esc(sum.headline)}</p>` : ''}
    <div class="chips" style="margin-top:10px">${counts}</div>
    ${evidenceLine ? `<p class="muted" style="font-size:13px;margin-top:10px">Evidence: ${esc(evidenceLine)}</p>` : ''}
    ${ov.cappedBy ? `<p class="muted" style="font-size:13px">Capped by ${esc(ov.cappedBy)}: one serious problem outweighs good work elsewhere.</p>` : ''}
  </div>
</section>
<section aria-labelledby="areas-h"><h2 id="areas-h">Scores by area</h2><p class="muted">Select an area to show only its issues.</p>
<div class="areas">${areaCards}</div>
<div class="filterbar" id="fb" hidden><span id="fb-text"></span><button class="linkbtn" id="fb-clear">Show all issues</button></div>
${wcag ? `<h3>Accessibility criteria (WCAG 2.2 AA, ${WCAG_AA_TOTAL} total)</h3>
<div class="wcag" role="img" aria-label="${wcag.failing.length} failing, ${wcag.passing.length} passing automated checks, ${wcag.manual} need a manual check"><i style="width:${wcag.failing.length / WCAG_AA_TOTAL * 100}%;background:var(--bad)"></i><i style="width:${wcag.passing.length / WCAG_AA_TOTAL * 100}%;background:var(--good)"></i><i style="flex:1;background:var(--line)"></i></div>
<p style="font-size:14px"><span class="bad">${wcag.failing.length} failing</span> · <span class="good">${wcag.passing.length} pass automated checks</span> · ${wcag.manual} need a manual check (keyboard and screen reader).</p>
<p class="muted" style="font-size:13px">This is not a compliance certificate. Passing automated checks doesn't prove conformance; a manual screen-reader test is still needed.</p>` : ''}
</section>
${groupSections.join('\n')}
${alsoCards.length ? `<section class="group" aria-labelledby="also-h"><h2 id="also-h">Also noticed <span class="count">${alsoNoticed.length}</span></h2><p class="muted">Outside the areas you chose, but serious enough to mention. Not scored.</p><div class="rows">${alsoCards.join('\n')}</div></section>` : ''}
${detailsHtml}
<footer><p><strong>How scores work.</strong> Each area starts at 10 and loses points for open issues: must-fix issues cost 1.5 (blockers cost 3 and cap the area at 3), should-fix 0.5, polish 0.15, with limits so many small issues can't outweigh a big one. The overall score is the average of the areas, held down by the weakest one. Scores compare this app with itself over time, not with other apps.${current.some(a => a.adjustment) ? ` Adjusted by judgment: ${current.filter(a => a.adjustment).map(a => `${esc(a.name)} ${a.adjustment > 0 ? '+' : ''}${a.adjustment} (${esc(a.adjustmentReason)})`).join('; ')}.` : ''}</p>
<p>Files: <a href="REPORT.md">REPORT.md</a> · <a href="scores.json">scores.json</a>${evidence ? ' · <a href="evidence.json">evidence.json</a>' : ''}${motion ? ' · <a href="motion/motion.json">motion.json</a>' : ''}</p></footer>
</div>
<script>
(() => {
  const cards = [...document.querySelectorAll('.area-card')];
  const items = [...document.querySelectorAll('.finding')];
  const bar = document.getElementById('fb'), text = document.getElementById('fb-text');
  const apply = area => {
    cards.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.filter === area)));
    let shown = 0;
    items.forEach(f => { const on = !area || f.dataset.area === area; f.hidden = !on; if (on) shown++; });
    document.querySelectorAll('section.group').forEach(s => { s.hidden = ![...s.querySelectorAll('.finding')].some(f => !f.hidden); });
    bar.hidden = !area;
    if (area) text.textContent = 'Showing ' + shown + ' issue' + (shown === 1 ? '' : 's') + ' in ' + cards.find(c => c.dataset.filter === area).querySelector('.a-name').textContent + '.';
  };
  cards.forEach(c => c.addEventListener('click', () => apply(c.getAttribute('aria-pressed') === 'true' ? null : c.dataset.filter)));
  document.getElementById('fb-clear').addEventListener('click', () => apply(null));
  let closed = [];
  addEventListener('beforeprint', () => { closed = [...document.querySelectorAll('details:not([open])')]; closed.forEach(d => { d.open = true; }); });
  addEventListener('afterprint', () => { closed.forEach(d => { d.open = false; }); });
  const openHash = () => { const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (el && el.tagName === 'DETAILS') el.open = true; if (el && el.closest('details.ref')) el.closest('details.ref').open = true; };
  addEventListener('hashchange', openHash); openHash();
})();
</script>
</body></html>`;
await fs.writeFile(path.join(dir, 'report.html'), html);
if (values['single-file']) {
  let single = html
    .replace(/<a href="([^"]+)" target="_blank" rel="noopener">(<img src="\1"[^>]*>)(<span>[^<]*<\/span>)?<\/a>/g, '<span class="frame">$2$3</span>')
    .replace(/<p>Files: [\s\S]*?<\/p><\/footer>/, '</footer>');
  const srcs = [...new Set([...single.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]))];
  for (const src of srcs) {
    try {
      const b64 = (await fs.readFile(path.join(dir, src))).toString('base64');
      single = single.split(`<img src="${src}"`).join(`<img src="data:image/png;base64,${b64}"`);
    } catch { /* leave as is */ }
  }
  single = single.replace('.film a{', '.film .frame,.film a{').replace('.film img{', '.film .frame img,.film img{');
  await fs.writeFile(path.join(dir, 'report-standalone.html'), single);
}

// ---------- Markdown ----------
const mdRow = cells => `| ${cells.map(c => String(c ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`;
const md = [
  `# Design audit: ${meta.product || 'App'}`,
  '',
  `${meta.date || new Date().toISOString().slice(0, 10)}${meta.url ? ` · ${meta.url}` : ''}${meta.persona ? ` · judged as ${meta.persona}` : ''}${focused ? ` · focused on ${inScope.map(a => AREAS[a]).join(', ')}` : ''}`,
  '',
  `**Overall: ${ov.score}/10 · ${ov.label}**${hasProgress ? ` (was ${overallBefore.score}/10)` : ''}${ov.cappedBy ? ` · capped by ${ov.cappedBy}` : ''}`,
  '',
  sum.headline || '',
  '',
  '## Scores by area',
  '',
  hasProgress ? mdRow(['Area', 'Score', 'Before', 'Reason']) : mdRow(['Area', 'Score', 'Reason']),
  mdRow(hasProgress ? ['---', '---', '---', '---'] : ['---', '---', '---']),
  ...current.map(a => hasProgress
    ? mdRow([a.name, `${a.score}/10 ${a.label}`, `${before.find(b => b.area === a.area).score}/10`, reasonFor(a.area)])
    : mdRow([a.name, `${a.score}/10 ${a.label}`, reasonFor(a.area)])),
  '',
  wcag ? `**Accessibility criteria (WCAG 2.2 AA):** ${wcag.failing.length} failing (${wcag.failing.join(', ') || 'none'}) · ${wcag.passing.length} pass automated checks · ${wcag.manual} need a manual check. Not a compliance certificate.\n` : '',
  ...grouped.filter(g => g.items.length).flatMap(g => [
    `## ${g.name} (${g.items.length})`,
    '',
    mdRow(['ID', 'Issue', 'Area', 'Where', 'Size', 'Status']),
    mdRow(['---', '---', '---', '---', '---', '---']),
    ...g.items.map(f => mdRow([f.id, f.title, AREAS[f.area], f.where || '', ({ S: 'small', M: 'medium', L: 'large' })[f.effort] || '', statusLabel[f.status || 'open'] || 'Open'])),
    '',
  ]),
  alsoNoticed.length ? `## Also noticed (outside the chosen areas)\n\n${alsoNoticed.map(f => `- **${f.id}** ${f.title} (${AREAS[f.area]}, ${f.severity})`).join('\n')}\n` : '',
  '## Finding details',
  '',
  ...[...inScopeFindings, ...alsoNoticed].sort(openFirst).flatMap(f => [
    `### ${f.id} · ${f.title}`,
    '',
    `- **Severity:** ${f.severity} · **How we know:** ${LEVELS[f.evidenceLevel] || "not set"} · **Area:** ${AREAS[f.area]} · **Size:** ${({ S: 'small', M: 'medium', L: 'large' })[f.effort] || 'not set'} · **Visual change:** ${f.visual ? 'yes' : 'no'} · **Status:** ${statusLabel[f.status || 'open'] || 'Open'}`,
    f.impact ? `- **Impact:** ${f.impact}` : '',
    f.where ? `- **Where:** ${f.where}${f.file ? ` (\`${f.file}\`)` : ''}` : '',
    (f.wcag || []).length ? `- **WCAG:** ${f.wcag.join(', ')}` : '',
    f.evidence ? `- **Evidence:** ${[].concat(f.evidence.screenshot || [], f.evidence.frames?.length ? [`${f.evidence.frames.length} frames`] : [], f.evidence.axe ? [`axe ${f.evidence.axe}`] : [], f.evidence.notes || []).join(' · ')}` : '',
    `- **Fix:** ${f.fix || 'Not specified.'}`,
    '',
  ].filter(Boolean)),
  accepted.length ? `## Accepted, not counted (design-audit/ignore.md)\n\n${accepted.map(f => `- **${f.id}** ${f.title} · ${f.acceptedReason}`).join('\n')}\n` : '',
  tasks.length ? `## Tasks tried\n\n${mdRow(['Task', 'Result', 'Notes'])}\n${mdRow(['---', '---', '---'])}\n${tasks.map(t => mdRow([t.name, t.result, t.notes || ''])).join('\n')}\n` : '',
  (sum.whatWorks || []).length ? `## What works well\n\n${sum.whatWorks.map(w => `- ${w}`).join('\n')}\n` : '',
  sum.critique ? `## Honest product view\n\n${Object.entries(sum.critique).map(([k, v]) => `- **${k}:** ${v}`).join('\n')}\n` : '',
  data.ia ? `## Navigation structure\n\n${data.ia.current ? `Now:\n\n\`\`\`text\n${data.ia.current}\n\`\`\`\n` : ''}${data.ia.proposed ? `\nProposed:\n\n\`\`\`text\n${data.ia.proposed}\n\`\`\`\n` : ''}${data.ia.rationale ? `\n${data.ia.rationale}\n` : ''}` : '',
  data.competitors?.items?.length ? `## Competitors\n\n${mdRow(['Competitor', 'Does well', 'Users complain about', 'Opportunity'])}\n${mdRow(['---', '---', '---', '---'])}\n${data.competitors.items.map(c => mdRow([c.name, c.strengths, c.complaints, c.opportunity])).join('\n')}\n\nSources: ${(data.competitors.sources || []).join(', ') || 'none listed'}\n` : '',
  inv && (inScope.includes('consistency') || inScope.includes('visual')) ? `## Style inventory\n\n${Object.entries(inv.distinct).map(([k, v]) => `${k}: ${v}`).join(' · ')}\n` : '',
  '---',
  'Scores: each area starts at 10 and loses P0 3 · P1 1.5 · P2 0.5 (max 3) · P3 0.15 (max 1); any P0 caps the area at 3. Overall = average of areas, capped at lowest + 3 and at 3 if a blocker is open. See scores.json.',
].join('\n').replace(/\n{3,}/g, '\n\n');
await fs.writeFile(path.join(dir, 'REPORT.md'), md);

// ---------- chat summary ----------
const must = grouped[0].items.filter(f => (f.status || 'open') === 'open');
const should = grouped[1].items.filter(f => (f.status || 'open') === 'open');
const polish = grouped[2].items.filter(f => (f.status || 'open') === 'open');
const lines = [
  hasProgress
    ? `Fixes applied · score ${overallBefore.score}/10 → ${overallAfter.score}/10 (${overallAfter.label})`
    : `Audit done · ${inScopeFindings.filter(f => f.severity !== 'idea').length} issues · score ${ov.score}/10 (${ov.label})`,
  '',
  must.length ? `Must fix (${must.length}): blocks people or causes mistakes` : 'Nothing blocking people right now.',
  ...must.slice(0, 5).map(f => `  · ${f.title}`),
  ...(must.length > 5 ? [`  · …and ${must.length - 5} more`] : []),
  `Should fix (${should.length}) · Polish (${polish.length}) · Ideas for later (${grouped[3].items.length})${alsoNoticed.length ? ` · Also noticed (${alsoNoticed.length})` : ''}`,
  ...(accepted.length ? [`Accepted and not counted (ignore.md): ${accepted.length}`] : []),
  ...(evidenceLine ? [`Evidence: ${evidenceLine}`] : []),
  `Full report with screenshots: ${path.relative(process.cwd(), path.join(dir, 'report.html')) || 'report.html'}`,
  '',
  `Fix sizes: must-fix ${must.length ? sizes(must) : 'none'} · must + should ${must.length + should.length ? sizes([...must, ...should]) : 'none'}`,
];
console.log(lines.join('\n'));
