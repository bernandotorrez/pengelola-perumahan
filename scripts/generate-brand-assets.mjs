// Regenerates every SatuPagar brand raster from the master SVG mark.
// Run: node scripts/generate-brand-assets.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const pub = (p) => resolve(root, 'public', p);

const GRADIENT = `<defs><linearGradient id="bg" x1="8" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#14A688"/><stop offset="1" stop-color="#075543"/></linearGradient></defs>`;

// The fence artwork, drawn on a 64x64 grid. Artwork bounds: x 8-56, y 11.5-52.
const FENCE = `
  <rect x="8" y="35" width="48" height="4.5" rx="2.25" fill="#BFE9DD"/>
  <rect x="8" y="43.5" width="48" height="4.5" rx="2.25" fill="#BFE9DD"/>
  <path fill="#FFFFFF" d="M11 29.5 14 25.5 17 29.5V52H11z"/>
  <path fill="#FFFFFF" d="M20 24.5 23 20 26 24.5V52H20z"/>
  <path fill="#F4A582" d="M29 17 32 11.5 35 17V52H29z"/>
  <path fill="#FFFFFF" d="M38 24.5 41 20 44 24.5V52H38z"/>
  <path fill="#FFFFFF" d="M47 29.5 50 25.5 53 29.5V52H47z"/>`;

const scaled = (s) => `<g transform="translate(32 32) scale(${s}) translate(-32 -31.75)">${FENCE}</g>`;

// Rounded tile (favicon, install icons that are shown as-is).
const tileSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${GRADIENT}<rect width="64" height="64" rx="15" fill="url(#bg)"/>${FENCE}</svg>`;
// Full-bleed square; the OS applies its own mask (apple-touch-icon, maskable).
const bleedSvg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${GRADIENT}<rect width="64" height="64" fill="url(#bg)"/>${scaled(s)}</svg>`;

const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <defs><linearGradient id="og" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#0B7A64"/><stop offset="1" stop-color="#043A30"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#og)"/>
  <g transform="translate(96 187) scale(3.6)">${GRADIENT}<rect width="64" height="64" rx="15" fill="#FFFFFF" fill-opacity=".12"/>${FENCE}</g>
  <text x="372" y="318" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="108" font-weight="800" fill="#FFFFFF">SatuPagar</text>
  <text x="376" y="392" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="40" font-weight="500" fill="#CCEAE0">Satu pagar, satu kebersamaan.</text>
</svg>`;

writeFileSync(pub('favicon.svg'), `${tileSvg}\n`);

const browser = await chromium.launch();
const render = async (svg, size, file, height = size) => {
  const page = await browser.newPage({ viewport: { width: size, height }, deviceScaleFactor: 1 });
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${height}px">${svg.replace('<svg ', `<svg width="${size}" height="${height}" `)}</div></body></html>`,
  );
  await page.screenshot({ path: pub(file), omitBackground: true });
  await page.close();
};

mkdirSync(pub('icons'), { recursive: true });
await render(tileSvg, 192, 'icons/icon-192.png');
await render(tileSvg, 512, 'icons/icon-512.png');
await render(bleedSvg(0.78), 512, 'icons/maskable-512.png');
await render(bleedSvg(0.86), 180, 'icons/apple-touch-icon.png');
await render(tileSvg, 32, 'icons/favicon-32.png');
await render(tileSvg, 48, 'icons/favicon-48.png');
await render(ogSvg, 1200, 'og-image.png', 630);
await browser.close();

// favicon.ico: a PNG-in-ICO container holding the 32px and 48px images.
import { readFileSync } from 'node:fs';
const images = [32, 48].map((s) => ({ s, data: readFileSync(pub(`icons/favicon-${s}.png`)) }));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = 6 + images.length * 16;
const entries = images.map(({ s, data }) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(s, 0);
  e.writeUInt8(s, 1);
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(data.length, 8);
  e.writeUInt32LE(offset, 12);
  offset += data.length;
  return e;
});
writeFileSync(pub('favicon.ico'), Buffer.concat([header, ...entries, ...images.map((i) => i.data)]));
console.log('SatuPagar brand assets generated.');
