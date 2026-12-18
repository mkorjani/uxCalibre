---
name: app-design-audit
description: >-
  Audit an existing web app or website, as a whole or for chosen areas
  (accessibility, motion and interactions, visual polish, consistency,
  usability and flows, navigation, mobile, speed, content), with real browser
  evidence, scores and a visual report, then fix approved issues in priority
  order. Use when asked to audit, review, critique, polish, score, run a WCAG
  or heuristic check, or "fix the UX/UI" of an existing product, page, flow, or
  front-end codebase. Not for greenfield app generation or backend-only reviews.
---

# App Design Audit

Audit an existing product with real browser evidence, score it with a fixed formula, show the results in a visual report, get approval, and fix root causes safely. The person running this may not be a designer or developer: the process must feel simple, predictable and safe.

## How it feels to the user (follow in every message)

**Four steps, always shown the same way:** `Understand → Check → Decide → Fix`. Start every message with one status line:
> **Step 2 of 4 · Checking** your app (about 5 min)

**Every message has the same shape:** the status line → what happened (3 bullets at most) → one next step or one question. Details go in the report, not the chat.

**Questions are choices, never open questions.** Use your agent's multiple-choice question tool when it has one (for example `AskUserQuestion` in Claude Code); otherwise use a short numbered list. Mark one option `(Recommended)` and show size, time and risk where relevant. At most two questions before the user sees results. Picking "Recommended" every time must lead to a good outcome.

**User impact first, jargon last.** Write "People on phones can't tap the sign-up button", not "z-index conflict, P1". Put technical terms (P0–P3, IDs, WCAG numbers) in the report and in brackets only.

**Safety, said once at the start and confirmed at each fix:** "Your code stays untouched until you approve fixes." Make a restore point before every fix batch. "undo" always works.

**Phrases that always work** (mention them once, at the end of the kickoff):
- `show me`: open or point to the screenshot or report section
- `explain simply`: re-explain the last message without jargon
- `undo`: revert the last fix batch to its restore point
- `skip this`: drop the current item or question
- `ignore this` (or "that's fine"): accept a finding on purpose. Add it to `design-audit/ignore.md` with the reason, and it stops counting
- `pause` / `continue the audit`: save and resume, even in a new session

**Errors tell the user exactly what to do,** for example: "Your app isn't running. Start it with `npm run dev`, then say 'try again'." Never paste raw logs.

**Be honest about time.** Give time only for the scan, as a range worked out from the counts (about 1 min per 5 pages for screenshots, 1 min per 8 interactions for motion, 1–2 min per task walked), rounded up. For fixes, give size and risk ("4 small fixes · low risk"), never minutes.

**Batch commands** to keep the agent's permission prompts to a minimum, and say before a step that will ask for permission.

## Core rules & safety

- **Hard gate:** no code or `package.json` changes before the user approves fixes in Step 3.
- **High signal:** never invent findings; merge duplicates by root cause; report what works well too.
- **Restore points & secrets:** ensure a git restore point before Step 4. Keep `auth.json` in `~/.cache/app-design-audit/`, git-ignore `design-audit/` and `*.auth.json` before `git add`, and delete `auth.json` at the end.
- **Visual changes are shown before they're applied** (Playbook D samples or before/after screenshots).

## Reference routing (load only what applies)

This skill follows the open Agent Skills format and works in any agent that can run shell commands (Claude Code, Codex, Antigravity, Cursor, GitHub Copilot, Gemini CLI and others). `<skill-dir>` below means the folder that contains this `SKILL.md`.

| File | When |
|---|---|
| [references/checklists-core.md](./references/checklists-core.md) | Step 2: sections for the areas in scope |
| [references/checklists-a11y-i18n.md](./references/checklists-a11y-i18n.md) | Step 2: when `a11y` or `i18n` is in scope |
| [references/playbooks.md](./references/playbooks.md) | **A** Guided mode · **B** Login (`auth.json`) · **C** Competitors · **D** Visual samples & palette · **E** Design reference (consistency) |
| [references/report-template.md](./references/report-template.md) | Step 3: the `findings.json` format the report is built from |
| [scripts/audit.mjs](./scripts/audit.mjs) | Step 2: screenshots, axe, overflow, targets, performance, style inventory |
| [scripts/motion.mjs](./scripts/motion.mjs) | Step 2: motion, jump-outs, overlays, Escape and focus |
| [scripts/report.mjs](./scripts/report.mjs) | Step 3 and 4: scores, `report.html`, `REPORT.md`, chat summary |

## Focus areas

A full audit covers every area below (`i18n` only when the product has several languages or RTL). A focused audit checks the chosen areas deeply and runs a **light baseline** for the rest: only blockers or must-fix issues from other areas are reported, as "Also noticed" (at most 3–5, not scored).

| id | Name shown to users | Checklist sections | Evidence |
|---|---|---|---|
| `ux` | Usability and flows | core 1, 2, 4, 6, 11 | task walkthroughs |
| `ia` | Navigation and structure | core 3 | route map, nav tree |
| `a11y` | Accessibility | a11y-i18n 1 | axe, keyboard pass, WCAG criteria count |
| `motion` | Motion and interactions | core 5 | `motion.mjs` + filmstrips |
| `visual` | Visual polish | core 7 (hierarchy, type, color, AI-look) | screenshots, `aiTells` in the style inventory |
| `consistency` | Consistency | core 7 (tokens, components, icons, brand) | style inventory + Playbook E |
| `responsive` | Mobile and responsive | core 9 | 3-width screenshots, overflow, targets |
| `performance` | Speed and stability | core 10 | layout shift, slow and heavy files |
| `content` | Content and wording | core 8 | page text, titles |
| `i18n` | Languages and RTL | a11y-i18n 2 | screenshots per language |

If the user names areas ("check the accessibility", "why does it feel janky?"), map them to ids and start without the menu. "Janky" means `motion` and `performance`, "looks messy" means `visual` and `consistency`. If unsure, offer "Describe the problem" and choose the areas yourself.

---

## Step 1 · Understand

1. **Inspect the repo silently:** stack, package manager, dev command and port (or URL), styling and tokens, themes, languages/RTL, routes, likely top 3–5 tasks, and the likely **persona** (who uses it, on what device, in what situation, from the landing page, copy and README). If `design-audit/progress.json` exists, offer to continue from it. If `design-audit/ignore.md` exists, read it: issues listed there were accepted on purpose and must not be reported again.
2. **Guided trigger (check first):** if the user asks to be guided, says they aren't a designer, or seems unfamiliar with the terms, load **Playbook A** and keep everything below extra plain.
3. **Kickoff (one message, one question).** Show what you understood, then ask. **First run** (no `design-audit/progress.json` or earlier report):

   > **Step 1 of 4 · Understand** · Design audit · `<stack>` · `<N>` pages
   >
   > How it works: I check your app, you choose what to fix, I fix it and check again. Nothing changes until you choose.
   >
   > Plan: **full check** of the whole app (about `<range>`), focused on:
   > 1. `<task>` 2. `<task>` 3. `<task>`
   >
   > Judged as: `<persona, one line, e.g. "a busy shop owner checking invoices on a phone between jobs">`

   **Ready to start?** → `Start the full check (Recommended)` · `Quick check: one page or flow (about <range>)` · `Only check certain areas (like accessibility or motion)` · `Change the tasks`

   **Later runs** (earlier `progress.json` or report found): skip the "How it works" line and reuse the last plan: "Full check, same 3 tasks as last time (`<date>`)" → `Start (Recommended)` · `Quick check` · `Certain areas` · `Change the tasks`.

   - If the user's first message already says what to check ("audit the checkout", "check accessibility"), recommend that scope instead and keep the same 4 options.
   - `Only check certain areas` → one multi-select question with the 4 most likely areas for this app, plus "Describe the problem" (the user can type others).
   - `Quick check` → ask which page or flow if it isn't obvious. Then: no crawling (`--no-crawl` with `--routes` for the flow's pages), no `01-discovery.md`, all areas but only on those pages, and a compact report (only areas with findings are worth discussing).
   - Always confirm inferred tasks this way. Never audit flows against tasks the user hasn't confirmed.
   - The persona line is optional: show it only when the repo makes it reasonably clear, and the user can change it by replying. It goes in `meta.persona` and every judgment follows it (patience, device, expertise, situation).
   - Ask for a test login only if routes need it (Playbook B), in the same message.
   - Competitor benchmarking and palette refresh are not offered here. Offer them at the end of Step 3 if relevant (Playbooks C, D).
   - End with one line listing the phrases (`show me`, `explain simply`, `undo`, `skip this`, `ignore this`, `pause`).
4. **Dependencies** (list them once, install once into the cache, outside the project). Node 18.3+:
   ```bash
   mkdir -p ~/.cache/app-design-audit && cd ~/.cache/app-design-audit && npm init -y && npm i -D playwright @axe-core/playwright && npx playwright install chromium
   ```
   Reuse them if already in the repo or cache. If the browser download is blocked, use `AUDIT_BROWSER_PATH=/path/to/chrome`.
5. **Reachability:** start the dev server in the background if needed (stop it at the end). If nothing can run (code, Figma or screenshots only), skip the scripts, say what can't be checked, and continue.
6. **Design reference** (when `consistency` or `visual` is in scope, or in a full audit): load **Playbook E** and get the reference approved before judging consistency.
7. **Full checks only:** write `design-audit/01-discovery.md` with the route inventory (orphans, dead ends), the actual nav tree compared with users' mental model, and task happy paths.

Save `design-audit/progress.json` (`{ "step": 1, "areas": [...], "tasks": [...], "reference": "...", "done": [...] }`) after every step, and update it whenever the user pauses.

## Step 2 · Check

Status line, for example: **Step 2 of 4 · Checking** 9 pages and 14 interactions (about 6 min).

1. **Run the evidence scripts** (Playbook B first if pages need login):
   ```bash
   node <skill-dir>/scripts/audit.mjs http://localhost:3000 --max-pages 25 --out ./design-audit
   #   focused page/flow: <url> --routes /cart --no-crawl · extras: --exclude /admin --color-scheme both --storage-state ~/.cache/app-design-audit/auth.json
   node <skill-dir>/scripts/motion.mjs http://localhost:3000/dashboard --routes /settings --out ./design-audit
   #   only when motion, a11y or ux is in scope, or in a full audit · faster: --no-frames · --max-triggers 5 · --viewports desktop
   ```
   - Read `summary.warnings` first. "Failed to load" means the app isn't running: tell the user exactly how to start it. A login-wall warning means the protected pages weren't checked: set up auth and re-run.
   - `audit.mjs` gives screenshots at 375/768/1440 px, axe WCAG 2.2 results (failing and passing criteria), console and network errors, overflow, small targets, headings, share metadata, performance signals, and the **style inventory** (every color, font size, radius, shadow, spacing value and button style in use, plus near-duplicates and off-grid spacing).
   - `motion.mjs` opens and closes every menu, dialog, drawer, tab, accordion and toggle. It never clicks navigation links, submit buttons, or anything labelled delete, pay, send, log out and similar. It reports instant pop-ins and pop-outs, jump-outs, content jumps, load shift, layout-property or slow animations, exits slower than entries, blocked taps, Escape not closing, focus not returning, and no reduced-motion support, with slow-motion filmstrips. **Look at the filmstrip before reporting a motion finding.**
   - Treat an empty `heavyResources` list as unverified for CDN or third-party files (`summary.notes`).
2. **Walk the tasks yourself, as the persona,** in Playwright at 375 px and desktop: forward, back and reversal, memory of where the user was, overlays, wizard steps, error states, and a keyboard-only pass. The scripts only snapshot resting pages. Things they can't reach (route transitions, list add/remove, toasts, skeletons, drag) need a manual check for the same failures.
3. **Evaluate the checklist sections for the areas in scope.** In a focused audit, run the light baseline for the other areas (scan the screenshots and `evidence.json` summary for blockers only).
4. **Record findings in `design-audit/findings.json`** (format in [report-template.md](./references/report-template.md)): one entry per root cause, with `area`, `severity`, a plain-language `impact`, `where`, `evidence` paths, a concrete `fix`, `effort`, `visual`, and **`evidenceLevel`**:
   - `measured`: a script or tool produced it (axe, overflow, style inventory, motion, contrast numbers).
   - `observed`: you saw it happen while using the app in the browser.
   - `inferred`: read from code or a static screen, not checked. Verify P0/P1 findings in the browser first; if you can't, keep `inferred` and say so in `impact`. The report marks these "Not verified".
   - Skip anything matched by `design-audit/ignore.md`.
   - **AI-look check** (when `visual` is in scope): use `styleInventory.aiTells` (gradient text, large gradients, glass blur, emoji as icons, cards inside cards, one generic font) plus the screenshots and checklist 7. These patterns aren't wrong on their own: report them only where they make the product feel generic or clash with its brand, as `visual` P2/P3, never as blockers.
   - **P0 (blocker):** a core task or login fails, data is lost, a WCAG A failure blocks people, or the app crashes.
   - **P1 (major):** a task needs major struggle, severe clutter hides the main action, a WCAG AA failure, or a broken flow.
   - **P2 (moderate):** friction, jarring transitions, token or icon drift, or confusion with a workaround.
   - **P3 (minor):** polish.
   - `idea`: product suggestions outside the fixes.

Finish Step 2 with one status message (3 bullets: what was checked, how many issues, anything that couldn't be checked).

## Step 3 · Decide

1. **Build the report:** `node <skill-dir>/scripts/report.mjs --dir ./design-audit`. It calculates scores with a fixed formula and writes `report.html` (screenshots, filmstrips, scores, filters by area), `REPORT.md` and `scores.json`, then prints a chat summary.
   - **Never estimate scores yourself.** Each area starts at 10 and loses P0 3 · P1 1.5 · P2 0.5 (max 3) · P3 0.15 (max 1), then rounds down. Any P0 caps the area, and the overall score, at 3. The overall score is the average of areas in scope, capped at the lowest area + 3. Labels: 10 Excellent · 8–9 Good · 6–7 Fair · 4–5 Needs work · 0–3 Poor. You may adjust an area by at most ±1 in `scoreAdjustments`, only with a written reason, and the report shows it.
   - To share the report as one file (email, a client, a manager), add `--single-file`. It writes `report-standalone.html` with every image embedded.
   - Always show every score with its reason. When `a11y` is in scope, also show the WCAG criteria count (failing, passing automated checks, needs a manual check) and say it isn't a compliance certificate.
2. **Send the decision message,** using the printed summary:

   > **Step 3 of 4 · Decide** · Audit done · 11 issues · score 3/10 (Poor)
   >
   > **Must fix (4)**, blocks people or causes mistakes
   > · On phones, "New invoice" can't be tapped · …
   > **Should fix (4)** · **Polish (3)** · **Ideas for later (1)**
   > Full report with screenshots: `design-audit/report.html`

   **What should I fix?** → `The 4 must-fixes (Recommended · all small · low risk)` · `Must-fixes + should-fixes (8 · mostly small, 1 medium)` · `Let me pick one by one` · `Nothing yet, I'll read the report first`

   Use the fix sizes `report.mjs` prints. Say "low risk" only for changes that are local and covered by the re-check (styles, labels, attributes); flows, navigation or shared-component changes are "medium risk".

   Groups: Must fix = P0 + P1 · Should fix = P2 · Polish = P3 · Ideas for later = `idea` (never part of the fixes).
3. **Visual decisions:** for real design choices (layout, component redesign, palette), load **Playbook D** and show at most 3–4 samples, with `Option A` = the refined current style. Ask one simple question per decision ("Option A or B?"), after the fix-scope answer.
4. **Accepting issues:** if the user says a finding is fine or intended ("ignore this", "that's on purpose"), add a line to `design-audit/ignore.md` (`- <ID> — <their reason>`), re-run `report.mjs`, and confirm in one line. It moves to "Accepted, not counted" and stays out of later audits until the line is removed.
5. **Optional extras,** offered in one line only if relevant: competitor benchmark (Playbook C), palette refresh (Playbook D).

## Step 4 · Fix

Status line, for example: **Step 4 of 4 · Fixing** 4 must-fixes (1 of 4 done).

1. **Restore point** (git commit or stash) before each batch. Say it in one line.
2. Apply the approved fixes smallest-safe-change-first, in shared components and tokens, following the repo's conventions and the approved design reference. Never build unapproved features.
   - Motion: `transform` and `opacity` only, `transform-origin` at the trigger, about 180 ms in and 120 ms out, skeletons that match the layout, and `prefers-reduced-motion` respected.
   - Semantic HTML before ARIA; keep visible focus; keep the copy's meaning and analytics unless they're part of the finding.
3. After each batch, tell the user exactly what to try in the app ("Open the menu on your phone: it should slide in and close with Escape"). Offer to commit, with the finding IDs in the message.
4. **Verify:** run the project's typecheck, lint, affected tests and production build. Re-run `audit.mjs` and `motion.mjs` into `design-audit/after/`. Look at the new filmstrips and screenshots, and re-walk the fixed flows at 375, 768 and 1440 px, with reduced motion, themes and languages.
5. Update each finding's `status` in `findings.json` (`fixed`, `partial`, `deferred`, `wontfix`), re-run `report.mjs` (it shows before → after scores), and send the finish message: score before → after, what was fixed, what's left, one suggested next step.
6. **Clean up:** delete `~/.cache/app-design-audit/auth.json` if you created it, stop any dev server you started, and set `progress.json` to done.
