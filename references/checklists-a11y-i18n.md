# Accessibility (WCAG 2.2) & i18n/RTL Checklists

Load this file during Step 2 when `a11y` is in scope, and include Section 2 whenever the product supports multiple languages or any RTL script.

## 1. Accessibility (WCAG 2.2 A/AA)
- [ ] Every page is fully usable with the keyboard only; no traps; logical tab order
- [ ] Focus indicator is always visible, with at least 3:1 contrast against adjacent colors (SC 2.4.7, 1.4.11; 2 px perimeter recommended per AAA 2.4.13)
- [ ] Focused elements are never completely hidden behind sticky headers, footers, cookie banners, or floating widgets (SC 2.4.11)
- [ ] Skip link to main content; landmarks: header, nav, main, footer
- [ ] One h1 per page; headings don't skip levels; they describe the content
- [ ] Text contrast at least 4.5:1 (3:1 for large text); UI components and icons at least 3:1 (SC 1.4.3, 1.4.11)
- [ ] Color is never the only way information is conveyed
- [ ] Images have meaningful alt text; decorative images use `alt=""`
- [ ] Icon-only buttons have accessible names
- [ ] Custom widgets use the correct role, state, and keyboard pattern (ARIA APG); prefer native elements
- [ ] Dynamic updates are announced (live regions for toasts, results counts, errors)
- [ ] Works at 200% zoom and reflows at 320 px width without horizontal scroll (SC 1.4.4, 1.4.10)
- [ ] Target size at least 24×24 CSS px, or meets the 24 px spacing offset exception (SC 2.5.8); about 44 px recommended for primary touch targets
- [ ] Help mechanisms (support links, contact details, chat widgets) appear in the same relative order across pages (SC 3.2.6)
- [ ] `lang` attribute is set, and changes for mixed-language content
- [ ] No content flashes more than 3 times per second; auto-moving content can be paused
- [ ] Time limits can be extended
- [ ] Captions and transcripts for media
- [ ] Authentication doesn't rely on memory or cognitive tests alone: password paste and password managers work, or passkeys / magic links / OAuth are offered, with no object-recognition puzzles (SC 3.3.8)

## 2. i18n and RTL (only if multi-language or RTL)
- [ ] `dir="rtl"` on the root (or per block) for RTL languages; the layout mirrors
- [ ] CSS uses logical properties (`margin-inline-start`, `padding-inline`, `inset-inline`) instead of left/right
- [ ] Directional icons (arrows, chevrons, progress) are mirrored; logos, media controls, and clocks are not
- [ ] Mixed LTR and RTL text (numbers, Latin brand names, emails) renders correctly (`<bdi>`, `unicode-bidi: isolate`)
- [ ] The font supports the script with good weights; line height is adjusted for the script
- [ ] Locale digits, calendars (e.g. Persian/Jalali), number and currency formats where expected
- [ ] Strings aren't concatenated in code; text expansion (+30–40%) doesn't break layout
- [ ] Every UI string is translated, including errors, emails, and empty states
