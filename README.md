<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
  <img src=".github/assets/banner-light.svg" alt="uxCalibre: audit, score and fix the UI/UX of an existing web app. Example: score 3 before fixes, 9 after." width="100%">
</picture>

<br>

![Agent Skills](https://img.shields.io/badge/Agent_Skills-open_standard-6e5494?style=flat-square)
![WCAG 2.2 AA](https://img.shields.io/badge/checks-WCAG_2.2_AA-1a7f37?style=flat-square)
![Node 18.3+](https://img.shields.io/badge/node-18.3%2B-0969da?style=flat-square)
![Safe by default](https://img.shields.io/badge/code_changes-only_after_approval-59636e?style=flat-square)

[Install](#install) · [Quick start](#quick-start) · [How it works](#how-it-works) · [What it checks](#what-it-checks) · [The report](#the-report) · [Scoring](#scoring) · [FAQ](#faq)

</div>

Audit an existing web app or website, as a whole or for chosen areas (accessibility, motion and interactions, visual polish, consistency, usability and flows, navigation, mobile, speed, content), with real browser evidence, scores and a visual report, then fix approved issues in priority order. Use when asked to audit, review, critique, polish, score, run a WCAG or heuristic check, or "fix the UX/UI" of an existing product, page, flow, or front-end codebase. Not for greenfield app generation or backend-only reviews.

<br>

Most design reviews are opinions. **uxCalibre** opens your running app in a real browser and collects proof: screenshots at three sizes, WCAG checks, every menu and dialog recorded frame by frame, and an inventory of every color, font size and button style in use. It walks your users' main tasks, scores the app with a fixed formula, and fixes only what you approve.

<table>
<tr>
<td width="33%" valign="top">

**Evidence, not opinions**<br>
Every issue says how it's known: measured by a script, seen in the app, or not yet verified.

</td>
<td width="33%" valign="top">

**Scores you can compare**<br>
A fixed formula calculates the scores, so the before and after numbers mean something.

</td>
<td width="33%" valign="top">

**Nothing changes without you**<br>
Restore point before every fix, visual samples before design changes, `undo` at any time.

</td>
</tr>
</table>

## Install

Run this in a terminal, then pick your AI tool when asked:

```bash
npx skills add mkorjani/uxcalibre -g
```

That's it. Works with Claude Code, OpenAI Codex, Google Antigravity, Cursor, GitHub Copilot, Gemini CLI and other tools that support [Agent Skills](https://agentskills.io). You need [Node.js](https://nodejs.org) 18.3 or newer. On the first audit, the skill asks to set up its browser tools.

<details>
<summary>Prefer to copy the folder yourself?</summary>
<br>

Put this repository's folder in your tool's skills folder, so you end up with `…/skills/uxcalibre/SKILL.md`:

| Tool | Folder |
|---|---|
| Claude Code | `~/.claude/skills/` |
| Codex, Cursor, GitHub Copilot, Gemini CLI | `~/.agents/skills/` |
| Antigravity | `~/.gemini/config/skills/` |
| Claude app (web, desktop) | Plugins › Add › Upload plugin (as a ZIP). For apps at a public URL |

Restart your tool if the skill doesn't show up.

</details>

## Quick start

Open your app's folder in your AI tool and say:

```text
Audit this app with uxcalibre
```

It asks what it needs: the main things your users do, and how to start the app. Or say what worries you:

- *"Check the accessibility of the checkout"*
- *"Why does the dashboard feel janky?"*

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/steps-dark.svg">
  <img src=".github/assets/steps-light.svg" alt="Four steps: Understand, Check, Decide, Fix. Nothing changes until you approve." width="100%">
</picture>

Every message starts with where you are, has at most three bullets, and ends with one choice. Pick a scope at the start:

| Mode | When to use it | What happens |
|---|---|---|
| **Full check** | First audit, or before a release | Every page and area, your main tasks walked end to end |
| **Quick check** | One page or flow | Just those pages, all areas, a compact report |
| **Certain areas** | A specific worry | Chosen areas in depth, plus blockers spotted elsewhere ("Also noticed") |

## What it checks

| Area | Examples of what it finds |
|---|---|
| Usability and flows | Dead ends, lost data after login, unclear errors, forms that wipe input |
| Navigation and structure | Links that go nowhere, confusing labels, orphan pages |
| Accessibility | Keyboard traps, missing names, low contrast, focus not returned (WCAG 2.2 AA) |
| Motion and interactions | Pop-ins with no transition, things that jump into place, content shoved around |
| Visual polish | Weak hierarchy, cramped spacing, templated "AI-look" patterns |
| Consistency | 4 button styles where 1 would do, near-duplicate colors, off-grid spacing |
| Mobile and responsive | Sideways scrolling, buttons that can't be tapped, tiny targets |
| Speed and stability | Content that jumps while loading, slow or heavy files |
| Content and wording | Placeholder titles, vague buttons, jargon |
| Languages and RTL | Mirroring, mixed-direction text, untranslated strings |

## The report

Each audit produces `design-audit/report.html`: the overall score, a score per area with its reason, and every issue with a screenshot. Must-fix issues are shown in full; everything else is one line you can open. Background material stays collapsed until you need it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/report-dark.png">
  <img src=".github/assets/report-light.png" alt="Sample report for a fictional invoicing app: overall score 3 out of 10, with scores by area." width="100%">
</picture>

<sub>Sample report for a fictional invoicing app. Add <code>--single-file</code> to get one shareable HTML file with every image embedded.</sub>

## Scoring

Each area starts at 10 and loses points for open issues. The same findings always give the same score.

| Issue | Points | Notes |
|---|---|---|
| Blocker | −3 | Caps the area, and the overall score, at 3 |
| Must fix | −1.5 | |
| Should fix | −0.5 | At most −3 in total per area |
| Polish | −0.15 | At most −1 in total per area |

The overall score is the average of the areas, held down by the weakest one. Labels: **10** Excellent · **8–9** Good · **6–7** Fair · **4–5** Needs work · **0–3** Poor. Issues you accept on purpose (`ignore this`) stop counting. For accessibility, the report also counts WCAG criteria: failing, passing automated checks, and needing a manual check.

## Things you can say

| Say | What happens |
|---|---|
| `show me` | Points to the screenshot or report section |
| `explain simply` | Re-explains the last message without jargon |
| `undo` | Reverts the last fix batch |
| `ignore this` | Accepts an issue on purpose; it stops counting |
| `skip this` | Drops the current item or question |
| `pause` / `continue the audit` | Saves progress and resumes later, even in a new session |

## FAQ

<details>
<summary><b>Which AI tools does it work with?</b></summary>
<br>
Any tool that supports the Agent Skills format and can run shell commands: Claude Code, OpenAI Codex, Google Antigravity, Cursor, GitHub Copilot, Gemini CLI, OpenCode and others. The steps, scripts and report are the same everywhere. Tools that offer a multiple-choice question box (like Claude Code) show choices as buttons; others show a numbered list. The Claude app on the web can't reach an app running only on your computer, so use it for apps at a public URL.
</details>

<details>
<summary><b>Does it change my code?</b></summary>
<br>
Not until you choose what to fix in step 3. Before each batch it makes a restore point, and design changes are shown as samples first.
</details>

<details>
<summary><b>Does it work on apps behind a login?</b></summary>
<br>
Yes. Give it a test account. The saved login stays in a cache folder outside your project and is deleted at the end.
</details>

<details>
<summary><b>Can it certify WCAG compliance?</b></summary>
<br>
No. It gives a strong draft: failing criteria, criteria that pass automated checks, and what still needs a manual screen-reader test.
</details>

<details>
<summary><b>What does it need?</b></summary>
<br>
An AI coding tool that supports Agent Skills and can run commands, Node.js 18.3 or newer, Playwright and axe-core (installed once, outside your project), and your app running locally or at a URL. If the browser download is blocked, set <code>AUDIT_BROWSER_PATH</code> to an installed Chrome.
</details>

<details>
<summary><b>What are its limits?</b></summary>
<br>
Web apps only, not native mobile apps. Automated checks find only part of the real problems, and scores compare an app with itself over time, not with other apps. Testing with real users is still the best check.
</details>

<details>
<summary><b>What's in this repository?</b></summary>
<br>

| Path | What it is |
|---|---|
| `SKILL.md` | The instructions Claude follows |
| `references/` | Checklists, playbooks and the findings format |
| `scripts/audit.mjs` | Screenshots, accessibility, layout, performance and style inventory |
| `scripts/motion.mjs` | Opens and closes menus, dialogs, tabs and toggles frame by frame |
| `scripts/report.mjs` | Scores and builds `report.html`, `REPORT.md` and `scores.json` |

</details>
