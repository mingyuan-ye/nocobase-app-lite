import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import brand from '../branding/brand.json' with { type: 'json' };

const { name, subtitle, themeColor } = brand;
if (
  !name?.trim() ||
  !subtitle?.trim() ||
  !/^#[0-9a-f]{6}$/iu.test(themeColor)
) {
  throw new Error(
    'Expected name, subtitle and themeColor (#RRGGBB) in branding/brand.json',
  );
}
const svg = readFileSync('branding/icon.svg');
const icon = new Resvg(svg);
if (icon.width !== icon.height)
  throw new Error('branding/icon.svg must be square');

function png(size) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: size } })
    .render()
    .asPng();
}

// An ICO directory has one 16-byte entry per PNG, with offsets from the start of the file.
function favicon(sizes) {
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  const images = sizes.map((size, i) => {
    const image = png(size);
    const entry = 6 + i * 16;
    header[entry] = header[entry + 1] = size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
    return image;
  });
  return Buffer.concat([header, ...images]);
}

// The entire 288px square fits inside the maskable safe circle (80% of 512px).
const maskable =
  new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="512" height="512">
  <rect width="512" height="512" fill="${themeColor}"/>
  <image x="112" y="112" width="288" height="288" xlink:href="data:image/png;base64,${png(288).toString('base64')}"/>
</svg>`)
    .render()
    .asPng();

writeFileSync('public/assets/favicon.svg', svg);
writeFileSync('public/assets/favicon.ico', favicon([16, 32, 48]));
writeFileSync('public/assets/apple-touch-icon.png', png(180));
writeFileSync('public/assets/icon-192.png', png(192));
writeFileSync('public/assets/logo-mark.png', png(512));
writeFileSync('public/assets/maskable-512.png', maskable);

const manifest = {
  name,
  short_name: name,
  description: subtitle,
  start_url: './',
  scope: './',
  display: 'standalone',
  theme_color: themeColor,
  background_color: themeColor,
  icons: [
    { src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'assets/logo-mark.png', sizes: '512x512', type: 'image/png' },
    {
      src: 'assets/maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};
writeFileSync(
  'public/manifest.webmanifest',
  JSON.stringify(manifest, null, 2) + '\n',
);
