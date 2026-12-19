// Kullanım:
//   node tools/pack.mjs pack <a.html>=<ENV_A> [<b.html>=<ENV_B> ...]
//       Her dosyayı, adı verilen ortam değişkenindeki kodla şifreler ve hepsini tek index.html'e koyar.
//   KODIAQ_CODE=xxxx node tools/pack.mjs unpack <hedef.html>
//       index.html içinden bu kodla açılan içeriği hedefe yazar.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [mode, ...args] = process.argv.slice(2);
const usage = () => {
  console.error('Usage: node tools/pack.mjs pack <file.html>=<ENV_VAR> [...]\n       KODIAQ_CODE=xxxx node tools/pack.mjs unpack <out.html>');
  process.exit(1);
};
if (!['pack', 'unpack'].includes(mode) || !args.length) usage();

const { subtle } = globalThis.crypto;
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const ITER = 300000;

async function deriveKey(code, salt, n, usage) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: n, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

if (mode === 'pack') {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const items = [];
  for (const a of args) {
    const [file, env] = a.split('=');
    const code = env && process.env[env];
    if (!file || !code) { console.error(`missing code for ${a}`); process.exit(1); }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(code, salt, ITER, 'encrypt');
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, readFileSync(file)));
    items.push({ i: b64(iv), c: b64(ct) });
  }
  const payload = JSON.stringify({ v: 2, n: ITER, s: b64(salt), items });
  const shell = readFileSync(join(root, 'tools', 'shell.html'), 'utf8');
  writeFileSync(join(root, 'index.html'), shell.replace('__PAYLOAD__', () => payload));
  console.log(`index.html written (${items.length} encrypted item${items.length > 1 ? 's' : ''})`);
} else {
  const code = process.env.KODIAQ_CODE;
  if (!code) usage();
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const m = html.match(/<script type="application\/json" id="payload">([\s\S]*?)<\/script>/);
  if (!m) { console.error('payload not found'); process.exit(1); }
  const P = JSON.parse(m[1]);
  const items = P.items || [{ i: P.i, c: P.c }];
  const key = await deriveKey(code, unb64(P.s), P.n, 'decrypt');
  for (const it of items) {
    try {
      const plain = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(it.i) }, key, unb64(it.c));
      writeFileSync(args[0], Buffer.from(plain));
      console.log(`${args[0]} written`);
      process.exit(0);
    } catch (e) { /* sonraki */ }
  }
  console.error('no item opens with this code'); process.exit(1);
}
