import fs from 'node:fs';
import path from 'node:path';

const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

const SETS = [
  {
    name: 'chessnut',
    urls: (code) => [
      `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/chessnut/${code}.svg`,
      `https://raw.githubusercontent.com/LexLuengas/chessnut-pieces/master/svg/${code}.svg`,
    ],
  },
  {
    name: 'cburnett',
    urls: (code) => [
      `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/cburnett/${code}.svg`,
    ],
  },
  {
    name: 'kosal',
    urls: (code) => [
      `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/kosal/${code}.svg`,
    ],
  },
];

async function fetchSvg(urls) {
  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status} for ${url}`);
        continue;
      }
      const text = await res.text();
      if (!text.includes('<svg') || text.length < 200) {
        lastErr = new Error(`Invalid SVG payload from ${url} (len=${text.length})`);
        continue;
      }
      return text;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('Failed to fetch SVG');
}

async function main() {
  const baseDir = path.resolve('apps/client/public/pieces');
  for (const set of SETS) {
    const dir = path.join(baseDir, set.name);
    fs.mkdirSync(dir, { recursive: true });
    for (const code of PIECE_CODES) {
      const svg = await fetchSvg(set.urls(code));
      const dest = path.join(dir, `${code}.svg`);
      fs.writeFileSync(dest, svg, 'utf8');
    }
    console.log(`Fetched & validated ${PIECE_CODES.length} SVGs for set "${set.name}"`);
  }
}

main().catch((err) => {
  console.error('fetch-pieces failed:', err);
  process.exit(1);
});
