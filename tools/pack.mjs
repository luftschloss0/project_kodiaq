// Kullanım:
//   KODIAQ_CODE=xxxx node tools/pack.mjs pack   <kaynak.html>   -> index.html üretir
//   KODIAQ_CODE=xxxx node tools/pack.mjs unpack <hedef.html>    -> index.html içeriğini açıp hedefe yazar
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [mode, file] = process.argv.slice(2);
const code = process.env.KODIAQ_CODE;
if (!code || !['pack', 'unpack'].includes(mode) || !file) {
  console.error('Usage: KODIAQ_CODE=xxxx node tools/pack.mjs pack|unpack <file.html>');
  process.exit(1);
}
const { subtle } = globalThis.crypto;
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const ITER = 300000;

async function deriveKey(salt, n, usage) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: n, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

if (mode === 'pack') {
  const src = readFileSync(file);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(salt, ITER, 'encrypt');
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, src));
  const payload = JSON.stringify({ v: 1, n: ITER, s: b64(salt), i: b64(iv), c: b64(ct) });
  const shell = readFileSync(join(root, 'tools', 'shell.html'), 'utf8');
  writeFileSync(join(root, 'index.html'), shell.replace('__PAYLOAD__', () => payload));
  console.log(`index.html written (${ct.length} bytes encrypted)`);
} else {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const m = html.match(/<script type="application\/json" id="payload">([\s\S]*?)<\/script>/);
  if (!m) { console.error('payload not found'); process.exit(1); }
  const P = JSON.parse(m[1]);
  const key = await deriveKey(unb64(P.s), P.n, 'decrypt');
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(P.i) }, key, unb64(P.c));
  writeFileSync(file, Buffer.from(plain));
  console.log(`${file} written`);
}
