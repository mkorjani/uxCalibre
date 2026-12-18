# Conditional Playbooks

Load only the section(s) that apply to the current audit run.

---

## Playbook A: Guided mode (non-designers)

Use when the user asks to be guided, says they aren't a designer, or seems unfamiliar with design or code terms. Everything in "How it feels to the user" (SKILL.md) applies, with these additions:
- Before each step, add one sentence on *why* it matters ("I'm checking phones because most of your users are on them").
- Keep pre-audit questions to 2 at most, so the user sees findings quickly.
- Explain any unavoidable term in a few words the first time (accessibility = "usable by people with disabilities, keyboard users and screen readers").
- Before installing, say what the tools are, why they're needed, and that they install once into a cache folder outside the project.
- For visual samples, give the exact file to open and ask "Option A or B?". For fixes, say exactly what to try in the app afterwards.
- If something fails, give one concrete action ("Start your app with `npm run dev`, then say 'try again'").

---

## Playbook B: Authenticated pages (`auth.json`)

When target routes sit behind login, create `auth.json` in `~/.cache/app-design-audit/` (never inside the project repo):
- **Headless (preferred when test credentials were provided):** run a short Playwright script to fill the login form and call:
  ```js
  await context.storageState({ path: `${process.env.HOME}/.cache/app-design-audit/auth.json` });
  ```
- **Interactive (SSO, 2FA, or local GUI available):**
  ```bash
  npx playwright codegen --save-storage ~/.cache/app-design-audit/auth.json http://localhost:3000
  ```
- Pass `--storage-state ~/.cache/app-design-audit/auth.json` to `scripts/audit.mjs`.
- **Always delete `~/.cache/app-design-audit/auth.json` at the end of Step 4.**

---

## Playbook C: Competitor & rival user-review benchmark

Run only when the user accepts the offer at the end of Step 3 or explicitly asks for competitor analysis:
1. Identify 2–3 direct competitors.
2. Compare their onboarding, core task speed, pricing clarity, and UI polish against this product.
3. Review real public user complaints and praise on rival products (G2, App Store, Reddit, Product Hunt, forums) to surface unmet needs and category mistakes to avoid.
4. Cite actual sources reviewed. Never invent competitor claims or quotes; if web search is unavailable, say so and skip.
5. Record them in `findings.json` as `competitors` (see report-template.md) and re-run `report.mjs`.

---

## Playbook D: Visual HTML A/B samples & color palette refresh

Use in Step 3 **only when there is a real visual design decision** (layout restructure, component redesign, or style/palette shift):
- Build standalone `design-audit/samples/<finding-id>.html` files (2–3 options each), importing or mirroring the app's real CSS tokens and fonts so previews look accurate.
- Keep total sample choices small (≤ 3–4 key decisions) to avoid decision fatigue. Do **not** build HTML samples for obvious mechanical fixes (contrast tweaks, 2–8 px alignment/spacing, focus rings, missing states).
- **Brand & palette guardrail:** preserve and refine the existing brand by default. Propose a new color palette or design-style direction **only** if the user asked for a visual refresh OR the current palette objectively lacks contrast, hierarchy, or cohesion—and **always include Option A ("Refined current palette & style")** alongside any new options.
- For structural or IA changes, show the proposed nav tree and screen flow before editing.

---

## Playbook E: Design reference (consistency)

Use when `consistency` or `visual` is in scope, or in a full audit, before judging consistency. Consistency means "matches the reference". Pick the reference in this order and **stop at the first strong source**:

1. **Design tokens in code:** CSS variables, the Tailwind theme, a theme file (MUI, Chakra, styled-components) or `tokens.json` / Style Dictionary.
2. **Shared components:** the repo's own `Button`, `Card`, `Input` and similar define the correct variants. One-off copies map back to them.
3. **Figma library,** if a Figma connection is available: variables and components. If Figma and the code disagree, show both and ask which is right.
4. **A reference screen the user names** ("make everything match the dashboard"). Use its values.
5. **Brand guidelines** the user provides (PDF, screenshot, color list).
6. **Inferred from use,** as the last resort: from the audit's `styleInventory`, take the dominant values (weight core screens above rarely used pages), merge near-duplicates (`nearDuplicateColors`, `nearDuplicateFontSizes`) and snap to a clean scale (4/8 px spacing, a consistent type scale).

Rules:
- **Get the reference approved before mapping anything.** Build `design-audit/samples/reference.html`: palette swatches with names, type scale, spacing scale, radii, shadows, and the button and input variants, rendered with the app's real fonts. Ask one question: `Use this reference (Recommended)` · `Adjust it` · `Use a different source`.
- **Tokens that exist but aren't used** mean the code drifted: the tokens win, unless they're clearly outdated (then ask).
- **Map every mismatch** in `design-audit/design-reference.md`, for example "`#3a3a3a` → `--text-secondary` · 14 uses · 6 files". Snap clear cases. Show ambiguous ones for a decision: a value halfway between two tokens, or a color that may carry a different meaning (a warning orange that looks like the brand orange).
- **Propose missing tokens, don't force a wrong one.** If the app genuinely needs a value the system lacks (an error color, a second surface), propose adding it.
- **Leave intentional variation alone:** chart and data colors, illustrations, marketing pages with their own art direction, third-party widgets.
- Save the approved reference in `design-audit/design-reference.md` and set `"reference"` in `findings.json`, so later audits and fixes reuse it.

