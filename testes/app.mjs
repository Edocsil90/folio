// Testes da app num Chrome real, sem instalar nada: só Node (20 ou mais) e o Google Chrome.
//
//   node testes/app.mjs [pasta do site] [filtro]      (por omissão, a pasta atual e todos os testes)
//
// Cada teste corre num perfil limpo. As fotografias são desenhadas na hora: não há fotografias no repositório.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import assert from 'node:assert/strict';

const SITE = resolve(process.argv[2] || '.'), FILTRO = process.argv[3] || '';
const TMP = mkdtempSync(join(tmpdir(), 'folio-'));
const SENHA = 'quatro gaivotas no cais';
const VERSAO = /^const APP_VERSION = '([\d.]+)';/m.exec(readFileSync(join(SITE, 'index.html'), 'utf8'))[1];
const espera = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Servidor local: só ficheiros da pasta do site, em /folio/ ---------- */
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.woff': 'font/woff' };
let desligado = false;                       // simula ficar sem internet
let troca = {};                              // ficheiro → função que muda o conteúdo servido (simula outras versões)
const servidor = createServer((req, res) => {
  if (desligado) { req.socket.destroy(); return; }
  const nome = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/folio\/?/, '') || 'index.html';
  const f = resolve(SITE, nome);
  if (!f.startsWith(SITE + sep) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  let b = readFileSync(f);
  if (troca[nome]) b = Buffer.from(troca[nome](b.toString('utf8')));
  res.writeHead(200, { 'Content-Type': TIPOS[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(b);
});
await new Promise(r => servidor.listen(0, '127.0.0.1', r));
const URL_APP = `http://127.0.0.1:${servidor.address().port}/folio/`;

/** Faz o servidor entregar o index.html e/ou o sw.js como se fossem de outra versão (com o hash da CSP certo). */
const comoVersao = v => html => {
  const s = html.replace(`const APP_VERSION = '${VERSAO}';`, `const APP_VERSION = '${v}';`);
  const js = /<script>([\s\S]*?)<\/script>/.exec(s)[1].replaceAll('\r\n', '\n');
  return s.replace(/'sha256-[^']+'/, `'sha256-${createHash('sha256').update(js).digest('base64')}'`);
};
const swVersao = v => s => s.replace(`'folio-v${VERSAO}'`, `'folio-v${v}'`);

/* ---------- Chrome, comandado por DevTools através de um pipe ---------- */
const CHROME = process.env.CHROME || ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find(c => {
  try { execFileSync(c, ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
});
if (!CHROME) { console.error('Não encontrei o Google Chrome. Indica o caminho em CHROME=…'); process.exit(2); }
const args = ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${join(TMP, 'perfil')}`, '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', 'about:blank'];
if (process.getuid?.() === 0) args.unshift('--no-sandbox');       // o Chrome recusa a sandbox quando corre como root
const chrome = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const pedidos = new Map(), ouvintes = new Set();
let seguinte = 0, resto = Buffer.alloc(0);
chrome.stdio[4].on('data', d => {
  resto = Buffer.concat([resto, d]);
  for (let i; (i = resto.indexOf(0)) >= 0; resto = resto.subarray(i + 1)) {
    const m = JSON.parse(resto.subarray(0, i).toString('utf8'));
    const p = pedidos.get(m.id);
    if (p) { pedidos.delete(m.id); m.error ? p.no(new Error(`${p.method}: ${m.error.message}`)) : p.ok(m.result); }
    else for (const f of ouvintes) f(m);
  }
});
chrome.on('exit', () => { for (const p of pedidos.values()) p.no(new Error('O Chrome fechou')); pedidos.clear(); });
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => {
  const id = ++seguinte;
  pedidos.set(id, { ok, no, method });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
});

class Pagina {
  static async abrir(ctx, downloads) {
    const p = new Pagina(), { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId: ctx });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    Object.assign(p, { targetId, sessionId, downloads, erros: [] });
    p.ouvir = m => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') p.erros.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') p.erros.push('console: ' + m.params.args.map(a => a.value || a.description).join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.source === 'security') p.erros.push('CSP: ' + m.params.entry.text);
    };
    ouvintes.add(p.ouvir);
    for (const c of ['Page.enable', 'Runtime.enable', 'Log.enable', 'DOM.enable']) await p.cmd(c);
    await p.cmd('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1, mobile: true });
    await p.ir();
    return p;
  }
  cmd(m, x) { return cdp(m, x, this.sessionId); }
  async js(expr) {
    const r = await this.cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n    em: ${expr.slice(0, 160)}`);
    return r.result.value;
  }
  async ate(expr, oque = expr, ms = 30000) {
    for (const fim = Date.now() + ms; Date.now() < fim; await espera(40)) if (await this.js(expr).catch(() => false)) return;
    throw new Error('Esgotou o tempo à espera de: ' + oque);
  }
  async ir() {
    await this.js("window.__antiga = true");
    await this.cmd('Page.navigate', { url: URL_APP });
    await this.ate("!window.__antiga && document.readyState === 'complete' && [...document.querySelectorAll('main')].some(m => !m.hidden)", 'a app arrancar');
    await espera(150);
  }
  async clicar(sel, texto = '') {
    const alvo = `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.checkVisibility() && !e.disabled && (!${JSON.stringify(texto)} || e.textContent.trim() === ${JSON.stringify(texto)}))`;
    await this.ate(`!!${alvo}`, `botão ${sel} ${texto}`);
    await this.js(`${alvo}.click()`);
    await espera(60);
  }
  async escrever(sel, v) {
    await this.ate(`document.querySelector(${JSON.stringify(sel)})?.checkVisibility()`, 'campo ' + sel);
    await this.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  }
  async ficheiros(sel, files) {
    const { root } = await this.cmd('DOM.getDocument');
    const { nodeId } = await this.cmd('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    await this.cmd('DOM.setFileInputFiles', { nodeId, files });
  }
  texto(sel) { return this.js(`document.querySelector(${JSON.stringify(sel)}).textContent`); }
  aberta(id) { return this.ate(`document.querySelector('#${id}').open`, 'janela ' + id); }
  livre() { return this.ate("document.querySelector('#busy').hidden", 'o trabalho acabar', 60000); }
  /** Lê diretamente a base de dados local, sem passar pela app. */
  dados() {
    return this.js(`new Promise((ok, no) => { const q = indexedDB.open('folio'); q.onerror = () => no(q.error); q.onsuccess = () => {
      const t = q.result.transaction(['albums', 'photos', 'blobs']), g = n => t.objectStore(n).getAll(), a = g('albums'), p = g('photos'), b = t.objectStore('blobs').count();
      t.oncomplete = () => { q.result.close(); ok({ albuns: a.result, fotos: p.result, blobs: b.result }); }; }; })`);
  }
  async conta() { const d = await this.dados(); return [d.albuns.length, d.fotos.length, d.blobs]; }

  /* Passos repetidos */
  async novoAlbum(titulo, files) {
    await this.clicar('#btn-empty-new');
    await this.escrever('#al-title', titulo);
    await this.clicar('#dlg-album button[type=submit]');
    await this.ate("!document.querySelector('#view-reader').hidden", 'o álbum abrir');
    if (!files) return;
    await this.ficheiros('#file-photos', files);
    for (const fim = Date.now() + 60000; (await this.conta())[1] < files.length;) { if (Date.now() > fim) throw new Error('As fotografias não entraram'); await espera(80); }
    await this.livre();
    await this.ate("!!document.querySelector('#track img')", 'as páginas aparecerem');
  }
  async menuAlbum(nome) { await this.clicar('#btn-album-menu'); await this.aberta('dlg-menu'); await this.clicar('#mn-list .mi-label', nome); }
  async estante() { await this.clicar('#btn-back'); await this.ate("document.querySelector('#view-reader').hidden", 'a estante'); }
  async exportar({ senha = null } = {}) {
    await this.menuAlbum('Exportar álbum para partilha');
    await this.aberta('dlg-export');
    if (senha) {
      await this.clicar('#ex-lock');
      await this.escrever('#zp-pass', senha); await this.escrever('#zp-rep', senha);
      await this.clicar('#zp-go');
      await this.ate("document.querySelector('#ex-lock').hidden", 'o ficheiro ficar protegido');
      await this.livre();
    }
    const antes = new Set(readdirSync(this.downloads));
    await this.clicar('#ex-save');
    for (const fim = Date.now() + 30000; Date.now() < fim; await espera(80)) {
      const f = readdirSync(this.downloads).find(n => !antes.has(n) && n.endsWith('.zip'));
      if (f) { await espera(200); return join(this.downloads, f); }
    }
    throw new Error('O .zip não foi guardado');
  }
  /** Escolhe um .zip para importar. Devolve a pergunta ou o aviso que aparecer, ou '' se o álbum abrir logo. */
  async escolherZip(f) {
    await this.ficheiros('#file-album', [f]);
    await this.ate(`['dlg-confirm', 'dlg-zpass'].some(i => document.getElementById(i).open) || !document.querySelector('#view-reader').hidden`, 'resposta à importação');
    return this.js(`document.querySelector('#dlg-zpass').open ? 'palavra-passe' : document.querySelector('#dlg-confirm').open ? document.querySelector('#cf-title').textContent + ' | ' + document.querySelector('#cf-text').textContent : ''`);
  }
  async importar(f, { senha = null } = {}) {
    let r = await this.escolherZip(f);
    if (senha) {
      assert.equal(r, 'palavra-passe');
      await this.escrever('#zp-pass', senha); await this.clicar('#zp-go');
      await this.ate(`document.querySelector('#dlg-confirm').open || !document.querySelector('#view-reader').hidden`, 'o ficheiro protegido abrir');
      r = await this.js("document.querySelector('#dlg-confirm').open ? document.querySelector('#cf-title').textContent : ''");
    }
    if (r) { assert.match(r, /já existe/, r); await this.clicar('#cf-alt'); }      // "Manter os dois"
    await this.ate("!document.querySelector('#view-reader').hidden && !!document.querySelector('#track img')", 'o álbum importado abrir');
    await this.livre();
  }
  /** O ficheiro tem de ser recusado com um aviso, sem deixar nada guardado. */
  async recusa(f, motivo = /./) {
    const antes = await this.conta(), r = await this.escolherZip(f);
    assert.match(r, /^Importação (recusada|interrompida)/, `${f.split(sep).pop()} devia ter sido recusado: ${r || 'abriu'}`);
    assert.match(r, motivo, f.split(sep).pop());
    await this.clicar('#cf-ok');
    await this.ate("!document.querySelector('#dlg-confirm').open", 'o aviso fechar');
    assert.deepEqual(await this.conta(), antes, 'ficou alguma coisa guardada');
  }
}

/* ---------- Ficheiros de teste ---------- */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function lerZip(buf) {
  const out = {};
  for (let p = 0; buf.readUInt32LE(p) === 0x04034b50;) {
    const n = buf.readUInt32LE(p + 18), l = buf.readUInt16LE(p + 26), x = buf.readUInt16LE(p + 28), i = p + 30 + l + x;
    out[buf.toString('utf8', p + 30, p + 30 + l)] = buf.subarray(i, i + n);
    p = i + n;
  }
  return out;
}
function criarZip(nome, entradas) {
  const partes = [], dir = [];
  let pos = 0;
  for (const [n, dados] of entradas) {
    const nb = Buffer.from(n), d = Buffer.from(dados), lh = Buffer.alloc(30), ch = Buffer.alloc(46), crc = crc32(d);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(d.length, 18); lh.writeUInt32LE(d.length, 22); lh.writeUInt16LE(nb.length, 26);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(d.length, 20); ch.writeUInt32LE(d.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(pos, 42);
    partes.push(lh, nb, d); dir.push(ch, nb);
    pos += 30 + nb.length + d.length;
  }
  const cd = Buffer.concat(dir), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(entradas.length, 8); fim.writeUInt16LE(entradas.length, 10); fim.writeUInt32LE(cd.length, 12); fim.writeUInt32LE(pos, 16);
  return guardar(nome, Buffer.concat([...partes, cd, fim]));
}
const guardar = (nome, dados) => { const f = join(TMP, nome); writeFileSync(f, dados); return f; };
/** EXIF com marca da câmara, data e um bloco GPS: serve para confirmar que só a data sobrevive. */
function exif(data) {
  const t = Buffer.alloc(200);
  t.write('MM\0*\0\0\0\x08', 0, 'latin1');
  const ent = (o, tag, tipo, n, v) => { t.writeUInt16BE(tag, o); t.writeUInt16BE(tipo, o + 2); t.writeUInt32BE(n, o + 4); t.writeUInt32BE(v, o + 8); };
  t.writeUInt16BE(3, 8); ent(10, 0x010F, 2, 16, 100); ent(22, 0x8769, 4, 1, 50); ent(34, 0x8825, 4, 1, 70);
  t.writeUInt16BE(1, 50); ent(52, 0x9003, 2, 20, 120);
  t.writeUInt16BE(1, 70); ent(72, 0x001D, 2, 16, 150);
  t.write('CAMARA-SECRETA\0', 100, 'latin1'); t.write(data + '\0', 120, 'latin1'); t.write('GPS-SECRETO-38N\0', 150, 'latin1');
  const corpo = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]), cab = Buffer.alloc(4);
  cab.writeUInt16BE(0xFFE1, 0); cab.writeUInt16BE(corpo.length + 2, 2);
  return Buffer.concat([cab, corpo]);
}
const desenhar = (p, w, h, cor) => p.js(`(() => { const c = document.createElement('canvas'); c.width = ${w}; c.height = ${h}; const x = c.getContext('2d'); x.fillStyle = 'hsl(${cor} 60% 50%)'; x.fillRect(0, 0, ${w}, ${h});
  for (let i = 0; i < 400; i++) { x.fillStyle = 'hsl(' + i * 7 + ' 50% 50%)'; x.fillRect(i * 97 % ${w}, i * 61 % ${h}, 40, 25); } return c.toDataURL('image/jpeg', 0.9).split(',')[1]; })()`).then(b => Buffer.from(b, 'base64'));

const versaoAberta = p => p.js("/APP_VERSION = '([\\d.]+)'/.exec(document.querySelector('script:not([type])').textContent)[1]");
const caches_ = p => p.js("caches.keys()");
const comZip = f => { const z = lerZip(readFileSync(ZIP)), m = JSON.parse(z['album.json']); return f(z, m) || { ...z, 'album.json': JSON.stringify(m) }; };
const zipMau = (nome, f) => criarZip(nome + '.zip', Object.entries(comZip(f)));

/* ---------- Testes ---------- */
const LEGENDAS = ['Primeira', '<img src=x onerror=alert(1)>', 'Açores & "Pico"', 'Quarta\ncom duas linhas', 'Última'];
let FOTOS, ZIP, ZIP_GRANDE;                  // preparados uma vez, no início
/** O que interessa comparar entre dois álbuns: título, páginas e, em cada uma, as fotografias por ordem. */
const resumo = (d, a) => ({ titulo: a.title, paginas: a.pages.map(g => [g.type, g.ids.map(i => { const f = d.fotos.find(x => x.id === i); return [f.caption, f.date, f.w, f.h]; })]) });

async function preparar(p) {
  FOTOS = [];
  for (let i = 0; i < 5; i++) {
    const [w, h] = i % 2 ? [900, 1200] : [1200, 900], j = await desenhar(p, w, h, i * 70);
    FOTOS.push(guardar(`foto${i}.jpg`, Buffer.concat([j.subarray(0, 2), exif(`2026:03:0${i + 1} 10:00:00`), j.subarray(2)])));
  }
  await p.novoAlbum('Ida e volta', FOTOS);
  await p.menuAlbum('Legendas'); await p.aberta('dlg-captions');
  await p.js(`document.querySelectorAll('#cp-list textarea').forEach((t, i) => { t.value = ${JSON.stringify(LEGENDAS)}[i]; })`);
  await p.clicar('#cp-done');
  for (const fim = Date.now() + 10000; (await p.dados()).fotos.filter(f => f.caption).length < 5;) { assert.ok(Date.now() < fim, 'as legendas não ficaram guardadas'); await espera(50); }
  ZIP = guardar('album.zip', readFileSync(await p.exportar()));
  // Um álbum com 24 fotografias maiores, para dar tempo de cancelar ou interromper
  const z = lerZip(readFileSync(ZIP)), m = JSON.parse(z['album.json']), g = await desenhar(p, 2600, 1950, 200), n = 24;
  const nomes = Array.from({ length: n }, (_, i) => `photos/${String(i + 1).padStart(4, '0')}.jpg`);
  m.album.uid = 'abcdefabcdefabcdefabcdefabcdef12'.slice(0, m.album.uid.length).padEnd(m.album.uid.length, 'a'); m.album.coverIndex = null; m.album.back = { text: '', photoIndexes: [] };
  if (/-/.test(JSON.parse(z['album.json']).album.uid)) m.album.uid = '12345678-1234-4234-8234-123456789abc';
  m.album.pages = nomes.map((_, i) => ({ type: 'hero', bg: null, photos: [i] }));
  m.photos = nomes.map(file => ({ file, caption: '', date: null, ts: null }));
  ZIP_GRANDE = criarZip('grande.zip', [['album.json', JSON.stringify(m)], ...nomes.map(x => [x, g])]);
}

const TESTES = {
  async 'Metadados: a data fica, a câmara e o GPS desaparecem'(p) {
    assert.ok(readFileSync(FOTOS[0]).includes('GPS-SECRETO'), 'a fotografia de teste tem de trazer GPS');
    await p.novoAlbum('Metadados', FOTOS);
    assert.deepEqual((await p.dados()).fotos.map(f => f.date).sort(), [1, 2, 3, 4, 5].map(i => `2026-03-0${i}`));
    const [tamanho, sujo] = await p.js(`new Promise(ok => { const q = indexedDB.open('folio'); q.onsuccess = () => { const g = q.result.transaction('blobs').objectStore('blobs').getAll();
      g.onsuccess = async () => { let s = ''; for (const r of g.result) for (const b of [r.full, r.thumb]) s += new TextDecoder('latin1').decode(await b.arrayBuffer()); q.result.close(); ok([s.length, /SECRET|Exif/.test(s)]); }; }; })`);
    assert.ok(tamanho > 10000);
    assert.equal(sujo, false, 'há metadados nas imagens guardadas');
    const zip = readFileSync(await p.exportar());
    assert.ok(!zip.includes('SECRET') && !zip.includes('Exif'), 'há metadados no .zip');
  },

  async 'Exportar e importar: contagem, ordem, legendas e páginas iguais'(p) {
    await p.importar(ZIP);
    const outro = guardar('volta.zip', readFileSync(await p.exportar()));
    await p.estante();
    await p.importar(outro);
    const d = await p.dados(), [a, b] = d.albuns.map(x => resumo(d, x));
    assert.deepEqual(await p.conta(), [2, 10, 10]);
    assert.deepEqual(a, b);
    assert.equal(a.titulo, 'Ida e volta');
    assert.deepEqual(a.paginas.flatMap(x => x[1]).map(f => f[0]), LEGENDAS);
  },

  async 'Importar álbuns antigos (formato 1)'(p) {
    await p.importar(zipMau('v1', (z, m) => {
      const { uid, title, subtitle, startDate, endDate, color, coverIndex } = m.album;
      return { ...z, 'album.json': JSON.stringify({ format: m.format, version: 1, album: { uid, title, subtitle, startDate, endDate, color, coverIndex, layouts: ['hero', 'duo', 'grid'] }, photos: m.photos.map(({ file, caption, date }) => ({ file, caption, date })) }) };
    }));
    const d = await p.dados(), r = resumo(d, d.albuns[0]);
    assert.deepEqual(r.paginas.map(x => [x[0], x[1].length]), [['hero', 1], ['duo', 2], ['grid', 2]]);
    assert.deepEqual(r.paginas.flatMap(x => x[1]).map(f => f[0]), LEGENDAS);
  },

  async 'Textos importados nunca viram código'(p) {
    const mau = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
    await p.importar(zipMau('xss', (z, m) => { m.album.title = mau; m.album.subtitle = mau; for (const f of m.photos) f.caption = mau; }));
    await espera(300);
    assert.equal(await p.js("document.querySelectorAll('#view-reader [onerror], #view-reader script').length + (window.__xss || 0)"), 0);
    assert.ok((await p.texto('#track')).includes(mau), 'o texto devia aparecer tal como foi escrito');
  },

  async 'Ficheiros cortados ou adulterados são recusados'(p) {
    const b = readFileSync(ZIP);
    for (const k of [0.3, 0.9, 0.999]) await p.recusa(guardar(`cortado-${k}.zip`, b.subarray(0, Math.floor(b.length * k))));
    const mexido = Buffer.from(b); mexido[b.indexOf('photos/0001.jpg') + 5000] ^= 1;
    await p.recusa(guardar('byte-trocado.zip', mexido), /corrompido/);
    const dim = Buffer.from(lerZip(b)['photos/0001.jpg']);
    for (let i = 2; i < dim.length;) { if (dim[i + 1] >= 0xC0 && dim[i + 1] <= 0xC2) { dim.writeUInt16BE(9000, i + 5); break; } i += 2 + dim.readUInt16BE(i + 2); }
    const casos = {
      'ficheiro-a-mais': [(z, m) => ({ ...z, 'virus.exe': 'x' }), /inesperado/],
      'caminho-para-fora': [(z, m) => ({ ...z, 'photos/../../x.jpg': 'x' }), /inesperado/],
      'sem-album-json': [z => { const { 'album.json': _, ...r } = z; return r; }, /album\.json/],
      'json-partido': [z => ({ ...z, 'album.json': '{"format":' }), /JSON/],
      'campo-desconhecido': [(z, m) => { m.album.onclick = 'alert(1)'; }, /desconhecido/],
      'versao-futura': [(z, m) => { m.version = 99; }, /Versão/],
      'cor-invalida': [(z, m) => { m.album.color = 'red;background:url(//x)'; }, /[Cc]or/],
      'indice-fora': [(z, m) => { m.album.pages[0].photos = [999]; }],
      'foto-em-falta': [(z, m) => { m.photos[0].file = 'photos/0099.jpg'; }],
      'html-em-vez-de-jpeg': [z => ({ ...z, 'photos/0002.jpg': '<script>alert(1)</script>' }), /JPEG/],
      'imagem-gigante': [z => ({ ...z, 'photos/0001.jpg': dim }), /dimensões/]
    };
    for (const [nome, [f, motivo]] of Object.entries(casos)) await p.recusa(zipMau(nome, f), motivo);
    assert.deepEqual(await p.conta(), [0, 0, 0]);
  },

  async 'Cancelar uma importação a meio não deixa nada'(p) {
    await p.ficheiros('#file-album', [ZIP_GRANDE]);
    await p.ate("/^[3-9] de 24/.test(document.querySelector('#busy-detail').textContent)", 'a importação avançar');
    assert.ok((await p.conta())[1] > 0, 'já devia haver fotografias guardadas');
    await p.clicar('#busy-cancel');
    await p.livre();
    assert.match(await p.texto('#toast'), /cancelada/);
    assert.deepEqual(await p.conta(), [0, 0, 0]);
  },

  async 'Ficar sem espaço a meio desfaz tudo e avisa'(p) {
    await p.importar(ZIP); await p.estante();
    await p.js(`(() => { let n = 0; for (const m of ['put', 'add']) { const o = IDBObjectStore.prototype[m];
      IDBObjectStore.prototype[m] = function (...a) { if (this.name === 'blobs' && ++n === 4) throw new DOMException('cheio', 'QuotaExceededError'); return o.apply(this, a); }; } })()`);
    await p.recusa(ZIP_GRANDE, /espaço/);
    assert.deepEqual(await p.conta(), [1, 5, 5]);
  },

  async 'Fechar a app a meio de uma importação: os restos são limpos'(p) {
    await p.importar(ZIP);
    await p.estante();
    await p.ficheiros('#file-album', [ZIP_GRANDE]);
    await p.ate("/^[4-9] de 24/.test(document.querySelector('#busy-detail').textContent)", 'a importação avançar');
    assert.ok((await p.conta())[1] > 5, 'já devia haver restos');
    await p.ir();
    for (const fim = Date.now() + 10000; (await p.conta())[1] !== 5;) { assert.ok(Date.now() < fim, `ficaram restos: ${await p.conta()}`); await espera(80); }
    assert.deepEqual(await p.conta(), [1, 5, 5], 'o álbum que já existia tem de ficar inteiro');
  },

  async '.zip com palavra-passe: cifrado, e só abre com a certa'(p) {
    await p.importar(ZIP);
    const f = await p.exportar({ senha: SENHA }), b = readFileSync(f);
    assert.deepEqual(Object.keys(lerZip(b)), ['album.enc', 'LEIA-ME.txt']);
    for (const t of ['album.json', 'photos/', 'Ida e volta', 'JFIF']) assert.ok(!b.includes(t), `lê-se “${t}” no ficheiro protegido`);
    await p.estante();
    assert.equal(await p.escolherZip(f), 'palavra-passe');
    await p.escrever('#zp-pass', SENHA + '!'); await p.clicar('#zp-go');
    await p.ate("!document.querySelector('#zp-err').hidden", 'o aviso de palavra-passe errada');
    await p.clicar('#dlg-zpass [data-close]');
    await p.ate("!document.querySelector('#dlg-zpass').open", 'a janela fechar');
    assert.deepEqual(await p.conta(), [1, 5, 5]);
    await p.importar(f, { senha: SENHA });
    const d = await p.dados();
    assert.deepEqual(resumo(d, d.albuns[0]), resumo(d, d.albuns[1]));
    await p.estante();
    const mexido = Buffer.from(b); mexido[Math.floor(b.length / 2)] ^= 1;
    await p.escolherZip(guardar('protegido-mexido.zip', mexido));
    await p.escrever('#zp-pass', SENHA); await p.clicar('#zp-go');
    await p.ate("!document.querySelector('#zp-err').hidden || document.querySelector('#dlg-confirm').open && /recusada/.test(document.querySelector('#cf-title').textContent)", 'o ficheiro alterado ser recusado');
    assert.deepEqual(await p.conta(), [2, 10, 10]);
  },

  async 'Palavra-passe da app: tudo cifrado e bloqueado ao abrir'(p) {
    await p.importar(ZIP); await p.estante();
    await p.clicar('#btn-lib-menu'); await p.clicar('#mn-list .mi-label', 'Privacidade e armazenamento');
    await p.clicar('#info-lock-on');
    await p.escrever('#pw-new', SENHA); await p.escrever('#pw-rep', SENHA);
    await p.clicar('#pw-ack'); await p.clicar('#pw-go');
    await p.ate(`new Promise(ok => { const q = indexedDB.open('folio'); q.onsuccess = () => { const g = q.result.transaction('meta').objectStore('meta').get('lock');
      g.onsuccess = () => { q.result.close(); ok(g.result?.state === 'on'); }; }; })`, 'a cifra acabar', 60000);
    const d = await p.dados(), txt = JSON.stringify([d.albuns, d.fotos]);
    for (const t of ['Ida e volta', ...LEGENDAS.map(x => JSON.stringify(x).slice(1, -1)), '2026-03-01']) assert.ok(!txt.includes(t), `lê-se “${t}” na base de dados`);
    assert.equal(await p.js(`new Promise(ok => { const q = indexedDB.open('folio'); q.onsuccess = () => { const g = q.result.transaction('blobs').objectStore('blobs').getAll();
      g.onsuccess = async () => { let n = 0; for (const r of g.result) for (const b of [r.full, r.thumb]) { const u = new Uint8Array(await b.slice(0, 3).arrayBuffer()); if (u[0] === 255 && u[1] === 216 && u[2] === 255) n++; } q.result.close(); ok(n); }; }; })`), 0, 'há JPEG por cifrar');
    await p.ir();
    assert.equal(await p.js("document.querySelector('#view-lock').hidden"), false, 'devia pedir a palavra-passe');
    assert.ok(!(await p.js("document.body.innerText")).includes('Ida e volta'));
    await p.escrever('#lk-pass', 'errada errada'); await p.clicar('#lk-go');
    await p.ate("!document.querySelector('#lk-err').hidden", 'recusar a palavra-passe errada');
    await p.escrever('#lk-pass', SENHA); await p.clicar('#lk-go');
    await p.ate("document.querySelector('#view-lock').hidden && document.querySelector('#shelf').textContent.includes('Ida e volta')", 'desbloquear');
  },

  'Atualizar de versão: avisa, mantém os álbuns e funciona sem internet': {
    antes() { troca = { 'index.html': comoVersao('0.0.1'), 'sw.js': swVersao('0.0.1') }; },
    async corre(p) {
      await p.ate("caches.keys().then(k => k.length === 1 && navigator.serviceWorker.ready.then(r => !!r.active))", 'a app ficar disponível offline');
      await p.ir();
      assert.equal(await versaoAberta(p), '0.0.1');
      await p.importar(ZIP); await p.estante();
      const procurar = () => p.js("navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => 1, () => 0)");
      // Publicação a meio: sw.js novo com index.html antigo. Não pode instalar-se.
      troca = { 'index.html': comoVersao('0.0.1') };
      await procurar();
      await p.ate("navigator.serviceWorker.getRegistration().then(r => !r.installing && !r.waiting)", 'a instalação desistir');
      assert.deepEqual(await caches_(p), ['folio-v0.0.1']);
      assert.equal(await p.js("document.querySelector('#update-bar').hidden"), true);
      // Publicação completa
      troca = {};
      await p.js("caches.open('outro-projeto')");
      await procurar();
      await p.ate("!document.querySelector('#update-bar').hidden", 'o aviso de versão nova');
      await p.js("window.__antiga = true");
      await p.clicar('#ub-go');
      await p.ate("!window.__antiga && document.readyState === 'complete' && !document.querySelector('#view-library').hidden", 'a versão nova abrir');
      assert.equal(await versaoAberta(p), VERSAO);
      assert.deepEqual((await caches_(p)).sort(), [`folio-v${VERSAO}`, 'outro-projeto'], 'só se apagam as versões antigas do Folio');
      assert.deepEqual(await p.conta(), [1, 5, 5]);
      desligado = true;
      await p.ir();
      await p.ate("document.querySelector('#shelf').textContent.includes('Ida e volta')", 'a app abrir sem internet');
      assert.equal(await p.js(`Promise.all([...document.fonts].map(f => f.load())).then(f => f.length, () => 0)`), readdirSync(join(SITE, 'fonts')).filter(f => f.endsWith('.woff')).length, 'letras sem internet');
    }
  }
};

/* ---------- Correr ---------- */
async function correr(nome, antes, f) {
  troca = {}; desligado = false; antes?.();
  const downloads = mkdtempSync(join(TMP, 'transferencias-')), t0 = Date.now();
  const { browserContextId } = await cdp('Target.createBrowserContext');
  await cdp('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId, downloadPath: downloads });
  let p, erro = null, relogio;
  try {
    await Promise.race([
      (async () => { p = await Pagina.abrir(browserContextId, downloads); await f(p); assert.deepEqual(p.erros, [], 'houve erros na consola'); })(),
      new Promise((_, no) => { relogio = setTimeout(() => no(new Error('O teste demorou mais de 2 minutos')), 120000); })
    ]);
  } catch (e) { erro = e; }
  clearTimeout(relogio);
  if (p) ouvintes.delete(p.ouvir);
  await cdp('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  console.log(`${erro ? '✗' : '✓'} ${nome} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  if (erro) console.log('    ' + String(erro.stack || erro).split('\n').slice(0, 8).join('\n    ') + (p?.erros.length ? '\n    consola: ' + p.erros.join('\n    ') : ''));
  return !erro;
}
let falhas = 0;
try {
  console.log(`Folio ${VERSAO} · ${(await cdp('Browser.getVersion')).product}`);
  if (!(await correr('Preparar: criar um álbum, escrever legendas e exportar', null, preparar))) falhas++;
  else for (const [nome, t] of Object.entries(TESTES)) {
    if (nome.toLowerCase().includes(FILTRO.toLowerCase()) && !(await correr(nome, t.antes, t.corre || t))) falhas++;
  }
} catch (e) { console.error(e); falhas++; }
await Promise.race([cdp('Browser.close').catch(() => {}), espera(3000)]);
chrome.kill('SIGKILL');
servidor.close(); servidor.closeAllConnections();
await espera(300);
try { rmSync(TMP, { recursive: true, force: true, maxRetries: 5 }); } catch { /* o Chrome ainda pode estar a fechar */ }
console.log(falhas ? `\nNÃO PUBLICAR: ${falhas} teste(s) falharam.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
