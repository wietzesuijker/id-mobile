// Draws every icon file from one mark: node scripts/icons.mjs
import { chromium } from '@playwright/test';

const PINK = '#ff9bb8';
const INK = '#20151a';
const WING = 'M498 600C470 480 440 330 300 300C190 280 150 380 180 470C205 545 280 590 360 590C290 610 250 670 280 730C320 800 470 770 498 640Z';

/** A butterfly of two equal halves, as two people who reach the same name. */
const mark = (ink, scale) => `
  <mask id="spots"><rect width="1024" height="1024" fill="#fff"/><circle cx="300" cy="430" r="48"/><circle cx="724" cy="430" r="48"/></mask>
  <g transform="translate(512 512) scale(${scale}) translate(-512 -528)" fill="${ink}" mask="url(#spots)">
    <path d="${WING}"/><path d="${WING}" transform="translate(1024 0) scale(-1 1)"/>
  </g>`;

// Android cuts the outer third off the two layers, so the mark is smaller there.
const FILES = [
  ['assets/icon.png', 1024, PINK, INK, 1.12],
  ['assets/icon-foreground.png', 1024, null, INK, 0.76],
  ['assets/icon-monochrome.png', 1024, null, '#fff', 0.76],
  ['assets/favicon.png', 64, PINK, INK, 1.25],
  ['public/icon-192.png', 192, PINK, INK, 0.95],
  ['public/icon-512.png', 512, PINK, INK, 0.95],
];

const browser = await chromium.launch();
for (const [path, size, ground, ink, scale] of FILES) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:${ground ?? 'transparent'}"><svg style="display:block" width="${size}" height="${size}" viewBox="0 0 1024 1024">${mark(ink, scale)}</svg>`);
  await page.screenshot({ path, omitBackground: ground === null });
  await page.close();
}
await browser.close();
