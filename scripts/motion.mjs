#!/usr/bin/env node
// Motion & interaction evidence for the uxCalibre skill.
//
// Opens and closes every menu, dropdown, dialog, drawer, tab, accordion and toggle it can find,
// watches each one frame by frame, and reports:
//   - things that appear or disappear instantly (missing entry / exit animation)
//   - things that appear and then jump into place ("jump-outs")
//   - content that jumps when something opens (layout shift during interaction)
//   - layout shift while the page loads (late images, banners, fonts)
//   - animations on layout properties (width/height/top/left: can stutter), slow or mismatched timings
//   - overlays that Escape doesn't close, and focus not returning to the trigger
//   - no prefers-reduced-motion support in CSS
// It also saves slow-motion filmstrip frames of flagged interactions so they can be looked at.
//
// Requires Node 18.3+ and: npm i -D playwright @axe-core/playwright && npx playwright install chromium
// Usage:
//   node motion.mjs <url> [--routes /a,/b] [--out ./design-audit] [--viewports desktop,mobile]
//        [--max-triggers 8] [--storage-state file] [--no-frames] [--settle-ms 2500]
// Safety: never clicks links that navigate, submit buttons, or anything labelled delete/remove/pay/send/log out etc.

import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = `Usage: node motion.mjs <url> [options]

Options:
  --routes <list>         Extra routes to test, comma-separated (e.g. /dashboard,/settings)
  --out <dir>             Output directory (default: ./design-audit; results go in <dir>/motion)
  --viewports <list>      desktop, mobile, tablet (default: desktop,mobile)
  --max-triggers <n>      Max interactive triggers per page per viewport (default: 8)
  --storage-state <file>  Playwright auth storageState JSON
  --no-frames             Skip slow-motion filmstrip screenshots (faster)
  --settle-ms <ms>        Max wait for network to quiet after load (default: 2500)
  -h, --help              Show this help`;

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      routes: { type: 'string', default: '' },
      out: { type: 'string', default: './design-audit' },
      viewports: { type: 'string', default: 'desktop,mobile' },
      'max-triggers': { type: 'string', default: '8' },
      'storage-state': { type: 'string' },
      'no-frames': { type: 'boolean', default: false },
      'settle-ms': { type: 'string', default: '2500' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
} catch (err) {
  console.error(`Error: ${err.message}\n\n${USAGE}`);
  process.exit(1);
}
if (parsed.values.help) { console.log(USAGE); process.exit(0); }

let base;
try { base = new URL(parsed.positionals[0]); } catch {
  console.error(`Error: missing or invalid <url>. Include http:// or https://.\n\n${USAGE}`);
  process.exit(1);
}

const outDir = path.resolve(parsed.values.out, 'motion');
const framesDir = path.join(outDir, 'frames');
const maxTriggers = Math.max(1, Number(parsed.values['max-triggers']) || 8);
const settleMs = Number(parsed.values['settle-ms']) || 2500;
const noFrames = parsed.values['no-frames'];
const storageState = parsed.values['storage-state'] ? path.resolve(parsed.values['storage-state']) : undefined;
const routes = parsed.values.routes.split(',').map(s => s.trim()).filter(Boolean);
const targets = [...new Set([base.href, ...routes.map(r => new URL(r, base).href)])];

const VIEWPORT_DEFS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  mobile: { width: 375, height: 812, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const viewports = parsed.values.viewports.split(',').map(s => s.trim()).filter(v => VIEWPORT_DEFS[v]);
if (!viewports.length) { console.error('Error: --viewports must include desktop, tablet or mobile.'); process.exit(1); }

const PHASE_MS = 900;          // how long to watch after each click / key press
const FRAME_TIMES = [0, 80, 200, 400, 800, 1600, 3000]; // real ms at 10% speed ≈ 0–300 ms of animation
const LAYOUT_PROPS = /^(width|height|top|left|right|bottom|margin|padding|max-height|max-width|min-height|inset)/i;

function loadDependencies() {
  const cacheDir = path.join(os.homedir(), '.cache', 'uxcalibre');
  const candidates = [
    process.env.AUDIT_NODE_MODULES ? path.resolve(process.env.AUDIT_NODE_MODULES, 'noop.js') : null,
    path.join(process.cwd(), 'noop.js'),
    path.join(cacheDir, 'noop.js'),
    path.join(os.homedir(), '.cache', 'app-design-audit', 'noop.js'), // older installs
    '/tmp/design-audit-runner/noop.js',
    import.meta.url,
  ].filter(Boolean);
  for (const baseFile of candidates) {
    try {
      const { chromium } = createRequire(baseFile)('playwright');
      return chromium;
    } catch { /* try next */ }
  }
  console.error('Missing dependencies. Install once:\n  mkdir -p ~/.cache/uxcalibre && cd ~/.cache/uxcalibre\n  npm init -y && npm i -D playwright @axe-core/playwright\n  npx playwright install chromium');
  process.exit(1);
}
const chromium = loadDependencies();

// ---------- in-page helpers (must be self-contained: they are serialized into the page) ----------

function tagTriggers({ maxTriggers }) {
  const SELECTOR = '[aria-haspopup]:not([aria-haspopup="false"]), [aria-expanded], summary, [role="tab"], ' +
    'button[aria-controls], [data-bs-toggle], [data-toggle], button[data-state]';
  const OPENER = /\b(menu|more|options|filter|sort|settings|account|profile|notifications?|share|help|info|details|show|expand|open|new|add|create|edit|language|theme|select)\b/i;
  const DANGER = /(delete|remove|log ?out|sign ?out|pay|purchase|buy|checkout|submit|send|confirm|unsubscribe|deactivate|archive|reset|discard|clear all)/i;
  const visible = el => {
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > innerHeight * 3) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05;
  };
  const label = el => (el.getAttribute('aria-label') || el.innerText || el.title || el.getAttribute('aria-controls') || '')
    .replace(/\s+/g, ' ').trim().slice(0, 50);
  const describe = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${label(el) ? ` "${label(el)}"` : ''}`;

  document.querySelectorAll('[data-motion-idx]').forEach(el => el.removeAttribute('data-motion-idx'));
  const set = new Set(document.querySelectorAll(SELECTOR));
  for (const b of document.querySelectorAll('button, [role="button"]')) {
    const cls = typeof b.className === 'string' ? b.className : '';
    if (OPENER.test(label(b)) || /(menu|hamburger|burger|toggle|dropdown|popover|drawer)/i.test(cls)) set.add(b);
  }
  const list = [...set]
    .filter(visible)
    .filter(el => !DANGER.test(label(el)))
    .filter(el => !(el.tagName === 'A' && el.getAttribute('href') && !el.getAttribute('href').startsWith('#')))
    .filter(el => !(el.type === 'submit' && el.form) && !el.disabled && el.getAttribute('aria-disabled') !== 'true')
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  return list.slice(0, maxTriggers).map((el, i) => {
    el.setAttribute('data-motion-idx', String(i));
    return {
      idx: i,
      label: describe(el),
      kind: el.getAttribute('role') === 'tab' ? 'tab'
        : el.tagName === 'SUMMARY' ? 'disclosure'
        : el.hasAttribute('aria-haspopup') ? 'popup'
        : 'toggle',
    };
  });
}

function pageLevelChecks() {
  const describe = n => {
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!el) return '?';
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '';
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls}`;
  };
  return new Promise(resolve => {
    const shifts = [];
    let cls = 0;
    const po = new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        cls += e.value;
        shifts.push({ t: Math.round(e.startTime), value: +e.value.toFixed(4), sources: (e.sources || []).slice(0, 3).map(s => describe(s.node)) });
      }
    });
    try { po.observe({ type: 'layout-shift', buffered: true }); } catch { /* unsupported */ }
    setTimeout(() => {
      po.disconnect();
      let reducedMotionRule = false;
      const walk = rules => {
        for (const r of rules) {
          if (r.media && /prefers-reduced-motion/i.test(r.media.mediaText || '')) reducedMotionRule = true;
          if (r.cssRules) walk(r.cssRules);
        }
      };
      for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* cross-origin */ } }
      const controls = [...document.querySelectorAll('button, [role="button"], a[class*="btn"], a[class*="button"]')]
        .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const noTransition = controls.filter(el =>
        getComputedStyle(el).transitionDuration.split(',').every(d => parseFloat(d) === 0)).length;
      shifts.sort((a, b) => b.value - a.value);
      resolve({
        loadCLS: +cls.toFixed(4),
        loadShifts: shifts.slice(0, 5),
        reducedMotionRule,
        controls: controls.length,
        controlsWithoutTransition: noTransition,
        cssAnimationsPresent: document.getAnimations().length > 0 ||
          [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => /transition|animation/.test(r.cssText)); } catch { return false; } }),
      });
    }, 1500);
  });
}

function installMotionKit() {
  if (window.__motion) return;
  const SKIP = /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|LINK|META|BR|HEAD|TITLE|OPTION)$/;
  const describe = el => {
    if (!el || el.nodeType !== 1) return '?';
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    const role = el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : '';
    const text = (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls}${role}${text ? ` "${text}"` : ''}`;
  };
  const inViewport = r => r.right > 0 && r.bottom > 0 && r.left < document.documentElement.clientWidth && r.top < innerHeight;
  const isVis = el => {
    if (!el.isConnected) return false;
    if (el.checkVisibility && !el.checkVisibility({ checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && inViewport(r);
  };
  const effOpacity = el => {
    let o = 1;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
    return o;
  };
  const largestChild = el => {
    let best = null, area = 0;
    for (const c of el.children) {
      const r = c.getBoundingClientRect();
      if (r.width * r.height > area) { area = r.width * r.height; best = c; }
    }
    return best;
  };
  const isOverlay = el => {
    const cs = getComputedStyle(el);
    const role = el.getAttribute('role') || '';
    return cs.position === 'fixed' || cs.position === 'absolute' || el.tagName === 'DIALOG' ||
      /^(dialog|alertdialog|menu|listbox|tooltip)$/.test(role) || !!el.querySelector('[role=dialog],[role=menu],[role=listbox],dialog');
  };
  const animInfo = a => {
    const timing = a.effect?.getTiming?.() || {};
    let props = [];
    if (a.transitionProperty) props = [a.transitionProperty];
    else {
      try {
        props = [...new Set(a.effect.getKeyframes().flatMap(k =>
          Object.keys(k).filter(p => !['offset', 'easing', 'composite', 'computedOffset'].includes(p))))];
      } catch { /* ignore */ }
    }
    return {
      target: a.effect?.target || null,
      type: a.constructor.name,
      props,
      duration: Math.round(Number(timing.duration) || 0),
      delay: Math.round(Number(timing.delay) || 0),
      easing: timing.easing || '',
    };
  };

  const M = (window.__motion = { lastAppeared: [] });

  M.start = () => {
    // Candidates: hidden subtree roots, off-screen or transparent positioned elements, the last opened things,
    // plus anything added to the DOM while recording.
    const cands = new Set();
    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (++n > 8000 || cands.size > 150) break;
      if (SKIP.test(el.tagName) || el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      const p = el.parentElement;
      if (!p) continue;
      if (!isVis(el)) { if (isVis(p) || p === document.body) cands.add(el); continue; }
      const cs = getComputedStyle(el);
      if ((cs.position === 'fixed' || cs.position === 'absolute') && parseFloat(cs.opacity) < 0.05) cands.add(el);
    }
    for (const el of M.lastAppeared) if (el.isConnected) cands.add(el);
    M.tracked = [...cands].map(el => ({ el, kids: [], samples: [] }));
    M.anims = new Map();
    M.shifts = [];
    M.mo = new MutationObserver(muts => {
      for (const m of muts) for (const node of m.addedNodes) {
        if (node.nodeType === 1 && !SKIP.test(node.tagName) && M.tracked.length < 220) M.tracked.push({ el: node, kids: [], samples: [], added: true });
      }
    });
    M.mo.observe(document.body, { childList: true, subtree: true });
    M.po = new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        M.shifts.push({
          t: Math.round(e.startTime - M.t0),
          value: +e.value.toFixed(4),
          sources: (e.sources || []).slice(0, 3).map(s => describe(s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement))),
          nodes: (e.sources || []).map(s => s.node).filter(Boolean),
        });
      }
    });
    try { M.po.observe({ type: 'layout-shift' }); } catch { /* unsupported */ }
    M.t0 = performance.now();
    M.running = true;
    const sampleAll = t => {
      for (const tr of M.tracked) {
        if (!tr.el.isConnected) { if (tr.removedAt == null) tr.removedAt = t; continue; }
        const v = isVis(tr.el);
        const prev = tr.samples[tr.samples.length - 1];
        if (!v && (!prev || !prev.v)) { tr.samples.push({ t, v: false }); continue; }
        if (v && !tr.kids.length) {
          const c = largestChild(tr.el);
          if (c) { tr.kids.push(c); const g = largestChild(c); if (g) tr.kids.push(g); }
        }
        const r = tr.el.getBoundingClientRect();
        const cs = getComputedStyle(tr.el);
        const kids = tr.kids.map(k => {
          const kr = k.getBoundingClientRect();
          const kcs = getComputedStyle(k);
          return [kcs.opacity, kcs.transform, Math.round(kr.x), Math.round(kr.y), Math.round(kr.width), Math.round(kr.height)].join('|');
        });
        tr.samples.push({
          t, v, o: +effOpacity(tr.el).toFixed(3), tf: cs.transform, clip: cs.clipPath,
          x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), k: kids,
        });
      }
      for (const a of document.getAnimations()) if (!M.anims.has(a)) M.anims.set(a, animInfo(a));
    };
    // Sample once now, so things removed before the first animation frame are still seen.
    sampleAll(0);
    const tick = () => {
      if (!M.running) return;
      sampleAll(Math.round(performance.now() - M.t0));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  M.stop = () => {
    M.running = false;
    M.mo.disconnect();
    try { M.po.disconnect(); } catch { /* ignore */ }
    const anims = [...M.anims.values()];
    const touching = el => anims.filter(a => a.target && (a.target === el || el.contains(a.target) || a.target.contains(el)));
    const sig = s => [s.o, s.tf, s.clip, s.x, s.y, s.w, s.h, ...(s.k || [])].join('#');
    const states = samples => {
      const out = [];
      for (const s of samples) { const g = sig(s); if (!out.length || out[out.length - 1].g !== g) out.push({ g, t: s.t, o: s.o }); }
      return out;
    };
    const appeared = [], disappeared = [];
    for (const tr of M.tracked) {
      const S = tr.samples;
      if (!S.length) continue;
      const startVis = !tr.added && S[0].v;
      const endVis = tr.removedAt == null && S[S.length - 1].v;
      if (!startVis && endVis) appeared.push(tr);
      else if (startVis && !endVis) disappeared.push(tr);
    }
    const roots = list => list.filter(a => !list.some(b => b !== a && b.el.contains(a.el)));
    const analyze = (tr, kind) => {
      const vis = tr.samples.filter(s => s.v);
      const a = touching(tr.el);
      const st = states(vis);
      const firstVisible = vis[0];
      const lastVisible = vis[vis.length - 1];
      let motion;
      if (a.length || st.length >= 3) motion = 'animated';
      else if (st.length === 2) motion = kind === 'enter' && st[1].t - st[0].t <= 120 ? 'snapped' : 'stepped';
      else motion = 'instant';
      if (motion !== 'animated' && kind === 'enter' && firstVisible && firstVisible.o < 0.9) motion = 'animated';
      const durationMs = kind === 'enter'
        ? (st.length > 1 ? st[st.length - 1].t - st[0].t : 0)
        : (lastVisible && st.length > 1 ? (tr.removedAt ?? lastVisible.t) - st[0].t : 0);
      const r = lastVisible || firstVisible || {};
      return {
        element: describe(tr.el),
        overlay: isOverlay(tr.el),
        motion,
        states: st.length,
        durationMs: Math.max(durationMs, ...a.map(x => x.duration + x.delay), 0),
        animations: a.map(x => ({ type: x.type, props: x.props, duration: x.duration, delay: x.delay, easing: x.easing })),
        layoutPropAnimated: a.some(x => x.props.some(p => /^(width|height|top|left|right|bottom|margin|padding|max-height|max-width|min-height|inset)/i.test(p))),
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
      };
    };
    const enterRoots = roots(appeared);
    const exitRoots = roots(disappeared);
    const inside = (node, list) => list.some(tr => tr.el.contains(node));
    const foreignShifts = M.shifts.filter(s => !s.nodes.length || s.nodes.some(nd => !inside(nd, enterRoots) && !inside(nd, exitRoots)));
    M.lastAppeared = enterRoots.map(tr => tr.el);
    return {
      appeared: enterRoots.slice(0, 6).map(tr => analyze(tr, 'enter')),
      disappeared: exitRoots.slice(0, 6).map(tr => analyze(tr, 'exit')),
      contentShift: {
        total: +foreignShifts.reduce((n, s) => n + s.value, 0).toFixed(4),
        count: foreignShifts.length,
        maxSingle: foreignShifts.reduce((m, s) => Math.max(m, s.value), 0),
        sources: [...new Set(foreignShifts.flatMap(s => s.sources))].slice(0, 4),
      },
      animationsSeen: anims.length,
    };
  };
}

// ---------- node side ----------

const slug = s => s.replace(/^https?:\/\/[^/]+/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'home';

async function load(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  await page.waitForLoadState('networkidle', { timeout: settleMs }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(250);
}

async function prepare(page, url) {
  await load(page, url);
  await page.evaluate(tagTriggers, { maxTriggers });
  await page.evaluate(installMotionKit);
}

async function record(page, action) {
  await page.evaluate(() => window.__motion.start());
  let error = null;
  let blockedBy = null;
  try { await action(); } catch (e) {
    const msg = String(e);
    error = msg.split('\n')[0].slice(0, 160);
    const m = msg.match(/<([^>]{1,120})>[^\n]*intercepts pointer events/);
    if (m) blockedBy = `<${m[1]}>`;
  }
  await page.waitForTimeout(PHASE_MS);
  const result = await page.evaluate(() => window.__motion.stop());
  return { ...result, error, blockedBy };
}

function findingsFor(t, url, vpName) {
  const out = [];
  const add = (severity, kind, detail) => out.push({ severity, kind, page: url, viewport: vpName, trigger: t.label, detail });
  const open = t.open;
  if (!open) return out;
  if (open.blockedBy) {
    add('P1', 'tap-blocked', `Clicking/tapping this doesn't reach it: ${open.blockedBy} is on top of it, so users may not be able to use it. Check on a real device.`);
    return out;
  }
  if (open.error) return out; // click failed for another reason: reported in warnings, not as a design finding
  for (const a of open.appeared) {
    const what = a.overlay ? 'pop-up/overlay' : 'content';
    if (a.motion === 'instant') add(a.overlay ? 'P2' : 'P3', 'no-entry-animation', `${a.element} (${what}) appears instantly with no transition.`);
    if (a.motion === 'snapped') add('P2', 'jump-out', `${a.element} appears, then jumps to a new position/size a moment later.`);
    if (a.motion === 'animated' && a.durationMs > 500) add('P3', 'slow-animation', `${a.element} takes ${a.durationMs} ms to open (aim for ~150–300 ms).`);
    if (a.layoutPropAnimated) add('P3', 'layout-property-animation', `${a.element} animates ${[...new Set(a.animations.flatMap(x => x.props))].join(', ')}; use transform/opacity to avoid stutter.`);
  }
  if (open.contentShift.maxSingle >= 0.05 && open.contentShift.count <= 3) {
    const overlayOpened = open.appeared.some(a => a.overlay);
    add(overlayOpened ? 'P2' : 'P3', 'content-jump',
      `Opening this makes other content jump (largest shift ${open.contentShift.maxSingle.toFixed(3)}; moved: ${open.contentShift.sources.join(', ') || 'unknown'}).`);
  }
  if (!open.appeared.length && !open.disappeared.length && !open.animationsSeen && t.kind !== 'tab') {
    add('P3', 'no-visible-response', 'Clicking this produced no visible change within 0.9 s (check it works and gives feedback).');
  }
  const close = t.close;
  if (close) {
    const entryAnimated = open.appeared.some(a => a.motion === 'animated');
    for (const d of close.disappeared) {
      if (d.motion === 'instant') {
        add(entryAnimated ? 'P2' : 'P3', 'no-exit-animation',
          entryAnimated ? `${d.element} opens smoothly but closes abruptly.` : `${d.element} disappears instantly with no transition.`);
      }
      const entry = open.appeared.find(a => a.element === d.element);
      if (entry && d.motion === 'animated' && entry.durationMs && d.durationMs > entry.durationMs * 1.2 && d.durationMs > 200) {
        add('P3', 'exit-slower-than-entry', `${d.element} closes (${d.durationMs} ms) slower than it opens (${entry.durationMs} ms); exits should feel quicker.`);
      }
    }
  }
  if (t.overlayOpened && t.escapeCloses === false) add('P2', 'escape-does-not-close', 'Escape does not close this pop-up/overlay (keyboard users get stuck).');
  if (t.overlayOpened && t.escapeCloses && t.focusReturned === false && t.kind === 'popup') {
    add('P2', 'focus-not-returned', 'After closing with Escape, keyboard focus does not return to the button that opened it.');
  }
  return out;
}

async function captureFrames(page, ctx, url, t, vpName) {
  await prepare(page, url);
  const loc = page.locator(`[data-motion-idx="${t.idx}"]`).first();
  const box = await loc.boundingBox().catch(() => null);
  const rects = [...(t.open?.appeared || []).map(a => a.rect), box && { x: box.x, y: box.y, w: box.width, h: box.height }]
    .filter(r => r && Number.isFinite(r.x) && r.w > 0);
  const vp = page.viewportSize();
  let clip = { x: 0, y: 0, width: vp.width, height: vp.height };
  if (rects.length) {
    const x1 = Math.max(0, Math.min(...rects.map(r => r.x)) - 24);
    const y1 = Math.max(0, Math.min(...rects.map(r => r.y)) - 24);
    const x2 = Math.min(vp.width, Math.max(...rects.map(r => r.x + r.w)) + 24);
    const y2 = Math.min(vp.height, Math.max(...rects.map(r => r.y + r.h)) + 24);
    if (x2 - x1 > 40 && y2 - y1 > 40) clip = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  }
  const cdp = await ctx.newCDPSession(page);
  const files = [];
  try {
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
    const t0 = Date.now();
    await loc.click({ timeout: 3000 });
    for (const ms of FRAME_TIMES) {
      const wait = ms - (Date.now() - t0);
      if (wait > 0) await page.waitForTimeout(wait);
      const animMs = Math.round((Date.now() - t0) * 0.1);
      const file = path.join('frames', `${slug(url)}__${vpName}__t${t.idx}__${String(animMs).padStart(3, '0')}ms.png`);
      await page.screenshot({ path: path.join(outDir, file), clip });
      files.push(file);
    }
  } catch (e) {
    files.push(`error: ${String(e).split('\n')[0].slice(0, 120)}`);
  } finally {
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }).catch(() => {});
    await cdp.detach().catch(() => {});
  }
  return files;
}

await fs.mkdir(framesDir, { recursive: true });
const browser = await chromium.launch(process.env.AUDIT_BROWSER_PATH ? { executablePath: process.env.AUDIT_BROWSER_PATH } : {});
const results = [];
const findings = [];
const warnings = [];

try {
  for (const vpName of viewports) {
    const def = VIEWPORT_DEFS[vpName];
    const ctx = await browser.newContext({
      viewport: { width: def.width, height: def.height },
      ...(def.isMobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: def.deviceScaleFactor } : {}),
      reducedMotion: 'no-preference',
      ...(storageState ? { storageState } : {}),
    });
    const page = await ctx.newPage();

    for (const url of targets) {
      console.log(`→ [${vpName}] ${url}`);
      const pageResult = { url, viewport: vpName, triggers: [] };
      try {
        await load(page, url);
        if (new URL(page.url()).pathname !== new URL(url).pathname) pageResult.redirectedTo = page.url();
        pageResult.pageChecks = await page.evaluate(pageLevelChecks);
        const triggers = await page.evaluate(tagTriggers, { maxTriggers });
        pageResult.triggersFound = triggers.length;

        const pc = pageResult.pageChecks;
        if (pc.loadCLS >= 0.1) {
          findings.push({
            severity: pc.loadCLS >= 0.25 ? 'P1' : 'P2', kind: 'load-layout-shift', page: url, viewport: vpName, trigger: null,
            detail: `Content jumps while the page loads (CLS ${pc.loadCLS}; good is under 0.1). Moved: ${[...new Set(pc.loadShifts.flatMap(s => s.sources))].slice(0, 4).join(', ') || 'unknown'}.`,
          });
        }

        for (const trig of triggers) {
          const t = { ...trig };
          await prepare(page, url);
          const loc = page.locator(`[data-motion-idx="${t.idx}"]`).first();
          if (!(await loc.count())) { t.skipped = 'not found after reload'; pageResult.triggers.push(t); continue; }
          const before = page.url();
          t.open = await record(page, () => loc.click({ timeout: 3000 }));
          if (page.url() !== before) { t.navigated = page.url(); pageResult.triggers.push(t); continue; }
          t.overlayOpened = t.open.appeared.some(a => a.overlay);

          if (t.open.appeared.length) {
            if (t.overlayOpened) {
              t.close = await record(page, () => page.keyboard.press('Escape'));
              t.escapeCloses = t.close.disappeared.length > 0;
              t.focusReturned = await page.evaluate(i => document.activeElement?.closest?.('[data-motion-idx]')?.getAttribute('data-motion-idx') === String(i), t.idx);
              if (!t.escapeCloses) t.close = await record(page, () => loc.click({ timeout: 3000 }));
            } else if (t.kind !== 'tab') {
              t.close = await record(page, () => loc.click({ timeout: 3000 }));
            }
          }
          t.findings = findingsFor(t, url, vpName);
          findings.push(...t.findings);
          if (!noFrames && t.findings.some(f => f.kind !== 'no-visible-response')) {
            t.frames = await captureFrames(page, ctx, url, t, vpName);
          }
          pageResult.triggers.push(t);
        }
      } catch (e) {
        pageResult.error = String(e).split('\n')[0].slice(0, 200);
      }
      results.push(pageResult);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

// Page-level: reduced-motion support (once per page, desktop preferred)
for (const url of targets) {
  const r = results.find(p => p.url === url && p.pageChecks);
  if (r && r.pageChecks.cssAnimationsPresent && !r.pageChecks.reducedMotionRule) {
    findings.push({
      severity: 'P3', kind: 'no-reduced-motion', page: url, viewport: r.viewport, trigger: null,
      detail: 'Page has transitions/animations but no prefers-reduced-motion CSS rule (check whether a JS animation library handles it).',
    });
  }
}

const clickFailures = results.flatMap(r => r.triggers.filter(t => t.open?.error && !t.open?.blockedBy).map(t => `${t.label} (${r.viewport})`));
if (clickFailures.length) warnings.push(`${clickFailures.length} trigger(s) could not be clicked and were not judged: ${clickFailures.slice(0, 4).join(', ')}.`);
const failed = results.filter(r => r.error);
if (failed.length) warnings.push(`${failed.length} page/viewport run(s) failed (first: ${failed[0].error}). Check the app is running at ${base.origin}.`);
const redirected = results.filter(r => r.redirectedTo);
if (redirected.length) warnings.push(`${redirected.length} page/viewport run(s) were redirected (e.g. to ${redirected[0].redirectedTo}). If that is a login page, re-run with --storage-state.`);
if (!results.some(r => r.triggersFound)) warnings.push('No menus, dialogs, tabs or toggles were found to test. Add --routes for pages that have them.');

const sevRank = { P0: 0, P1: 1, P2: 2, P3: 3 };
findings.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);
const byKind = findings.reduce((m, f) => ((m[f.kind] = (m[f.kind] || 0) + 1), m), {});
const summary = {
  base: base.href,
  date: new Date().toISOString(),
  viewports,
  pages: targets.length,
  triggersTested: results.reduce((n, r) => n + r.triggers.filter(t => t.open).length, 0),
  findings: findings.length,
  byKind,
  warnings,
  notes: [
    'Frames are taken at 10% animation speed, so file names show animation time (e.g. __040ms = 40 ms into the animation). JS-driven (requestAnimationFrame) animations are not slowed down.',
    'Elements are judged by their own box plus their largest child and grandchild; a rare false "instant" can happen if only a deeper element animates. Check the frames before reporting.',
  ],
};

await fs.writeFile(path.join(outDir, 'motion.json'), JSON.stringify({ summary, findings, pages: results }, null, 2));
console.log('\nMotion summary:', JSON.stringify({ triggersTested: summary.triggersTested, findings: summary.findings, byKind }, null, 2));
if (warnings.length) console.log('\nWarnings:\n- ' + warnings.join('\n- '));
console.log(`\nEvidence: ${path.join(outDir, 'motion.json')}\nFrames: ${framesDir}`);
