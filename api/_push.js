// ============================================================
// NJR Bathrooms — notificações no celular (Web Push)
//
// Cada aparelho que ativa as notificações (sino no app de Obras ou de Aluguéis)
// vira 1 linha na aba "Notificações" da planilha principal, com os avisos que
// ele escolheu receber. Os avisos por e-mail continuam saindo: a notificação é
// um canal a mais, disparado no mesmo momento.
//
// Sem biblioteca: a criptografia da mensagem (RFC 8291, aes128gcm) e a
// assinatura do remetente (VAPID, RFC 8292) usam só o crypto do Node. A
// criptografia é conferida contra o exemplo da própria RFC em
// scripts/test-push.js.
//
// Chave do remetente (VAPID): VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY se existirem
// na Vercel; senão é derivada do JWT_SECRET (HKDF), como as chaves dos
// formulários públicos. Trocar o JWT_SECRET troca a chave e os aparelhos
// precisam ativar de novo (o sino detecta e refaz a inscrição ao salvar).
//
// notificar() NUNCA lança: quem chama (lançamento de horas, formulário do
// subcontratado, cron) não pode falhar por causa da notificação.
// ============================================================

const crypto = require('crypto');
const G = require('./_google');

const ABA = 'Notificações';
const CABECALHOS = ['Cadastrado em', 'Aparelho', 'App', 'Avisos', 'Situação', 'Endpoint',
  'Chave p256dh', 'Chave auth', 'Último envio', 'Último erro', 'Ativado em (UTC)'];
const TZ = 'America/New_York';
// Logo depois da inscrição o serviço do Google responde 410 por ~15 s até o
// registro se espalhar (visto no teste de ponta a ponta com o Chrome). Nesse
// intervalo um 410 NÃO quer dizer "aparelho saiu": não descarta.
const JANELA_REGISTRO_MS = 15 * 60 * 1000;
const ESPERA_TESTE_MS = 5000;

// Os avisos que podem virar notificação. "url" = o que abre ao tocar
// (?aba=N abre a aba N depois do login).
const AVISOS = [
  { id: 'material',    grupo: 'Obras',    nome: 'Pedido de material para amanhã',            url: '/' },
  { id: 'docs-sub',    grupo: 'Obras',    nome: 'Subcontratado enviou documentos',           url: '/?aba=6' },
  { id: 'seguro-sub',  grupo: 'Obras',    nome: 'Seguro de subcontratado vencendo ou vencido', url: '/?aba=6' },
  { id: 'contrato',    grupo: 'Aluguéis', nome: 'Contrato de aluguel a vencer',              url: '/rentals?aba=2' },
  { id: 'seguro-casa', grupo: 'Aluguéis', nome: 'Seguro residencial a vencer',               url: '/rentals?aba=2' },
  { id: 'entrada',     grupo: 'Aluguéis', nome: 'Entrada de inquilino (prazos e mudança)',   url: '/rentals?aba=2&sub=entradas' },
];
const avisoDe = id => AVISOS.find(a => a.id === id) || null;

// Só os serviços de notificação dos navegadores: o servidor faz POST no
// endereço que o aparelho mandou, então nada fora desta lista é aceito.
const HOSTS_PUSH = [
  /^fcm\.googleapis\.com$/,               // Chrome / Android / Edge antigo
  /^android\.googleapis\.com$/,
  /(^|\.)push\.apple\.com$/,               // iPhone / Safari
  /(^|\.)push\.services\.mozilla\.com$/,   // Firefox
  /(^|\.)notify\.windows\.com$/,           // Edge (Windows)
];
function endpointValido(u) {
  try {
    const x = new URL(String(u || ''));
    return x.protocol === 'https:' && !x.port && !x.username && HOSTS_PUSH.some(r => r.test(x.hostname));
  } catch (_) { return false; }
}

// ── base64url ─────────────────────────────────────────────
const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64u = s => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// ── chave do remetente (VAPID) ────────────────────────────
// "sub" é o contato que os serviços da Apple/Google usam se precisarem falar
// com quem envia; tem de ser https: ou mailto:.
const SUB_VAPID = process.env.VAPID_SUBJECT || 'https://dashboard-gamma-beryl-22.vercel.app';

let _vapid = null;
function vapid() {
  if (_vapid) return _vapid;
  const ecdh = crypto.createECDH('prime256v1');
  let d;
  if (process.env.VAPID_PRIVATE_KEY) {
    d = deB64u(process.env.VAPID_PRIVATE_KEY);
    ecdh.setPrivateKey(d);
  } else {
    const segredo = process.env.JWT_SECRET;
    if (!segredo) throw new Error('JWT_SECRET ausente: sem ele não há chave para assinar as notificações.');
    // 1 em ~4 bilhões das saídas cai fora da curva; a próxima serve.
    for (let i = 0; ; i++) {
      d = Buffer.from(crypto.hkdfSync('sha256', segredo, 'njr-push', 'vapid-p256/' + i, 32));
      try { ecdh.setPrivateKey(d); break; } catch (e) { if (i >= 8) throw e; }
    }
  }
  const pub = ecdh.getPublicKey();                       // 65 bytes, 0x04 || x || y
  const d32 = Buffer.concat([Buffer.alloc(Math.max(0, 32 - d.length)), d]);
  const key = crypto.createPrivateKey({ format: 'jwk', key: {
    kty: 'EC', crv: 'P-256', d: b64u(d32), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)),
  } });
  _vapid = { publicKey: b64u(pub), key };
  return _vapid;
}

// Authorization: vapid t=<JWT ES256>, k=<chave pública>. O JWT vale 12 h
// (a Apple recusa mais de 24 h) e é reaproveitado por serviço até faltar 1 h.
const _jwt = new Map();
function cabecalhoVapid(endpoint) {
  const aud = new URL(endpoint).origin;
  const agora = Math.floor(Date.now() / 1000);
  const c = _jwt.get(aud);
  if (c && c.exp - agora > 3600) return c.valor;
  const exp = agora + 12 * 3600;
  const parte = o => b64u(Buffer.from(JSON.stringify(o), 'utf8'));
  const ini = parte({ typ: 'JWT', alg: 'ES256' }) + '.' + parte({ aud, exp, sub: SUB_VAPID });
  const v = vapid();
  const sig = crypto.sign('sha256', Buffer.from(ini), { key: v.key, dsaEncoding: 'ieee-p1363' });
  const valor = 'vapid t=' + ini + '.' + b64u(sig) + ', k=' + v.publicKey;
  _jwt.set(aud, { exp, valor });
  return valor;
}

// ── criptografia da mensagem (RFC 8291, Content-Encoding: aes128gcm) ──
// teste = { asPrivate, salt } só para reproduzir o exemplo da RFC.
const hkdf = (salt, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n));
function cifrar(texto, p256dh, auth, teste) {
  const uaPublic = deB64u(p256dh);
  const authSecret = deB64u(auth);
  const ecdh = crypto.createECDH('prime256v1');
  if (teste && teste.asPrivate) ecdh.setPrivateKey(deB64u(teste.asPrivate)); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const segredo = ecdh.computeSecret(uaPublic);
  const salt = teste && teste.salt ? deB64u(teste.salt) : crypto.randomBytes(16);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), uaPublic, asPublic]);
  const ikm = hkdf(authSecret, segredo, keyInfo, 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0', 'latin1'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0', 'latin1'), 12);

  // registro único: texto + delimitador 0x02 (último registro), sem preenchimento
  const claro = Buffer.concat([Buffer.from(texto, 'utf8'), Buffer.from([2])]);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const cifrado = Buffer.concat([c.update(claro), c.final(), c.getAuthTag()]);

  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, cifrado]);
}

// Um envio. Devolve { status, txt } — 201 = entregue ao serviço do aparelho;
// 404/410 = o aparelho não aceita mais (app removido, permissão retirada).
async function enviarUm(a, payload, opts) {
  const o = opts || {};
  const corpo = cifrar(JSON.stringify(payload), a.p256dh, a.auth);
  const r = await (o.fetchFn || fetch)(a.endpoint, {
    method: 'POST',
    headers: {
      TTL: String(o.ttl || 3 * 86400),             // aparelho desligado: guarda por até 3 dias
      Urgency: 'high',
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      Authorization: cabecalhoVapid(a.endpoint),
    },
    body: corpo,
    signal: AbortSignal.timeout(10000),
  });
  let txt = '';
  if (r.status >= 300) { try { txt = String(await r.text()).replace(/\s+/g, ' ').slice(0, 160); } catch (_) {} }
  return { status: r.status, txt };
}

// ── aba "Notificações" ────────────────────────────────────
async function lerAba() {
  let valores;
  try {
    const r = await G.sheetsApi().spreadsheets.values.get({
      spreadsheetId: G.SPREADSHEET_ID, range: G.q(ABA), valueRenderOption: 'UNFORMATTED_VALUE',
    });
    valores = (r && r.data && r.data.values) || [];
  } catch (e) {
    if (/unable to parse range/i.test(String(e && e.message))) return { existe: false, headers: [], linhas: [] };
    throw e;
  }
  const headers = (valores[0] || []).map(h => String(h).trim());
  const linhas = valores.slice(1).map((v, i) => {
    const o = { _row: i + 2 };
    headers.forEach((h, j) => { if (h) o[h] = v[j] == null ? '' : v[j]; });
    return o;
  });
  return { existe: true, headers, linhas };
}

async function garantirAba() {
  const aba = await lerAba();
  if (!aba.existe) {
    await G.createSheet(ABA, CABECALHOS);
    return { existe: true, headers: CABECALHOS.slice(), linhas: [] };
  }
  const faltam = CABECALHOS.filter(h => !aba.headers.includes(h));
  if (faltam.length) {
    const novos = aba.headers.concat(faltam);
    await G.sheetsApi().spreadsheets.values.update({
      spreadsheetId: G.SPREADSHEET_ID, range: G.q(ABA) + '!A1', valueInputOption: 'RAW',
      requestBody: { values: [novos] },
    });
    aba.headers = novos;
  }
  return aba;
}

function assinaturas(aba) {
  return aba.linhas.map(o => ({
    row: o._row,
    endpoint: String(o['Endpoint'] || '').trim(),
    p256dh: String(o['Chave p256dh'] || '').trim(),
    auth: String(o['Chave auth'] || '').trim(),
    avisos: String(o['Avisos'] || '').split(',').map(s => s.trim()).filter(Boolean),
    aparelho: String(o['Aparelho'] || '').trim(),
    app: String(o['App'] || '').trim(),
    situacao: String(o['Situação'] || '').trim() || 'Ativa',
    cadastrado: String(o['Cadastrado em'] || '').trim(),
    ultimoEnvio: String(o['Último envio'] || '').trim(),
    ultimoErro: String(o['Último erro'] || '').trim(),
    ativadoEm: Date.parse(String(o['Ativado em (UTC)'] || '').trim()) || 0,
  })).filter(a => a.endpoint);
}
const ativas = aba => assinaturas(aba).filter(a => a.situacao === 'Ativa');
const idDe = endpoint => crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 16);
const agora = () => G.nowFriendly(TZ);
const cortar = (s, n) => { const t = String(s == null ? '' : s).trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const limpar = (s, n) => cortar(String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' '), n);

function validarAssinatura(s) {
  const sub = s || {};
  const k = sub.keys || {};
  if (!endpointValido(sub.endpoint)) return 'Endereço de notificação inválido para este aparelho.';
  const p = deB64u(k.p256dh), a = deB64u(k.auth);
  if (p.length !== 65 || p[0] !== 4 || a.length !== 16) return 'Chaves de notificação inválidas para este aparelho.';
  return '';
}

// ── ações do app (write.js, com login de admin) ───────────
// Estado para o sino: chave pública, lista de avisos, o que ESTE aparelho
// recebe e os aparelhos cadastrados — sem endpoint nem chaves dos outros.
async function pushInfo(p) {
  const aba = await lerAba();
  const ep = String((p && p.endpoint) || '');
  const lista = ativas(aba);
  const meu = ep ? lista.find(a => a.endpoint === ep) : null;
  return {
    ok: true,
    publicKey: vapid().publicKey,
    avisos: AVISOS.map(({ id, grupo, nome }) => ({ id, grupo, nome })),
    meu: meu ? { avisos: meu.avisos, aparelho: meu.aparelho } : null,
    aparelhos: lista.map(a => ({
      id: idDe(a.endpoint), aparelho: a.aparelho, app: a.app, avisos: a.avisos,
      cadastrado: a.cadastrado, ultimoEnvio: a.ultimoEnvio, ultimoErro: a.ultimoErro,
      esteAparelho: !!ep && a.endpoint === ep,
    })),
  };
}

// Ativa ou atualiza ESTE aparelho (1 linha por endereço de notificação).
// antigo = endereço anterior do mesmo aparelho (inscrição refeita).
async function pushSalvar(p) {
  const prm = p || {};
  const erro = validarAssinatura(prm.subscription);
  if (erro) return { error: erro };
  const sub = prm.subscription;
  const avisos = [...new Set((Array.isArray(prm.avisos) ? prm.avisos : []).map(String))].filter(avisoDe);
  if (!avisos.length) return { error: 'Escolha pelo menos um aviso.' };
  const aparelho = limpar(prm.aparelho, 60) || 'Aparelho';
  const app = prm.app === 'aluguel' ? 'Aluguéis' : 'Obras';

  const aba = await garantirAba();
  const todas = assinaturas(aba);
  const mesmas = todas.filter(a => a.endpoint === sub.endpoint);
  const antigo = String(prm.antigo || '');
  const campos = [
    { key: 'Aparelho', val: aparelho, forceText: true },
    { key: 'App', val: app, forceText: true },
    { key: 'Avisos', val: avisos.join(', '), forceText: true },
    { key: 'Situação', val: 'Ativa', forceText: true },
    { key: 'Chave p256dh', val: sub.keys.p256dh, forceText: true },
    { key: 'Chave auth', val: sub.keys.auth, forceText: true },
    { key: 'Ativado em (UTC)', val: new Date().toISOString(), forceText: true },
  ];
  const lote = [];
  if (mesmas.length) {
    lote.push({ rowNum: mesmas[0].row, updates: campos.concat([{ key: 'Último erro', val: '' }]) });
    mesmas.slice(1).forEach(a => lote.push({ rowNum: a.row, updates: [{ key: 'Situação', val: 'Removida', forceText: true }] }));
  }
  if (antigo && antigo !== sub.endpoint) {
    todas.filter(a => a.endpoint === antigo && a.situacao === 'Ativa')
      .forEach(a => lote.push({ rowNum: a.row, updates: [{ key: 'Situação', val: 'Substituída', forceText: true }] }));
  }
  if (!mesmas.length) {
    await G.appendRow(ABA, G.buildRow(aba.headers, campos.concat([
      { key: 'Cadastrado em', val: agora(), forceText: true },
      { key: 'Endpoint', val: sub.endpoint, forceText: true },
    ])));
  }
  if (lote.length) await G.batchUpdateRows(ABA, aba.headers, lote);
  return { ok: true, avisos };
}

// Desativa um aparelho: o próprio (endpoint) ou outro da lista (id).
async function pushRemover(p) {
  const prm = p || {};
  const aba = await lerAba();
  const alvo = ativas(aba).filter(a => (prm.endpoint && a.endpoint === String(prm.endpoint))
    || (prm.id && idDe(a.endpoint) === String(prm.id)));
  if (alvo.length) {
    await G.batchUpdateRows(ABA, aba.headers, alvo.map(a => ({ rowNum: a.row, updates: [
      { key: 'Situação', val: 'Removida', forceText: true },
      { key: 'Último erro', val: agora() + ' — desativado no app', forceText: true },
    ] })));
  }
  return { ok: true, removidos: alvo.length };
}

// O navegador trocou a inscrição sozinho (service worker, pushsubscriptionchange):
// mantém aparelho e avisos da linha antiga.
async function pushTrocar(p) {
  const prm = p || {};
  const aba = await lerAba();
  const velha = ativas(aba).find(a => a.endpoint === String(prm.antigo || ''));
  if (!velha) return { error: 'Inscrição anterior não encontrada.' };
  return pushSalvar({ subscription: prm.subscription, avisos: velha.avisos, aparelho: velha.aparelho,
    app: velha.app === 'Aluguéis' ? 'aluguel' : 'obras', antigo: velha.endpoint });
}

// Notificação de teste só para ESTE aparelho.
async function pushTeste(p, opts) {
  const prm = p || {};
  const aba = await lerAba();
  const a = ativas(aba).find(x => x.endpoint === String(prm.endpoint || ''));
  if (!a) return { error: 'Este aparelho não está ativado. Toque em "Salvar e ativar" primeiro.' };
  const msg = {
    title: 'NJR Bathrooms — teste',
    body: 'Notificações funcionando neste aparelho. Avisos: ' + a.avisos.map(id => (avisoDe(id) || { nome: id }).nome).join(', ') + '.',
    url: prm.app === 'aluguel' ? '/rentals' : '/', tag: 'teste',
  };
  const espera = (opts && opts.esperaMs != null) ? opts.esperaMs : ESPERA_TESTE_MS;
  let res;
  for (let tentativa = 1; tentativa <= 5; tentativa++) {
    res = await enviarLote(aba, [a], msg, 'Teste', opts);
    if (!res.registrando) break;
    if (tentativa < 5) await new Promise(r => setTimeout(r, espera));
  }
  if (res.enviados) return { ok: true };
  if (res.registrando) return { error: 'O serviço de notificações ainda está registrando este aparelho (na 1ª vez pode levar 1 minuto). Espere um pouco e toque em "Enviar teste" de novo.' };
  if (res.expiradas) return { error: 'O serviço de notificações recusou este aparelho (inscrição vencida). Toque em "Salvar e ativar" de novo.' };
  return { error: 'Não consegui enviar: ' + (res.detalhe || 'erro desconhecido') };
}

// ── envio ─────────────────────────────────────────────────
async function enviarLote(aba, alvos, msg, rotulo, opts) {
  const res = { enviados: 0, falhas: 0, expiradas: 0, registrando: 0 };
  const payload = { title: cortar(msg.title, 90), body: cortar(msg.body, 600), url: msg.url || '/', tag: msg.tag || '' };
  const resultados = await Promise.all(alvos.map(a =>
    enviarUm(a, payload, opts).catch(e => ({ status: 0, txt: String((e && e.message) || e).slice(0, 160) }))));
  const quando = agora();
  const lote = [];
  resultados.forEach((r, i) => {
    const a = alvos[i];
    if (r.status >= 200 && r.status < 300) {
      res.enviados++;
      lote.push({ rowNum: a.row, updates: [
        { key: 'Último envio', val: quando + ' — ' + rotulo, forceText: true }, { key: 'Último erro', val: '' }] });
    } else if ((r.status === 404 || r.status === 410) && Date.now() - a.ativadoEm < JANELA_REGISTRO_MS) {
      res.registrando++;
      lote.push({ rowNum: a.row, updates: [
        { key: 'Último erro', val: quando + ' — serviço ainda registrando o aparelho (' + r.status + '), normal logo após ativar', forceText: true }] });
    } else if (r.status === 404 || r.status === 410) {
      res.expiradas++;
      lote.push({ rowNum: a.row, updates: [{ key: 'Situação', val: 'Expirada', forceText: true },
        { key: 'Último erro', val: quando + ' — o aparelho não aceita mais (' + r.status + ')', forceText: true }] });
    } else {
      res.falhas++;
      res.detalhe = (r.status ? 'HTTP ' + r.status + ' ' : 'rede: ') + r.txt;
      console.error('notificação (' + rotulo + ') para ' + a.aparelho + ':', res.detalhe);
      lote.push({ rowNum: a.row, updates: [{ key: 'Último erro', val: quando + ' — ' + res.detalhe, forceText: true }] });
    }
  });
  try { if (lote.length) await G.batchUpdateRows(ABA, aba.headers, lote); }
  catch (e) { console.error('notificações: resultado não gravado na planilha:', e.message); }
  return res;
}

// Dispara um aviso para todo aparelho ativo que escolheu recebê-lo.
// msg = { title, body, url?, tag? }. Nunca lança.
async function notificar(aviso, msg, opts) {
  const res = { aviso, enviados: 0, falhas: 0, expiradas: 0, registrando: 0 };
  try {
    const def = avisoDe(aviso);
    if (!def) throw new Error('aviso desconhecido: ' + aviso);
    const aba = await lerAba();
    if (!aba.existe) return res;
    const vistos = new Set();
    const alvos = ativas(aba).filter(a => a.avisos.includes(aviso) && !vistos.has(a.endpoint) && vistos.add(a.endpoint));
    if (!alvos.length) return res;
    Object.assign(res, await enviarLote(aba, alvos, { url: def.url, tag: aviso, ...msg }, def.nome, opts));
  } catch (e) {
    res.erro = String((e && e.message) || e);
    console.error('notificação (' + aviso + '):', res.erro);
  }
  return res;
}

module.exports = {
  AVISOS, ABA, CABECALHOS,
  notificar, pushInfo, pushSalvar, pushRemover, pushTrocar, pushTeste,
  // expostos para os testes
  _t: { cifrar, cabecalhoVapid, vapid, endpointValido, idDe, b64u, deB64u, enviarUm,
    reset: () => { _vapid = null; _jwt.clear(); } },
};
