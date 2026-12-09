import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('apps/client/src-tauri/icons');
fs.mkdirSync(outDir, { recursive: true });

// CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  // Matte Deep Slate (#15171A) rounded square + subtle rim (#2E333C) + Warm Brass (#C89B4B) crown
  const radius = size * 0.2;
  const pad = size * 0.04;
  const crownPoly = [
    [0.24, 0.72],
    [0.2, 0.34],
    [0.37, 0.5],
    [0.5, 0.25],
    [0.63, 0.5],
    [0.8, 0.34],
    [0.76, 0.72],
  ];

  const putPixel = (x, y, r, g, b, a) => {
    const idx = (y * size + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Signed distance to rounded rect
      const cx = Math.abs(x + 0.5 - size / 2) - (size / 2 - pad - radius);
      const cy = Math.abs(y + 0.5 - size / 2) - (size / 2 - pad - radius);
      const dist =
        Math.hypot(Math.max(cx, 0), Math.max(cy, 0)) +
        Math.min(Math.max(cx, cy), 0) -
        radius;

      if (dist > 0.75) {
        putPixel(x, y, 0, 0, 0, 0);
        continue;
      }

      const edgeAlpha = Math.max(0, Math.min(1, 0.75 - dist));
      // Subtle rim highlight inside border
      const isBorder = dist > -Math.max(1.5, size * 0.035);
      let r = isBorder ? 46 : 21;
      let g = isBorder ? 51 : 23;
      let b = isBorder ? 60 : 26;

      // Sub-pixel AA 2x2 for crisp brass crown & base bar
      let crownHits = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const nx = (x + 0.25 + sx * 0.5) / size;
          const ny = (y + 0.25 + sy * 0.5) / size;
          const inCrown = pointInPolygon(nx, ny, crownPoly);
          const inBase = nx >= 0.25 && nx <= 0.75 && ny >= 0.755 && ny <= 0.82;
          if (inCrown || inBase) crownHits++;
        }
      }

      if (crownHits > 0) {
        const t = crownHits / 4;
        r = Math.round(r * (1 - t) + 200 * t);
        g = Math.round(g * (1 - t) + 155 * t);
        b = Math.round(b * (1 - t) + 75 * t);
      }

      putPixel(x, y, r, g, b, Math.round(edgeAlpha * 255));
    }
  }
  return rgba;
}

function encodeIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffersWithSizes.map((p) => p.png)]);
}

const sizes = [
  { file: '32x32.png', size: 32 },
  { file: '128x128.png', size: 128 },
  { file: '128x128@2x.png', size: 256 },
  { file: 'icon.png', size: 256 },
];

const pngBySize = new Map();
for (const item of sizes) {
  if (!pngBySize.has(item.size)) {
    const rgba = renderIconRgba(item.size);
    pngBySize.set(item.size, encodePng(item.size, item.size, rgba));
  }
  fs.writeFileSync(path.join(outDir, item.file), pngBySize.get(item.size));
}

const icoSizes = [16, 32, 48, 256];
const icoInputs = icoSizes.map((s) => ({
  size: s,
  png: pngBySize.get(s) ?? encodePng(s, s, renderIconRgba(s)),
}));
fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeIco(icoInputs));
console.log('Generated Chesu icons in', outDir);
