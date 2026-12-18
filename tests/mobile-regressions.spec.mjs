// Regression tests for the mobile issues found after PR #32:
// #35 service chips, #33 hero CTA vs ticker, #34 team card taps, #36 menu reveal.
import { test, expect } from '@playwright/test';

const PHONES = [
  { name: '320x640', width: 320, height: 640 },
  { name: '360x800', width: 360, height: 800 },
  { name: '375x667', width: 375, height: 667 },
  { name: '390x844', width: 390, height: 844 },
  { name: '412x915', width: 412, height: 915 },
  { name: '932x430', width: 932, height: 430 },
];
const DESKTOP = { name: '1440x900', width: 1440, height: 900 };
const CALENDLY_URL = 'https://calendly.com/jackkollgunderson/30min?background_color=44c2f3&primary_color=f6d426';
const CALENDLY_SRC = 'https://assets.calendly.com/assets/external/widget.js';

async function open(page, path = '/index.html') {
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function frames(page, n = 3) {
  await page.evaluate((k) => new Promise((r) => {
    const step = () => (k-- <= 0 ? r() : requestAnimationFrame(step));
    step();
  }), n);
}

async function scrollToY(page, y) {
  await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
  await frames(page);
}

// Is the element at the centre of `locator` (or inside it) what a tap there would hit?
async function hitsSelf(locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === el || el.contains(hit));
  });
}

async function openProjectForm(page) {
  await scrollToY(page, 0);
  await page.locator('.hero-cta').click();
  await page.locator('[data-pick="Custom Websites"]').click();
  const row = page.locator('#project-form-form .formbox-fields > .chips:first-child .chip-row');
  await expect(row).toBeVisible();
  // let the step's entrance animation finish so sizes are final (looping ones never do)
  await page.waitForFunction(() => document.getAnimations().every((a) =>
    a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
  return row;
}

for (const vp of [...PHONES, DESKTOP]) {
  const mobile = vp !== DESKTOP;
  test.describe(`${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, isMobile: mobile, hasTouch: mobile });

    test('#35 service chips fit, do not overlap and select by tap and keyboard', async ({ page }) => {
      await open(page);
      const row = await openProjectForm(page);
      const chips = row.locator('.chip');
      // AI Consulting is booked through Calendly, so the project form offers the other two
      await expect(chips).toHaveCount(2);
      await expect(row.locator('input[value="AI Consulting"]')).toHaveCount(0);

      const boxes = await chips.evaluateAll((els) => els.map((label) => {
        const span = label.querySelector('span');
        const r = span.getBoundingClientRect();
        return {
          text: span.textContent,
          left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height,
          overflowX: span.scrollWidth - span.clientWidth,
          rowRight: label.parentElement.getBoundingClientRect().right,
          rowLeft: label.parentElement.getBoundingClientRect().left,
        };
      }));
      for (const b of boxes) {
        expect(b.overflowX, `${b.text} text spills out of its pill`).toBeLessThanOrEqual(0);
        expect(b.left).toBeGreaterThanOrEqual(b.rowLeft - 0.5);
        expect(b.right).toBeLessThanOrEqual(b.rowRight + 0.5);
        expect(b.height, `${b.text} touch target`).toBeGreaterThanOrEqual(44);
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], c = boxes[j];
          const overlap = a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5;
          expect(overlap, `${a.text} overlaps ${c.text}`).toBe(false);
        }
      }
      if (vp.width <= 620) {
        // one service per row on phones
        expect(new Set(boxes.map((b) => Math.round(b.left))).size).toBe(1);
      }

      // tapping each pill checks exactly its own radio
      const radios = row.locator('input[type="radio"]');
      for (let i = 0; i < boxes.length; i++) {
        const span = chips.nth(i).locator('span');
        // centre it in the dialog's scroll area, clear of the sticky flow bar
        await span.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        expect(await hitsSelf(chips.nth(i))).toBe(true);
        // the label is the control a finger lands on (its radio covers the pill)
        if (mobile) await chips.nth(i).tap(); else await chips.nth(i).click();
        await expect(radios.nth(i)).toBeChecked();
        expect(await row.locator('input:checked').count()).toBe(1);
      }
      // arrow keys move the selection like any radio group
      await radios.nth(0).focus();
      await page.keyboard.press('Space');
      await expect(radios.nth(0)).toBeChecked();
      await page.keyboard.press('ArrowDown');
      await expect(radios.nth(1)).toBeChecked();
      await expect(radios.nth(1)).toBeFocused();
    });

    test('#33 the whole hero CTA sits above the ticker and takes the tap', async ({ page }) => {
      await open(page);
      await scrollToY(page, 0);
      const m = await page.evaluate(() => {
        const cta = document.querySelector('.hero-cta').getBoundingClientRect();
        const tick = document.querySelector('.ticker').getBoundingClientRect();
        const word = document.querySelector('.hero-word').getBoundingClientRect();
        return { cta: { top: cta.top, bottom: cta.bottom, left: cta.left, right: cta.right }, tickTop: tick.top, wordTop: word.top, vw: innerWidth, padded: document.getElementById('hero-inner').style.paddingBottom };
      });
      expect(m.cta.top).toBeGreaterThanOrEqual(0);
      expect(m.cta.left).toBeGreaterThanOrEqual(0);
      expect(m.cta.right).toBeLessThanOrEqual(m.vw);
      expect(m.cta.bottom, 'button runs under the ticker').toBeLessThanOrEqual(m.tickTop);
      expect(m.wordTop, 'wordmark pushed off the top').toBeGreaterThanOrEqual(0);
      // every part of the button answers a tap, not just its centre
      const corners = await page.locator('.hero-cta').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const pts = [[0.5, 0.5], [0.1, 0.2], [0.9, 0.2], [0.1, 0.8], [0.9, 0.8]];
        return pts.every(([x, y]) => {
          const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
          return hit && (hit === el || el.contains(hit));
        });
      });
      expect(corners).toBe(true);
      if (vp === DESKTOP || (vp.height >= 640 && vp.width < 900)) {
        // tall screens keep the original centred layout
        expect(m.padded).toBe('');
      }
    });

    test('#34 the counted team member\'s LinkedIn is the touch target through each step', async ({ page }) => {
      await open(page);
      const top = await page.evaluate(() => {
        let t = 0;
        for (let n = document.getElementById('team'); n; n = n.offsetParent) t += n.offsetTop;
        return t;
      });
      const count = await page.locator('.member').count();
      // the reported spot (0.96 of the first step) plus a spread across every step
      const points = [0.96];
      for (let s = 0; s < count; s++) for (const f of [0.05, 0.3, 0.5, 0.7, 0.96]) points.push(s + f);
      for (const p of points) {
        await scrollToY(page, Math.round(top + p * vp.height));
        const counted = Number(await page.locator('#team-now').textContent());
        expect(counted).toBe(Math.min(count, Math.floor(p) + 1));
        const link = page.locator('.member').nth(counted - 1).locator('.member-link');
        if (await link.count() === 0) continue; // not every member has a LinkedIn
        const box = await link.boundingBox();
        // only check where the link is actually on screen
        if (!box || box.y < 0 || box.y + box.height > vp.height || box.x < 0 || box.x + box.width > vp.width) continue;
        expect(await hitsSelf(link), `step ${p.toFixed(2)}: tap lands on another card`).toBe(true);
        // not just the centre: anywhere a thumb could land on the button
        // (no Playwright click here: its auto-scroll would move the scroll-driven deck)
        const everywhere = await link.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [[0.2, 0.3], [0.8, 0.3], [0.2, 0.7], [0.8, 0.7]].every(([x, y]) => {
            const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
            return hit && (hit === el || el.contains(hit));
          });
        });
        expect(everywhere, `step ${p.toFixed(2)}: part of the button is covered`).toBe(true);
      }
      // at the reported spot the link must be on screen, not skipped
      await scrollToY(page, Math.round(top + 0.96 * vp.height));
      const jack = page.locator('.member').nth(0).locator('.member-link');
      await expect(jack).toBeInViewport();
      expect(await hitsSelf(jack)).toBe(true);
    });

    test('#36 small upward scrolls add up and bring the tucked menu back', async ({ page }) => {
      await open(page);
      const menu = page.locator('.menu');
      const tuckable = vp.width <= 900;
      await scrollToY(page, 0);
      await page.evaluate(async () => {
        for (let y = 20; y <= 480; y += 20) {
          window.scrollTo({ top: y, behavior: 'instant' });
          await new Promise((r) => setTimeout(r, 20));
        }
      });
      await frames(page);
      if (!tuckable) {
        await expect(menu).not.toHaveClass(/is-tucked/);
        return;
      }
      await expect(menu).toHaveClass(/is-tucked/);
      await expect(page.locator('#menu-btn')).toHaveCSS('pointer-events', 'none');

      // one 4px nudge is not enough to bring it back
      await page.evaluate(() => window.scrollBy({ top: -4, behavior: 'instant' }));
      await frames(page);
      await expect(menu).toHaveClass(/is-tucked/);

      // ten 4px steps, 40ms apart, are
      await page.evaluate(async () => {
        for (let i = 0; i < 10; i++) {
          window.scrollBy({ top: -4, behavior: 'instant' });
          await new Promise((r) => setTimeout(r, 40));
        }
      });
      await frames(page);
      await expect(menu).not.toHaveClass(/is-tucked/);
      await expect(page.locator('#menu-btn')).toHaveCSS('pointer-events', 'auto');

      // scrolling down again tucks it, and the top zone always shows it
      await scrollToY(page, 700);
      await scrollToY(page, 760);
      await expect(menu).toHaveClass(/is-tucked/);
      await scrollToY(page, 100);
      await expect(menu).not.toHaveClass(/is-tucked/);

      // keyboard focus brings it back while tucked
      await scrollToY(page, 700);
      await scrollToY(page, 760);
      await expect(menu).toHaveClass(/is-tucked/);
      await page.locator('#menu-btn').focus();
      await expect(menu).not.toHaveClass(/is-tucked/);
      await page.keyboard.press('Enter');
      await expect(page.locator('#menu-btn')).toHaveAttribute('aria-expanded', 'true');

      // an open menu never tucks, even while scrolling down
      await scrollToY(page, 900);
      await scrollToY(page, 1000);
      await expect(menu).not.toHaveClass(/is-tucked/);
      await page.keyboard.press('Escape');
      await expect(page.locator('#menu-btn')).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('#menu-btn')).toBeFocused();
    });
  });
}

test.describe('reduced motion, 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('menu tucks without sliding and comes back on a gradual scroll up', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
      for (let y = 20; y <= 480; y += 20) {
        window.scrollTo({ top: y, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 20));
      }
    });
    await frames(page);
    await expect(page.locator('.menu')).toHaveClass(/is-tucked/);
    await expect(page.locator('#menu-btn')).toHaveCSS('translate', 'none');
    await page.evaluate(async () => {
      for (let i = 0; i < 10; i++) {
        window.scrollBy({ top: -4, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 40));
      }
    });
    await frames(page);
    await expect(page.locator('.menu')).not.toHaveClass(/is-tucked/);
  });

  test('team cards are a still list and every LinkedIn link takes the tap', async ({ page }) => {
    await open(page);
    await expect(page.locator('#team')).not.toHaveClass(/is-scrolly/);
    const links = page.locator('.member-link');
    for (let i = 0; i < await links.count(); i++) {
      await links.nth(i).scrollIntoViewIfNeeded();
      await frames(page);
      expect(await hitsSelf(links.nth(i))).toBe(true);
    }
  });

  test('hero CTA stays above the ticker', async ({ page }) => {
    await open(page);
    const ok = await page.evaluate(() => document.querySelector('.hero-cta').getBoundingClientRect().bottom <= document.querySelector('.ticker').getBoundingClientRect().top);
    expect(ok).toBe(true);
  });
});

// #33 on other short landscape phones
for (const [w, h] of [[667, 375], [740, 360], [844, 390]]) {
  test.describe(`landscape ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    test('hero CTA is whole, on screen and above the ticker', async ({ page }) => {
      await open(page);
      const m = await page.evaluate(() => {
        const cta = document.querySelector('.hero-cta').getBoundingClientRect();
        return { top: cta.top, bottom: cta.bottom, tick: document.querySelector('.ticker').getBoundingClientRect().top, word: document.querySelector('.hero-word').getBoundingClientRect().top };
      });
      expect(m.top).toBeGreaterThanOrEqual(0);
      expect(m.bottom).toBeLessThanOrEqual(m.tick);
      expect(m.word).toBeGreaterThanOrEqual(0);
      expect(await hitsSelf(page.locator('.hero-cta'))).toBe(true);
    });
  });
}

// AI Consulting page books through the Calendly inline widget. Calendly itself is
// blocked here so the test never depends on a third-party network call.
for (const [w, h, mobile] of [[320, 640, true], [390, 844, true], [932, 430, true], [1440, 900, false]]) {
  test.describe(`consulting booking ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile });
    test('Calendly widget is in place and fits the screen', async ({ page }) => {
      await page.route(/calendly\.com/, (route) => route.abort());
      await open(page, '/consulting.html');
      const widget = page.locator('#book .calendly-inline-widget');
      await expect(widget).toHaveCount(1);
      await expect(widget).toHaveAttribute('data-url', CALENDLY_URL);
      await expect(page.locator('script[src="https://assets.calendly.com/assets/external/widget.js"]')).toHaveCount(1);
      // the old on-page calendar is gone, so there is one way to book here
      await expect(page.locator('#booking')).toHaveCount(0);
      await widget.scrollIntoViewIfNeeded();
      const box = await widget.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(w);
      expect(box.height).toBeGreaterThanOrEqual(700);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      // both "book" buttons above it still lead here
      await expect(page.locator('a[href="#book"]')).toHaveCount(2);
    });
  });
}

// Every way to book AI Consulting goes through Calendly. A stand-in for Calendly's
// script records what the page asks it to draw, so no real network call is made.
const PAGES = ['index.html', 'sites-and-apps.html', 'consulting.html', 'ai-agents.html', 'software.html', 'work.html', 'ai-readiness.html'];
const FAKE_CALENDLY = `window.Calendly = { calls: [], initInlineWidget(o) {
  this.calls.push(o.url);
  const f = document.createElement('iframe'); f.className = 'fake-calendly'; f.style.cssText = 'width:100%;height:100%;border:0';
  o.parentElement.appendChild(f);
} };`;

for (const [w, h, mobile] of [[320, 640, true], [390, 844, true], [932, 430, true], [1440, 900, false]]) {
  test.describe(`consulting booking in the start flow ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile });

    test('Work with us → AI Consulting opens Calendly, not a form', async ({ page }) => {
      await page.route(/calendly\.com/, (route) => route.request().url() === CALENDLY_SRC
        ? route.fulfill({ contentType: 'text/javascript', body: FAKE_CALENDLY })
        : route.abort());
      await open(page);
      // nothing from Calendly is loaded until someone asks to book
      expect(await page.evaluate(() => !!window.Calendly)).toBe(false);
      await page.locator('.hero-cta').click();
      const card = page.locator('[data-pick="AI Consulting"]');
      if (mobile) await card.tap(); else await card.click();
      const step = page.locator('.flow-step[data-step="book"]');
      await expect(step).toBeVisible();
      await expect(step.locator('form')).toHaveCount(0);
      await expect(step.locator('.fake-calendly')).toHaveCount(1);
      expect(await page.evaluate(() => window.Calendly.calls)).toEqual([CALENDLY_URL]);
      await page.waitForFunction(() => document.getAnimations().every((a) =>
        a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
      const box = await step.locator('.flow-calendly').boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(w);
      expect(box.height).toBeGreaterThanOrEqual(700);
      // back out and in again: drawn once, not stacked
      await step.locator('[data-flow-back]').click();
      await page.locator('[data-pick="AI Consulting"]').click();
      await expect(step.locator('.fake-calendly')).toHaveCount(1);
      // Escape closes the flow and hands focus back to the button that opened it
      await page.keyboard.press('Escape');
      await expect(page.locator('#startflow')).not.toHaveAttribute('open', '');
      await expect(page.locator('.hero-cta')).toBeFocused();
    });

    test('if Calendly is unreachable the step says so plainly', async ({ page }) => {
      await page.route(/calendly\.com/, (route) => route.abort());
      await open(page);
      await page.locator('.hero-cta').click();
      await page.locator('[data-pick="AI Consulting"]').click();
      await expect(page.locator('.flow-calendly')).toContainText('didn’t load');
    });
  });
}

test('no page has the old booking form or a quote request for AI Consulting', async ({ page }) => {
  await page.route(/calendly\.com/, (route) => route.abort());
  for (const path of PAGES) {
    await page.goto('/' + path);
    await expect(page.locator('form[data-form="Book a call for AI consulting"]'), path).toHaveCount(0);
    await expect(page.locator('[data-calendar]'), path).toHaveCount(0);
    await expect(page.locator('input[name="What do you need"][value="AI Consulting"]'), path).toHaveCount(0);
    await expect(page.locator('.flow-calendly'), path).toHaveAttribute('data-url', CALENDLY_URL);
  }
});

// Hero sticker trail on touch: a finger drag draws stickers along its path while
// the page still scrolls, and a tap pops a ring. Real touch input goes through
// the DevTools protocol, so the browser treats the drag as a scroll gesture.
async function touchDrag(page, from, to, steps = 14) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps, y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function quietHero(page) {
  await open(page);
  // let the opening sweep finish and its stickers clear
  await page.waitForFunction(() => document.getElementById('trail').childElementCount === 0, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.__stickers = [];
    new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => window.__stickers.push({
      burst: n.classList.contains('is-burst'),
      x: parseFloat(n.style.getPropertyValue('--x')), y: parseFloat(n.style.getPropertyValue('--y')),
    })))).observe(document.getElementById('trail'), { childList: true });
  });
}

for (const [w, h] of [[390, 844], [360, 800]]) {
  test.describe(`touch trail ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });

    test('a finger drag draws a trail and the page still scrolls', async ({ page }) => {
      await quietHero(page);
      const before = await page.evaluate(() => scrollY);
      // a diagonal swipe up through the open sky above the wordmark
      await touchDrag(page, { x: w * 0.12, y: h * 0.45 }, { x: w * 0.88, y: h * 0.12 });
      await frames(page);
      const stickers = await page.evaluate(() => window.__stickers);
      expect(stickers.filter((s) => !s.burst).length, 'stickers along the drag').toBeGreaterThanOrEqual(4);
      expect(stickers.filter((s) => s.burst).length, 'a drag is not a tap').toBe(0);
      // the trail followed the finger: stickers spread across the swipe, left to right
      const xs = stickers.map((s) => s.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(w * 0.4);
      expect(await page.evaluate(() => scrollY), 'the drag still scrolls the page').toBeGreaterThan(before + 50);
    });

    test('a tap pops a ring of stickers, but not on the button', async ({ page }) => {
      await quietHero(page);
      await page.touchscreen.tap(w * 0.5, h * 0.2);
      await frames(page, 4);
      let stickers = await page.evaluate(() => window.__stickers);
      expect(stickers.filter((s) => s.burst).length, 'ring around the tap').toBeGreaterThanOrEqual(3);
      expect(stickers.filter((s) => !s.burst).length, 'one lands under the finger').toBe(1);
      // tapping Work with us opens the flow and lays no stickers
      await page.waitForFunction(() => document.getElementById('trail').childElementCount === 0, null, { timeout: 8000 });
      await page.evaluate(() => { window.__stickers = []; });
      await page.locator('.hero-cta').tap();
      await expect(page.locator('#startflow')).toHaveAttribute('open', '');
      stickers = await page.evaluate(() => window.__stickers);
      expect(stickers.length).toBe(0);
    });
  });
}

test.describe('mouse trail, desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('moving the mouse over the hero still draws the trail', async ({ page }) => {
    await quietHero(page);
    await page.mouse.move(150, 120);
    await page.mouse.move(1300, 160, { steps: 20 });
    await frames(page);
    const stickers = await page.evaluate(() => window.__stickers);
    expect(stickers.length).toBeGreaterThanOrEqual(6);
    expect(stickers.filter((s) => s.burst).length).toBe(0);
  });
});
