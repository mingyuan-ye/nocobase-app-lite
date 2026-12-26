import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

import brand from '../../branding/brand.json' with { type: 'json' };

function read(file: string) {
  return readFileSync(path.resolve(import.meta.dirname, '../..', file));
}

function checkPng(data: Buffer, size: number) {
  expect(data.toString('ascii', 1, 4)).toBe('PNG');
  expect(data.readUInt32BE(16)).toBe(size);
  expect(data.readUInt32BE(20)).toBe(size);
}

it('ships the source mark and all three favicon sizes', () => {
  expect(read('public/assets/favicon.svg')).toEqual(read('branding/icon.svg'));
  const ico = read('public/assets/favicon.ico');
  expect(ico.readUInt16LE(2)).toBe(1);
  expect(ico.readUInt16LE(4)).toBe(3);
  for (const [i, size] of [16, 32, 48].entries()) {
    const entry = 6 + i * 16;
    expect([ico[entry], ico[entry + 1]]).toEqual([size, size]);
    const offset = ico.readUInt32LE(entry + 12);
    checkPng(ico.subarray(offset, offset + ico.readUInt32LE(entry + 8)), size);
  }
});

it('keeps the installable icons and launch URL relative to the application mount', () => {
  const manifest = JSON.parse(read('public/assets/manifest.json').toString());
  expect(manifest).toMatchObject({
    name: brand.name,
    description: brand.subtitle,
    theme_color: brand.themeColor,
    scope: '../',
    start_url: '../',
    icons: [
      { sizes: '192x192' },
      { sizes: '512x512' },
      { sizes: '512x512', purpose: 'maskable' },
    ],
  });
  const manifestUrl = new URL('https://example.org/main/assets/manifest.json');
  expect(new URL(manifest.start_url, manifestUrl).pathname).toBe('/main/');
  for (const { src, sizes } of manifest.icons) {
    const iconUrl = new URL(src, manifestUrl);
    expect(iconUrl.pathname).toBe('/main/assets/' + src);
    checkPng(read('public/assets/' + src), Number.parseInt(sizes, 10));
  }
  checkPng(read('public/assets/apple-touch-icon.png'), 180);
});
