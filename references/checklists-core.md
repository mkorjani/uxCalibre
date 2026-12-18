# Core Audit Checklists

Evaluate applicable sections for the current scope (in Focused scope, skip irrelevant sections and mark them `N/A`). Mark each item Pass, Fail (log a finding), or N/A. For detailed Accessibility (WCAG 2.2) and i18n/RTL checks, also read [checklists-a11y-i18n.md](./checklists-a11y-i18n.md).

## 1. User flows, backward paths, and context memory
- [ ] Each primary task can be completed start to finish without help
- [ ] No dead ends: every screen has a clear next step and a way back
- [ ] No UI/UX bottlenecks: high-frequency actions take minimal clicks, scrolling, and waiting
- [ ] **Backward & reversal flows:** hitting Back after form/checkout submit never double-submits or crashes; changing Step 1 after filling Step 3 recalculates dependent state cleanly; reversing completed actions (cancel, downgrade, remove, disconnect) is easy to find and works reliably
- [ ] **Pick up where you left off:** leaving a page or section and returning preserves active tab, filters, search query, sort order, pagination, and scroll position; unsaved drafts auto-save (or warn before discarding); interrupted setups or recent work can be resumed
- [ ] **Permissions & paywalls:** role-restricted or paid actions clearly show why they are locked up front—never let a user fill out a form or do work only to hit `403 Forbidden` or an upgrade wall on submit
- [ ] State survives interruptions: login redirect, refresh, back button, tab switch, session timeout
- [ ] Multi-step flows show progress (step x of y) and allow editing earlier steps
- [ ] No unnecessary steps, duplicate data entry across steps (SC 3.3.7), or forced account creation before value is shown
- [ ] Success is confirmed clearly, and the user knows what happens next
- [ ] Failure paths are handled: payment declined, network loss, validation errors, expired links, 404, 500
- [ ] Destructive actions ask for confirmation or offer undo

## 2. Sign in, sign up, and onboarding
- [ ] Value is clear before forcing registration (guest preview, sample data, or clear benefit)
- [ ] Sign-up asks only for essential fields; SSO / magic link / passkey options work smoothly where appropriate
- [ ] Email or phone verification has no dead ends (resend works, clear instructions, returns directly into the active flow)
- [ ] Forgot-password and account recovery are easy to find, plain-spoken, and safe
- [ ] Onboarding gets a new user to their first useful result ("aha moment") quickly; it can be skipped, dismissed, or resumed
- [ ] Post-signup screen is never an empty wall—starter templates, sample items, or one clear first action guides the user

## 3. Navigation, IA, and clutter ("what to cut")
- [ ] Users can always tell where they are (active nav state, page title, breadcrumbs for deep hierarchies)
- [ ] Nav labels use the users' words, not internal or team jargon; each label is distinct
- [ ] Grouping matches users' mental model; nothing important is deeper than 3 levels
- [ ] Primary nav has a manageable number of items (about 7 or fewer); secondary items are grouped
- [ ] No orphan pages; no two routes doing the same job with different names
- [ ] The same destination has the same label everywhere
- [ ] Each page has one clear job and one primary action—no "kitchen-sink" clutter
- [ ] Excessive or redundant components, metrics, filters, and competing CTAs are flagged for removal or progressive disclosure
- [ ] Missing essential elements (status cues, cancel/back actions, pricing clarity, search/filter on large lists) are flagged
- [ ] URLs are meaningful and deep-linkable; filters, tabs, and pagination appear in the URL where sharing makes sense
- [ ] Browser back behaves as expected (modals, tabs, and wizards don't trap or skip history)
- [ ] Search exists where content volume needs it, and handles typos, empty results, and suggestions
- [ ] Mobile nav reaches everything desktop nav reaches

## 4. Usability heuristics (Nielsen)
- [ ] Visibility of system status: loading, saving, syncing, background jobs
- [ ] Match with the real world: familiar language, logical order, real-world conventions
- [ ] User control and freedom: cancel, undo, close, go back, easy exits
- [ ] Consistency and standards: within the app and with platform conventions
- [ ] Error prevention: constraints, sensible defaults, confirmations, disabled impossible actions (with a reason shown)
- [ ] Recognition rather than recall: visible options, recent items, persistent context
- [ ] Flexibility and efficiency: shortcuts, bulk actions, remembered preferences for power users
- [ ] Aesthetic and minimalist design: no visual noise competing with the main task
- [ ] Help users recognize, diagnose, and recover from errors: plain language, cause, and fix
- [ ] Help and documentation: contextual help where tasks are complex

## 5. Interactions, states, motion, and spatial continuity
- [ ] Every control has default, hover, focus-visible, active, disabled, and loading states
- [ ] Interactive elements give immediate tactile feedback on press/click—controls never feel "dead"
- [ ] Clickable things look clickable; non-clickable things don't; buttons show progress and block double submits
- [ ] **Loading animations:** feedback within ~100 ms; no spinner flash on fast (< 200 ms) loads; skeletons match the real content layout (no jump on load); no "spinner storms" (multiple spinners on one view); progress shown for tasks over ~10 s
- [ ] **Popup animations:** menus, popovers, and tooltips scale/fade subtly (`0.96 → 1`) from their trigger (`transform-origin`); modals and mobile bottom sheets enter smoothly with backdrop fade; exits are faster than entries (~180 ms in, ~120 ms out) with no gimmicky bounce
- [ ] **Spatial continuity:** shared nav/headers never flash or shift between routes; expanding views, wizards, and drill-downs move in a consistent direction (respecting LTR/RTL) and restore exact scroll position on back/close; adding, deleting, or reordering list items smoothly opens/closes space instead of teleporting rows
- [ ] **Motion accessibility:** animations serve orientation or feedback, stick to GPU-friendly `transform` and `opacity`, and respect `prefers-reduced-motion`
- [ ] Every data view has empty, loading, error (with inline retry), partial, and overflow states (long text, 0 / 1 / 1000 items); optimistic updates roll back cleanly on failure
- [ ] Empty states explain what goes here and offer the action to fill it
- [ ] Modals: focus is trapped and returned on close, Esc closes, there is a visible close button, no modal-on-modal
- [ ] **Notifications (toasts, banners, badges):** urgency matches format (auto-closing toasts only for low-stakes confirmations + Undo; persistent inline banners or dialogs for errors and required actions); toasts pause on hover/focus, never stack over primary CTAs, and avoid red-dot badge spam
- [ ] **AI & streaming UX (if present):** slow generations have a visible Stop/Cancel button; streaming text never hijacks scroll position when the user scrolls up to read; outputs offer easy retry/edit/undo and fail gracefully on timeout
- [ ] Drag-and-drop, swipe, and hover-only features have a single-pointer / keyboard alternative (SC 2.5.7)

## 6. Forms
- [ ] Every input has a visible, persistent label (a placeholder is not a label)
- [ ] Required and optional fields are marked consistently
- [ ] Correct input types, `inputmode`, and `autocomplete` attributes
- [ ] Validation runs on blur or submit, not on every keystroke while typing
- [ ] Errors appear next to the field, say how to fix it, and are announced (`aria-describedby`, `aria-invalid`)
- [ ] On submit error, focus moves to the first error or to an error summary
- [ ] User input is never wiped after an error; info entered earlier in the same session is auto-filled or selectable (SC 3.3.7)
- [ ] Field count is minimal; related fields are grouped; long forms are chunked
- [ ] Password fields have a show option, allow paste, and state their rules up front

## 7. Visual design, brand, iconography, and design system
- [ ] Clear hierarchy: you can tell the most important thing within about 3 seconds of looking
- [ ] **Branding consistency:** landing pages, login/auth, core app screens, checkout, modals, and 404/error pages feel like one product (consistent logo, favicon, page titles, typography, corner-radius language, and brand accents—no jarring unbranded third-party templates)
- [ ] Consistent spacing scale (4 or 8 px base); related items are closer than unrelated ones
- [ ] Limited type scale (about 5–7 sizes), comfortable line length (about 45–80 characters), line height about 1.4–1.6 for body text
- [ ] Body text at least 16 px on mobile; nothing under 12 px
- [ ] Limited, purposeful palette; semantic colors (success, warning, error, info) used consistently
- [ ] Alignment to a grid; no near-misses (elements off by 1–3 px)
- [ ] Component variants and tokens come from the design system—no one-off buttons, cards, hardcoded hex colors, or magic pixel spacing
- [ ] **Iconography language:** one icon family with consistent stroke weight, corner style, and optical sizing aligned to text; no random mixing of outlined, filled, duotone, and emoji styles (unless filled strictly marks active/selected state); 1 icon = 1 meaning everywhere (no duplicate or conflicting symbols); unfamiliar icons pair with a text label or tooltip
- [ ] Imagery has consistent style and crop; no stretched or blurry images
- [ ] Dark mode (if present) has proper contrast and no hard-coded colors
- [ ] Density fits the use: dashboards can be dense, marketing pages need room
- [ ] Style or palette overhaul is proposed only if requested or if the existing palette lacks hierarchy, contrast, or cohesion
- [ ] **AI-look / templated tells** (judge in context, using `styleInventory.aiTells` and the screenshots): gradient text and purple-to-blue gradients used as decoration; frosted-glass panels everywhere; emoji standing in for icons; cards nested inside cards; one generic font (Inter, Roboto, system) with no distinct heading face; every section a centered hero plus a 3-card grid; generic headlines ("Supercharge your workflow", "Unlock the power of…"); badges, sparkles and shadows on everything. Each is fine on purpose and in moderation. Flag them when together they make the product look interchangeable or off-brand, and fix toward the product's own reference (Playbook E), not toward another trend

## 8. Content, microcopy, and sharing
- [ ] Headlines say what the page or section does
- [ ] CTAs are verb-first and specific ("Create invoice", not "Submit")
- [ ] Terminology and brand voice stay consistent across surfaces (no sudden shift from warm onboarding to robotic errors; don't mix "project", "workspace", and "board" for one concept)
- [ ] Error messages: plain language (what happened, why, and how to fix it), no blame or raw codes alone, paired with an inline 1-click recovery action ("Retry", "Resend code", "Reconnect") where possible
- [ ] Numbers, dates, and currency are formatted for the locale
- [ ] No lorem ipsum, TODO, or debug text; no truncation that hides meaning (a tooltip or expand option is available)
- [ ] **Link previews & copy polish:** every route has a real `<title>` (never `"Vite + React"` or `"Untitled"`), public/shareable pages set `og:title` / `og:image`, text in tables/details isn't blocked by `user-select: none`, and IDs/codes/share links offer 1-click copy

## 9. Responsive and platform
- [ ] Layout works at 320, 375, 768, 1024, 1440, and 1920+ px
- [ ] No horizontal scroll on mobile (except intentional carousels and tables with a cue)
- [ ] Tables have a mobile strategy (stack, scroll with a shadow cue, or priority columns)
- [ ] Sticky headers and footers don't cover content or focused inputs; the on-screen keyboard doesn't hide fields
- [ ] Safe areas respected (notch, home indicator)
- [ ] Touch: no hover-only actions; adequate spacing between targets
- [ ] Pinch-to-zoom is never blocked (`meta[name=viewport]` does not use `user-scalable=no` or `maximum-scale=1`)
- [ ] Form inputs (`input`, `select`, `textarea`) are at least `16 px` on mobile to prevent iOS Safari auto-zoom on tap
- [ ] Full-height layouts and modals use dynamic viewport units (`100dvh` / `svh`) so mobile browser address bars don't clip bottom CTAs
- [ ] Thumb-zone ergonomics: primary mobile actions and navigation are comfortably reachable in the lower half of the screen
- [ ] Works in portrait and landscape

## 10. Performance (felt and measured)
- [ ] No layout shift when content, fonts, images, or ads load (CLS)
- [ ] Above-the-fold content appears quickly; images have explicit `width`/`height` or `aspect-ratio`, sensible intrinsic dimensions, modern formats, and `loading="lazy"` below the fold
- [ ] No slow API/asset requests (≥ 1 s) or oversized bundles (≥ 300 KB) blocking primary screens
- [ ] Input is never blocked by long tasks; no jank on scroll; DOM node count stays reasonable (< ~1,500 on standard screens)
- [ ] Heavy lists are virtualized or paginated

## 11. Trust, permissions, and resilience
- [ ] Custom 404 and 500 pages that offer a way forward
- [ ] Offline or slow-network behavior is graceful; retry is offered
- [ ] **Idle & multi-tab safety:** leaving a tab idle until session expiry (or logging out/editing in another tab) prompts cleanly to re-authenticate without crashing or dropping unsaved typed work
- [ ] Security cues where they matter (payment, personal data); clear privacy and consent
- [ ] No console errors or failed requests during normal use
- [ ] Pricing, fees, and commitments are clear before the final step (no dark patterns)

## 12. Product critique
- [ ] **10-second value test:** a first-time visitor can immediately tell what the product does, who it is for, and why it matters
- [ ] **Effort vs. payoff:** the work asked of the user (forms, setup, learning curve) matches the reward at every step
- [ ] **Adoption & churn risks:** flag trust killers, confusing pricing/paywalls, feature bloat, or missing core workflows that could cause real users to quit
