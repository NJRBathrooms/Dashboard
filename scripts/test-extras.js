// Extras do cliente: valor combinado + serviço extra + material extra
// (docs/2026-11-30-extras-do-cliente.md).
//
// Origem (30/11/2026): o app não tinha onde lançar serviço extra. O Nilmar
// aumentava o orçamento (e o invoice perdia a separação entre combinado e extra)
// ou encaixava o serviço no formulário de material — em 190 Pine St um serviço
// de $850 entrou como CUSTO de material. Estes testes travam a conta:
//   receita = combinado + serviços extras + materiais extras (cobrado)
//   custo   = horas + materiais + subcontratos + custo dos materiais extras
//   o serviço extra NUNCA entra no custo (o custo dele já está nas horas/compras)
//
// Rodar: node scripts/test-extras.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');

const ROOT = path.join(__dirname, '..');
let fails = 0;
const teste = async (nome, fn) => {
  try { await fn(); console.log('  ok  ' + nome); }
  catch (e) { fails++; console.log('  FALHOU  ' + nome + '\n          ' + String(e.message).split('\n')[0]); }
};
const tick = () => new Promise(r => setImmediate(r));

// ═══ 1. SERVIDOR ═════════════════════════════════════════════
// _google.js de verdade só para o leitor da aba nova; googleapis não existe fora da Vercel.
const resolveOrig = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'googleapis' ? 'googleapis-falso' : resolveOrig.call(this, req, ...rest); };
require.cache['googleapis-falso'] = { id: 'googleapis-falso', filename: 'googleapis-falso', loaded: true, exports: { google: {} } };
const gpath = path.join(ROOT, 'api', '_google.js');
const Greal = require(gpath);

// Agora a planilha simulada para as ações
let SHEETS, criadas, deletadas;
function reset() { SHEETS = {}; criadas = []; deletadas = []; }
reset();
require.cache[require.resolve(gpath)] = { id: gpath, filename: gpath, loaded: true, exports: {
  normStr: s => String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' '),
  loadSheetIndex: async () => ({ tz: 'America/New_York',
    index: Object.keys(SHEETS).map((t, i) => ({ title: t, sheetId: 50 + i, headers: SHEETS[t][0].slice() })) }),
  findSheetEntry: (index, kws) => index.find(s => kws.every(k => s.headers.some(h => h.toLowerCase().includes(k)))) || null,
  createSheet: async (title, headers) => { criadas.push(title); SHEETS[title] = [headers.slice()]; },
  nowInTz: () => '2026-11-30 10:00:00',
  nowFriendly: () => '30/11/2026 10:00',
  readColumn: async (t, i) => SHEETS[t].map(r => r[i]),
  buildRow: (headers, mapping) => {
    const row = new Array(headers.length).fill('');
    for (const m of mapping) {
      if (m.val === undefined) continue;
      const i = m.fuzzy ? headers.findIndex(h => h.toLowerCase().includes(m.key.toLowerCase())) : headers.indexOf(m.key);
      if (i >= 0) row[i] = m.forceText && m.val !== '' ? "'" + m.val : m.val;
    }
    return row;
  },
  appendRow: async (t, row) => { SHEETS[t].push(row); },
  updateRowCells: async (t, rowNum, headers, ups) => {
    ups.forEach(u => { const i = headers.indexOf(u.key); if (i >= 0) SHEETS[t][rowNum - 1][i] = u.forceText && u.val !== '' ? "'" + u.val : u.val; });
  },
  updateCell: async () => {},
  deleteRow: async (sheetId, rowNum) => {
    const t = Object.keys(SHEETS)[sheetId - 50];
    deletadas.push(rowNum); SHEETS[t].splice(rowNum - 1, 1);
  },
  sendEmail: async () => {},
} };
const A = require(path.join(ROOT, 'api', '_actions.js'));
const ABA = A.SERVEXTRA_SHEET, H = A.SERVEXTRA_HEADERS;
const col = nome => H.indexOf(nome);
const base = { addr: '10 Rua Teste, Testville', desc: 'Instalar o teto do chuveiro', valor: '3200', data: '2026-11-20', joist: '1042', obs: '' };

// ═══ 2. PÁGINA (index.html num DOM simulado) ═════════════════
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const code = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/.exec(html)[1];
const els = {};
function mkEl(id) {
  if (els[id]) return els[id];
  return (els[id] = {
    id, innerHTML: '', textContent: '', value: '', disabled: false, checked: false, files: [], options: [],
    style: new Proxy({}, { get: (t, k) => (k in t ? t[k] : ''), set: (t, k, v) => (t[k] = v, true) }),
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    dataset: {}, children: [], appendChild() {}, removeChild() {}, insertAdjacentHTML() {}, remove() {},
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, click() {}, setAttribute() {},
    getAttribute: () => null, scrollIntoView() {}, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 600, right: 800, bottom: 600 }),
    getContext: () => ({}), offsetWidth: 800, scrollLeft: 0,
  });
}
const ADDR_A = '10 Rua Teste, Testville', ADDR_B = '99 Outra Obra', ADDR_C = '7 Sem Extras Rd';
const obra = (row, addr, orc, cliente) => ({ _row: row, 'Endereço': addr, 'Nome do Cliente': cliente, 'Contato': '555-0100',
  'Escopo': 'Bathroom renovation', 'Orçamento': orc, 'Data Início Prevista': '2026-11-01', 'Data Fim Prevista': '2026-12-01',
  'Link Fotos Antes': '', 'Finalizada': 'Não', 'Data Finalização': '', 'Link Fotos Depois': '', 'ID Cliente': '' });
const mat = (row, addr, desc, pago, extra, cobrado) => ({ _row: row, 'Carimbo de data/hora': '2026-11-18 10:00:00',
  'Data da Compra': '2026-11-18', 'Endereço da obra': addr, 'Descrição dos Itens': desc, 'Valor Total Pago ($)': pago,
  'Anexar Comprovante/NF': '', 'Observações (Opcional)': '', 'Selecione a empresa': 'NJR Bathrooms',
  'É um custo extra para o cliente pagar?': extra ? 'Sim' : 'Não', 'Valor Cobrado do Cliente ($)': cobrado });
const DBFIX = {
  lastUpdated: '2026-11-30 10:00:00',
  obras: [obra(2, ADDR_A, 14000, 'Cliente Teste'), obra(3, ADDR_B, 5000, 'Outro Cliente'), obra(4, ADDR_C, 2000, 'Terceiro')],
  labor: [{ _row: 2, 'Carimbo de data/hora': '2026-11-18 18:00:00', 'Endereço da obra': ADDR_A, 'Nome do funcionário': 'João La Pastina',
    'Hora de entrada': '08:00', 'Hora de saída': '16:00', 'Comprou materiais hoje?': 'Não', 'Valor total gasto': '', 'Quem pagou?': '',
    'Foto do recibo (se aplicável)': '', 'Algum material é necessário para amanhã?': '',
    'Observações / Sugestões (Opcional, para feedback espontâneo)': '', 'Horas tabalhadas': 8 }],
  materials: [
    mat(2, ADDR_A, 'Thinset', 300, false, ''),               // compra normal: custo 300
    mat(3, ADDR_A, 'Bench de pedra', 500, true, 600),        // extra: custo 500, cobrado 600
    mat(4, ADDR_A, 'Grout', 100, true, ''),                  // extra antigo sem cobrado: assume 100
    mat(5, ADDR_A, 'Thermostat', 0, true, 270),              // comprado pelo funcionário: custo já na obra
    mat(6, ADDR_C, 'Edge', 50, true, 80),
  ],
  subcontractors: [], clients: [], ajustes: [], subProfiles: [], crmContatos: [], descontosProg: [], drywall: [],
  rateHistory: [], cursoSchluter: [], funcionarios: [{ _row: 2, nome: 'João La Pastina', rate: 25, temSenha: true }],
  servicosExtras: [
    // espaço duplo de propósito: a planilha tem endereços assim e a obra precisa achar o extra
    { _row: 2, addr: '10  Rua Teste, Testville', data: '2026-11-20', desc: 'Instalar o teto do chuveiro', valor: 3200, joist: '1042', obs: '' },
    { _row: 3, addr: ADDR_B, data: '2026-11-21', desc: 'Pintura do corredor', valor: 800, joist: '', obs: '' },
  ],
};
const writes = [], alerts = [];
const noop = () => {};
const sandbox = {
  document: { getElementById: mkEl, querySelector: () => null, querySelectorAll: () => [], createElement: () => mkEl('_t' + Math.random()),
    addEventListener() {}, removeEventListener() {}, body: mkEl('body'), documentElement: mkEl('html'), cookie: '' },
  window: { addEventListener: noop, removeEventListener: noop, open: noop, print: noop, location: { href: '', reload: noop },
    matchMedia: () => ({ matches: false, addListener: noop, addEventListener: noop }), innerWidth: 1200, scrollTo: noop },
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  navigator: { userAgent: 'node' },
  fetch: async (url, opts) => {
    if (url === '/api/data') return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(DBFIX)) };
    if (url === '/api/write') writes.push(JSON.parse(opts.body));
    return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{"ok":true}' };
  },
  Chart: Object.assign(function () { return { destroy: noop }; }, { register: noop, getChart: () => null }), ChartDataLabels: {},
  alert: m => alerts.push(String(m)), confirm: () => true, prompt: () => null,
  setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop, requestAnimationFrame: noop,
  getComputedStyle: () => ({ getPropertyValue: () => '' }), console,
};
const nomes = Object.keys(sandbox);
const P = {};
new Function(...nomes, '__export', code + '\n__export({ processAll, calcAddr, receitaObra, partesReceitaTxt, parseMoney, lucroItemHTML,' +
  ' invoiceData, invoiceHTML, obraDetailHTML, renderCloseForm, openExtraCliente, openEditServExtra, confirmDeleteServExtra,' +
  ' saveRowEdit, openEditMaterial, atualizaLucroMat,' +
  ' setDB: v => { DB = v }, getPROC: () => PROC, estado: () => EDIT_ROW_STATE,' +
  ' setT4: v => { SEL_ADDR_T4 = v } });')(...nomes.map(k => sandbox[k]), o => Object.assign(P, o));
function carregar() { P.setDB(JSON.parse(JSON.stringify(DBFIX))); P.processAll(); }
const IDS = { donut: 'd', budget: 'b', bar: 'r' };
const valores = (o) => { Object.entries(o).forEach(([k, v]) => { mkEl(k).value = v; }); };
const ultimo = () => writes[writes.length - 1];

(async () => {
  console.log('— servidor');
  await teste('cria a aba "Serviços Extras" no primeiro uso e grava a linha', async () => {
    reset();
    assert.deepStrictEqual(await A.addServicoExtra(base), { ok: true });
    assert.deepStrictEqual(criadas, [ABA]);
    const r = SHEETS[ABA][1];
    assert.strictEqual(r[col('Endereço da Obra')], base.addr);
    assert.strictEqual(r[col('Descrição')], base.desc);
    assert.strictEqual(r[col('Valor Acordado ($)')], 3200);
    assert.strictEqual(r[col('Data do Acordo')], "'2026-11-20", 'data precisa ir como texto (senão vira data do Sheets)');
    assert.strictEqual(r[col('Nº Joist')], "'1042");
  });
  await teste('segundo extra usa a mesma aba', async () => {
    await A.addServicoExtra({ ...base, desc: 'Nicho extra', valor: 450 });
    assert.strictEqual(criadas.length, 1);
    assert.strictEqual(SHEETS[ABA].length, 3);
  });
  await teste('recusa extra sem descrição, sem obra ou com data inválida', async () => {
    assert.match((await A.addServicoExtra({ ...base, desc: '  ' })).error || '', /descreva/i);
    assert.match((await A.addServicoExtra({ ...base, addr: '' })).error || '', /endere/i);
    assert.match((await A.addServicoExtra({ ...base, data: '20/11/2026' })).error || '', /data/i);
  });
  await teste('recusa valor zero, negativo, vazio ou "3,200" (que viraria 3)', async () => {
    for (const valor of [0, -10, '', '3,200', 'abc']) assert.ok((await A.addServicoExtra({ ...base, valor })).error, 'aceitou ' + JSON.stringify(valor));
    assert.strictEqual(SHEETS[ABA].length, 3);
  });
  await teste('editar confere se a linha ainda é da mesma obra', async () => {
    const r = await A.updateServicoExtra({ ...base, rowNum: 2, addr: '99 Outra Obra' });
    assert.match(r.error || '', /planilha mudou/i);
    assert.strictEqual(SHEETS[ABA][1][col('Descrição')], base.desc, 'gravou mesmo assim');
  });
  await teste('editar grava os campos (endereço com caixa/espaço diferente é a mesma obra)', async () => {
    const r = await A.updateServicoExtra({ ...base, rowNum: 2, addr: '10  rua teste, Testville', desc: 'Teto do chuveiro + luz', valor: '3500' });
    assert.deepStrictEqual(r, { ok: true });
    assert.strictEqual(SHEETS[ABA][1][col('Descrição')], 'Teto do chuveiro + luz');
    assert.strictEqual(SHEETS[ABA][1][col('Valor Acordado ($)')], 3500);
  });
  await teste('excluir recusa quando a descrição não bate (linha deslocada)', async () => {
    const r = await A.deleteServicoExtra({ rowNum: 2, addr: base.addr, desc: 'Nicho extra' });
    assert.match(r.error || '', /planilha mudou/i);
    assert.deepStrictEqual(deletadas, []);
  });
  await teste('excluir apaga a linha certa', async () => {
    assert.deepStrictEqual(await A.deleteServicoExtra({ rowNum: 3, addr: base.addr, desc: 'Nicho extra' }), { ok: true });
    assert.deepStrictEqual(deletadas, [3]);
    assert.strictEqual(SHEETS[ABA].length, 2);
  });
  await teste('editar/excluir sem a aba criada devolve erro claro', async () => {
    reset();
    assert.match((await A.updateServicoExtra({ ...base, rowNum: 2 })).error || '', /não encontrada/i);
    assert.match((await A.deleteServicoExtra({ rowNum: 2, addr: base.addr, desc: 'x' })).error || '', /não encontrada/i);
  });
  await teste('nenhum cabeçalho da aba nova casa com a busca por palavra-chave de outra aba', async () => {
    const hs = H.map(h => h.toLowerCase());
    const conjuntos = [];
    for (const f of fs.readdirSync(path.join(ROOT, 'api')).filter(f => f.endsWith('.js'))) {
      const src = fs.readFileSync(path.join(ROOT, 'api', f), 'utf8');
      for (const m of src.matchAll(/\[\s*('[^'\]]*'(?:\s*,\s*'[^'\]]*')+)\s*\]/g)) {
        const kws = [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1]);
        if (kws.every(k => k === k.toLowerCase())) conjuntos.push(f + ': ' + kws.join(' + '));
      }
    }
    assert.ok(conjuntos.length >= 10, 'achou poucas buscas (' + conjuntos.length + ') — a extração quebrou');
    const casa = conjuntos.filter(c => c.split(': ')[1].split(' + ').every(k => hs.some(h => h.includes(k))));
    assert.deepStrictEqual(casa, []);
  });
  await teste('leitura da aba: data do Sheets ou texto, valor número, linha sem descrição fica de fora', async () => {
    const serial = (Date.UTC(2026, 10, 20) - Date.UTC(1899, 11, 30)) / 86400000;
    const lidos = Greal.servicosExtrasDe([H,
      ['2026/11/20 10:00:00', '10 Rua Teste', serial, 'Teto', 3200, 1042, ''],
      ['2026/11/21 10:00:00', '99 Outra', '2026-11-21', 'Pintura', '800', '', 'obs'],
      ['2026/11/22 10:00:00', '99 Outra', '2026-11-22', '', 100, '', ''],
    ]);
    assert.strictEqual(lidos.length, 2);
    assert.deepStrictEqual(lidos[0], { _row: 2, addr: '10 Rua Teste', data: '2026-11-20', desc: 'Teto', valor: 3200, joist: '1042', obs: '' });
    assert.strictEqual(lidos[1].data, '2026-11-21');
    assert.strictEqual(lidos[1].valor, 800);
    assert.deepStrictEqual(Greal.servicosExtrasDe(undefined), [], 'aba ainda não existe');
  });

  console.log('— conta da obra');
  carregar();
  const d = P.calcAddr(ADDR_A), R = P.receitaObra(P.getPROC().obras.find(o => o.addr === ADDR_A), d);
  await teste('receita = combinado + serviço extra + materiais extras cobrados', async () => {
    assert.strictEqual(R.base, 14000);
    assert.strictEqual(R.serv, 3200, 'serviço extra com espaço duplo no endereço não foi achado');
    assert.strictEqual(R.mat, 970);                       // 600 + 100 (sem cobrado = pago) + 270
    assert.strictEqual(R.total, 18170);
  });
  await teste('custo não inclui o serviço extra (o custo dele já está nas horas)', async () => {
    // horas 8 × $25 = 200; compra normal 300; custo dos materiais extras 500 + 100 + 0
    assert.strictEqual(d.grand, 1100);
    assert.strictEqual(R.total - d.grand, 17070);
    assert.strictEqual(d.totXCob - d.totX, 370, 'lucro nos materiais extras');
  });
  await teste('serviço extra de outra obra não entra', async () => {
    assert.strictEqual(P.calcAddr(ADDR_B).totSE, 800);
    assert.strictEqual(P.calcAddr(ADDR_C).totSE, 0);
  });
  await teste('obra sem serviço extra fecha igual a antes (combinado + materiais extras)', async () => {
    const dc = P.calcAddr(ADDR_C), Rc = P.receitaObra(P.getPROC().obras.find(o => o.addr === ADDR_C), dc);
    assert.strictEqual(Rc.total, 2000 + 80);
    assert.strictEqual(P.partesReceitaTxt(Rc), 'Combinado $2,000.00 + materiais extras $80.00');
  });

  console.log('— tela da obra e invoice');
  const tela = P.obraDetailHTML(ADDR_A, IDS);
  await teste('tela mostra as três partes e o botão de extra', async () => {
    assert.ok(tela.includes('Combinado $14,000.00 + serviços extras $3,200.00 + materiais extras $970.00'));
    assert.ok(tela.includes('$18,170.00'), 'receita total');
    assert.ok(tela.includes('$17,070.00'), 'lucro estimado');
    assert.ok(tela.includes('Extras do Cliente') && tela.includes("openExtraCliente('" + ADDR_A + "')"));
    assert.ok(!/undefined|NaN/.test(tela), 'saiu lixo na tela');
  });
  await teste('lista de extras tem serviço e material, sem o serviço da outra obra', async () => {
    assert.ok(tela.includes('Instalar o teto do chuveiro') && tela.includes('Joist nº 1042'));
    assert.ok(tela.includes('openEditServExtra(2)') && tela.includes('confirmDeleteServExtra(2)'));
    assert.ok(tela.includes('Bench de pedra') && tela.includes('Thermostat'));
    assert.ok(!tela.includes('Pintura do corredor'));
  });
  await teste('obra sem extra nenhum ainda oferece o botão', async () => {
    const t = P.obraDetailHTML(ADDR_B, IDS);
    assert.ok(t.includes("openExtraCliente('" + ADDR_B + "')"));
  });
  const inv = P.invoiceHTML(ADDR_A);
  await teste('invoice separa combinado, serviços extras e materiais extras, nessa ordem', async () => {
    const iC = inv.indexOf('valor combinado'), iS = inv.indexOf('Serviços extras'), iM = inv.indexOf('Materiais extras');
    assert.ok(iC > 0 && iS > iC && iM > iS, 'ordem: ' + [iC, iS, iM]);
    assert.ok(inv.includes('Instalar o teto do chuveiro') && inv.includes('$3,200.00'));
    assert.ok(inv.includes('$18,170.00'), 'total');
    assert.ok(!/undefined|NaN/.test(inv));
  });
  await teste('invoice mostra o valor COBRADO, nunca o custo da NJR', async () => {
    assert.ok(inv.includes('$600.00') && inv.includes('$270.00'));
    assert.ok(!inv.includes('$500.00'), 'apareceu o custo do material extra');
  });
  await teste('invoice de obra sem extras continua com uma linha só', async () => {
    const i2 = P.invoiceHTML(ADDR_B.replace('99', '99')), i3 = P.invoiceData(ADDR_C);
    assert.ok(!P.invoiceHTML(ADDR_C).includes('Serviços extras'));
    assert.strictEqual(i3.total, 2080);
    assert.ok(i2.includes('Serviços extras'), 'obra B tem serviço extra');
  });
  await teste('encerrar obra mostra o saldo com os extras', async () => {
    P.setT4(ADDR_A); P.renderCloseForm();
    const h = mkEl('t4CloseArea').innerHTML;
    assert.ok(h.includes('$17,070.00') && h.includes('Extras do cliente:') && h.includes('$4,170.00'), h.slice(0, 200));
  });

  console.log('— valores digitados e lucro do item');
  await teste('parseMoney entende milhar americano e vírgula decimal', async () => {
    const casos = { '3200': 3200, '3,200': 3200, '3,200.50': 3200.5, '3200,50': 3200.5, '$ 1,500': 1500, '0': 0, '12.5': 12.5 };
    for (const [e, v] of Object.entries(casos)) assert.strictEqual(P.parseMoney(e), v, e);
    for (const e of ['', 'abc', '3.2.1', '-5', '1,2,3']) assert.ok(Number.isNaN(P.parseMoney(e)), e);
  });
  await teste('lucro do item: lucro, sem lucro e prejuízo', async () => {
    assert.ok(P.lucroItemHTML('500', '650').includes('Lucro neste item: $150.00 (30% sobre o custo)'));
    assert.ok(P.lucroItemHTML('500', '500').includes('Sem lucro'));
    assert.ok(P.lucroItemHTML('229', '108').includes('prejuízo de $121.00'));
    assert.strictEqual(P.lucroItemHTML('500', ''), '');
  });
  await teste('Registros › Compras mostra o lucro ao vivo', async () => {
    valores({ matIsExtra: 'Sim', matAmount: '229', matCobrado: '108' });
    P.atualizaLucroMat();
    assert.ok(mkEl('matLucro').innerHTML.includes('prejuízo de $121.00'));
    valores({ matIsExtra: 'Não' }); P.atualizaLucroMat();
    assert.strictEqual(mkEl('matLucro').innerHTML, '');
  });
  await teste('editar material extra mostra o lucro do item', async () => {
    P.openEditMaterial(3, ADDR_A);
    assert.ok(mkEl('rowEditModalBody').innerHTML.includes('Lucro neste item: $100.00 (20% sobre o custo)'));
  });

  console.log('— modal “+ Extra do cliente”');
  await teste('serviço extra: grava com o valor normalizado ("3,200" → 3200)', async () => {
    carregar(); writes.length = 0; alerts.length = 0;
    P.openExtraCliente(ADDR_A);
    assert.strictEqual(P.estado().tipo, 'servico');
    assert.ok(mkEl('rowEditModalBody').innerHTML.includes('xs_desc'));
    valores({ xs_desc: 'Trocar o registro', xs_valor: '3,200', xs_data: '2026-11-25', xs_joist: '', xs_obs: '' });
    await P.saveRowEdit();
    assert.deepStrictEqual(alerts, []);
    assert.deepStrictEqual(ultimo(), { action: 'addServicoExtra', addr: ADDR_A, desc: 'Trocar o registro', valor: '3200', data: '2026-11-25', joist: '', obs: '' });
  });
  await teste('serviço extra sem descrição ou sem valor não grava', async () => {
    carregar(); writes.length = 0; alerts.length = 0;
    P.openExtraCliente(ADDR_A);
    valores({ xs_desc: '', xs_valor: '500', xs_data: '2026-11-25' });
    await P.saveRowEdit();
    valores({ xs_desc: 'Algo', xs_valor: '' });
    await P.saveRowEdit();
    assert.strictEqual(writes.length, 0);
    assert.ok(/descreva/i.test(alerts[0]) && /valor acordado/i.test(alerts[1]), alerts.join(' | '));
  });
  await teste('material extra: grava pago e cobrado como custo extra', async () => {
    carregar(); writes.length = 0; alerts.length = 0;
    P.openExtraCliente(ADDR_A, 'material');
    assert.strictEqual(P.estado().tipo, 'material');
    mkEl('xm_func').checked = false;
    valores({ xm_desc: 'Bench extra', xm_data: '2026-11-25', xm_empresa: 'NJR Bathrooms', xm_pago: '500', xm_cob: '650' });
    await P.saveRowEdit();
    assert.deepStrictEqual(alerts, []);
    const w = ultimo();
    assert.strictEqual(w.action, 'addMaterial');
    assert.strictEqual(w.isExtra, 'Sim');
    assert.strictEqual(w.amount, '500');
    assert.strictEqual(w.valorCobrado, '650');
    assert.strictEqual(w.obs, '');
  });
  await teste('material comprado pelo funcionário: pago 0, sem custo em dobro', async () => {
    carregar(); writes.length = 0; alerts.length = 0;
    P.openExtraCliente(ADDR_A, 'material');
    mkEl('xm_func').checked = true;
    // o campo pago ainda tem o que foi digitado antes de marcar a opção: tem que ir 0 mesmo assim
    valores({ xm_desc: 'Thermostat', xm_data: '2026-11-25', xm_empresa: 'NJR Bathrooms', xm_pago: '180', xm_cob: '270' });
    await P.saveRowEdit();
    assert.deepStrictEqual(alerts, []);
    assert.strictEqual(ultimo().amount, '0');
    assert.match(ultimo().obs, /funcion/i);
    mkEl('xm_func').checked = false;
  });
  await teste('material extra sem valor pago (e sem a opção do funcionário) não grava', async () => {
    carregar(); writes.length = 0; alerts.length = 0;
    P.openExtraCliente(ADDR_A, 'material');
    valores({ xm_desc: 'Bench', xm_data: '2026-11-25', xm_empresa: 'NJR Bathrooms', xm_pago: '', xm_cob: '650' });
    await P.saveRowEdit();
    valores({ xm_pago: '500', xm_cob: '' });
    await P.saveRowEdit();
    assert.strictEqual(writes.length, 0);
    assert.ok(/valor pago/i.test(alerts[0]) && /cobrado/i.test(alerts[1]), alerts.join(' | '));
  });
  await teste('editar serviço extra manda a linha e o endereço da obra', async () => {
    carregar(); writes.length = 0; alerts.length = 0;
    P.openEditServExtra(2);
    assert.strictEqual(P.estado().type, 'servextra');
    valores({ xs_desc: 'Teto + luz', xs_valor: '3500', xs_data: '2026-11-20', xs_joist: '1042', xs_obs: '' });
    await P.saveRowEdit();
    assert.deepStrictEqual(alerts, []);
    assert.deepStrictEqual(ultimo(), { action: 'updateServicoExtra', rowNum: 2, addr: ADDR_A, desc: 'Teto + luz', valor: '3500', data: '2026-11-20', joist: '1042', obs: '' });
  });
  await teste('excluir serviço extra manda linha, obra e descrição para a conferência', async () => {
    carregar(); writes.length = 0;
    P.confirmDeleteServExtra(2);
    await tick();
    assert.deepStrictEqual(ultimo(), { action: 'deleteServicoExtra', rowNum: 2, addr: ADDR_A, desc: 'Instalar o teto do chuveiro' });
  });

  console.log(fails ? '\n' + fails + ' falha(s).' : '\nextras do cliente ok.');
  process.exit(fails ? 1 : 0);
})();
