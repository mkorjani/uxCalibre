# Report data: `design-audit/findings.json`

The report is generated, not hand-written. Write your findings to `design-audit/findings.json` in this format, then run:

```bash
node <skill-dir>/scripts/report.mjs --dir ./design-audit
```

It validates the file, calculates the scores, and writes `report.html` (the user's main view), `REPORT.md` (for developers and git) and `scores.json`, then prints the chat summary for Step 3. Re-run it whenever findings or statuses change.

## Format

```json
{
  "meta": {
    "product": "Invoicely",
    "date": "2026-12-15",
    "url": "http://localhost:3000",
    "areas": ["ux", "ia", "a11y", "motion", "visual", "consistency", "responsive", "performance", "content"],
    "persona": "A busy shop owner checking invoices on a phone between jobs",
    "step": 3
  },
  "summary": {
    "headline": "One or two plain sentences: the overall state, the biggest problem, what to do first.",
    "whatWorks": ["Things to keep, so fixes don't break them."],
    "critique": {
      "value": "Can a first-time visitor tell what this is and why it matters within 10 seconds?",
      "risks": "Where real users are most likely to lose trust, get stuck or give up.",
      "simplify": "What to cut or simplify."
    }
  },
  "tasks": [
    { "name": "Create a new invoice", "result": "completed | struggled | failed", "notes": "Short note", "findings": ["RESP-01"] }
  ],
  "findings": [
    {
      "id": "RESP-01",
      "title": "On phones, \"New invoice\" can't be tapped",
      "area": "responsive",
      "severity": "P0",
      "evidenceLevel": "measured | observed | inferred",
      "impact": "What a real person experiences, in plain words.",
      "where": "All pages at 375 px",
      "file": "src/styles/app.css:24",
      "wcag": ["1.4.10"],
      "evidence": {
        "screenshot": "screens/index__mobile.png",
        "frames": ["motion/frames/index__desktop__t1__040ms.png"],
        "axe": "target-size",
        "notes": "Anything else that proves it."
      },
      "fix": "A concrete change (including what to remove or simplify), not \"improve X\".",
      "effort": "S | M | L",
      "visual": false,
      "status": "open | fixed | partial | deferred | wontfix"
    }
  ],
  "scoreAdjustments": [
    { "area": "visual", "delta": 1, "reason": "Only needed when the formula clearly misjudges; max ±1 per area." }
  ],
  "ia": { "current": "text tree", "proposed": "text tree", "rationale": "why" },
  "competitors": {
    "items": [{ "name": "Rival", "strengths": "What they do well", "complaints": "Top user complaints from reviews", "opportunity": "What this product can do better" }],
    "sources": ["https://… (only pages actually read)"]
  },
  "reference": "Where the approved design reference came from (Playbook E)"
}
```

## Rules

- **`meta.areas`**: the areas in scope. Ids: `ux`, `ia`, `a11y`, `motion`, `visual`, `consistency`, `responsive`, `performance`, `content`, `i18n`. Findings in other areas appear under "Also noticed" and aren't scored.
- **`meta.step`**: 3 while deciding, 4 once fixing has started (sets the step map in the report).
- **`evidenceLevel`**: how you know. `measured` = a script or tool produced it; `observed` = seen while using the app; `inferred` = read from code or a static screen, not checked. The report shows it on every finding ("Measured", "Seen in the app", "Not verified") and warns about inferred P0/P1 findings.
- **`meta.persona`** (optional): one line on who the audit judges as. Shown in the report header.
- **`severity`**: `P0`–`P3`, or `idea` for product suggestions (shown under "Ideas for later", never scored or fixed).
- **One finding per root cause.** List every location in `where`, and don't split the same cause across areas. Pick the area where the fix lives.
- **`impact` comes first and is plain language.** The report and chat lead with it. Technical detail goes in `fix`, `file` and `evidence`.
- **Evidence paths are relative to `design-audit/`.** Use the screenshot and frame file names the scripts produced. Missing files are skipped.
- **`effort`** is the fix size shown to the user: S = small (a local change), M = medium (several files or a shared component), L = large (a flow or structure change). Never convert it to minutes.
- **`status`**: leave it as `open` until Step 4. `partial` counts one severity lower, `fixed` doesn't count, and `deferred` and `wontfix` still count.
- **`competitors`** is optional (Playbook C only). Never invent claims; list the sources actually read.
- **Accepted issues live in `design-audit/ignore.md`,** not here. One line each: `- <ID or words from the title> — <reason>`. Matching findings move to "Accepted, not counted" and don't affect scores. Remove the line to count it again.
- **Never write scores into this file.** `report.mjs` calculates them.
