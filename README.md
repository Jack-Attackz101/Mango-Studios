# mango studios

apps, sites, digital products, and other ventures by Jack Koll-Gunderson.

This repo is the home for mango studios work. The marketing site lives at the repo root and deploys from `main` on Vercel. New apps and sites go in `apps/`.

## site

Static pages: `index.html` (home), `sites-and-apps.html` (Custom Websites), `ai-agents.html` (Deployed AI Agents), `consulting.html`, `software.html`, `work.html` and `ai-readiness.html`, sharing `styles.css`, `main.js` and `assets/`. The menu and footer are repeated in each page, so update the relevant copies when changing shared navigation.

Open `index.html` locally, or from the repo root:

```
python3 -m http.server 4173
```

The canonical mango mark is `assets/logo.png` — pale yellow fruit, one detached green leaf, soft blue sky. Do not recolor it.

## what we make

Software, sites, and digital products. Plus whatever else can make money.

## layout

```
assets/   brand mark, sky, and fruit layers
apps/     each product lives here
  ambco/  American Metal Bearing concept site — three.js submarine + GSAP scroll dive
  allmight/  ALLMIGHT concept rebuild — three.js chevron, pinned GSAP scroll scenes
```

## tests

Mobile regression tests (Playwright, Chromium) serve the site locally and check the
project form chips, the hero button, the team cards and the menu at phone, landscape
and desktop sizes.

```
npm install
npx playwright install chromium   # skip if Chromium is already installed
npm test
```

## people

Jack runs it. Grok bots help.
