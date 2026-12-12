// Release check (spec §16): extract Gut_Feeling_itch.zip into a fresh temporary directory and serve
// it over a plain static HTTP server (never file://), exactly as itch.io serves an HTML upload.
// Dependency-free: a minimal ZIP reader (stored/deflate) built on node:zlib, and node:http.
//
//   node scripts/serve-zip.mjs [--zip Gut_Feeling_itch.zip] [--port 4180] [--check]
//
// --check only extracts and validates the archive layout (index.html at the root, relative asset
// URLs, nothing outside the root) and exits.
import { createServer } from 'node:http';
import { inflateRawSync, crc32 } from 'node:zlib';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize, extname, dirname, sep } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const zipPath = arg('zip', 'Gut_Feeling_itch.zip');
const port = Number(arg('port', '4180'));
const checkOnly = args.includes('--check');

if (!existsSync(zipPath)) {
  console.error(`${zipPath} not found — run \`npm run build && npm run zip\` first.`);
  process.exit(1);
}

/** Read every entry of a ZIP file through its central directory. */
function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a ZIP file (no end-of-central-directory record)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('corrupt central directory');
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`corrupt local header for ${name}`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const body = buf.subarray(start, start + csize);
    const data = method === 0 ? Buffer.from(body) : method === 8 ? inflateRawSync(body) : null;
    if (!data) throw new Error(`unsupported compression ${method} for ${name}`);
    if (data.length !== usize || (crc32(data) >>> 0) !== crc) throw new Error(`CRC/size mismatch for ${name}`);
    entries.push({ name, data });
  }
  return entries;
}

const entries = readZip(readFileSync(zipPath));
const dir = mkdtempSync(join(tmpdir(), 'gut-feeling-itch-'));
for (const e of entries) {
  if (e.name.endsWith('/')) continue;
  const target = normalize(join(dir, e.name));
  if (!target.startsWith(dir + sep) || e.name.startsWith('/') || e.name.includes('..')) throw new Error(`unsafe path in archive: ${e.name}`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, e.data);
}
const names = entries.map((e) => e.name);
if (!names.includes('index.html')) throw new Error('index.html is not at the archive root');
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const absolute = [...html.matchAll(/(?:src|href)="(\/[^"]*|https?:[^"]*)"/g)].map((m) => m[1]);
if (absolute.length) throw new Error(`index.html references non-relative URLs: ${absolute.join(', ')}`);
const bytes = entries.reduce((n, e) => n + e.data.length, 0);
console.log(`[serve-zip] ${zipPath}: ${entries.length} files, ${(statSync(zipPath).size / 1024).toFixed(1)} KiB compressed, ${(bytes / 1024).toFixed(1)} KiB extracted → ${dir}`);
for (const n of names) console.log(`[serve-zip]   ${n}`);
if (checkOnly) process.exit(0);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.txt': 'text/plain' };
createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = normalize(join(dir, rel));
  if (!file.startsWith(dir + sep) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
}).listen(port, '127.0.0.1', () => console.log(`[serve-zip] serving the extracted ZIP at http://127.0.0.1:${port}/`));
