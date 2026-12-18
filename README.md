# app-design-audit

A Claude Code skill that audits an existing web app or website, scores it, shows the results in a visual report, and fixes the issues you approve.

It checks the running app in a real browser instead of guessing from code: screenshots at phone, tablet and desktop sizes, WCAG 2.2 accessibility checks, frame-by-frame motion checks (pop-ins, jump-outs, content jumps), a style inventory (every color, font size, radius and button style in use), and walkthroughs of your users' main tasks.

## What it covers

Usability and flows · navigation and structure · accessibility · motion and interactions · visual polish (including "AI-look" patterns) · consistency · mobile and responsive · speed and stability · content and wording · languages and RTL.

Run a **full check**, a **quick check** of one page or flow, or **only certain areas**.

## How it works

1. **Understand:** reads your project, confirms the main tasks and who the app is for.
2. **Check:** runs the browser scripts and walks the tasks.
3. **Decide:** builds `design-audit/report.html` with scores, screenshots and filmstrips. You choose what to fix.
4. **Fix:** fixes in small batches with a restore point before each one, re-checks, and shows the score before and after.

Nothing in your code changes until you approve fixes. Say `undo`, `pause`, `ignore this`, `show me` or `explain simply` at any time.

Scores are calculated from the findings with a fixed formula (see `scripts/report.mjs`), so before and after scores are comparable. Each finding says how it's known: measured, seen in the app, or not verified.

## Install

Copy this folder to `~/.claude/skills/app-design-audit` (all projects) or to `.claude/skills/app-design-audit` inside one project. The result should be `.claude/skills/app-design-audit/SKILL.md`.

Requirements: Node.js 18.3 or newer. The browser tools install once into a cache folder outside your project:

```bash
mkdir -p ~/.cache/app-design-audit && cd ~/.cache/app-design-audit
npm init -y && npm i -D playwright @axe-core/playwright && npx playwright install chromium
```

Claude asks before installing them. If the browser download is blocked, set `AUDIT_BROWSER_PATH` to an installed Chrome.

## Use

In Claude Code, inside your app's folder:

```
Audit this app with the app-design-audit skill.
Who uses it: [e.g. small shop owners, mostly on phones]
Most important tasks: 1. [...] 2. [...] 3. [...]
How to run it: [e.g. npm run dev]
```

Or narrower: "Check the accessibility of the checkout" or "Why does the dashboard feel janky?"

## Files

| Path | What it is |
|---|---|
| `SKILL.md` | The instructions Claude follows |
| `references/` | Checklists, playbooks (guided mode, login, competitors, visual samples, design reference) and the findings format |
| `scripts/audit.mjs` | Screenshots, accessibility, layout, performance and style-inventory evidence |
| `scripts/motion.mjs` | Opens and closes menus, dialogs, tabs and toggles frame by frame |
| `scripts/report.mjs` | Scores and builds `report.html`, `REPORT.md` and `scores.json` (`--single-file` for a shareable copy) |

## Limits

Web apps only, not native mobile apps. Automated checks find only part of the real problems, and the scores are not a WCAG compliance certificate. A test with real users is still the best check.
