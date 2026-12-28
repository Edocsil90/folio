// Tests of the app in a real Chrome, with nothing to install: only Node (20 or later) and Google Chrome.
//
//   node tests/app.mjs [site folder] [filter]      (by default, the current folder and every test)
//
// Each test runs in a clean profile. Photos are drawn on the fly: there are no photos in the repository.
// The app's interface is in Portuguese, so the button labels and notices looked up here are too.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import assert from 'node:assert/strict';

const SITE = resolve(process.argv[2] || '.'), FILTER = process.argv[3] || '';
const TMP = mkdtempSync(join(tmpdir(), 'folio-'));
const PASSWORD = 'four seagulls on the pier';
const VERSION = /^const APP_VERSION = '([\d.]+)';/m.exec(readFileSync(join(SITE, 'index.html'), 'utf8'))[1];
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Local server: only files from the site folder, under /folio/ ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.woff': 'font/woff' };
let offline = false;                       // simulates losing the connection
let override = {};                              // file → function that changes the served content (simulates other versions)
const server = createServer((req, res) => {
  if (offline) { req.socket.destroy(); return; }
  const name = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/folio\/?/, '') || 'index.html';
  const f = resolve(SITE, name);
  if (!f.startsWith(SITE + sep) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  let b = readFileSync(f);
  if (override[name]) b = Buffer.from(override[name](b.toString('utf8')));
  res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(b);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const APP_URL = `http://127.0.0.1:${server.address().port}/folio/`;

/** Make the server deliver index.html and/or sw.js as if they were another version (with the right CSP hash). */
const asVersion = v => html => {
  const s = html.replace(`const APP_VERSION = '${VERSION}';`, `const APP_VERSION = '${v}';`);
  const js = /<script>([\s\S]*?)<\/script>/.exec(s)[1].replaceAll('\r\n', '\n');
  return s.replace(/'sha256-[^']+'/, `'sha256-${createHash('sha256').update(js).digest('base64')}'`);
};
const swVersion = v => s => s.replace(`'folio-v${VERSION}'`, `'folio-v${v}'`);

/* ---------- Chrome, driven by DevTools through a pipe ---------- */
const CHROME = process.env.CHROME || ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find(c => {
  try { execFileSync(c, ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
});
if (!CHROME) { console.error('Google Chrome not found. Set its path in CHROME=…'); process.exit(2); }
const args = ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${join(TMP, 'profile')}`, '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', 'about:blank'];
if (process.getuid?.() === 0) args.unshift('--no-sandbox');       // Chrome refuses to use its sandbox when running as root
const chrome = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const pending = new Map(), listeners = new Set();
let lastId = 0, rest = Buffer.alloc(0);
chrome.stdio[4].on('data', d => {
  rest = Buffer.concat([rest, d]);
  for (let i; (i = rest.indexOf(0)) >= 0; rest = rest.subarray(i + 1)) {
    const m = JSON.parse(rest.subarray(0, i).toString('utf8'));
    const p = pending.get(m.id);
    if (p) { pending.delete(m.id); m.error ? p.no(new Error(`${p.method}: ${m.error.message}`)) : p.ok(m.result); }
    else for (const f of listeners) f(m);
  }
});
chrome.on('exit', () => { for (const p of pending.values()) p.no(new Error('Chrome closed')); pending.clear(); });
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => {
  const id = ++lastId;
  pending.set(id, { ok, no, method });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
});

class Page {
  static async open(ctx, downloads) {
    const p = new Page(), { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId: ctx });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    Object.assign(p, { targetId, sessionId, downloads, errors: [] });
    p.listen = m => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') p.errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') p.errors.push('console: ' + m.params.args.map(a => a.value || a.description).join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.source === 'security') p.errors.push('CSP: ' + m.params.entry.text);
    };
    listeners.add(p.listen);
    for (const c of ['Page.enable', 'Runtime.enable', 'Log.enable', 'DOM.enable']) await p.cmd(c);
    await p.cmd('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1, mobile: true });
    await p.go();
    return p;
  }
  cmd(m, x) { return cdp(m, x, this.sessionId); }
  async js(expr) {
    const r = await this.cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n    in: ${expr.slice(0, 160)}`);
    return r.result.value;
  }
  async until(expr, what = expr, ms = 30000) {
    for (const end = Date.now() + ms; Date.now() < end; await wait(40)) if (await this.js(expr).catch(() => false)) return;
    throw new Error('Timed out waiting for: ' + what);
  }
  async go() {
    await this.js("window.__old = true");
    await this.cmd('Page.navigate', { url: APP_URL });
    await this.until("!window.__old && document.readyState === 'complete' && [...document.querySelectorAll('main')].some(m => !m.hidden)", 'the app to start');
    await wait(150);
  }
  async click(sel, text = '') {
    const target = `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.checkVisibility() && !e.disabled && (!${JSON.stringify(text)} || e.textContent.trim() === ${JSON.stringify(text)}))`;
    await this.until(`!!${target}`, `button ${sel} ${text}`);
    await this.js(`${target}.click()`);
    await wait(60);
  }
  async type(sel, v) {
    await this.until(`document.querySelector(${JSON.stringify(sel)})?.checkVisibility()`, 'field ' + sel);
    await this.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  }
  async setFiles(sel, files) {
    const { root } = await this.cmd('DOM.getDocument');
    const { nodeId } = await this.cmd('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    await this.cmd('DOM.setFileInputFiles', { nodeId, files });
  }
  text(sel) { return this.js(`document.querySelector(${JSON.stringify(sel)}).textContent`); }
  dialogOpen(id) { return this.until(`document.querySelector('#${id}').open`, 'dialog ' + id); }
  idle() { return this.until("document.querySelector('#busy').hidden", 'the work to finish', 60000); }
  /** Reads the local database directly, without going through the app. */
  data() {
    return this.js(`new Promise((ok, no) => { const q = indexedDB.open('folio'); q.onerror = () => no(q.error); q.onsuccess = () => {
      const t = q.result.transaction(['albums', 'photos', 'blobs']), g = n => t.objectStore(n).getAll(), a = g('albums'), p = g('photos'), b = t.objectStore('blobs').count();
      t.oncomplete = () => { q.result.close(); ok({ albums: a.result, photos: p.result, blobs: b.result }); }; }; })`);
  }
  async count() { const d = await this.data(); return [d.albums.length, d.photos.length, d.blobs]; }

  /* Repeated steps */
  async newAlbum(title, files) {
    await this.click('#btn-empty-new');
    await this.type('#al-title', title);
    await this.click('#dlg-album button[type=submit]');
    await this.until("!document.querySelector('#view-reader').hidden", 'the album to open');
    if (!files) return;
    await this.setFiles('#file-photos', files);
    for (const end = Date.now() + 60000; (await this.count())[1] < files.length;) { if (Date.now() > end) throw new Error('The photos were not added'); await wait(80); }
    await this.idle();
    await this.until("!!document.querySelector('#track img')", 'the pages to appear');
  }
  async albumMenu(name) { await this.click('#btn-album-menu'); await this.dialogOpen('dlg-menu'); await this.click('#mn-list .mi-label', name); }
  async shelf() { await this.click('#btn-back'); await this.until("document.querySelector('#view-reader').hidden", 'the shelf'); }
  async exportZip({ password = null } = {}) {
    await this.albumMenu('Exportar álbum para partilha');
    await this.dialogOpen('dlg-export');
    if (password) {
      await this.click('#ex-lock');
      await this.type('#zp-pass', password); await this.type('#zp-rep', password);
      await this.click('#zp-go');
      await this.until("document.querySelector('#ex-lock').hidden", 'the file to be protected');
      await this.idle();
    }
    const before = new Set(readdirSync(this.downloads));
    await this.click('#ex-save');
    for (const end = Date.now() + 30000; Date.now() < end; await wait(80)) {
      const f = readdirSync(this.downloads).find(n => !before.has(n) && n.endsWith('.zip'));
      if (f) { await wait(200); return join(this.downloads, f); }
    }
    throw new Error('The .zip was not saved');
  }
  /** Picks a .zip to import. Returns the question or notice that appears, or '' if the album opens right away. */
  async pickZip(f) {
    await this.setFiles('#file-album', [f]);
    await this.until(`['dlg-confirm', 'dlg-zpass'].some(i => document.getElementById(i).open) || !document.querySelector('#view-reader').hidden`, 'a response to the import');
    return this.js(`document.querySelector('#dlg-zpass').open ? 'password' : document.querySelector('#dlg-confirm').open ? document.querySelector('#cf-title').textContent + ' | ' + document.querySelector('#cf-text').textContent : ''`);
  }
  async importZip(f, { password = null } = {}) {
    let r = await this.pickZip(f);
    if (password) {
      assert.equal(r, 'password');
      await this.type('#zp-pass', password); await this.click('#zp-go');
      await this.until(`document.querySelector('#dlg-confirm').open || !document.querySelector('#view-reader').hidden`, 'the protected file to open');
      r = await this.js("document.querySelector('#dlg-confirm').open ? document.querySelector('#cf-title').textContent : ''");
    }
    if (r) { assert.match(r, /já existe/, r); await this.click('#cf-alt'); }      // "Manter os dois" (keep both)
    await this.until("!document.querySelector('#view-reader').hidden && !!document.querySelector('#track img')", 'the imported album to open');
    await this.idle();
  }
  /** The file must be rejected with a notice, leaving nothing stored. */
  async rejects(f, reason = /./) {
    const before = await this.count(), r = await this.pickZip(f);
    assert.match(r, /^Importação (recusada|interrompida)/, `${f.split(sep).pop()} should have been rejected: ${r || 'it opened'}`);
    assert.match(r, reason, f.split(sep).pop());
    await this.click('#cf-ok');
    await this.until("!document.querySelector('#dlg-confirm').open", 'the notice to close');
    assert.deepEqual(await this.count(), before, 'something was left stored');
  }
}

/* ---------- Test files ---------- */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function readZip(buf) {
  const out = {};
  for (let p = 0; buf.readUInt32LE(p) === 0x04034b50;) {
    const n = buf.readUInt32LE(p + 18), l = buf.readUInt16LE(p + 26), x = buf.readUInt16LE(p + 28), i = p + 30 + l + x;
    out[buf.toString('utf8', p + 30, p + 30 + l)] = buf.subarray(i, i + n);
    p = i + n;
  }
  return out;
}
function makeZip(name, entries) {
  const parts = [], dir = [];
  let pos = 0;
  for (const [n, data] of entries) {
    const nb = Buffer.from(n), d = Buffer.from(data), lh = Buffer.alloc(30), ch = Buffer.alloc(46), crc = crc32(d);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(d.length, 18); lh.writeUInt32LE(d.length, 22); lh.writeUInt16LE(nb.length, 26);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(d.length, 20); ch.writeUInt32LE(d.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(pos, 42);
    parts.push(lh, nb, d); dir.push(ch, nb);
    pos += 30 + nb.length + d.length;
  }
  const cd = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(pos, 16);
  return save(name, Buffer.concat([...parts, cd, end]));
}
const save = (name, data) => { const f = join(TMP, name); writeFileSync(f, data); return f; };
/** EXIF with a camera make, a date and a GPS block: used to confirm that only the date survives. */
function exif(date) {
  const t = Buffer.alloc(200);
  t.write('MM\0*\0\0\0\x08', 0, 'latin1');
  const ent = (o, tag, tipo, n, v) => { t.writeUInt16BE(tag, o); t.writeUInt16BE(tipo, o + 2); t.writeUInt32BE(n, o + 4); t.writeUInt32BE(v, o + 8); };
  t.writeUInt16BE(3, 8); ent(10, 0x010F, 2, 16, 100); ent(22, 0x8769, 4, 1, 50); ent(34, 0x8825, 4, 1, 70);
  t.writeUInt16BE(1, 50); ent(52, 0x9003, 2, 20, 120);
  t.writeUInt16BE(1, 70); ent(72, 0x001D, 2, 16, 150);
  t.write('CAMERA-SECRET!\0', 100, 'latin1'); t.write(date + '\0', 120, 'latin1'); t.write('GPS-SECRETS-38N\0', 150, 'latin1');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]), head = Buffer.alloc(4);
  head.writeUInt16BE(0xFFE1, 0); head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}
const draw = (p, w, h, hue) => p.js(`(() => { const c = document.createElement('canvas'); c.width = ${w}; c.height = ${h}; const x = c.getContext('2d'); x.fillStyle = 'hsl(${hue} 60% 50%)'; x.fillRect(0, 0, ${w}, ${h});
  for (let i = 0; i < 400; i++) { x.fillStyle = 'hsl(' + i * 7 + ' 50% 50%)'; x.fillRect(i * 97 % ${w}, i * 61 % ${h}, 40, 25); } return c.toDataURL('image/jpeg', 0.9).split(',')[1]; })()`).then(b => Buffer.from(b, 'base64'));

const openVersion = p => p.js("/APP_VERSION = '([\\d.]+)'/.exec(document.querySelector('script:not([type])').textContent)[1]");
const cacheNames = p => p.js("caches.keys()");
const withZip = f => { const z = readZip(readFileSync(ZIP)), m = JSON.parse(z['album.json']); return f(z, m) || { ...z, 'album.json': JSON.stringify(m) }; };
const badZip = (name, f) => makeZip(name + '.zip', Object.entries(withZip(f)));

/* ---------- Tests ---------- */
const CAPTIONS = ['First', '<img src=x onerror=alert(1)>', 'Açores & "Pico"', 'Fourth\nwith two lines', 'Last: ção'];
let PHOTOS, ZIP, BIG_ZIP;                  // prepared once, at the start
/** What matters when comparing two albums: title, pages and, on each page, its photos in order. */
const summary = (d, a) => ({ title: a.title, pages: a.pages.map(g => [g.type, g.ids.map(i => { const f = d.photos.find(x => x.id === i); return [f.caption, f.date, f.w, f.h]; })]) });

async function prepare(p) {
  PHOTOS = [];
  for (let i = 0; i < 5; i++) {
    const [w, h] = i % 2 ? [900, 1200] : [1200, 900], j = await draw(p, w, h, i * 70);
    PHOTOS.push(save(`photo${i}.jpg`, Buffer.concat([j.subarray(0, 2), exif(`2026:03:0${i + 1} 10:00:00`), j.subarray(2)])));
  }
  await p.newAlbum('Round trip', PHOTOS);
  await p.albumMenu('Legendas'); await p.dialogOpen('dlg-captions');
  await p.js(`document.querySelectorAll('#cp-list textarea').forEach((t, i) => { t.value = ${JSON.stringify(CAPTIONS)}[i]; })`);
  await p.click('#cp-done');
  for (const end = Date.now() + 10000; (await p.data()).photos.filter(f => f.caption).length < 5;) { assert.ok(Date.now() < end, 'the captions were not saved'); await wait(50); }
  ZIP = save('album.zip', readFileSync(await p.exportZip()));
  // An album with 24 larger photos, to leave time to cancel or interrupt
  const z = readZip(readFileSync(ZIP)), m = JSON.parse(z['album.json']), g = await draw(p, 2600, 1950, 200), n = 24;
  const names = Array.from({ length: n }, (_, i) => `photos/${String(i + 1).padStart(4, '0')}.jpg`);
  m.album.uid = 'abcdefabcdefabcdefabcdefabcdef12'.slice(0, m.album.uid.length).padEnd(m.album.uid.length, 'a'); m.album.coverIndex = null; m.album.back = { text: '', photoIndexes: [] };
  if (/-/.test(JSON.parse(z['album.json']).album.uid)) m.album.uid = '12345678-1234-4234-8234-123456789abc';
  m.album.pages = names.map((_, i) => ({ type: 'hero', bg: null, photos: [i] }));
  m.photos = names.map(file => ({ file, caption: '', date: null, ts: null }));
  BIG_ZIP = makeZip('large.zip', [['album.json', JSON.stringify(m)], ...names.map(x => [x, g])]);
}

const TESTS = {
  async 'Metadata: the date stays, the camera and GPS are gone'(p) {
    assert.ok(readFileSync(PHOTOS[0]).includes('GPS-SECRETS'), 'the test photo must carry GPS data');
    await p.newAlbum('Metadata', PHOTOS);
    assert.deepEqual((await p.data()).photos.map(f => f.date).sort(), [1, 2, 3, 4, 5].map(i => `2026-03-0${i}`));
    const [size, dirty] = await p.js(`new Promise(ok => { const q = indexedDB.open('folio'); q.onsuccess = () => { const g = q.result.transaction('blobs').objectStore('blobs').getAll();
      g.onsuccess = async () => { let s = ''; for (const r of g.result) for (const b of [r.full, r.thumb]) s += new TextDecoder('latin1').decode(await b.arrayBuffer()); q.result.close(); ok([s.length, /SECRET|Exif/.test(s)]); }; }; })`);
    assert.ok(size > 10000);
    assert.equal(dirty, false, 'there is metadata in the stored images');
    const zip = readFileSync(await p.exportZip());
    assert.ok(!zip.includes('SECRET') && !zip.includes('Exif'), 'there is metadata in the .zip');
  },

  async 'Export and import: same count, order, captions and pages'(p) {
    await p.importZip(ZIP);
    const again = save('back.zip', readFileSync(await p.exportZip()));
    await p.shelf();
    await p.importZip(again);
    const d = await p.data(), [a, b] = d.albums.map(x => summary(d, x));
    assert.deepEqual(await p.count(), [2, 10, 10]);
    assert.deepEqual(a, b);
    assert.equal(a.title, 'Round trip');
    assert.deepEqual(a.pages.flatMap(x => x[1]).map(f => f[0]), CAPTIONS);
  },

  async 'Import old albums (format 1)'(p) {
    await p.importZip(badZip('v1', (z, m) => {
      const { uid, title, subtitle, startDate, endDate, color, coverIndex } = m.album;
      return { ...z, 'album.json': JSON.stringify({ format: m.format, version: 1, album: { uid, title, subtitle, startDate, endDate, color, coverIndex, layouts: ['hero', 'duo', 'grid'] }, photos: m.photos.map(({ file, caption, date }) => ({ file, caption, date })) }) };
    }));
    const d = await p.data(), r = summary(d, d.albums[0]);
    assert.deepEqual(r.pages.map(x => [x[0], x[1].length]), [['hero', 1], ['duo', 2], ['grid', 2]]);
    assert.deepEqual(r.pages.flatMap(x => x[1]).map(f => f[0]), CAPTIONS);
  },

  async 'Imported text never becomes code'(p) {
    const evil = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
    await p.importZip(badZip('xss', (z, m) => { m.album.title = evil; m.album.subtitle = evil; for (const f of m.photos) f.caption = evil; }));
    await wait(300);
    assert.equal(await p.js("document.querySelectorAll('#view-reader [onerror], #view-reader script').length + (window.__xss || 0)"), 0);
    assert.ok((await p.text('#track')).includes(evil), 'the text should appear exactly as written');
  },

  async 'Truncated or tampered files are rejected'(p) {
    const b = readFileSync(ZIP);
    for (const k of [0.3, 0.9, 0.999]) await p.rejects(save(`truncated-${k}.zip`, b.subarray(0, Math.floor(b.length * k))));
    const tampered = Buffer.from(b); tampered[b.indexOf('photos/0001.jpg') + 5000] ^= 1;
    await p.rejects(save('changed-byte.zip', tampered), /corrompido/);
    const dim = Buffer.from(readZip(b)['photos/0001.jpg']);
    for (let i = 2; i < dim.length;) { if (dim[i + 1] >= 0xC0 && dim[i + 1] <= 0xC2) { dim.writeUInt16BE(9000, i + 5); break; } i += 2 + dim.readUInt16BE(i + 2); }
    const cases = {
      'extra-file': [(z, m) => ({ ...z, 'virus.exe': 'x' }), /inesperado/],
      'path-traversal': [(z, m) => ({ ...z, 'photos/../../x.jpg': 'x' }), /inesperado/],
      'no-album-json': [z => { const { 'album.json': _, ...r } = z; return r; }, /album\.json/],
      'broken-json': [z => ({ ...z, 'album.json': '{"format":' }), /JSON/],
      'unknown-field': [(z, m) => { m.album.onclick = 'alert(1)'; }, /desconhecido/],
      'future-version': [(z, m) => { m.version = 99; }, /Versão/],
      'invalid-colour': [(z, m) => { m.album.color = 'red;background:url(//x)'; }, /[Cc]or/],
      'index-out-of-range': [(z, m) => { m.album.pages[0].photos = [999]; }],
      'missing-photo': [(z, m) => { m.photos[0].file = 'photos/0099.jpg'; }],
      'html-instead-of-jpeg': [z => ({ ...z, 'photos/0002.jpg': '<script>alert(1)</script>' }), /JPEG/],
      'huge-image': [z => ({ ...z, 'photos/0001.jpg': dim }), /dimensões/]
    };
    for (const [name, [f, reason]] of Object.entries(cases)) await p.rejects(badZip(name, f), reason);
    assert.deepEqual(await p.count(), [0, 0, 0]);
  },

  async 'Cancelling an import halfway leaves nothing behind'(p) {
    await p.setFiles('#file-album', [BIG_ZIP]);
    await p.until("/^[3-9] de 24/.test(document.querySelector('#busy-detail').textContent)", 'the import to progress');
    assert.ok((await p.count())[1] > 0, 'some photos should already be stored');
    await p.click('#busy-cancel');
    await p.idle();
    assert.match(await p.text('#toast'), /cancelada/);
    assert.deepEqual(await p.count(), [0, 0, 0]);
  },

  async 'Running out of space halfway undoes everything and warns'(p) {
    await p.importZip(ZIP); await p.shelf();
    await p.js(`(() => { let n = 0; for (const m of ['put', 'add']) { const o = IDBObjectStore.prototype[m];
      IDBObjectStore.prototype[m] = function (...a) { if (this.name === 'blobs' && ++n === 4) throw new DOMException('full', 'QuotaExceededError'); return o.apply(this, a); }; } })()`);
    await p.rejects(BIG_ZIP, /espaço/);
    assert.deepEqual(await p.count(), [1, 5, 5]);
  },

  async 'Closing the app halfway through an import: leftovers are cleaned up'(p) {
    await p.importZip(ZIP);
    await p.shelf();
    await p.setFiles('#file-album', [BIG_ZIP]);
    await p.until("/^[4-9] de 24/.test(document.querySelector('#busy-detail').textContent)", 'the import to progress');
    assert.ok((await p.count())[1] > 5, 'there should already be leftovers');
    await p.go();
    for (const end = Date.now() + 10000; (await p.count())[1] !== 5;) { assert.ok(Date.now() < end, `leftovers remain: ${await p.count()}`); await wait(80); }
    assert.deepEqual(await p.count(), [1, 5, 5], 'the album that already existed must stay intact');
  },

  async 'Password-protected .zip: encrypted, and opens only with the right password'(p) {
    await p.importZip(ZIP);
    const f = await p.exportZip({ password: PASSWORD }), b = readFileSync(f);
    assert.deepEqual(Object.keys(readZip(b)), ['album.enc', 'LEIA-ME.txt']);
    for (const t of ['album.json', 'photos/', 'Round trip', 'JFIF']) assert.ok(!b.includes(t), `“${t}” is readable in the protected file`);
    await p.shelf();
    assert.equal(await p.pickZip(f), 'password');
    await p.type('#zp-pass', PASSWORD + '!'); await p.click('#zp-go');
    await p.until("!document.querySelector('#zp-err').hidden", 'the wrong password notice');
    await p.click('#dlg-zpass [data-close]');
    await p.until("!document.querySelector('#dlg-zpass').open", 'the dialog to close');
    assert.deepEqual(await p.count(), [1, 5, 5]);
    await p.importZip(f, { password: PASSWORD });
    const d = await p.data();
    assert.deepEqual(summary(d, d.albums[0]), summary(d, d.albums[1]));
    await p.shelf();
    const tampered = Buffer.from(b); tampered[Math.floor(b.length / 2)] ^= 1;
    await p.pickZip(save('protected-tampered.zip', tampered));
    await p.type('#zp-pass', PASSWORD); await p.click('#zp-go');
    await p.until("!document.querySelector('#zp-err').hidden || document.querySelector('#dlg-confirm').open && /recusada/.test(document.querySelector('#cf-title').textContent)", 'the changed file to be rejected');
    assert.deepEqual(await p.count(), [2, 10, 10]);
  },

  async 'App password: everything encrypted, and locked on opening'(p) {
    await p.importZip(ZIP); await p.shelf();
    await p.click('#btn-lib-menu'); await p.click('#mn-list .mi-label', 'Privacidade e armazenamento');
    await p.click('#info-lock-on');
    await p.type('#pw-new', PASSWORD); await p.type('#pw-rep', PASSWORD);
    await p.click('#pw-ack'); await p.click('#pw-go');
    await p.until(`new Promise(ok => { const q = indexedDB.open('folio'); q.onsuccess = () => { const g = q.result.transaction('meta').objectStore('meta').get('lock');
      g.onsuccess = () => { q.result.close(); ok(g.result?.state === 'on'); }; }; })`, 'the encryption to finish', 60000);
    const d = await p.data(), txt = JSON.stringify([d.albums, d.photos]);
    for (const t of ['Round trip', ...CAPTIONS.map(x => JSON.stringify(x).slice(1, -1)), '2026-03-01']) assert.ok(!txt.includes(t), `“${t}” is readable in the database`);
    assert.equal(await p.js(`new Promise(ok => { const q = indexedDB.open('folio'); q.onsuccess = () => { const g = q.result.transaction('blobs').objectStore('blobs').getAll();
      g.onsuccess = async () => { let n = 0; for (const r of g.result) for (const b of [r.full, r.thumb]) { const u = new Uint8Array(await b.slice(0, 3).arrayBuffer()); if (u[0] === 255 && u[1] === 216 && u[2] === 255) n++; } q.result.close(); ok(n); }; }; })`), 0, 'there are unencrypted JPEGs');
    await p.go();
    assert.equal(await p.js("document.querySelector('#view-lock').hidden"), false, 'it should ask for the password');
    assert.ok(!(await p.js("document.body.innerText")).includes('Round trip'));
    await p.type('#lk-pass', 'wrong wrong'); await p.click('#lk-go');
    await p.until("!document.querySelector('#lk-err').hidden", 'the wrong password to be rejected');
    await p.type('#lk-pass', PASSWORD); await p.click('#lk-go');
    await p.until("document.querySelector('#view-lock').hidden && document.querySelector('#shelf').textContent.includes('Round trip')", 'the app to unlock');
  },

  'Updating: shows the notice, keeps the albums and works offline': {
    before() { override = { 'index.html': asVersion('0.0.1'), 'sw.js': swVersion('0.0.1') }; },
    async run(p) {
      await p.until("caches.keys().then(k => k.length === 1 && navigator.serviceWorker.ready.then(r => !!r.active))", 'the app to be available offline');
      await p.go();
      assert.equal(await openVersion(p), '0.0.1');
      await p.importZip(ZIP); await p.shelf();
      const checkForUpdate = () => p.js("navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => 1, () => 0)");
      // Publication in progress: new sw.js with the old index.html. It must not install.
      override = { 'index.html': asVersion('0.0.1') };
      await checkForUpdate();
      await p.until("navigator.serviceWorker.getRegistration().then(r => !r.installing && !r.waiting)", 'the installation to give up');
      assert.deepEqual(await cacheNames(p), ['folio-v0.0.1']);
      assert.equal(await p.js("document.querySelector('#update-bar').hidden"), true);
      // Finished publication
      override = {};
      await p.js("caches.open('other-project')");
      await checkForUpdate();
      await p.until("!document.querySelector('#update-bar').hidden", 'the new version notice');
      await p.js("window.__old = true");
      await p.click('#ub-go');
      await p.until("!window.__old && document.readyState === 'complete' && !document.querySelector('#view-library').hidden", 'the new version to open');
      assert.equal(await openVersion(p), VERSION);
      assert.deepEqual((await cacheNames(p)).sort(), [`folio-v${VERSION}`, 'other-project'], 'only old Folio versions may be deleted');
      assert.deepEqual(await p.count(), [1, 5, 5]);
      offline = true;
      await p.go();
      await p.until("document.querySelector('#shelf').textContent.includes('Round trip')", 'the app to open offline');
      assert.equal(await p.js(`Promise.all([...document.fonts].map(f => f.load())).then(f => f.length, () => 0)`), readdirSync(join(SITE, 'fonts')).filter(f => f.endsWith('.woff')).length, 'fonts offline');
    }
  }
};

/* ---------- Run ---------- */
async function runTest(name, before, f) {
  override = {}; offline = false; before?.();
  const downloads = mkdtempSync(join(TMP, 'downloads-')), t0 = Date.now();
  const { browserContextId } = await cdp('Target.createBrowserContext');
  await cdp('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId, downloadPath: downloads });
  let p, error = null, timer;
  try {
    await Promise.race([
      (async () => { p = await Page.open(browserContextId, downloads); await f(p); assert.deepEqual(p.errors, [], 'there were console errors'); })(),
      new Promise((_, no) => { timer = setTimeout(() => no(new Error('The test took longer than 2 minutes')), 120000); })
    ]);
  } catch (e) { error = e; }
  clearTimeout(timer);
  if (p) listeners.delete(p.listen);
  await cdp('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  console.log(`${error ? '✗' : '✓'} ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  if (error) console.log('    ' + String(error.stack || error).split('\n').slice(0, 8).join('\n    ') + (p?.errors.length ? '\n    console: ' + p.errors.join('\n    ') : ''));
  return !error;
}
let failures = 0;
try {
  console.log(`Folio ${VERSION} · ${(await cdp('Browser.getVersion')).product}`);
  if (!(await runTest('Prepare: create an album, write captions and export', null, prepare))) failures++;
  else for (const [name, t] of Object.entries(TESTS)) {
    if (name.toLowerCase().includes(FILTER.toLowerCase()) && !(await runTest(name, t.before, t.run || t))) failures++;
  }
} catch (e) { console.error(e); failures++; }
await Promise.race([cdp('Browser.close').catch(() => {}), wait(3000)]);
chrome.kill('SIGKILL');
server.close(); server.closeAllConnections();
await wait(300);
try { rmSync(TMP, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Chrome may still be closing */ }
console.log(failures ? `\nDO NOT PUBLISH: ${failures} test(s) failed.` : '\nAll good.');
process.exit(failures ? 1 : 0);
