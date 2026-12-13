---
title: Make it your club's
description: Give the club template your club's name, colours, kit and crest, then pick a preset or change the theme file if you want more.
---

The [club template](/getting-started/) starts as a fictional club. Most clubs only need the first two steps: set your club's fields and upload a crest. The site takes its colours from those fields on every page, so there is nothing to build or redeploy.

## 1. Set your club's fields

In the admin (`/_emdash/admin`), open **Clubs** and open your own club. If the sample club is still there, edit it rather than adding a new one.

| Field | What it does |
|---|---|
| **This is our club** | Tick it on your club, and only on your club. The header, home page and your row in tables use this club. |
| **Name** | Your club's name, as it appears on match cards, tables and your club page. |
| **Main colour (hex)** | For example `#17603F`. Fills the header, the buttons and the highlight on your row in tables. |
| **Second colour (hex)** | For example `#FFFFFF`. Used in the kit pattern and the ring around your monogram. |
| **Kit pattern** | `plain`, `hoops`, `stripes` or `halves`. Drawn as a thin band under the header, in your two colours. |

Publish the club. The site picks the text colour on your main colour for you (white, near-black or black), whichever keeps at least 4.5:1 contrast, so any colour is safe.

Then open **Settings** and set **Site title** (the name in the header and the browser tab) and **Tagline** (the line in the footer).

Do the same for the clubs you play against: their main colour, second colour and kit pattern show on match cards, in tables and on the match panel.

## 2. Upload a crest

On your club, use **Crest** to upload an image. A square PNG, WebP or SVG works best, at least 176 by 176 pixels so it stays sharp on phone screens; it is shown at up to 88 pixels and resized for you. Without a crest the site shows a monogram, such as "KE", in your club's colours.

That is all most clubs need.

## 3. Pick a preset (optional)

The template has three looks. Each works in light and dark mode (dark mode follows the visitor's device) and keeps text at 4.5:1 or more for any club colour.

| Preset | Looks like |
|---|---|
| `scoreboard` (default) | The header in your main colour, and the next match on a dark scoreboard panel. |
| `light` | No dark blocks in light mode. The header and match panel sit on the same light surface as the cards; your colours stay in the kit band, crests and buttons. |
| `club` | The header and the match panel both in your colour. The panel is a deeper shade of your main colour, so your own kit still stands out on it. |

A preset is chosen in code, by a developer or whoever looks after the site. Open `src/styles/theme.css` and change the name in the first line:

```css
@import "./presets/scoreboard.css";
```

to `light` or `club`, then build and deploy as usual.

## 4. Change the theme file (optional)

`src/styles/theme.css` is the one file meant for your own changes. Anything set below the preset line wins over the preset and the template's own styles. For example, rounder corners and a warmer page background:

```css
:root {
  --radius: 1rem;
  --background: #f8f5f0;
}
```

Every setting (a "token") is listed with its light and dark value in the template's README, under [Every token](https://github.com/FIKANOVA/emdash-sports/tree/main/templates/club#every-token). A few rules:

- Do not set `--club`, `--club-2`, `--on-club`, `--kit` or the `--club-panel` tokens there. They come from your club's fields.
- Keep text at least 4.5:1 against its background. Check with any contrast checker.
- For dark mode, put the change inside `@media (prefers-color-scheme: dark) { :root { … } }`.

## Checklist

- [ ] **This is our club** ticked on one club only.
- [ ] Name, main colour, second colour and kit pattern set and published.
- [ ] Crest uploaded.
- [ ] **Site title** and **Tagline** set in Settings.
- [ ] Sample news, events and pages replaced or deleted.
- [ ] Optional: preset picked in `src/styles/theme.css`.
