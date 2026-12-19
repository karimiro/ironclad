import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const publicDir = path.join(root, 'public');
const iconsDir = path.join(publicDir, 'icons');

const SHIELD = 'M256 74 L412 134 V268 C412 364 340 420 256 450 C172 420 100 364 100 268 V134 Z';
const CHECK = 'M196 264 L238 306 L320 214';

function buildSvg({ rounded, scale, idPrefix }) {
  const bgShape = rounded
    ? `<rect width="512" height="512" rx="116" fill="url(#${idPrefix}bg)"/>`
    : `<rect width="512" height="512" fill="url(#${idPrefix}bg)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="${idPrefix}bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0d1b2e"/>
      <stop offset="0.55" stop-color="#081420"/>
      <stop offset="1" stop-color="#04120e"/>
    </linearGradient>
    <radialGradient id="${idPrefix}glow" cx="0.5" cy="0.36" r="0.55">
      <stop offset="0" stop-color="#34d399" stop-opacity="0.34"/>
      <stop offset="1" stop-color="#34d399" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${idPrefix}shield" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0" stop-color="#6ee7d3"/>
      <stop offset="0.5" stop-color="#34d399"/>
      <stop offset="1" stop-color="#0fa37a"/>
    </linearGradient>
    <linearGradient id="${idPrefix}shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/>
      <stop offset="0.5" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <filter id="${idPrefix}shadow" x="-30%" y="-30%" width="160%" height="170%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000000" flood-opacity="0.45"/>
    </filter>
  </defs>
  ${bgShape}
  <circle cx="256" cy="236" r="230" fill="url(#${idPrefix}glow)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)" filter="url(#${idPrefix}shadow)">
    <path d="${SHIELD}" fill="url(#${idPrefix}shield)"/>
    <path d="${SHIELD}" fill="url(#${idPrefix}shine)"/>
    <path d="${SHIELD}" fill="none" stroke="#ffffff" stroke-opacity="0.28" stroke-width="3"/>
    <path d="${CHECK}" fill="none" stroke="#04231b" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;
}

const roundedSvg = buildSvg({ rounded: true, scale: 0.92, idPrefix: 'r' });
const fullBleedSvg = buildSvg({ rounded: false, scale: 0.76, idPrefix: 'm' });

await mkdir(iconsDir, { recursive: true });
await writeFile(path.join(publicDir, 'favicon.svg'), roundedSvg, 'utf8');

const jobs = [
  [roundedSvg, 192, path.join(iconsDir, 'icon-192.png')],
  [roundedSvg, 512, path.join(iconsDir, 'icon-512.png')],
  [fullBleedSvg, 512, path.join(iconsDir, 'icon-maskable-512.png')],
  [fullBleedSvg, 180, path.join(publicDir, 'apple-touch-icon.png')],
];

for (const [svg, size, target] of jobs) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(target);
  console.log(`generated ${path.relative(root, target)} (${size}x${size})`);
}
