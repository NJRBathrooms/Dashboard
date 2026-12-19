// Notificações no celular (Web Push) — api/_push.js, /sw.js, o sino dos apps
// e os 6 avisos que viram notificação (pedido de material, documentos do
// subcontratado, seguro de subcontratado, contrato e seguro das casas).
//
// Travam:
//   - a criptografia bate com o exemplo da RFC 8291 e o aparelho consegue abrir
//     a mensagem; a assinatura VAPID confere com a chave pública;
//   - só serviços de notificação conhecidos recebem POST do servidor;
//   - a aba "Notificações" guarda 1 linha por aparelho, sem duplicar, e a tela
//     nunca recebe endpoint/chaves dos outros aparelhos;
//   - cada aviso só vai para quem escolheu recebê-lo; aparelho recusado (410)
//     sai da lista; falha de notificação nunca derruba o lançamento, o
//     formulário do subcontratado nem o cron — e o e-mail continua igual;
//   - o service worker sempre mostra a notificação e abre a aba certa.
//
// Rodar: node scripts/test-push.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const API = path.join(ROOT, 'api');
const ap = f => path.join(API, f);
const stub = (file, exports) => { const f = ap(file); require.cache[f] = { id: f, filename: f, loaded: true, exports }; };
const limparApi = () => Object.keys(require.cache).filter(k => k.startsWith(API)).forEach(k => delete require.cache[k]);

let fails = 0;
const fila = [];
const teste = (nome, fn) => fila.push([nome, fn]);
const errOrig = console.error;
let errosLog = [];
console.error = (...a) => { errosLog.push(a.join(' ')); };

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const hkdf = (salt, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n));

// ── "aparelho" de mentira: chaves do navegador e decifração (lado do celular, RFC 8291) ──
function novoAparelho(endpoint) {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { ecdh, auth, sub: { endpoint, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } } };
}
function decifrar(corpo, ap_) {
  const salt = corpo.subarray(0, 16), idlen = corpo[20], asPub = corpo.subarray(21, 21 + idlen), ct = corpo.subarray(21 + idlen);
  assert.strictEqual(corpo.readUInt32BE(16), 4096, 'rs');
  const uaPub = ap_.ecdh.getPublicKey();
  const ikm = hkdf(ap_.auth, ap_.ecdh.computeSecret(asPub), Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), uaPub, asPub]), 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0', 'latin1'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0', 'latin1'), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const claro = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.strictEqual(claro[claro.length - 1], 2, 'delimitador do último registro');
  return claro.subarray(0, claro.length - 1).toString('utf8');
}
function conferirVapid(authorization, audEsperado) {
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(authorization);
  assert.ok(m, 'Authorization fora do formato vapid: ' + authorization);
  const pub = deB64u(m[4]);
  assert.strictEqual(pub.length, 65);
  const chave = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) } });
  const ok = crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key: chave, dsaEncoding: 'ieee-p1363' }, deB64u(m[3]));
  assert.ok(ok, 'assinatura VAPID não confere');
  const cab = JSON.parse(deB64u(m[1]).toString()), c = JSON.parse(deB64u(m[2]).toString());
  assert.strictEqual(cab.alg, 'ES256');
  assert.strictEqual(c.aud, audEsperado);
  const falta = c.exp - Math.floor(Date.now() / 1000);
  assert.ok(falta > 11 * 3600 && falta <= 24 * 3600, 'exp fora de 11–24 h: ' + falta);
  assert.ok(/^(https:|mailto:)/.test(c.sub), 'sub precisa ser https: ou mailto:');
  return m[4];
}

// ── planilha de mentira (só a aba "Notificações") ──
let ABA = null, leituraFalha = false, escritasBrutas = [];
const semAspa = v => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v);
const GFALSO = {
  SPREADSHEET_ID: 'planilha-teste',
  q: t => "'" + t + "'",
  nowFriendly: () => '17/12/2026 10:30',
  sheetsApi: () => ({ spreadsheets: { values: {
    get: async () => {
      if (leituraFalha) throw new Error('Quota exceeded for quota metric Read requests');
      if (!ABA) throw new Error("Unable to parse range: 'Notificações'");
      return { data: { values: ABA.map(r => r.slice()) } };
    },
    update: async ({ requestBody }) => { ABA[0] = requestBody.values[0].slice(); },
  } } }),
  createSheet: async (t, h) => { ABA = [h.slice()]; },
  buildRow: (headers, mapping) => {
    const row = new Array(headers.length).fill('');
    for (const m of mapping) {
      if (m.val === undefined) continue;
      const i = headers.indexOf(m.key);
      if (i >= 0) row[i] = m.forceText && m.val !== '' ? "'" + m.val : m.val;
    }
    return row;
  },
  appendRow: async (t, row) => { escritasBrutas.push(...row); ABA.push(row.map(semAspa)); return ABA.length; },
  batchUpdateRows: async (t, headers, list) => {
    for (const it of list) for (const u of it.updates) {
      const i = headers.indexOf(u.key); if (i < 0) continue;
      const r = ABA[it.rowNum - 1]; while (r.length <= i) r.push('');
      const v = u.forceText && u.val !== '' ? "'" + u.val : u.val;
      escritasBrutas.push(v); r[i] = semAspa(v);
    }
    return 1;
  },
};
const coluna = (linha, nome) => (ABA[linha] || [])[ABA[0].indexOf(nome)];
const envelhecer = linha => { ABA[linha][ABA[0].indexOf('Ativado em (UTC)')] = '2026-01-01T00:00:00.000Z'; };

// ── serviço de notificação de mentira ──
let pedidos = [], respostas = {}, redeCai = false;
global.fetch = async (url, opt) => {
  if (redeCai) throw new Error('getaddrinfo ENOTFOUND');
  pedidos.push({ url, headers: opt.headers, body: Buffer.from(opt.body) });
  const st = (Array.isArray(respostas[url]) ? respostas[url].shift() : respostas[url]) || 201;
  return { status: st, text: async () => (st >= 300 ? 'erro ' + st : '') };
};
function reset() { ABA = null; leituraFalha = false; escritasBrutas = []; pedidos = []; respostas = {}; redeCai = false; errosLog = []; }

process.env.JWT_SECRET = 'segredo-de-teste-123';
stub('_google.js', GFALSO);
const P = require(ap('_push.js'));

// ═══ 1. criptografia e assinatura ═══════════════════════════
teste('criptografia igual ao exemplo da RFC 8291 (byte a byte)', async () => {
  const out = P._t.cifrar('When I grow up, I want to be a watermelon',
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    'BTBZMqHH6r4Tts7J_aSIgg', { asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' });
  assert.strictEqual(b64u(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

teste('o aparelho abre a mensagem (acentos e emoji intactos)', async () => {
  const a = novoAparelho('https://fcm.googleapis.com/fcm/send/x');
  const txt = JSON.stringify({ title: 'Seguro residencial a vencer', body: '🏠 15 Foch Ave — Vigência até 31/12' });
  assert.strictEqual(decifrar(P._t.cifrar(txt, a.sub.keys.p256dh, a.sub.keys.auth), a), txt);
});

teste('chave VAPID: derivada do JWT_SECRET, estável, e muda com o segredo', async () => {
  P._t.reset(); const k1 = P._t.vapid().publicKey;
  P._t.reset(); const k2 = P._t.vapid().publicKey;
  assert.strictEqual(k1, k2);
  assert.strictEqual(deB64u(k1).length, 65); assert.strictEqual(deB64u(k1)[0], 4);
  process.env.JWT_SECRET = 'outro-segredo'; P._t.reset();
  assert.notStrictEqual(P._t.vapid().publicKey, k1);
  process.env.JWT_SECRET = 'segredo-de-teste-123'; P._t.reset();
});

teste('VAPID_PRIVATE_KEY na Vercel tem prioridade sobre o JWT_SECRET', async () => {
  const e = crypto.createECDH('prime256v1'); e.generateKeys();
  process.env.VAPID_PRIVATE_KEY = b64u(e.getPrivateKey()); P._t.reset();
  try { assert.strictEqual(P._t.vapid().publicKey, b64u(e.getPublicKey())); }
  finally { delete process.env.VAPID_PRIVATE_KEY; P._t.reset(); }
});

teste('assinatura VAPID confere; aud = serviço do aparelho (Google e Apple)', async () => {
  const k = conferirVapid(P._t.cabecalhoVapid('https://fcm.googleapis.com/fcm/send/abc'), 'https://fcm.googleapis.com');
  assert.strictEqual(k, P._t.vapid().publicKey);
  conferirVapid(P._t.cabecalhoVapid('https://web.push.apple.com/QGx1-abc'), 'https://web.push.apple.com');
});

teste('só serviços de notificação conhecidos recebem POST', async () => {
  const v = P._t.endpointValido;
  ['https://fcm.googleapis.com/fcm/send/a', 'https://web.push.apple.com/Q1', 'https://updates.push.services.mozilla.com/wpush/v2/a',
    'https://wns2-bl2p.notify.windows.com/w/?token=a'].forEach(u => assert.ok(v(u), 'recusou ' + u));
  ['http://fcm.googleapis.com/fcm/send/a', 'https://evil.com/fcm.googleapis.com', 'https://push.apple.com.evil.com/a',
    'https://fcm.googleapis.com:8443/a', 'https://localhost/a', 'https://169.254.169.254/latest', 'javascript:alert(1)', '', null]
    .forEach(u => assert.ok(!v(u), 'aceitou ' + u));
});

// ═══ 2. aparelhos na planilha ═══════════════════════════════
const A1 = novoAparelho('https://fcm.googleapis.com/fcm/send/aparelho-1');
const A2 = novoAparelho('https://web.push.apple.com/aparelho-2');

teste('sem aba ainda: o sino carrega (chave + 6 avisos) e não cria aba à toa', async () => {
  reset();
  const r = await P.pushInfo({});
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.publicKey, P._t.vapid().publicKey);
  assert.deepStrictEqual(r.avisos.map(a => a.id), ['material', 'docs-sub', 'seguro-sub', 'contrato', 'seguro-casa', 'entrada']);
  assert.strictEqual(r.meu, null); assert.deepStrictEqual(r.aparelhos, []);
  assert.strictEqual(ABA, null);
});

teste('ativar recusa endereço estranho, chave inválida e lista de avisos vazia', async () => {
  reset();
  const ruim = { endpoint: 'https://evil.com/x', keys: A1.sub.keys };
  assert.match((await P.pushSalvar({ subscription: ruim, avisos: ['material'] })).error, /inválido/);
  const chave = { endpoint: A1.sub.endpoint, keys: { p256dh: 'abc', auth: A1.sub.keys.auth } };
  assert.match((await P.pushSalvar({ subscription: chave, avisos: ['material'] })).error, /Chaves/);
  assert.match((await P.pushSalvar({ subscription: A1.sub, avisos: [] })).error, /pelo menos um/);
  assert.match((await P.pushSalvar({ subscription: A1.sub, avisos: ['hackear'] })).error, /pelo menos um/);
  assert.strictEqual(ABA, null, 'gravou algo com dado inválido');
});

teste('1º aparelho: cria a aba com os cabeçalhos e grava 1 linha (texto puro)', async () => {
  reset();
  const r = await P.pushSalvar({ subscription: A1.sub, avisos: ['material', 'seguro-sub', 'material', 'xx'], aparelho: 'iPhone <b>Nilmar</b>', app: 'obras' });
  assert.deepStrictEqual(r, { ok: true, avisos: ['material', 'seguro-sub'] });
  assert.deepStrictEqual(ABA[0], P.CABECALHOS);
  assert.strictEqual(ABA.length, 2);
  assert.strictEqual(coluna(1, 'Endpoint'), A1.sub.endpoint);
  assert.strictEqual(coluna(1, 'Avisos'), 'material, seguro-sub');
  assert.strictEqual(coluna(1, 'Situação'), 'Ativa');
  assert.strictEqual(coluna(1, 'App'), 'Obras');
  assert.strictEqual(coluna(1, 'Aparelho'), 'iPhone b Nilmar /b', 'sinais de HTML não podem ir para a planilha');
  assert.strictEqual(coluna(1, 'Cadastrado em'), '17/12/2026 10:30');
  // chave que começa com "-" ou "=" viraria fórmula na planilha sem o apóstrofo
  assert.ok(escritasBrutas.includes("'" + A1.sub.keys.auth) && escritasBrutas.includes("'" + A1.sub.endpoint), 'chave/endereço sem forçar texto');
});

teste('salvar de novo no mesmo aparelho atualiza a linha (não duplica)', async () => {
  await P.pushSalvar({ subscription: A1.sub, avisos: ['material', 'docs-sub', 'seguro-sub'], aparelho: 'iPhone do Nilmar', app: 'obras' });
  assert.strictEqual(ABA.length, 2);
  assert.strictEqual(coluna(1, 'Avisos'), 'material, docs-sub, seguro-sub');
  assert.strictEqual(coluna(1, 'Aparelho'), 'iPhone do Nilmar');
  await P.pushSalvar({ subscription: A2.sub, avisos: ['contrato', 'seguro-casa'], aparelho: 'iPhone da Paulinha', app: 'aluguel' });
  assert.strictEqual(ABA.length, 3);
  assert.strictEqual(coluna(2, 'App'), 'Aluguéis');
});

teste('a tela recebe o próprio aparelho e a lista — nunca endpoint/chaves de ninguém', async () => {
  const r = await P.pushInfo({ endpoint: A1.sub.endpoint });
  assert.deepStrictEqual(r.meu, { avisos: ['material', 'docs-sub', 'seguro-sub'], aparelho: 'iPhone do Nilmar' });
  assert.strictEqual(r.aparelhos.length, 2);
  assert.deepStrictEqual(r.aparelhos.map(a => a.esteAparelho), [true, false]);
  const json = JSON.stringify(r);
  [A1.sub.endpoint, A2.sub.endpoint, A1.sub.keys.p256dh, A2.sub.keys.auth].forEach(s => assert.ok(!json.includes(s), 'vazou ' + s.slice(0, 20)));
});

// ═══ 3. envio ════════════════════════════════════════════════
teste('aviso vai só para quem escolheu, criptografado e assinado', async () => {
  pedidos = [];
  const r = await P.notificar('material', { title: 'Material para amanhã — 365 grove st', body: 'Edelson pediu: Tinset' });
  assert.strictEqual(r.enviados, 1); assert.strictEqual(pedidos.length, 1);
  const p = pedidos[0];
  assert.strictEqual(p.url, A1.sub.endpoint);
  assert.strictEqual(p.headers['Content-Encoding'], 'aes128gcm');
  assert.ok(+p.headers.TTL >= 86400, 'TTL curto demais');
  assert.strictEqual(p.headers.Urgency, 'high');
  conferirVapid(p.headers.Authorization, 'https://fcm.googleapis.com');
  const msg = JSON.parse(decifrar(p.body, A1));
  assert.deepStrictEqual(msg, { title: 'Material para amanhã — 365 grove st', body: 'Edelson pediu: Tinset', url: '/', tag: 'material' });
  assert.strictEqual(coluna(1, 'Último envio'), '17/12/2026 10:30 — Pedido de material para amanhã');
  assert.strictEqual(coluna(2, 'Último envio'), '', 'mandou para quem não escolheu');
});

teste('aviso de aluguel abre o app de Aluguéis na aba Cadastros', async () => {
  pedidos = [];
  await P.notificar('contrato', { title: 'Contrato', body: 'x', tag: 'Contrato|26 Whitman' });
  assert.strictEqual(pedidos.length, 1); assert.strictEqual(pedidos[0].url, A2.sub.endpoint);
  const msg = JSON.parse(decifrar(pedidos[0].body, A2));
  assert.strictEqual(msg.url, '/rentals?aba=2'); assert.strictEqual(msg.tag, 'Contrato|26 Whitman');
});

teste('linha repetida do mesmo aparelho recebe 1 vez só', async () => {
  ABA.push(ABA[1].slice()); pedidos = [];
  await P.notificar('seguro-sub', { title: 't', body: 'b' });
  assert.strictEqual(pedidos.length, 1);
  ABA.pop();
});

teste('texto enorme é encurtado e a mensagem cabe no limite de 4 KB', async () => {
  pedidos = [];
  await P.notificar('material', { title: 'T'.repeat(300), body: 'massa '.repeat(400) });
  const msg = JSON.parse(decifrar(pedidos[0].body, A1));
  assert.ok(msg.title.length <= 90 && msg.title.endsWith('…'));
  assert.ok(msg.body.length <= 600 && msg.body.endsWith('…'));
  assert.ok(pedidos[0].body.length < 4096);
});

teste('410 logo depois de ativar (registro ainda se espalhando no Google) NÃO descarta o aparelho', async () => {
  respostas[A1.sub.endpoint] = 410;
  const r = await P.notificar('material', { title: 't', body: 'b' });
  assert.strictEqual(r.registrando, 1); assert.strictEqual(r.expiradas, 0);
  assert.strictEqual(coluna(1, 'Situação'), 'Ativa');
  assert.match(coluna(1, 'Último erro'), /ainda registrando/);
  assert.ok(Date.parse(coluna(1, 'Ativado em (UTC)')) > Date.now() - 60000, 'Ativado em (UTC) não gravado');
});

teste('aparelho recusado (410) sai da lista e não recebe mais', async () => {
  envelhecer(1); respostas[A1.sub.endpoint] = 410; pedidos = [];
  const r = await P.notificar('material', { title: 't', body: 'b' });
  assert.strictEqual(r.expiradas, 1);
  assert.strictEqual(coluna(1, 'Situação'), 'Expirada');
  assert.match(coluna(1, 'Último erro'), /não aceita mais \(410\)/);
  pedidos = [];
  await P.notificar('material', { title: 't', body: 'b' });
  assert.strictEqual(pedidos.length, 0);
  assert.strictEqual((await P.pushInfo({})).aparelhos.length, 1, 'expirado continua na lista da tela');
});

teste('reativar o aparelho expirado volta a receber', async () => {
  delete respostas[A1.sub.endpoint];
  await P.pushSalvar({ subscription: A1.sub, avisos: ['material'], aparelho: 'iPhone do Nilmar', app: 'obras' });
  assert.strictEqual(coluna(1, 'Situação'), 'Ativa'); assert.strictEqual(coluna(1, 'Último erro'), '');
  pedidos = []; await P.notificar('material', { title: 't', body: 'b' });
  assert.strictEqual(pedidos.length, 1);
});

teste('erro passageiro (500) fica anotado e o aparelho continua ativo', async () => {
  respostas[A1.sub.endpoint] = 500;
  const r = await P.notificar('material', { title: 't', body: 'b' });
  assert.strictEqual(r.falhas, 1);
  assert.strictEqual(coluna(1, 'Situação'), 'Ativa');
  assert.match(coluna(1, 'Último erro'), /HTTP 500/);
  delete respostas[A1.sub.endpoint];
});

teste('nada derruba quem chama: sem rede, sem planilha, sem aba, aviso desconhecido', async () => {
  redeCai = true;
  let r = await P.notificar('material', { title: 't', body: 'b' });
  assert.strictEqual(r.falhas, 1); redeCai = false;
  leituraFalha = true;
  r = await P.notificar('material', { title: 't', body: 'b' });
  assert.match(r.erro, /Quota/); leituraFalha = false;
  r = await P.notificar('nao-existe', { title: 't', body: 'b' });
  assert.match(r.erro, /desconhecido/);
  const guardada = ABA; ABA = null; pedidos = [];
  r = await P.notificar('material', { title: 't', body: 'b' });
  assert.strictEqual(r.enviados, 0); assert.strictEqual(pedidos.length, 0); assert.strictEqual(ABA, null, 'criou aba ao enviar');
  ABA = guardada;
});

teste('enviar teste: só para este aparelho; aparelho não ativado recebe orientação', async () => {
  pedidos = [];
  assert.deepStrictEqual(await P.pushTeste({ endpoint: A2.sub.endpoint, app: 'aluguel' }), { ok: true });
  assert.strictEqual(pedidos.length, 1);
  const msg = JSON.parse(decifrar(pedidos[0].body, A2));
  assert.match(msg.title, /teste/); assert.match(msg.body, /Contrato de aluguel a vencer/); assert.strictEqual(msg.url, '/rentals');
  assert.match((await P.pushTeste({ endpoint: 'https://fcm.googleapis.com/fcm/send/outro' })).error, /não está ativado/);
  // logo depois de ativar: tenta de novo até o Google aceitar
  respostas[A2.sub.endpoint] = [410, 410, 201]; pedidos = [];
  assert.deepStrictEqual(await P.pushTeste({ endpoint: A2.sub.endpoint }, { esperaMs: 0 }), { ok: true });
  assert.strictEqual(pedidos.length, 3);
  respostas[A2.sub.endpoint] = 410;
  assert.match((await P.pushTeste({ endpoint: A2.sub.endpoint }, { esperaMs: 0 })).error, /ainda está registrando/);
  assert.strictEqual(coluna(2, 'Situação'), 'Ativa');
  envelhecer(2);
  assert.match((await P.pushTeste({ endpoint: A2.sub.endpoint }, { esperaMs: 0 })).error, /recusou/);
  delete respostas[A2.sub.endpoint];
  await P.pushSalvar({ subscription: A2.sub, avisos: ['contrato', 'seguro-casa'], aparelho: 'iPhone da Paulinha', app: 'aluguel' });
});

teste('remover: o próprio aparelho (endpoint) ou outro da lista (id)', async () => {
  const id2 = (await P.pushInfo({})).aparelhos.find(a => a.aparelho === 'iPhone da Paulinha').id;
  assert.strictEqual((await P.pushRemover({ id: id2 })).removidos, 1);
  assert.strictEqual(coluna(2, 'Situação'), 'Removida');
  assert.strictEqual((await P.pushRemover({ endpoint: A1.sub.endpoint })).removidos, 1);
  pedidos = [];
  await P.notificar('material', { title: 't', body: 'b' }); await P.notificar('contrato', { title: 't', body: 'b' });
  assert.strictEqual(pedidos.length, 0);
  assert.strictEqual((await P.pushInfo({})).aparelhos.length, 0);
});

teste('inscrição refeita (chave nova ou troca pelo navegador) substitui a antiga', async () => {
  reset();
  await P.pushSalvar({ subscription: A1.sub, avisos: ['material', 'docs-sub'], aparelho: 'Android', app: 'obras' });
  const N = novoAparelho('https://fcm.googleapis.com/fcm/send/aparelho-1-novo');
  const r = await P.pushTrocar({ antigo: A1.sub.endpoint, subscription: N.sub });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(coluna(1, 'Situação'), 'Substituída');
  assert.strictEqual(coluna(2, 'Endpoint'), N.sub.endpoint);
  assert.strictEqual(coluna(2, 'Avisos'), 'material, docs-sub');
  assert.strictEqual(coluna(2, 'Aparelho'), 'Android');
  assert.match((await P.pushTrocar({ antigo: 'https://fcm.googleapis.com/fcm/send/nada', subscription: N.sub })).error, /não encontrada/);
  const M = novoAparelho('https://fcm.googleapis.com/fcm/send/aparelho-1-terceiro');
  await P.pushSalvar({ subscription: M.sub, avisos: ['material'], aparelho: 'Android', app: 'obras', antigo: N.sub.endpoint });
  assert.strictEqual(coluna(2, 'Situação'), 'Substituída');
  pedidos = []; await P.notificar('material', { title: 't', body: 'b' });
  assert.deepStrictEqual(pedidos.map(p => p.url), [M.sub.endpoint]);
});

teste('aba criada à mão sem todas as colunas: completa o cabeçalho ao salvar', async () => {
  reset();
  ABA = [['Cadastrado em', 'Aparelho', 'Avisos', 'Endpoint', 'Chave p256dh', 'Chave auth']];
  await P.pushSalvar({ subscription: A1.sub, avisos: ['material'], aparelho: 'PC', app: 'obras' });
  P.CABECALHOS.forEach(h => assert.ok(ABA[0].includes(h), 'faltou ' + h));
  assert.strictEqual(coluna(1, 'Situação'), 'Ativa');
});

teste('a aba "Notificações" não é confundida com outra aba pelo readAll', async () => {
  const src = fs.readFileSync(ap('_google.js'), 'utf8');
  const conjuntos = [...src.matchAll(/findValues\(byTitle, \[([^\]]+)\]\)/g)].map(m => m[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')));
  assert.ok(conjuntos.length >= 10, 'não achei as buscas do readAll');
  const cab = P.CABECALHOS.map(h => h.toLowerCase());
  conjuntos.forEach(kws => assert.ok(!kws.every(k => cab.some(h => h.includes(k))), 'colide com ' + kws.join(' + ')));
});

// ═══ 4. os avisos que disparam notificação ══════════════════
let chamadas = [], pushFalha = false;
const PUSH_ESPIAO = { notificar: async (aviso, msg) => { chamadas.push({ aviso, msg }); if (pushFalha) throw new Error('push quebrado'); return { enviados: 1 }; } };
let emails = [], emailFalha = false, LAB = [], flags = [], alertas = [];
const H_LAB = ['Carimbo de data/hora', 'Endereço da obra', 'Nome do funcionário', 'Hora de entrada', 'Hora de saída',
  'Comprou materiais hoje?', 'Valor total gasto', 'Quem pagou?', 'Algum material é necessário para amanhã?', 'Horas tabalhadas'];
const G2 = {
  normStr: s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' '),
  loadSheetIndex: async () => ({ tz: 'America/New_York', index: [
    { title: 'Registro', sheetId: 1, headers: LAB[0] },
    { title: 'Obras', sheetId: 2, headers: ['Endereço', 'Nome do Cliente', 'Orçamento', 'Finalizada'] },
    { title: 'Insurance & W9', sheetId: 3, headers: ['Company Name', 'COI Policy Number', 'AlertedExpired', 'Alerted30'] },
  ] }),
  findSheetEntry: (index, kws) => index.find(s => kws.every(k => s.headers.some(h => h.toLowerCase().includes(k)))) || null,
  readColumn: async (title, i) => (title === 'Obras' ? [['Endereço'], ['365 grove st, West Roxbury']].map(r => r[i]) : LAB.map(r => r[i])),
  buildRow: GFALSO.buildRow,
  appendRow: async (t, row) => { LAB.push(row.slice()); return LAB.length; },
  updateCell: async (t, r, c, v) => { LAB[0][c] = v; },
  updateRowCells: async (t, rowNum, headers, ups) => { if (t === 'Insurance & W9') flags.push(...ups.map(u => u.key)); else ups.forEach(u => { LAB[rowNum - 1][headers.indexOf(u.key)] = u.val; }); },
  sendEmail: async (to, subject) => { if (emailFalha) throw new Error('Gmail 503'); emails.push({ to, subject }); },
  nowInTz: () => '2026/12/17 18:00:00',
  nowFriendly: () => '17/12/2026 18:00',
  appendRows: async () => {}, batchUpdateRows: async () => 0, createSheet: async () => {}, deleteRow: async () => {},
  driveApi: () => ({}),
  readAll: async () => ({ subProfiles: SUBS }),
};
let SUBS = [];
function reset2() { chamadas = []; pushFalha = false; emails = []; emailFalha = false; LAB = [H_LAB.slice()]; flags = []; alertas = []; errosLog = []; }
const isoLocal = dias => { const d = new Date(); d.setDate(d.getDate() + dias); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };

function carregarComEspiao() {
  limparApi();
  stub('_google.js', G2);
  stub('_push.js', PUSH_ESPIAO);
}

teste('pedido de material: notificação junto com o e-mail, "Status do Aviso" igual', async () => {
  carregarComEspiao(); reset2();
  const A = require(ap('_actions.js'));
  const r = await A.addLabor({ emp: 'Edelson de Oliveira', addr: '365 grove st, West Roxbury', entryTime: '08:00', exitTime: '17:00', materialNeeded: 'Tinset\n2 sacos de cola' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(emails.length, 1);
  assert.strictEqual(chamadas.length, 1);
  assert.strictEqual(chamadas[0].aviso, 'material');
  assert.strictEqual(chamadas[0].msg.title, 'Material para amanhã — 365 grove st');
  assert.strictEqual(chamadas[0].msg.body, 'Edelson pediu: Tinset, 2 sacos de cola');
  assert.strictEqual(LAB[1][LAB[0].indexOf('Status do Aviso')], 'enviado 17/12/2026 18:00 → tenilmar@icloud.com');
});

teste('pedido de material: notificação quebrada não derruba o lançamento nem o e-mail', async () => {
  reset2(); pushFalha = true;
  const A = require(ap('_actions.js'));
  const r = await A.addLabor({ emp: 'Denys', addr: '365 grove st, West Roxbury', materialNeeded: 'Clips' });
  assert.strictEqual(r.ok, true); assert.strictEqual(emails.length, 1);
  assert.ok(/^enviado/.test(LAB[1][LAB[0].indexOf('Status do Aviso')]));
});

teste('sem material pedido: nenhuma notificação', async () => {
  reset2();
  await require(ap('_actions.js')).addLabor({ emp: 'Denys', addr: '365 grove st, West Roxbury', materialNeeded: '  ' });
  assert.strictEqual(chamadas.length, 0);
});

const FORM = { ownerName: 'John Smith', companyName: 'Acme Tile LLC', companyAddress: '1 Main St', email: 'john@acme.test',
  phone: '555-0100', coiPolicyNumber: 'WC-1', insuranceExpiration: '2027-12-31', coiUrl: 'https://drive/coi', ein: '12-3456789', w9Url: 'https://drive/w9' };

teste('subcontratado enviou documentos: notificação com empresa, quem enviou e vencimento', async () => {
  carregarComEspiao(); reset2();
  let salvo = { ok: true };
  stub('_actions.js', { addSubProfile: async () => salvo });
  const SF = require(ap('_subform-api.js'));
  assert.deepStrictEqual(await SF.subFormSubmit(FORM), { ok: true });
  assert.strictEqual(chamadas.length, 1);
  assert.strictEqual(chamadas[0].aviso, 'docs-sub');
  assert.strictEqual(chamadas[0].msg.title, 'Documentos recebidos — Acme Tile LLC');
  assert.match(chamadas[0].msg.body, /John Smith enviou o seguro \(COI\) e o W-9.*vence em 31\/12\/2027/);
  // cadastro que não salvou não notifica; notificação quebrada não muda a resposta do formulário
  chamadas = []; salvo = { error: 'Could not create the "Insurance & W9" tab.' };
  assert.ok((await SF.subFormSubmit(FORM)).error); assert.strictEqual(chamadas.length, 0);
  salvo = { ok: true }; pushFalha = true;
  assert.deepStrictEqual(await SF.subFormSubmit(FORM), { ok: true });
  // formulário incompleto: nada salvo, nada notificado
  chamadas = []; pushFalha = false;
  assert.ok((await SF.subFormSubmit({ ...FORM, w9Url: '' })).error); assert.strictEqual(chamadas.length, 0);
});

teste('seguro de subcontratado: 1 notificação com vencidos e vencendo, junto com o e-mail', async () => {
  carregarComEspiao(); reset2();
  SUBS = [
    { _row: 2, 'Company Name': 'Acme Tile LLC', 'Insurance Expiration': isoLocal(-3), 'Carimbo de data/hora': '2026/01/01', AlertedExpired: '', Alerted30: '' },
    { _row: 3, 'Company Name': 'Beta Plumbing', 'Insurance Expiration': isoLocal(10), 'Carimbo de data/hora': '2026/01/01', AlertedExpired: '', Alerted30: '' },
    { _row: 4, 'Company Name': 'Em Dia Inc', 'Insurance Expiration': isoLocal(200), 'Carimbo de data/hora': '2026/01/01', AlertedExpired: '', Alerted30: '' },
  ];
  const I = require(ap('_insurance-check.js'));
  const r = await I.runInsuranceCheck();
  assert.deepStrictEqual(r, { expired: 1, expiring: 1 });
  assert.strictEqual(emails.length, 1);
  assert.strictEqual(chamadas.length, 1); assert.strictEqual(chamadas[0].aviso, 'seguro-sub');
  assert.strictEqual(chamadas[0].msg.title, 'Seguro de 2 subcontratados: atenção');
  assert.match(chamadas[0].msg.body, /Vencido: Acme Tile LLC \(há 3 dias\)/);
  assert.match(chamadas[0].msg.body, /Vencendo: Beta Plumbing \(vence em 10 dias\)/);
  assert.ok(!/Em Dia/.test(chamadas[0].msg.body));
  assert.ok(flags.includes('AlertedExpired') && flags.includes('Alerted30'));
});

teste('seguro de subcontratado: e-mail falhou → notificação sai, marcas não, amanhã tenta de novo', async () => {
  reset2(); emailFalha = true;
  SUBS = [{ _row: 2, 'Company Name': 'Beta Plumbing', 'Insurance Expiration': isoLocal(1), 'Carimbo de data/hora': '2026/01/01', AlertedExpired: '', Alerted30: '' }];
  await assert.rejects(() => require(ap('_insurance-check.js')).runInsuranceCheck(), /Gmail 503/);
  assert.strictEqual(chamadas.length, 1);
  assert.strictEqual(chamadas[0].msg.title, 'Seguro de subcontratado vencendo');
  assert.match(chamadas[0].msg.body, /vence amanhã/);
  assert.strictEqual(flags.length, 0);
});

teste('seguro de subcontratado: notificação quebrada não impede e-mail nem marcas', async () => {
  reset2(); pushFalha = true;
  SUBS = [{ _row: 2, 'Company Name': 'Beta Plumbing', 'Insurance Expiration': isoLocal(5), 'Carimbo de data/hora': '2026/01/01', AlertedExpired: '', Alerted30: '' }];
  await require(ap('_insurance-check.js')).runInsuranceCheck();
  assert.strictEqual(emails.length, 1); assert.deepStrictEqual(flags, ['Alerted30']);
});

function cronComCasas(casas) {
  carregarComEspiao();
  stub('_insurance-check.js', { runInsuranceCheck: async () => ({ expired: 0, expiring: 0 }) });
  stub('_rentals.js', {
    getRentalsSS: async () => 'ss-aluguel',
    readAllRentals: async () => ({ casas, alertas }),
    appendRental: async (ss, aba, row) => { alertas.push({ Tipo: row[0], 'Endereço': row[1], Marco: String(row[2]).replace(/^'/, '') }); },
    buildRow: (headers, mapping) => headers.map(h => { const m = mapping.find(x => x.key === h); return m ? (m.forceText ? "'" + m.val : m.val) : ''; }),
    TABS: { Alertas: ['Tipo', 'Endereço', 'Marco', 'Enviado em'] },
    nowInTz: () => '2026-12-17 07:00:00',
  });
  return require(ap('rentals-cron.js'));
}
const resFalso = () => ({ c: 0, body: null, status(c) { this.c = c; return this; }, json(o) { this.body = o; return this; } });

teste('contrato e seguro da casa: notificação junto com o e-mail para a Paulinha', async () => {
  reset2();
  const cron = cronComCasas([{ 'Endereço': '26 Whitman St, Leominster MA', Inquilino: 'Maria Silva', Seguradora: 'Safety',
    'Fim do Contrato': isoLocal(20), 'Vigência do Seguro': isoLocal(50) }]);
  const res = resFalso();
  await cron({ headers: {} }, res);
  assert.strictEqual(res.c, 200);
  assert.strictEqual(emails.length, 2);
  assert.deepStrictEqual(chamadas.map(c => c.aviso), ['contrato', 'seguro-casa']);
  assert.strictEqual(chamadas[0].msg.title, 'Contrato de aluguel a vencer (faltam 1 mês)');
  assert.match(chamadas[0].msg.body, /^26 Whitman St, Leominster MA — vence em \d\d\/\d\d\/\d{4}\. Inquilino: Maria Silva\.$/);
  assert.strictEqual(chamadas[1].msg.title, 'Seguro residencial a vencer (faltam 2 meses)');
  assert.match(chamadas[1].msg.body, /Seguradora: Safety\.$/);
  assert.strictEqual(alertas.length, 2);
  // no dia seguinte o mesmo marco não repete (nem e-mail nem notificação)
  chamadas = []; emails = [];
  await cron({ headers: {} }, resFalso());
  assert.strictEqual(chamadas.length, 0); assert.strictEqual(emails.length, 0);
});

teste('contrato: e-mail falhou → não marca como enviado; notificação quebrada não atrapalha', async () => {
  reset2(); emailFalha = true;
  let cron = cronComCasas([{ 'Endereço': '85 Edward St', Inquilino: '', 'Fim do Contrato': isoLocal(10) }]);
  let res = resFalso(); await cron({ headers: {} }, res);
  assert.strictEqual(chamadas.length, 1); assert.strictEqual(alertas.length, 0);
  assert.match(res.body.alertas[0].error, /Gmail 503/);
  assert.strictEqual(chamadas[0].msg.body.includes('Inquilino'), false, 'inquilino vazio não aparece');
  reset2(); pushFalha = true;
  cron = cronComCasas([{ 'Endereço': '85 Edward St', 'Fim do Contrato': isoLocal(10) }]);
  res = resFalso(); await cron({ headers: {} }, res);
  assert.strictEqual(emails.length, 1); assert.strictEqual(alertas.length, 1); assert.strictEqual(res.body.alertas[0].sent, true);
});

teste('todo aviso disparado no código existe na lista do sino', async () => {
  const ids = P.AVISOS.map(a => a.id);
  const usados = new Set();
  for (const f of fs.readdirSync(API).filter(f => f.endsWith('.js') && f !== '_push.js')) {
    const src = fs.readFileSync(ap(f), 'utf8');
    for (const m of src.matchAll(/notificar\(\s*['"]([\w-]+)['"]/g)) usados.add(m[1]);
    for (const m of src.matchAll(/\?\s*'([\w-]+)'\s*:\s*'([\w-]+)',\s*\{/g)) { usados.add(m[1]); usados.add(m[2]); }
  }
  ['material', 'docs-sub', 'seguro-sub', 'contrato', 'seguro-casa', 'entrada'].forEach(id => assert.ok(usados.has(id), 'nenhum disparo de ' + id));
  [...usados].forEach(id => assert.ok(ids.includes(id), id + ' não está em AVISOS'));
});

// ═══ 5. service worker ═══════════════════════════════════════
function carregarSw() {
  const L = {}, mostradas = [], abertas = [], mensagens = [];
  let janelas = [];
  const self = {
    addEventListener: (t, fn) => { L[t] = fn; }, skipWaiting() {},
    location: { origin: 'https://app.teste' },
    registration: { showNotification: async (t, o) => { mostradas.push({ t, o }); }, pushManager: {} },
    clients: { claim: async () => {}, matchAll: async () => janelas, openWindow: async u => { abertas.push(u); } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), { self, URL, fetch: async () => ({}), console });
  const disparar = async (tipo, ev) => { const ps = []; L[tipo]({ waitUntil: p => ps.push(p), ...ev }); await Promise.all(ps); };
  return { L, mostradas, abertas, mensagens, disparar, setJanelas: j => { janelas = j; } };
}

teste('service worker: mostra a notificação com título, texto, ícone e destino', async () => {
  const sw = carregarSw();
  await sw.disparar('push', { data: { json: () => ({ title: 'Documentos recebidos — Acme', body: 'John enviou', url: '/?aba=6', tag: 'docs-1' }) } });
  assert.strictEqual(sw.mostradas.length, 1);
  const { t, o } = sw.mostradas[0];
  assert.strictEqual(t, 'Documentos recebidos — Acme');
  assert.strictEqual(o.body, 'John enviou'); assert.strictEqual(o.icon, '/icon-192.png');
  assert.strictEqual(o.data.url, '/?aba=6'); assert.strictEqual(o.tag, 'docs-1'); assert.strictEqual(o.renotify, true);
});

teste('service worker: mensagem fora do formato ou vazia também vira notificação (exigência do iPhone)', async () => {
  const sw = carregarSw();
  await sw.disparar('push', { data: { json: () => { throw new SyntaxError('x'); }, text: () => 'texto solto' } });
  await sw.disparar('push', { data: null });
  assert.strictEqual(sw.mostradas.length, 2);
  assert.strictEqual(sw.mostradas[0].t, 'NJR Bathrooms'); assert.strictEqual(sw.mostradas[0].o.body, 'texto solto');
  assert.strictEqual(sw.mostradas[1].t, 'NJR Bathrooms'); assert.strictEqual(sw.mostradas[1].o.data.url, '/');
});

teste('service worker: tocar com o app aberto traz para frente e pede a aba; fechado, abre o endereço', async () => {
  const sw = carregarSw();
  let focou = 0; const msgs = [];
  sw.setJanelas([{ url: 'https://app.teste/', focus: async () => { focou++; }, postMessage: m => msgs.push(m) }]);
  const fechou = [];
  await sw.disparar('notificationclick', { notification: { close: () => fechou.push(1), data: { url: '/?aba=6' } } });
  assert.strictEqual(fechou.length, 1); assert.strictEqual(focou, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(msgs)), [{ tipo: 'njr-abrir-aba', aba: 6 }]); assert.deepStrictEqual(sw.abertas, []);
  await sw.disparar('notificationclick', { notification: { close() {}, data: { url: '/rentals?aba=2' } } });
  assert.deepStrictEqual(sw.abertas, ['https://app.teste/rentals?aba=2'], 'app de Obras aberto não serve para aviso de aluguel');
  await sw.disparar('notificationclick', { notification: { close() {}, data: { url: '/' } } });
  assert.strictEqual(msgs.length, 1, 'sem ?aba não manda mensagem');
});

teste('service worker: não guarda páginas em cache (o app sempre abre a versão nova)', async () => {
  const sw = carregarSw();
  assert.ok(!sw.L.fetch, 'tem handler de fetch'); assert.ok(sw.L.push && sw.L.notificationclick && sw.L.pushsubscriptionchange);
  assert.ok(!/caches\./.test(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8')));
});

// ═══ 6. o sino nas telas ═════════════════════════════════════
teste('sino: ajudantes do módulo (chave, iPhone sem instalar, nome do aparelho)', async () => {
  const win = {};
  const ctx = { window: win, navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)', standalone: false, platform: 'iPhone' }, atob: s => Buffer.from(s, 'base64').toString('latin1'), document: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets', 'notificacoes.js'), 'utf8'), ctx);
  const t = win.NJRPush._t;
  assert.strictEqual(typeof win.NJRPush.abrir, 'function');
  const k = P._t.vapid().publicKey;
  assert.deepStrictEqual(Buffer.from(t.chaveBytes(k)), deB64u(k));
  const bytes = t.chaveBytes(k);
  assert.strictEqual(t.mesmaChave({ options: { applicationServerKey: bytes.buffer.slice(0) } }, bytes), true);
  assert.strictEqual(t.mesmaChave({ options: { applicationServerKey: new Uint8Array(65).buffer } }, bytes), false);
  assert.strictEqual(t.mesmaChave({}, bytes), true);
  const amb = t.ambiente();
  assert.deepStrictEqual([amb.ios, amb.instalado, amb.suporta], [true, false, false]);
  assert.strictEqual(t.nomePadrao(amb), 'iPhone');
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'notificacoes.js'), 'utf8');
  const padrao = /const PADRAO = \{ obras: \[([^\]]+)\], aluguel: \[([^\]]+)\] \}/.exec(src);
  assert.ok(padrao, 'PADRAO não encontrado');
  const ids = P.AVISOS.map(a => a.id);
  (padrao[1] + ',' + padrao[2]).split(',').map(s => s.trim().replace(/'/g, '')).forEach(id => assert.ok(ids.includes(id), id));
  // a permissão é pedida antes de qualquer espera (o iPhone exige o toque)
  const salvar = src.slice(src.indexOf('async function salvar()'), src.indexOf('async function testar()'));
  assert.ok(salvar.indexOf('requestPermission') > 0 && salvar.indexOf('await') === salvar.indexOf('await Notification.requestPermission()'),
    'há um await antes do requestPermission');
});

teste('sino ligado no app de Obras e no de Aluguéis; ações no servidor', async () => {
  for (const [f, app, max] of [['index.html', 'obras', 10], ['rentals.html', 'aluguel', 5]]) {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(/id="notifBtn" onclick="abrirNotificacoes\(\)"/.test(html), f + ': botão do sino');
    assert.ok(html.includes("NJRPush.abrir({ app: '" + app + "' })") || html.includes("NJRPush.abrir({app:'" + app + "'})"), f + ': app errado');
    assert.ok(html.includes('/assets/notificacoes.js?v='), f + ': caminho do módulo');
    assert.ok(/loadData\(\);\s*abrirAbaPedida\(\);/.test(html), f + ': aba pedida depois do login');
    assert.ok(html.includes('n<=' + max) || html.includes('n <= ' + max), f + ': limite de abas');
  }
  const w = fs.readFileSync(ap('write.js'), 'utf8');
  ['pushInfo', 'pushSalvar', 'pushRemover', 'pushTeste', 'pushTrocar'].forEach(a => {
    assert.ok(w.includes(a + ': PUSH.' + a), 'write.js sem ' + a);
    assert.strictEqual(typeof P[a], 'function');
  });
  // ações do sino ficam DEPOIS da checagem do login (não estão na lista pública)
  assert.ok(w.indexOf('pushInfo') < w.indexOf('module.exports') && !/action === 'push/.test(w));
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const h = v.headers.find(x => x.source === '/sw.js');
  assert.ok(h && h.headers.some(x => x.key === 'Cache-Control' && /no-cache/.test(x.value)), 'vercel.json: /sw.js sem no-cache');
  assert.ok(fs.existsSync(path.join(ROOT, 'sw.js')) && fs.existsSync(path.join(ROOT, 'assets', 'notificacoes.js')));
  assert.ok(fs.readdirSync(API).filter(f => f.endsWith('.js') && !f.startsWith('_')).length <= 12, 'passou de 12 funções na Vercel');
});

// ── convite depois da senha (assets/convite-notificacoes.js) ──
function carregarConvite(nav, win = {}) {
  const ctx = { window: win, navigator: nav, document: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets', 'convite-notificacoes.js'), 'utf8'), ctx);
  return win.NJRConvite;
}
teste('convite: só no celular, só quem ainda não respondeu, e respeita o "Agora não"', async () => {
  const { decidir } = carregarConvite({ userAgent: '' })._t;
  const agora = Date.parse('2026-12-17T12:00:00Z');
  const cel = { celular: true, ios: false, instalado: false, suporta: true };
  const iph = { celular: true, ios: true, instalado: true, suporta: true };
  assert.strictEqual(decidir({ ...cel, celular: false }, 'default', 0, agora), null, 'computador não recebe convite');
  assert.strictEqual(decidir(cel, 'default', 0, agora), 'ativar', 'Android ainda sem resposta');
  assert.strictEqual(decidir(iph, 'default', 0, agora), 'ativar', 'iPhone com o app instalado');
  assert.strictEqual(decidir({ ...iph, instalado: false, suporta: false }, '', 0, agora), 'instalar', 'iPhone no Safari: mostra como instalar');
  assert.strictEqual(decidir(cel, 'granted', 0, agora), null, 'já ativou (ou desativou no sino)');
  assert.strictEqual(decidir(cel, 'denied', 0, agora), null, 'bloqueou: o convite não insiste');
  assert.strictEqual(decidir({ ...cel, suporta: false }, '', 0, agora), null, 'navegador sem notificação');
  assert.strictEqual(decidir(cel, 'default', agora + 1000, agora), null, 'adiado ainda vale');
  assert.strictEqual(decidir({ ...iph, instalado: false }, '', agora + 1000, agora), null, 'adiado vale também no Safari');
  assert.strictEqual(decidir(cel, 'default', agora - 1000, agora), 'ativar', 'adiamento venceu');
});
teste('convite: "Agora não" adia 30 dias e "Ativar" 3, por app, sem quebrar em modo privado', async () => {
  const t = carregarConvite({ userAgent: '' })._t;
  const mem = {}, ls = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const agora = 1000;
  t.adiar('obras', t.ADIA_AGORA_NAO, ls, agora);
  t.adiar('aluguel', t.ADIA_ATIVAR, ls, agora);
  assert.strictEqual(t.lerAdiado('obras', ls), agora + 30 * 86400000);
  assert.strictEqual(t.lerAdiado('aluguel', ls), agora + 3 * 86400000);
  const quebrado = { getItem() { throw new Error('privado'); }, setItem() { throw new Error('privado'); } };
  assert.strictEqual(t.lerAdiado('obras', quebrado), 0);
  t.adiar('obras', 1, quebrado, agora); // não pode lançar
  const amb = carregarConvite({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)', standalone: false, platform: 'iPhone' })._t.ambiente();
  assert.deepStrictEqual([amb.celular, amb.ios, amb.instalado, amb.suporta], [true, true, false, false]);
  const pc = carregarConvite({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' })._t.ambiente();
  assert.strictEqual(pc.celular, false);
});
teste('convite: nunca pede a permissão sozinho; ligado depois da senha nos 2 apps', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'convite-notificacoes.js'), 'utf8');
  assert.ok(!/requestPermission|pushManager|serviceWorker\.register/.test(src), 'o convite só abre o sino — quem pede é o "Salvar e ativar"');
  for (const [f, app] of [['index.html', 'obras'], ['rentals.html', 'aluguel']]) {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(html.includes('<script src="/assets/convite-notificacoes.js" defer></script>'), f + ': script do convite');
    assert.ok(/abrirAbaPedida\(\);\s*convidarNotificacoes\(\);/.test(html), f + ': convite depois do login');
    const fn = html.slice(html.indexOf('function convidarNotificacoes'), html.indexOf('function convidarNotificacoes') + 400);
    assert.ok(fn.replace(/\s/g, '').includes("NJRConvite.mostrar({app:'" + app + "',abrir:abrirNotificacoes})"), f + ': app/sino errados');
  }
  assert.ok(!fs.readFileSync(path.join(ROOT, 'employees.html'), 'utf8').includes('convite-notificacoes'), 'app dos funcionários não tem sino');
});

// ── execução ──
(async () => {
  for (const [nome, fn] of fila) {
    try { await fn(); console.log('  ok  ' + nome); }
    catch (e) { fails++; console.log('  FALHOU  ' + nome + '\n          ' + (e && e.message)); }
  }
  console.error = errOrig;
  console.log(fails ? '\n' + fails + ' falha(s).' : '\nnotificações no celular ok.');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error = errOrig; console.log('  FALHOU  exceção: ' + e.stack); process.exit(1); });
