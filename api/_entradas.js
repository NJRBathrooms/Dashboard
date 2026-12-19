// ============================================================
// NJR Casas de Aluguel — processo de entrada de inquilino (POP-ALU-03)
// Aba "Cadastros / Gestão" › Entradas. Ações chamadas pelo rentals-write.js
// e a rotina diária chamada pelo rentals-cron.js.
//
// Fluxo: formulário "Novo inquilino" → entradaSalvar (registro + pastas no Drive) →
// o NAVEGADOR gera os PDFs (assets/kit-entrada.js) e sobe cada um em partes
// (entradaUploadInicio/Parte) → entradaRegistrarKit (versão do kit). Depois a
// checklist vai sendo marcada (entradaChecklist); com os passos de antes da entrada
// feitos, a entrada fica "agendada" e, no dia do início, o cron coloca o inquilino
// na casa (aba Casas) e arquiva o anterior no histórico.
//
// Pastas (POP-ALU-03, seção 5):
//   NJR Casas de Aluguel - Documentos / <casa> / Inquilinos / <AAAA-MM Nome> /
//     1 - Entrada (kit + assinados) · 1 - Entrada/_Versões anteriores · 2 - Durante · 3 - Saída
// Nenhuma dessas pastas é aberta por link (diferente de "Invoices"): têm documento
// do inquilino. Os arquivos chegam ao app pela ação entradaArquivo, só para quem está logado.
// ============================================================

const fs = require('fs');
const path = require('path');
const R = require('./_rentals');
const G = require('./_google');
const KE = require('../assets/kit-entrada');

// Proprietário (LESSOR) do contrato, da Welcome Letter e do e-mail. Fica aqui, e não em
// assets/kit-entrada.js, porque tudo fora de api/ é público no site. O navegador recebe
// junto com as posições dos campos (entradaModelo "campos"), só depois do login.
const PROPRIETARIO = { name: 'Nilmar Rebellatto', street: '145 Bathrick Rd.', city: 'Westminster', state: 'MA', zip: '01473', phone: '603-892-0420' };
KE.definirLessor(PROPRIETARIO);

const ABA = 'Entradas';
const TZ = 'America/New_York';
const MODELOS = ['rh201', 'rh237', 'rh250', 'lead', 'rha151', 'rh161', 'ficha', 'application', 'welcome'];
const UPLOAD_PREFIXO = 'https://www.googleapis.com/upload/drive/v3/files';
const PARTE_MAX = 3 * 1024 * 1024;     // cabe com folga nos 4,5 MB do corpo da requisição na Vercel
const STATUS = { RASCUNHO: 'Rascunho', AGUARDANDO: 'Aguardando documentos', AGENDADA: 'Entrada agendada', CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada' };

const clean = v => String(v == null ? '' : v).trim();
const norm = s => clean(s).toLowerCase().replace(/\s+/g, ' ');
const hoje = () => R.nowInTz(TZ).slice(0, 10);
const agora = () => R.nowInTz(TZ).slice(0, 16);
const json = (v, def) => { if (v && typeof v === 'object') return v; try { const o = JSON.parse(String(v || '')); return o == null ? def : o; } catch (_) { return def; } };
const seguro = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().substring(0, 100);

// ── planilha ──────────────────────────────────────────────
async function ctx(title) {
  const ssId = await R.getRentalsSS();
  const index = await R.loadRentalIndex(ssId);
  return { ssId, sh: index.find(s => s.title === title) };
}
async function lerAba(ssId, title) {
  const r = await G.sheetsApi().spreadsheets.values.get({ spreadsheetId: ssId, range: G.q(title), valueRenderOption: 'UNFORMATTED_VALUE' });
  return G.rowsToObjects(r.data.values || []);
}
function registro(o) {
  return {
    _row: o._row,
    id: clean(o['ID']),
    endereco: clean(o['Endereço']),
    inquilino: clean(o['Inquilino']),
    status: clean(o['Status']) || STATUS.RASCUNHO,
    inicio: clean(o['Início']),
    versao: Number(o['Versão do Kit']) || 0,
    dados: json(o['Dados'], {}),
    arquivos: json(o['Arquivos'], {}),
    checklist: json(o['Checklist'], {}),
    envios: json(o['Envios'], []),
    pasta: json(o['Pasta'], {}),
    entrouEm: clean(o['Entrou em']),
    obs: clean(o['Observações']),
  };
}
async function lerRegistro(id) {
  const { ssId, sh } = await ctx(ABA);
  if (!sh) throw new Error('Aba Entradas não encontrada.');
  const lista = (await lerAba(ssId, ABA)).map(registro);
  const reg = lista.find(r => r.id === clean(id));
  if (!reg) throw new Error('Entrada não encontrada: ' + id);
  return { ssId, sh, reg };
}
function linha(reg) {
  return [
    { key: 'Carimbo de data/hora', val: R.nowInTz() },
    { key: 'ID', val: reg.id, forceText: true },
    { key: 'Endereço', val: reg.endereco },
    { key: 'Inquilino', val: reg.inquilino },
    { key: 'Status', val: reg.status },
    { key: 'Início', val: reg.inicio, forceText: true },
    { key: 'Versão do Kit', val: reg.versao },
    { key: 'Dados', val: JSON.stringify(reg.dados), forceText: true },
    { key: 'Arquivos', val: JSON.stringify(reg.arquivos), forceText: true },
    { key: 'Checklist', val: JSON.stringify(reg.checklist), forceText: true },
    { key: 'Envios', val: JSON.stringify(reg.envios), forceText: true },
    { key: 'Pasta', val: JSON.stringify(reg.pasta), forceText: true },
    { key: 'Entrou em', val: reg.entrouEm, forceText: true },
    { key: 'Observações', val: reg.obs },
  ];
}
async function gravar(ssId, sh, reg) {
  if (reg._row) await R.updateRentalCells(ssId, sh.title, reg._row, sh.headers, linha(reg));
  else await R.appendRental(ssId, sh.title, R.buildRow(sh.headers, linha(reg)));
}
// o que o navegador recebe (sem o nº da linha)
const publico = reg => { const o = Object.assign({}, reg); delete o._row; return o; };

// Status a partir da checklist (concluída e cancelada não mudam sozinhas)
function recalcular(reg) {
  if (reg.status === STATUS.CONCLUIDA || reg.status === STATUS.CANCELADA) return reg;
  if (!reg.versao) { reg.status = STATUS.RASCUNHO; return reg; }
  reg.status = KE.pendentesAntes(reg.checklist).length ? STATUS.AGUARDANDO : STATUS.AGENDADA;
  return reg;
}

// ── Drive ─────────────────────────────────────────────────
async function pasta(drive, nome, paiId) {
  const res = await drive.files.list({
    q: `mimeType='application/vnd.google-apps.folder' and name='${nome.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and trashed=false` + (paiId ? ` and '${paiId}' in parents` : ''),
    fields: 'files(id)', spaces: 'drive', pageSize: 1,
  });
  if (res.data.files && res.data.files.length) return res.data.files[0].id;
  const c = await drive.files.create({ requestBody: { name: nome, mimeType: 'application/vnd.google-apps.folder', ...(paiId ? { parents: [paiId] } : {}) }, fields: 'id' });
  return c.data.id;
}
// Garante a árvore do inquilino. Se o nome da pasta mudou numa correção (nome ou mês
// de início), renomeia a mesma pasta em vez de criar outra.
async function garantirPastas(reg, d) {
  const drive = G.driveApi();
  const nome = KE.pastaInquilino(d);
  const p = reg.pasta || {};
  if (p.inquilino && p.entrada) {
    if (p.nome !== nome) { await drive.files.update({ fileId: p.inquilino, requestBody: { name: nome } }); p.nome = nome; }
    return p;
  }
  const raiz = await pasta(drive, R.DOCS_FOLDER, null);
  const casa = await pasta(drive, seguro(d.casa), raiz);
  await pasta(drive, 'Casa', casa);
  const inquilinos = await pasta(drive, 'Inquilinos', casa);
  const inq = await pasta(drive, nome, inquilinos);
  const entrada = await pasta(drive, '1 - Entrada', inq);
  await pasta(drive, '2 - Durante', inq);
  await pasta(drive, '3 - Saída', inq);
  return { casa, inquilino: inq, entrada, nome };
}
async function pastaVersoes(reg) {
  if (reg.pasta.versoes) return reg.pasta.versoes;
  reg.pasta.versoes = await pasta(G.driveApi(), '_Versões anteriores', reg.pasta.entrada);
  return reg.pasta.versoes;
}
async function moverParaVersoes(reg, fileId, nomeNovo) {
  const destino = await pastaVersoes(reg);
  const drive = G.driveApi();
  const meta = await drive.files.get({ fileId, fields: 'parents' });
  await drive.files.update({
    fileId, addParents: destino, removeParents: (meta.data.parents || []).join(','),
    requestBody: { name: nomeNovo }, fields: 'id',
  });
}
// arquivos que este registro pode mostrar (kit atual e anexos da checklist)
function arquivosDo(reg) {
  const ids = new Set();
  Object.values((reg.arquivos && reg.arquivos.docs) || {}).forEach(x => x && x.fileId && ids.add(x.fileId));
  Object.values(reg.checklist || {}).forEach(s => (s.anexos || []).forEach(a => a.fileId && ids.add(a.fileId)));
  return ids;
}

// ── ações ─────────────────────────────────────────────────

// Modelos do kit (só para quem está logado). nome: um de MODELOS, ou "campos".
async function entradaModelo(params) {
  const nome = clean(params.nome);
  if (nome === 'campos') return { ok: true, campos: JSON.parse(fs.readFileSync(path.join(__dirname, '_modelos', 'campos.json'), 'utf8')), lessor: PROPRIETARIO };
  if (!MODELOS.includes(nome)) return { error: 'Modelo desconhecido: ' + nome };
  return { ok: true, nome, base64: fs.readFileSync(path.join(__dirname, '_modelos', nome + '.pdf')).toString('base64') };
}

// Cria ou corrige uma entrada: grava os dados, a ficha da casa (casa nova entra na aba
// Casas como Vacância) e garante as pastas. Os PDFs vêm depois, do navegador.
async function entradaSalvar(params) {
  const d = KE.normalizar(params.dados || {});
  const v = KE.validar(d, hoje());
  if (v.erros.length) return { error: v.erros.join(' ') };

  // casa: cria se for nova e guarda a ficha (o que se repete a cada inquilino)
  const C = await ctx('Casas');
  const casas = await lerAba(C.ssId, 'Casas');
  let casa = casas.find(c => norm(c['Endereço']) === norm(d.casa));
  if (!casa) {
    await R.appendRental(C.ssId, C.sh.title, R.buildRow(C.sh.headers, [
      { key: 'Carimbo de data/hora', val: R.nowInTz() },
      { key: 'Endereço', val: d.casa },
      { key: 'Status', val: 'Vacância' },
      { key: 'Ordem', val: casas.length + 1 },
    ]));
    casa = (await lerAba(C.ssId, 'Casas')).find(c => norm(c['Endereço']) === norm(d.casa));
  }
  d.casa = clean(casa['Endereço']);
  const ficha = { imovel: d.imovel, unidade: d.unidade, comodos: d.comodos, anoConstrucao: d.anoConstrucao, item34Base: d.item34Base, welcome: d.welcome };
  await R.updateRentalCells(C.ssId, C.sh.title, casa._row, C.sh.headers, [{ key: 'Ficha da Casa', val: JSON.stringify(ficha), forceText: true }]);

  const E = await ctx(ABA);
  let reg;
  if (params.id) {
    reg = (await lerRegistro(params.id)).reg;
    if (reg.status === STATUS.CANCELADA) return { error: 'Esta entrada foi cancelada.' };
    if (norm(reg.endereco) !== norm(d.casa) && reg.versao) return { error: 'Não dá para trocar a casa de uma entrada que já tem kit. Cancele e comece outra.' };
  } else {
    reg = { id: 'ENT-' + Date.now().toString(36).toUpperCase(), status: STATUS.RASCUNHO, versao: 0, arquivos: { docs: {} }, checklist: {}, envios: [], pasta: {}, entrouEm: '', obs: '' };
  }
  reg.dados = d;
  reg.endereco = d.casa;
  reg.inquilino = d.inquilino;
  reg.inicio = d.inicio;
  reg.pasta = await garantirPastas(reg, d);
  if (d.documentoComFoto && !(reg.checklist.application || {}).feito && !(reg.checklist.application || {}).nota) {
    reg.checklist.application = Object.assign({}, reg.checklist.application, { nota: 'Doc. com foto ' + KE.fmtBRc(hoje()) });
  }
  recalcular(reg);
  await gravar(E.ssId, E.sh, reg);
  return { ok: true, registro: publico(reg), avisos: v.avisos };
}

// Upload em partes direto para o Drive (sessão "resumable"): o navegador manda cada parte
// em base64; o servidor repassa com a autenticação da conta. A sessão é a URL que o
// Drive devolve — vale só para este arquivo.
async function entradaUploadInicio(params) {
  const { reg } = await lerRegistro(params.id);
  const destino = clean(params.destino) === 'versoes' ? await pastaVersoes(reg) : reg.pasta.entrada;
  if (!destino) return { error: 'Pasta do inquilino não encontrada. Salve a entrada de novo.' };
  const nome = seguro(params.nome) || 'arquivo';
  const total = Number(params.tamanho) || 0;
  if (!(total > 0)) return { error: 'Arquivo vazio.' };
  const mime = clean(params.mime) || 'application/octet-stream';
  const r = await fetch(UPLOAD_PREFIXO + '?uploadType=resumable&fields=id,name,size', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + await G.googleToken(), 'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(total),
    },
    body: JSON.stringify({ name: nome, parents: [destino] }),
  });
  const sessao = r.ok && r.headers.get('location');
  if (!sessao) return { error: 'O Drive não abriu o envio do arquivo (' + r.status + ').' };
  return { ok: true, sessao, nome };
}
async function entradaUploadParte(params) {
  const sessao = clean(params.sessao);
  if (!sessao.startsWith(UPLOAD_PREFIXO + '?')) return { error: 'Sessão de envio inválida.' };
  const buf = Buffer.from(clean(params.base64), 'base64');
  const inicio = Number(params.inicio) || 0, total = Number(params.total) || 0;
  if (!buf.length || buf.length > PARTE_MAX) return { error: 'Parte do arquivo com tamanho inválido.' };
  const fim = inicio + buf.length - 1;
  // 308 = "recebi até aqui, mande o resto" (não é redirecionamento: redirect manual)
  const r = await fetch(sessao, {
    method: 'PUT', body: buf, redirect: 'manual',
    headers: { Authorization: 'Bearer ' + await G.googleToken(), 'Content-Range': `bytes ${inicio}-${fim}/${total}` },
  });
  if (r.status === 308) {
    const faixa = /bytes=0-(\d+)/.exec(r.headers.get('range') || '');
    return { ok: true, feito: false, proximo: faixa ? Number(faixa[1]) + 1 : fim + 1 };
  }
  if (r.status !== 200 && r.status !== 201) return { error: 'O Drive recusou o arquivo (' + r.status + ').' };
  const j = json(await r.text(), {});
  return { ok: true, feito: true, fileId: j.id, nome: j.name };
}

// Registra um kit gerado: docs = [{ k, fileId }] dos documentos novos ou alterados.
// O que foi substituído ou saiu do kit vai para "_Versões anteriores" com "(vN)" no nome;
// passos já assinados de documento alterado voltam a pendente ("assinar de novo").
async function entradaRegistrarKit(params) {
  const { ssId, sh, reg } = await lerRegistro(params.id);
  if (Number(params.versaoBase || 0) !== reg.versao) return { error: 'O kit desta entrada mudou enquanto você gerava. Atualize a tela e gere de novo.' };
  const plano = KE.planejar(reg.dados, KE.feitoTexto(reg.checklist));
  const antes = (reg.arquivos && reg.arquivos.docs) || {};
  const cmp = KE.comparar(plano, antes, reg.checklist);
  const enviados = {};
  (params.docs || []).forEach(x => { if (x && x.k && x.fileId) enviados[x.k] = clean(x.fileId); });
  // a Ficha (00) reflete a checklist: pode ter sido gerada com um "Feito em" diferente — tanto faz
  const faltando = cmp.novos.concat(cmp.alterados).filter(k => k !== '00' && !enviados[k]);
  if (faltando.length) return { error: 'Faltou enviar: ' + faltando.map(k => KE.docDe(k).titulo).join(', ') + '.' };

  const nova = reg.versao + 1;
  const docs = Object.assign({}, antes);
  for (const p of plano) {
    if (!enviados[p.k]) continue;
    const velho = antes[p.k];
    if (velho && velho.fileId && velho.fileId !== enviados[p.k]) {
      await moverParaVersoes(reg, velho.fileId, velho.nome.replace(/\.pdf$/i, '') + ` (v${velho.versao || 1}).pdf`);
    }
    docs[p.k] = { fileId: enviados[p.k], nome: p.nome, hash: p.hash, versao: nova, data: hoje() };
  }
  for (const k of cmp.retirados) {
    const velho = antes[k];
    if (velho && velho.fileId) await moverParaVersoes(reg, velho.fileId, velho.nome.replace(/\.pdf$/i, '') + ` (v${velho.versao || 1}, retirado).pdf`);
    delete docs[k];
  }
  reg.arquivos = { docs };
  reg.versao = nova;
  const dia = hoje();
  KE.CHECK.filter(c => c.auto === 'kit').forEach(c => { reg.checklist[c.k] = Object.assign({}, reg.checklist[c.k], { feito: true, data: dia, versao: nova }); });
  cmp.reassinar.forEach(k => {
    reg.checklist[k] = Object.assign({}, reg.checklist[k], { feito: false, data: '', nota: `Corrigido na v${nova}: assinar de novo` });
  });
  recalcular(reg);
  await gravar(ssId, sh, reg);
  return { ok: true, registro: publico(reg), reassinar: cmp.reassinar };
}

// Marca/desmarca um passo da checklist, com data, nota e anexos.
// params: { id, item, feito?, data?, nota?, anexos?: [{ fileId, nome }], remover?: fileId }
async function entradaChecklist(params) {
  const { ssId, sh, reg } = await lerRegistro(params.id);
  const c = KE.CHECK.find(x => x.k === clean(params.item));
  if (!c) return { error: 'Passo desconhecido: ' + params.item };
  if (c.auto === 'entrada') return { error: 'Este passo é marcado sozinho quando o inquilino entra na casa (botão "Confirmar entrada").' };
  const s = Object.assign({ anexos: [] }, reg.checklist[c.k]);
  s.anexos = (s.anexos || []).slice();
  if (params.remover) {
    const fid = clean(params.remover);
    if (s.anexos.some(a => a.fileId === fid)) {
      try { await G.driveApi().files.update({ fileId: fid, requestBody: { trashed: true } }); } catch (_) {}
      s.anexos = s.anexos.filter(a => a.fileId !== fid);
    }
  }
  (params.anexos || []).forEach(a => { if (a && a.fileId) s.anexos.push({ fileId: clean(a.fileId), nome: clean(a.nome), data: hoje(), versao: reg.versao }); });
  if (params.feito !== undefined) {
    s.feito = !!params.feito;
    s.data = s.feito ? (KE.dataDe(params.data) ? clean(params.data).slice(0, 10) : hoje()) : '';
    if (s.feito) s.versao = reg.versao;
  }
  if (params.nota !== undefined) s.nota = clean(params.nota).slice(0, 200);
  reg.checklist[c.k] = s;
  recalcular(reg);
  await gravar(ssId, sh, reg);
  return { ok: true, registro: publico(reg) };
}

// Baixa um arquivo da entrada em partes (a resposta da Vercel também tem limite de 4,5 MB).
async function entradaArquivo(params) {
  const { reg } = await lerRegistro(params.id);
  const fileId = clean(params.fileId);
  if (!arquivosDo(reg).has(fileId)) return { error: 'Arquivo não pertence a esta entrada.' };
  const drive = G.driveApi();
  const meta = await drive.files.get({ fileId, fields: 'name,mimeType,size' });
  const total = Number(meta.data.size) || 0;
  const inicio = Math.max(0, Number(params.inicio) || 0);
  const fim = Math.min(total, inicio + PARTE_MAX) - 1;
  const r = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'arraybuffer', headers: total ? { Range: `bytes=${inicio}-${fim}` } : {} });
  const buf = Buffer.from(r.data);
  return { ok: true, nome: meta.data.name, mime: meta.data.mimeType, total: total || buf.length, inicio, fim: inicio + buf.length - 1, base64: buf.toString('base64') };
}

// Envia o kit por e-mail ao inquilino, com os PDFs escolhidos em anexo.
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function entradaEmail(params) {
  const { ssId, sh, reg } = await lerRegistro(params.id);
  const para = clean(params.para);
  const cc = clean(params.cc).split(/[,;\s]+/).filter(Boolean);
  if (!EMAIL_RE.test(para)) return { error: 'E-mail do inquilino inválido.' };
  if (cc.some(e => !EMAIL_RE.test(e))) return { error: 'E-mail em cópia inválido.' };
  const ks = (params.docs || []).map(clean);
  const docs = (reg.arquivos && reg.arquivos.docs) || {};
  const escolhidos = ks.filter(k => docs[k] && docs[k].fileId);
  if (!escolhidos.length) return { error: 'Escolha ao menos um documento.' };
  const drive = G.driveApi();
  const anexos = [];
  for (const k of escolhidos) {
    const r = await drive.files.get({ fileId: docs[k].fileId, alt: 'media' }, { responseType: 'arraybuffer' });
    anexos.push({ nome: docs[k].nome, mime: 'application/pdf', dados: Buffer.from(r.data) });
  }
  const assunto = clean(params.assunto) || KE.emailPadrao(reg.dados).assunto;
  const texto = String(params.mensagem || KE.emailPadrao(reg.dados).mensagem);
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#222;line-height:1.55;max-width:640px">'
    + texto.split(/\n{2,}/).map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join('') + '</div>';
  const msg = require('./_mime').montarMensagemComAnexos({ to: para, cc: cc.join(', '), subject: assunto, html, anexos });
  const { Readable } = require('stream');
  await G.gmailApi().users.messages.send({ userId: 'me', media: { mimeType: 'message/rfc822', body: Readable.from(Buffer.from(msg, 'utf8')) } });
  reg.envios = (reg.envios || []).concat([{ data: agora(), para, cc: cc.join(', '), docs: escolhidos, versao: reg.versao }]);
  if (!reg.dados.email) reg.dados.email = para;
  await gravar(ssId, sh, reg);
  return { ok: true, registro: publico(reg) };
}

// Coloca o inquilino na casa (aba Casas): o saveCasa arquiva o anterior no histórico.
async function promover(reg, quando) {
  const d = reg.dados;
  await require('./_rentals-actions').saveCasa({
    addr: reg.endereco, inquilino: d.inquilino, contato: d.telefone, status: 'Ocupada',
    aluguel: d.aluguel, deposit: d.deposito, inicio: d.inicio, fim: d.fim,
  });
  reg.checklist.app = Object.assign({}, reg.checklist.app, { feito: true, data: quando, versao: reg.versao });
  reg.status = STATUS.CONCLUIDA;
  reg.entrouEm = quando;
}
async function entradaConfirmar(params) {
  const { ssId, sh, reg } = await lerRegistro(params.id);
  if (reg.status === STATUS.CONCLUIDA) return { error: 'O inquilino já entrou na casa.' };
  if (reg.status === STATUS.CANCELADA) return { error: 'Esta entrada foi cancelada.' };
  if (!reg.versao) return { error: 'Gere os documentos antes de confirmar a entrada.' };
  await promover(reg, hoje());
  await gravar(ssId, sh, reg);
  return { ok: true, registro: publico(reg) };
}
async function entradaCancelar(params) {
  const { ssId, sh, reg } = await lerRegistro(params.id);
  if (reg.status === STATUS.CONCLUIDA) return { error: 'O inquilino já entrou: para tirar da casa use "Remover inquilino".' };
  reg.status = STATUS.CANCELADA;
  reg.obs = [reg.obs, 'Cancelada em ' + KE.fmtBR(hoje()) + (clean(params.motivo) ? ': ' + clean(params.motivo) : '')].filter(Boolean).join(' · ');
  await gravar(ssId, sh, reg);
  return { ok: true, registro: publico(reg) };
}

// ── rotina diária (rentals-cron) ──────────────────────────
// 1) entrada agendada com início ≤ hoje → inquilino entra na casa;
// 2) faltando 3 dias, ou no dia, sem os documentos → lembrete com o que falta;
// 3) depois da entrada: RH161 (E+10) e banco do depósito (E+30) → lembrete 3 e 5 dias antes.
// avisar(marco, reg, texto) manda e-mail + notificação; o cron registra na aba Alertas.
async function rodarCron({ jaAvisado, avisar }) {
  const { ssId, sh } = await ctx(ABA);
  if (!sh) return [];
  const dia = hoje();
  const out = [];
  const lista = (await lerAba(ssId, ABA)).map(registro);
  for (const reg of lista) {
    if (!reg.id || !reg.inicio || reg.status === STATUS.CANCELADA || reg.status === STATUS.RASCUNHO) continue;
    const pz = KE.prazos(reg.inicio);
    const pend = KE.pendentesAntes(reg.checklist);
    try {
      if (reg.status === STATUS.AGENDADA && reg.inicio <= dia) {
        await promover(reg, dia);
        await gravar(ssId, sh, reg);
        out.push({ id: reg.id, entrou: true });
        await avisar('entrou', reg, `${reg.inquilino} entrou na casa ${reg.endereco} hoje (${KE.fmtBR(dia)}). O app já mostra o novo inquilino e o aluguel de $${KE.money(reg.dados.aluguel)}.`);
        continue;
      }
      if (reg.status === STATUS.AGUARDANDO) {
        const lista2 = pend.map(c => '• ' + c.t).join('\n');
        if (reg.inicio <= dia && !jaAvisado(reg, 'atrasada')) {
          await avisar('atrasada', reg, `A entrada de ${reg.inquilino} na casa ${reg.endereco} era em ${KE.fmtBR(reg.inicio)}, mas ainda faltam passos. A casa NÃO foi atualizada. Falta:\n${lista2}`);
        } else if (KE.somaDias(reg.inicio, -3) <= dia && reg.inicio > dia && !jaAvisado(reg, 'faltam3')) {
          await avisar('faltam3', reg, `A entrada de ${reg.inquilino} na casa ${reg.endereco} é em ${KE.fmtBR(reg.inicio)} e ainda falta:\n${lista2}`);
        }
      }
      if (reg.status === STATUS.CONCLUIDA) {
        const ck = reg.checklist || {};
        if (!(ck.rh161 || {}).feito && KE.somaDias(pz['E+10'], -3) <= dia && !jaAvisado(reg, 'rh161')) {
          await avisar('rh161', reg, `Entregar a vistoria RH161 a ${reg.inquilino} (${reg.endereco}) até ${KE.fmtBR(pz['E+10'])} — prazo da lei de MA.`);
        }
        if (!(ck.banco || {}).feito && KE.somaDias(pz['E+30'], -5) <= dia && !jaAvisado(reg, 'banco')) {
          await avisar('banco', reg, `Depositar o security deposit de ${reg.inquilino} (${reg.endereco}) em conta separada com juros e entregar o recibo com os dados do banco até ${KE.fmtBR(pz['E+30'])} — prazo da lei de MA.`);
        }
      }
    } catch (e) {
      out.push({ id: reg.id, erro: e.message });
    }
  }
  return out;
}

module.exports = {
  STATUS, MODELOS,
  entradaModelo, entradaSalvar, entradaUploadInicio, entradaUploadParte, entradaRegistrarKit,
  entradaChecklist, entradaArquivo, entradaEmail, entradaConfirmar, entradaCancelar,
  rodarCron,
  _t: { registro, recalcular, arquivosDo },
};
