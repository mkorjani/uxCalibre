#!/usr/bin/env node
// Evidence collector for the uxCalibre skill.
// Requires Node 18.3+ and:
//   npm i -D playwright @axe-core/playwright && npx playwright install chromium
// Usage:
//   node audit.mjs <baseUrl> [--max-pages 25] [--no-crawl] [--out ./design-audit]
//        [--routes /a,/b] [--exclude /admin,/debug] [--color-scheme light|dark|both]
//        [--storage-state ~/.cache/uxcalibre/auth.json] [--settle-ms 3000]

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = `Usage: node audit.mjs <baseUrl> [options]

Options:
  --max-pages <n>        Maximum unique pages to audit (default: 25)
  --no-crawl             Audit only <baseUrl> and --routes without following discovered links
  --out <dir>            Output directory (default: ./design-audit)
  --routes <list>        Comma-separated extra routes (e.g. /settings,/checkout)
  --exclude <list>       Comma-separated path substrings to skip (logout links skipped automatically)
  --color-scheme <mode>  Theme to test: light, dark, or both (default: light)
  --storage-state <file> Playwright auth storageState JSON file
  --settle-ms <ms>       Max wait for background network activity to quiet (default: 3000)
  -h, --help             Show this help message`;

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      'max-pages': { type: 'string', default: '25' },
      'no-crawl': { type: 'boolean', default: false },
      out: { type: 'string', default: './design-audit' },
      routes: { type: 'string', default: '' },
      exclude: { type: 'string', default: '' },
      'color-scheme': { type: 'string', default: 'light' },
      'storage-state': { type: 'string' },
      'settle-ms': { type: 'string', default: '3000' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
} catch (err) {
  console.error(`Error: ${err.message}\n\n${USAGE}`);
  process.exit(1);
}

if (parsed.values.help) {
  console.log(USAGE);
  process.exit(0);
}

const rawBase = parsed.positionals[0];
if (!rawBase) {
  console.error(`Error: Missing <baseUrl>.\n\n${USAGE}`);
  process.exit(1);
}

let base;
try {
  base = new URL(rawBase);
} catch {
  console.error(`Error: Invalid URL "${rawBase}". Include http:// or https://.`);
  process.exit(1);
}

const maxPages = Number(parsed.values['max-pages']);
const settleMs = Number(parsed.values['settle-ms']);
if (!Number.isFinite(maxPages) || maxPages < 1) {
  console.error('Error: --max-pages must be a positive number.');
  process.exit(1);
}
const outDir = path.resolve(parsed.values.out);
const storageState = parsed.values['storage-state']
  ? path.resolve(parsed.values['storage-state'])
  : undefined;
const seedRoutes = parsed.values.routes.split(',').map(s => s.trim()).filter(Boolean);
const excludePatterns = parsed.values.exclude.split(',').map(s => s.trim()).filter(Boolean);
const noCrawl = parsed.values['no-crawl'];
const colorSchemeOpt = parsed.values['color-scheme'].toLowerCase();
if (!['light', 'dark', 'both'].includes(colorSchemeOpt)) {
  console.error('Error: --color-scheme must be light, dark, or both.');
  process.exit(1);
}

// Resolve playwright and @axe-core/playwright from AUDIT_NODE_MODULES, CWD,
// the persistent cache folder (~/.cache/uxcalibre), /tmp fallback, or this script's folder.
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
      const req = createRequire(baseFile);
      const { chromium } = req('playwright');
      const axeMod = req('@axe-core/playwright');
      const AxeBuilder = axeMod.AxeBuilder ?? axeMod.default ?? axeMod;
      return { chromium, AxeBuilder };
    } catch {
      // Try next candidate location.
    }
  }
  console.error(
    'Missing dependencies. Install them once in the persistent cache folder:\n' +
    '  mkdir -p ~/.cache/uxcalibre && cd ~/.cache/uxcalibre\n' +
    '  npm init -y && npm i -D playwright @axe-core/playwright\n' +
    '  npx playwright install chromium'
  );
  process.exit(1);
}

const { chromium, AxeBuilder } = loadDependencies();

const baseScheme = colorSchemeOpt === 'dark' ? 'dark' : 'light';
const VIEWPORTS = [
  { name: 'mobile', width: 375, height: 812, colorScheme: baseScheme, isMobile: true, deviceScaleFactor: 2, runAxe: true },
  { name: 'tablet', width: 768, height: 1024, colorScheme: baseScheme, runAxe: false },
  { name: 'desktop', width: 1440, height: 900, colorScheme: baseScheme, runAxe: true },
  ...(colorSchemeOpt === 'both'
    ? [
        { name: 'mobile-dark', width: 375, height: 812, colorScheme: 'dark', isMobile: true, deviceScaleFactor: 2, runAxe: true },
        { name: 'desktop-dark', width: 1440, height: 900, colorScheme: 'dark', runAxe: true },
      ]
    : []),
];
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const SKIP_EXT = /\.(pdf|zip|png|jpe?g|gif|svg|webp|ico|mp4|webm|mp3|wav|docx?|xlsx?|csv|xml|json|txt|woff2?)$/i;
const LOGOUT_RE = /\/(log[-_]?out|sign[-_]?out|disconnect)(\/|$|\?)/i;

// axe tags like "wcag143" or "wcag1410" -> "1.4.3" / "1.4.10" (level tags like "wcag21aa" are skipped).
const wcagCriteria = tags => tags.filter(t => /^wcag\d{3,4}$/.test(t)).map(t => `${t[4]}.${t[5]}.${t.slice(6)}`);

const normalize = u => {
  const x = new URL(u);
  x.hash = '';
  return x.href;
};

const shouldSkipDiscoveredUrl = u => {
  if (u.origin !== base.origin) return true;
  if (SKIP_EXT.test(u.pathname)) return true;
  if (LOGOUT_RE.test(u.pathname) || LOGOUT_RE.test(u.search)) return true;
  return excludePatterns.some(pat => u.pathname.includes(pat) || u.href.includes(pat));
};

const usedSlugs = new Map();
function slugFor(u) {
  if (usedSlugs.has(u)) return usedSlugs.get(u);
  const p = new URL(u);
  const raw = p.pathname + p.search;
  const baseSlug = raw.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'home';
  const taken = new Set(usedSlugs.values());
  let finalSlug = baseSlug;
  if (taken.has(finalSlug) || raw.length > 70) {
    const shortHash = crypto.createHash('sha1').update(u).digest('hex').slice(0, 6);
    finalSlug = `${baseSlug}-${shortHash}`;
  }
  usedSlugs.set(u, finalSlug);
  return finalSlug;
}

// For dark-scheme viewports: check if prefers-color-scheme activated dark mode;
// if the page stayed light despite having .dark or [data-theme="dark"] CSS rules, toggle them.
function ensureDarkTheme() {
  const parseRgb = str => {
    const m = str && str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
    return alpha === 0 ? null : [Number(m[1]), Number(m[2]), Number(m[3])];
  };
  const isDarkBg = () => {
    const rgb =
      parseRgb(getComputedStyle(document.body).backgroundColor) ||
      parseRgb(getComputedStyle(document.documentElement).backgroundColor);
    if (!rgb) return getComputedStyle(document.documentElement).colorScheme === 'dark';
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 128;
  };

  if (isDarkBg()) {
    return { darkModeApplied: true, darkModeMethod: 'prefers-color-scheme' };
  }

  let hasDarkClass = false;
  let hasDataTheme = false;
  let hasDataMode = false;
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      const text = rule.selectorText || rule.cssText?.slice(0, 120) || '';
      if (/(^|[\s>+~])\.dark([\s.:#[,>+~]|$)/.test(text)) hasDarkClass = true;
      if (/\[data-theme=["']?dark["']?\]/i.test(text)) hasDataTheme = true;
      if (/\[data-(color-)?mode=["']?dark["']?\]/i.test(text)) hasDataMode = true;
      if (hasDarkClass && hasDataTheme) break;
    }
  }

  const root = document.documentElement;
  let toggled = false;
  if (hasDarkClass || root.classList.contains('light')) {
    root.classList.remove('light');
    root.classList.add('dark');
    document.body?.classList.remove('light');
    toggled = true;
  }
  if (hasDataTheme || root.getAttribute('data-theme') === 'light') {
    root.setAttribute('data-theme', 'dark');
    toggled = true;
  }
  if (hasDataMode || root.getAttribute('data-color-mode') === 'light' || root.getAttribute('data-mode') === 'light') {
    if (root.hasAttribute('data-color-mode')) root.setAttribute('data-color-mode', 'dark');
    else root.setAttribute('data-mode', 'dark');
    toggled = true;
  }
  if (toggled) root.style.colorScheme = 'dark';

  return {
    darkModeApplied: isDarkBg(),
    darkModeMethod: toggled ? 'forced-selector-fallback' : 'none-detected',
  };
}

// Runs inside the browser page: layout, structure, and usability heuristics.
function collectMetrics(opts = {}) {
  const describe = el => {
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' && el.className.trim()
      ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
      : '';
    const label = (el.getAttribute('aria-label') || el.innerText || el.value || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    return `${el.tagName.toLowerCase()}${id}${cls}${label ? ` "${label}"` : ''}`;
  };

  const visible = el => {
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0;
  };

  // WCAG 2.5.8 exempts inline links constrained by the line-height of surrounding text.
  const isInlineTextLink = el => {
    if (el.tagName !== 'A') return false;
    const cs = getComputedStyle(el);
    if (!cs.display.startsWith('inline')) return false;
    const parent = el.parentElement;
    if (!parent) return false;
    return [...parent.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
  };

  const interactive = [...document.querySelectorAll(
    'a[href], button, input:not([type=hidden]), select, textarea, summary, ' +
    '[role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch], ' +
    '[tabindex]:not([tabindex="-1"])'
  )].filter(visible);

  // Raw bounding boxes under 24x24 CSS px (check WCAG 2.5.8 spacing offset before logging failure).
  const smallTargets = interactive
    .filter(el => !isInlineTextLink(el))
    .filter(el => {
      const r = el.getBoundingClientRect();
      return r.width < 24 || r.height < 24;
    })
    .slice(0, 25)
    .map(el => {
      const r = el.getBoundingClientRect();
      return `${describe(el)} (${Math.round(r.width)}x${Math.round(r.height)})`;
    });

  const tinyText = [...document.querySelectorAll('body *')]
    .filter(el => el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
    .filter(visible)
    .filter(el => parseFloat(getComputedStyle(el).fontSize) < 12)
    .slice(0, 15)
    .map(describe);

  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .filter(visible)
    .map(h => `${h.tagName}: ${h.innerText.replace(/\s+/g, ' ').trim().slice(0, 70)}`);

  const links = [...document.querySelectorAll('a[href]')].map(a => a.href);

  // Use the layout width (clientWidth): in mobile emulation innerWidth grows to fit overflowing content and hides it.
  const docOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const mainEl = document.querySelector('main, [role=main]');
  const mainOverflow = mainEl ? Math.max(0, mainEl.scrollWidth - mainEl.clientWidth) : 0;

  // Performance & asset signals via standard W3C Performance APIs and DOM inspection.
  const domNodes = document.querySelectorAll('*').length;
  const navEntry = performance.getEntriesByType('navigation')[0];
  const resourceEntries = performance.getEntriesByType('resource');
  const shortRes = u => {
    try {
      const p = new URL(u);
      const tail = (p.pathname + p.search).slice(-60);
      return p.origin === location.origin ? tail : `${p.host}${tail}`;
    } catch {
      return String(u).slice(0, 60);
    }
  };
  const slowResources = resourceEntries
    .filter(r => r.duration >= 1000)
    .sort((a, b) => b.duration - a.duration)
    .slice(0, 10)
    .map(r => `${r.initiatorType || 'res'} ${Math.round(r.duration)}ms ${shortRes(r.name)}`);
  const heavyResources = resourceEntries
    .filter(r => (r.transferSize || 0) >= 300 * 1024)
    .sort((a, b) => b.transferSize - a.transferSize)
    .slice(0, 10)
    .map(r => `${r.initiatorType || 'res'} ${Math.round(r.transferSize / 1024)}KB ${shortRes(r.name)}`);

  const imageIssues = [...document.querySelectorAll('img')]
    .filter(visible)
    .flatMap(img => {
      const r = img.getBoundingClientRect();
      const cs = getComputedStyle(img);
      const issues = [];
      const hasExplicitSize =
        (img.hasAttribute('width') && img.hasAttribute('height')) || cs.aspectRatio !== 'auto';
      if (!hasExplicitSize) issues.push('no-dimensions(CLS)');
      if (img.naturalWidth > Math.max(600, r.width * 2.5)) {
        issues.push(`oversized(${img.naturalWidth}px->${Math.round(r.width)}px)`);
      }
      if (r.top > window.innerHeight * 1.5 && img.loading !== 'lazy') {
        issues.push('below-fold-not-lazy');
      }
      return issues.length ? [`${describe(img)} [${issues.join(', ')}]`] : [];
    })
    .slice(0, 15);

  const rawTitle = document.title.trim();
  const viewportMeta = document.querySelector('meta[name=viewport]')?.content ?? null;
  // Only maximum-scale of exactly 1 (or 1.0) blocks zoom; 1.5, 2, 10 do not.
  const viewportBlocksZoom = /(user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0+)?\s*(,|;|$))/i.test(viewportMeta || '');
  const iosAutoZoomInputs = [
    ...document.querySelectorAll(
      'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=submit]):not([type=button]), select, textarea'
    ),
  ]
    .filter(visible)
    .filter(el => parseFloat(getComputedStyle(el).fontSize) < 16)
    .slice(0, 15)
    .map(describe);

  // Style inventory (desktop only): every color, type, radius, shadow, spacing and button style in use.
  let styleInventory = null;
  if (opts.inventory) {
    const bump = (m, k) => { if (!k) return; m[k] = (m[k] || 0) + 1; };
    const inv = { color: {}, background: {}, border: {}, fontSize: {}, fontFamily: {}, fontWeight: {}, lineHeight: {}, radius: {}, shadow: {}, spacing: {}, buttons: {} };
    const isButtonish = el => el.matches('button, [role=button], input[type=submit], input[type=button], a[class*=btn], a[class*=button]');
    const transparent = c => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
    let scanned = 0;
    const tells = { gradientText: [], glassBlur: [], largeGradients: [], emojiAsIcons: [], nestedCards: [] };
    const tell = (k, el) => { tells[k].push(el); };
    const cards = [];
    for (const el of document.querySelectorAll('body *')) {
      if (++scanned > 5000) break;
      if (el.closest('svg') || !visible(el)) continue;
      const cs = getComputedStyle(el);
      const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (hasText) {
        bump(inv.color, cs.color);
        bump(inv.fontSize, cs.fontSize);
        bump(inv.fontFamily, cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
        bump(inv.fontWeight, cs.fontWeight);
        bump(inv.lineHeight, cs.lineHeight);
      }
      if (!transparent(cs.backgroundColor)) bump(inv.background, cs.backgroundColor);
      if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' && !transparent(cs.borderTopColor)) bump(inv.border, cs.borderTopColor);
      if (parseFloat(cs.borderTopLeftRadius) > 0) bump(inv.radius, cs.borderTopLeftRadius);
      if (cs.boxShadow && cs.boxShadow !== 'none') bump(inv.shadow, cs.boxShadow.slice(0, 90));
      for (const prop of ['paddingTop', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
        const v = parseFloat(cs[prop]);
        if (v > 0) bump(inv.spacing, `${Math.round(v)}px`);
      }
      // "AI-look" / templated signals (measured, judged later by a person).
      const bgImg = cs.backgroundImage || '';
      if (/gradient/.test(bgImg) && (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text')) tell('gradientText', el);
      if (/blur\(/.test(cs.backdropFilter || cs.webkitBackdropFilter || '')) tell('glassBlur', el);
      if (/gradient/.test(bgImg) && !/text/.test(cs.backgroundClip || '')) {
        const r = el.getBoundingClientRect();
        if (r.width * r.height > 40000) tell('largeGradients', el);
      }
      if (hasText && el.matches('button, a, h1, h2, h3, h4, li, [role=button], label') &&
          [...el.childNodes].some(n => n.nodeType === 3 && /\p{Extended_Pictographic}/u.test(n.textContent))) tell('emojiAsIcons', el);
      {
        const r = el.getBoundingClientRect();
        const hasEdge = (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') || (cs.boxShadow && cs.boxShadow !== 'none');
        if (hasEdge && parseFloat(cs.borderTopLeftRadius) >= 6 && !transparent(cs.backgroundColor) && r.width > 120 && r.height > 60) cards.push(el);
      }
      if (isButtonish(el)) {
        bump(inv.buttons, [
          cs.backgroundColor, cs.color, `radius ${cs.borderTopLeftRadius}`, cs.fontSize, `w${cs.fontWeight}`,
          `pad ${Math.round(parseFloat(cs.paddingTop))}/${Math.round(parseFloat(cs.paddingLeft))}`,
          parseFloat(cs.borderTopWidth) > 0 ? `border ${cs.borderTopColor}` : 'no border',
        ].join(' · '));
      }
    }
    // Design tokens declared as CSS custom properties on :root / html (including inside @layer and @media).
    const tokens = {};
    const walk = rules => {
      for (const r of rules) {
        if (r.selectorText && /(^|,)\s*(:root|html)\s*(,|$)/.test(r.selectorText) && r.style) {
          for (const prop of r.style) if (prop.startsWith('--') && Object.keys(tokens).length < 300) tokens[prop] = r.style.getPropertyValue(prop).trim();
        }
        if (r.cssRules) walk(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* cross-origin */ } }
    // Cards inside cards (2+ levels of bordered/shadowed boxes).
    const cardSet = new Set(cards);
    for (const c of cards) {
      let p = c.parentElement, depth = 0;
      while (p && depth < 6) { if (cardSet.has(p)) { tells.nestedCards.push(c); break; } p = p.parentElement; depth++; }
    }
    const aiTells = Object.fromEntries(Object.entries(tells).map(([k, list]) => [k, { count: list.length, examples: list.slice(0, 4).map(describe) }]));
    styleInventory = { ...inv, tokens, aiTells };
  }

  return {
    styleInventory,
    title: document.title,
    hasFavicon: !!document.querySelector('link[rel*="icon"]'),
    shareMeta: {
      placeholderOrEmptyTitle:
        !rawTitle || /^(vite\s*\+|react app|create next app|untitled|document$|localhost)/i.test(rawTitle),
      hasDescription: !!document.querySelector('meta[name="description"]')?.content?.trim(),
      hasOgTitle: !!document.querySelector('meta[property="og:title"]')?.content?.trim(),
      hasOgImage: !!document.querySelector('meta[property="og:image"]')?.content?.trim(),
    },
    lang: document.documentElement.getAttribute('lang'),
    dir: document.documentElement.getAttribute('dir') || getComputedStyle(document.documentElement).direction,
    viewportMeta,
    viewportBlocksZoom,
    iosAutoZoomInputs,
    horizontalOverflowPx: Math.max(docOverflow, mainOverflow),
    landmarks: {
      header: !!document.querySelector('header, [role=banner]'),
      nav: !!document.querySelector('nav, [role=navigation]'),
      main: !!mainEl,
      footer: !!document.querySelector('footer, [role=contentinfo]'),
    },
    h1Count: headings.filter(h => h.startsWith('H1')).length,
    headings,
    interactiveCount: interactive.length,
    smallTargets,
    tinyText,
    performance: {
      domNodes,
      domContentLoadedMs: navEntry ? Math.round(navEntry.domContentLoadedEventEnd) : null,
      loadEventMs: navEntry ? Math.round(navEntry.loadEventEnd) : null,
      slowResources,
      heavyResources,
      imageIssues,
    },
    links,
  };
}

await fs.mkdir(path.join(outDir, 'screens'), { recursive: true });

const browser = await chromium.launch(
  process.env.AUDIT_BROWSER_PATH ? { executablePath: process.env.AUDIT_BROWSER_PATH } : {}
);

const queue = [base.href, ...seedRoutes.map(r => new URL(r, base).href)];
const seen = new Set();
const pages = [];
const skippedRedirects = [];
const inventories = [];
let auditedCount = 0;

try {
  // Reuse one browser context per viewport across the crawl.
  const contexts = new Map();
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      colorScheme: vp.colorScheme,
      ...(vp.isMobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: vp.deviceScaleFactor } : {}),
      ...(storageState ? { storageState } : {}),
    });
    contexts.set(vp.name, ctx);
  }

  while (queue.length && auditedCount < maxPages && seen.size < maxPages * 4) {
    const url = normalize(queue.shift());
    if (seen.has(url)) continue;
    seen.add(url);
    console.log(`→ ${url}`);

    const result = { url, viewports: {}, consoleErrors: [], failedRequests: [], axe: [], wcagPassed: new Set(), wcagFailed: new Set() };
    const axeByRule = new Map();
    const discoveredLinks = [];
    let duplicateRedirect = false;
    let lastFinalNorm = null;

    for (const vp of VIEWPORTS) {
      const ctx = contexts.get(vp.name);
      const page = await ctx.newPage();

      page.on('console', m => {
        if (m.type() === 'error') result.consoleErrors.push(`[${vp.name}] ${m.text()}`);
      });
      page.on('pageerror', e => result.consoleErrors.push(`[${vp.name}] ${String(e)}`));
      page.on('response', r => {
        if (r.status() >= 400) result.failedRequests.push(`${r.status()} ${r.url()}`);
      });

      try {
        // Avoid raw networkidle in page.goto so apps with HMR, SSE, WebSockets, or polling don't hang.
        const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForLoadState('networkidle', { timeout: settleMs }).catch(() => {});
        await page.evaluate(() => document.fonts?.ready).catch(() => {});

        const status = resp?.status() ?? null;
        const finalUrl = page.url();
        const normFinal = normalize(finalUrl);
        lastFinalNorm = normFinal;

        if (normFinal !== url && seen.has(normFinal)) {
          skippedRedirects.push({ from: url, to: finalUrl });
          console.log(`  ↳ skipped (redirects to already-audited ${finalUrl})`);
          duplicateRedirect = true;
          break;
        }

        let darkThemeInfo = null;
        if (vp.colorScheme === 'dark') {
          darkThemeInfo = await page.evaluate(ensureDarkTheme).catch(() => null);
          if (darkThemeInfo?.darkModeMethod === 'forced-selector-fallback') {
            await page.waitForTimeout(100);
          }
        }

        const shot = path.join('screens', `${slugFor(url)}__${vp.name}.png`);
        await page.screenshot({ path: path.join(outDir, shot), fullPage: true });
        const { links, styleInventory, ...metrics } = await page.evaluate(collectMetrics, { inventory: vp.name === 'desktop' });
        if (styleInventory) inventories.push({ url, inv: styleInventory });
        result.viewports[vp.name] = {
          status,
          finalUrl,
          screenshot: shot,
          ...(darkThemeInfo ? { darkTheme: darkThemeInfo } : {}),
          ...metrics,
        };
        discoveredLinks.push(...links);

        if (vp.runAxe) {
          const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
          for (const pass of axe.passes) for (const c of wcagCriteria(pass.tags)) result.wcagPassed.add(c);
          for (const v of axe.violations) for (const c of wcagCriteria(v.tags)) result.wcagFailed.add(c);
          for (const v of axe.violations) {
            const examples = v.nodes.slice(0, 5).map(n => ({
              viewport: vp.name,
              target: n.target.join(' '),
              summary: n.failureSummary,
            }));
            const existing = axeByRule.get(v.id);
            if (!existing) {
              axeByRule.set(v.id, {
                id: v.id,
                impact: v.impact,
                help: v.help,
                helpUrl: v.helpUrl,
                wcag: v.tags.filter(t => /^wcag\d/.test(t)),
                viewports: [vp.name],
                nodes: v.nodes.length,
                examples,
              });
            } else {
              if (!existing.viewports.includes(vp.name)) existing.viewports.push(vp.name);
              existing.nodes = Math.max(existing.nodes, v.nodes.length);
              for (const ex of examples) {
                if (existing.examples.length < 8 && !existing.examples.some(e => e.target === ex.target)) {
                  existing.examples.push(ex);
                }
              }
            }
          }
        }
      } catch (e) {
        result.viewports[vp.name] = { error: String(e).slice(0, 300) };
      } finally {
        await page.close();
      }
    }

    if (duplicateRedirect) continue;

    if (lastFinalNorm) seen.add(lastFinalNorm);
    // Record when the audited page is really another page (e.g. /dashboard -> /login).
    if (lastFinalNorm && lastFinalNorm !== url) result.redirectedTo = lastFinalNorm;
    auditedCount += 1;

    if (!noCrawl) {
      for (const l of discoveredLinks) {
        try {
          const u = new URL(l);
          if (!shouldSkipDiscoveredUrl(u)) queue.push(normalize(u.href));
        } catch {
          // Ignore malformed hrefs.
        }
      }
    }

    result.axe = [...axeByRule.values()];
    result.wcagPassed = [...result.wcagPassed].sort();
    result.wcagFailed = [...result.wcagFailed].sort();
    result.consoleErrors = [...new Set(result.consoleErrors)];
    result.failedRequests = [...new Set(result.failedRequests)];
    pages.push(result);
  }

  for (const ctx of contexts.values()) {
    await ctx.close();
  }
} finally {
  await browser.close();
}

// ---- Style inventory across pages ----
function parseColor(c) {
  const m = c && c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
}
function aggregateInventory(list) {
  if (!list.length) return null;
  const merged = {};
  for (const { url, inv } of list) {
    for (const [cat, map] of Object.entries(inv)) {
      if (cat === 'tokens' || cat === 'aiTells') continue;
      merged[cat] ||= {};
      for (const [value, count] of Object.entries(map)) {
        merged[cat][value] ||= { value, count: 0, pages: new Set() };
        merged[cat][value].count += count;
        merged[cat][value].pages.add(new URL(url).pathname);
      }
    }
  }
  const top = (cat, n = 12) => Object.values(merged[cat] || {})
    .sort((a, b) => b.count - a.count).slice(0, n)
    .map(v => ({ value: v.value, count: v.count, pages: v.pages.size }));
  const distinct = cat => Object.keys(merged[cat] || {}).length;

  const allColors = {};
  for (const cat of ['color', 'background', 'border']) {
    for (const v of Object.values(merged[cat] || {})) allColors[v.value] = (allColors[v.value] || 0) + v.count;
  }
  const colorList = Object.entries(allColors).map(([value, count]) => ({ value, count, rgb: parseColor(value) })).filter(c => c.rgb);
  // Near-neutral colors (includes slightly tinted grays such as Tailwind's slate/gray).
  const grays = colorList.filter(c => {
    const max = Math.max(...c.rgb.slice(0, 3)), min = Math.min(...c.rgb.slice(0, 3));
    return max - min <= Math.max(10, max * 0.12);
  });
  const nearDuplicateColors = [];
  for (let i = 0; i < colorList.length; i++) {
    for (let j = i + 1; j < colorList.length; j++) {
      const [a, b] = [colorList[i], colorList[j]];
      const d = Math.hypot(a.rgb[0] - b.rgb[0], a.rgb[1] - b.rgb[1], a.rgb[2] - b.rgb[2]) + Math.abs(a.rgb[3] - b.rgb[3]) * 100;
      if (d > 0 && d < 12) nearDuplicateColors.push({ a: a.value, aCount: a.count, b: b.value, bCount: b.count });
    }
  }
  const sizes = Object.keys(merged.fontSize || {}).map(parseFloat).sort((x, y) => x - y);
  const nearDuplicateFontSizes = [];
  for (let i = 1; i < sizes.length; i++) if (sizes[i] - sizes[i - 1] > 0 && sizes[i] - sizes[i - 1] <= 1) nearDuplicateFontSizes.push([`${sizes[i - 1]}px`, `${sizes[i]}px`]);
  const offScaleSpacing = Object.values(merged.spacing || {})
    .filter(v => { const n = parseFloat(v.value); return n > 2 && n % 4 !== 0; })
    .sort((a, b) => b.count - a.count).slice(0, 12).map(v => ({ value: v.value, count: v.count }));
  const tokens = Object.assign({}, ...list.map(l => l.inv.tokens || {}));

  return {
    note: 'Desktop viewport, visible elements only. Counts are element occurrences across audited pages.',
    distinct: {
      colors: colorList.length, grays: grays.length, textColors: distinct('color'), backgrounds: distinct('background'),
      fontSizes: distinct('fontSize'), fontFamilies: distinct('fontFamily'), fontWeights: distinct('fontWeight'),
      radii: distinct('radius'), shadows: distinct('shadow'), spacingValues: distinct('spacing'), buttonStyles: distinct('buttons'),
    },
    top: {
      textColors: top('color'), backgrounds: top('background'), borders: top('border', 8), fontSizes: top('fontSize', 16),
      fontFamilies: top('fontFamily', 6), fontWeights: top('fontWeight', 6), radii: top('radius', 10), shadows: top('shadow', 6),
      spacing: top('spacing', 16), buttons: top('buttons', 10),
    },
    nearDuplicateColors: nearDuplicateColors.sort((x, y) => (y.aCount + y.bCount) - (x.aCount + x.bCount)).slice(0, 15),
    nearDuplicateFontSizes,
    offScaleSpacing,
    tokens: { count: Object.keys(tokens).length, sample: Object.fromEntries(Object.entries(tokens).slice(0, 40)) },
    aiTells: (() => {
      // Signals that often make an interface look templated or AI-generated. Context decides; never auto-fix.
      const out = {};
      for (const k of ['gradientText', 'glassBlur', 'largeGradients', 'emojiAsIcons', 'nestedCards']) {
        const pages = list.filter(l => l.inv.aiTells?.[k]?.count);
        out[k] = {
          count: pages.reduce((n, l) => n + l.inv.aiTells[k].count, 0),
          pages: pages.length,
          examples: [...new Set(pages.flatMap(l => l.inv.aiTells[k].examples))].slice(0, 4),
        };
      }
      // One generic font carrying (almost) all text, with no display/heading face.
      const fams = Object.values(merged.fontFamily || {}).sort((x, y) => y.count - x.count);
      const total = fams.reduce((n, f) => n + f.count, 0);
      const top = fams[0];
      out.oneGenericFont = {
        value: top && total && top.count / total >= 0.85 && /^(inter|roboto|arial|helvetica|system-ui|-apple-system|blinkmacsystemfont|segoe ui|open sans)$/i.test(top.value) ? top.value : null,
        share: top && total ? +(top.count / total).toFixed(2) : null,
      };
      return out;
    })(),
  };
}
const styleInventory = aggregateInventory(inventories);
const wcagFailed = new Set(pages.flatMap(p => p.wcagFailed));
const wcagPassedAutomated = [...new Set(pages.flatMap(p => p.wcagPassed))].filter(c => !wcagFailed.has(c)).sort();

// Warn when many pages collapse into the same redirect target (usually a login wall).
const redirectTargets = new Map();
const allRedirects = [
  ...pages.filter(p => p.redirectedTo).map(p => ({ from: p.url, to: p.redirectedTo })),
  ...skippedRedirects,
];
for (const r of allRedirects) {
  let key = r.to;
  try { key = new URL(r.to).pathname; } catch {}
  redirectTargets.set(key, (redirectTargets.get(key) || 0) + 1);
}
const warnings = [];
for (const [target, count] of redirectTargets) {
  const looksLikeAuth = /(log[-_]?in|sign[-_]?in|auth|sso|account)/i.test(target);
  if (count >= 2 || looksLikeAuth) {
    warnings.push(
      `${count} page(s) redirected to ${target} (only the first was audited, under its original URL).` +
      (looksLikeAuth ? ' This looks like a login wall: create a saved login (Playbook B) and re-run with --storage-state.' : '')
    );
  }
}

const failedToLoad = pages.filter(p => Object.values(p.viewports).every(v => v.error));
if (failedToLoad.length) {
  warnings.unshift(
    `${failedToLoad.length} of ${pages.length} page(s) failed to load in every viewport (first error: ${
      String(Object.values(failedToLoad[0].viewports)[0]?.error || '').split('\n')[0].slice(0, 120)
    }). Results for these pages are empty, not clean. Check that the app is running at ${base.origin}.`
  );
}

const summary = {
  base: base.href,
  colorScheme: colorSchemeOpt,
  date: new Date().toISOString(),
  pagesAudited: pages.length,
  pagesFailedToLoad: failedToLoad.length,
  skippedDuplicateRedirects: skippedRedirects.length,
  unvisitedLinks: [...new Set(queue.filter(u => !seen.has(u)))].length,
  warnings,
  wcag: {
    failingAutomated: [...wcagFailed].sort(),
    passingAutomated: wcagPassedAutomated,
    note: 'Automated checks only. "Passing" means axe found no failures for that criterion on the audited pages, not full conformance.',
  },
  styleInventory,
  notes: [
    'Resource sizes come from the Resource Timing API: cross-origin files (CDNs, third-party scripts) without a Timing-Allow-Origin header report 0 bytes, so heavyResources can miss them. Treat an empty result as unverified for those.',
  ],
  totals: {
    axeViolations: pages.reduce((n, p) => n + p.axe.length, 0),
    seriousOrCritical: pages.reduce(
      (n, p) => n + p.axe.filter(v => ['serious', 'critical'].includes(v.impact)).length,
      0
    ),
    mobileOnlyAxeViolations: pages.reduce(
      (n, p) => n + p.axe.filter(v => v.viewports.every(vp => vp.startsWith('mobile'))).length,
      0
    ),
    darkOnlyAxeViolations: pages.reduce(
      (n, p) => n + p.axe.filter(v => v.viewports.every(vp => vp.endsWith('-dark'))).length,
      0
    ),
    pagesWithPlaceholderTitle: pages.filter(
      p => p.viewports.desktop?.shareMeta?.placeholderOrEmptyTitle
    ).length,
    pagesWithErrors: pages.filter(p => p.consoleErrors.length > 0).length,
    pagesWithFailedRequests: pages.filter(p => p.failedRequests.length > 0).length,
    mobileOverflowPages: pages.filter(p => (p.viewports.mobile?.horizontalOverflowPx ?? 0) > 0).length,
    pagesBlockingZoom: pages.filter(p => p.viewports.mobile?.viewportBlocksZoom).length,
    iosAutoZoomInputsMobile: pages.reduce((n, p) => n + (p.viewports.mobile?.iosAutoZoomInputs?.length ?? 0), 0),
    smallTargetsMobile: pages.reduce((n, p) => n + (p.viewports.mobile?.smallTargets?.length ?? 0), 0),
    pagesWithoutSingleH1: pages.filter(p => p.viewports.desktop?.h1Count !== 1).length,
    heavyDomPages: pages.filter(p => (p.viewports.desktop?.performance?.domNodes ?? 0) > 1500).length,
    pagesWithSlowResources: pages.filter(
      p => (p.viewports.desktop?.performance?.slowResources?.length ?? 0) > 0
    ).length,
    pagesWithHeavyResources: pages.filter(
      p => (p.viewports.desktop?.performance?.heavyResources?.length ?? 0) > 0
    ).length,
    imageIssuesDesktop: pages.reduce(
      (n, p) => n + (p.viewports.desktop?.performance?.imageIssues?.length ?? 0),
      0
    ),
    httpErrors: pages
      .filter(p => (p.viewports.desktop?.status ?? 200) >= 400)
      .map(p => `${p.viewports.desktop.status} ${p.url}`),
  },
};

await fs.writeFile(
  path.join(outDir, 'evidence.json'),
  JSON.stringify({ summary, skippedRedirects, pages }, null, 2)
);
console.log('\nSummary:', JSON.stringify(summary.totals, null, 2));
if (warnings.length) console.log('\nWarnings:\n- ' + warnings.join('\n- '));
console.log(`\nEvidence: ${path.join(outDir, 'evidence.json')}\nScreenshots: ${path.join(outDir, 'screens')}`);
