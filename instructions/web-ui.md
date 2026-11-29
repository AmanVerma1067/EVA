---
name: web-ui
title: Web UI
kind: guideline
applies: keywords
keywords: [ui, page, web, html, css, frontend, menu, navigation, nav, button, form, layout, responsive, calculator, website]
priority: 40
summary: Build accessible web pages from native HTML, CSS layout and a small single JS file.
---
# Web UI

## Rules
- Use semantic HTML: `<main>`, `<nav>`, `<header>`, `<button>`, `<ul>`, `<label>`.
- Use native elements first: `<button>`, `<details>`, `<dialog>`, `<input type="number">`.
- Make everything keyboard accessible, with a visible focus style; never remove outlines without a replacement.
- Give every input a `<label>`; give icon-only controls an `aria-label`.
- Keep text contrast at WCAG AA (4.5:1) or better.
- Lay out with CSS flex or grid and media queries; no JS for layout.
- No external CDNs, fonts or frameworks for a simple page.
- Keep JS small and in one file; use `addEventListener`, no inline `onclick`.
- Add `<meta name="viewport">` and `lang` on `<html>`.
- Do not use `<div>` or `<span>` where a semantic element exists.

## Checklist
- [ ] Page works with keyboard only
- [ ] Focus is visible, inputs have labels
- [ ] Layout adapts to a narrow screen
- [ ] No CDN, framework or inline handler
- [ ] Structure uses `<nav>`, `<main>`, `<button>`

## Examples
```
bad:  <div class="btn" onclick="go()">Menu</div>
good: <button type="button" id="menu-toggle">Menu</button>
```
