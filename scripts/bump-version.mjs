import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextVersion = process.argv[2]?.trim();

if (!nextVersion || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(nextVersion)) {
  console.error('Usage: pnpm version:bump <x.y.z>');
  process.exit(1);
}

const jsonFiles = [
  'package.json',
  'apps/client/package.json',
  'apps/client/src-tauri/tauri.conf.json',
];

for (const rel of jsonFiles) {
  const full = path.join(root, rel);
  const data = JSON.parse(fs.readFileSync(full, 'utf8'));
  data.version = nextVersion;
  fs.writeFileSync(full, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`[version:bump] ${rel} -> ${nextVersion}`);
}

const protoPath = path.join(root, 'packages/protocol/src/index.ts');
const proto = fs.readFileSync(protoPath, 'utf8').replace(
  /export const CLIENT_VERSION = '[^']*';/,
  `export const CLIENT_VERSION = '${nextVersion}';`
);
fs.writeFileSync(protoPath, proto, 'utf8');
console.log(`[version:bump] packages/protocol/src/index.ts -> ${nextVersion}`);

const cargoPath = path.join(root, 'apps/client/src-tauri/Cargo.toml');
const cargo = fs.readFileSync(cargoPath, 'utf8').replace(
  /^version = "[^"]*"/m,
  `version = "${nextVersion}"`
);
fs.writeFileSync(cargoPath, cargo, 'utf8');
console.log(`[version:bump] apps/client/src-tauri/Cargo.toml -> ${nextVersion}`);
