import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function readFlag(name) {
  const idx = args.indexOf(name);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1].trim();
  const eq = args.find((a) => a.startsWith(`${name}=`));
  return eq ? eq.slice(name.length + 1).trim() : null;
}

const repo = readFlag('--repo');
const serverUrl = readFlag('--server');

if (!repo && !serverUrl) {
  console.error('Usage: pnpm release:config -- --repo <owner/repo> --server <wss://your-server.example>');
  process.exit(1);
}

if (repo) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    console.error(`Invalid --repo "${repo}". Expected format: owner/repo`);
    process.exit(1);
  }
  const tauriConfPath = path.join(root, 'apps/client/src-tauri/tauri.conf.json');
  const conf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
  conf.plugins ??= {};
  conf.plugins.updater ??= {};
  conf.plugins.updater.endpoints = [
    `https://github.com/${repo}/releases/latest/download/latest.json`,
  ];
  fs.writeFileSync(tauriConfPath, JSON.stringify(conf, null, 2) + '\n', 'utf8');
  console.log(`[release:config] Updated updater endpoint -> https://github.com/${repo}/releases/latest/download/latest.json`);
}

if (serverUrl) {
  if (!/^wss?:\/\/.+/.test(serverUrl)) {
    console.error(`Invalid --server "${serverUrl}". Expected ws:// or wss:// URL`);
    process.exit(1);
  }
  const normalized = serverUrl.replace(/\/+$/, '');
  const protoPath = path.join(root, 'packages/protocol/src/index.ts');
  let proto = fs.readFileSync(protoPath, 'utf8');
  const next = proto.replace(
    /export const DEFAULT_SERVER_URL = '[^']*';/,
    `export const DEFAULT_SERVER_URL = '${normalized}';`
  );
  if (next === proto && !proto.includes(`'${normalized}'`)) {
    console.error('[release:config] Could not find DEFAULT_SERVER_URL in packages/protocol/src/index.ts');
    process.exit(1);
  }
  fs.writeFileSync(protoPath, next, 'utf8');
  console.log(`[release:config] Updated DEFAULT_SERVER_URL -> ${normalized}`);
}
