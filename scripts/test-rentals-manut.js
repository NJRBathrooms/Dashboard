// Aba Manutenção do app de aluguéis: editar uma manutenção já cadastrada e anexar
// o invoice que ficou faltando (pedido de 14/12/2026).
//
// 1. Tela: o rentals.html roda num DOM simulado e as gravações (fetch) são capturadas.
// 2. Servidor: _rentals-actions.js contra uma planilha simulada — editar e excluir
//    pelo nº da linha conferem antes se a linha ainda é da mesma casa.
//
// Rodar: node scripts/test-rentals-manut.js
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let fails = 0;
const eq = (nome, a, b) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (ok) console.log('  ok  ' + nome);
  else { fails++; console.log('  FALHOU  ' + nome + '\n          esperado ' + JSON.stringify(b) + '\n          obtido   ' + JSON.stringify(a)); }
};
const ok = (nome, cond, info) => { if (cond) console.log('  ok  ' + nome); else { fails++; console.log('  FALHOU  ' + nome + (info ? '\n          ' + info : '')); } };
async function teste(nome, fn) { try { await fn(); } catch (e) { fails++; console.log('  FALHOU  ' + nome + ' lançou: ' + e.message); } }

const APP = '79 Appleton Cir, Fitchburg MA';
const WHIT = '26 Whitman St, Leominster MA';

// ═══ 1. TELA ═════════════════════════════════════════════════
const html = fs.readFileSync(path.join(ROOT, 'rentals.html'), 'utf8');
const m = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/.exec(html);
if (!m) { console.error('FALHOU: <script> não encontrado no rentals.html'); process.exit(1); }

const els = {};
function mkEl(id) {
  if (els[id]) return els[id];
  return (els[id] = {
    id, innerHTML: '', textContent: '', value: '', disabled: false, checked: false, options: [],
    style: new Proxy({}, { get: (t, k) => (k in t ? t[k] : ''), set: (t, k, v) => (t[k] = v, true) }),
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    dataset: {}, appendChild() {}, addEventListener() {}, focus() {}, click() {}, remove() {},
    setAttribute() {}, getAttribute: () => null, scrollIntoView() {}, animate: () => ({}),
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 600 }),
    querySelector: () => null, querySelectorAll: () => [],
  });
}
const doc = {
  getElementById: id => mkEl(id),
  querySelector: () => null, querySelectorAll: () => [],
  createElement: () => mkEl('_t' + Math.random()),
  addEventListener() {}, body: mkEl('body'), documentElement: mkEl('html'), cookie: '',
};
const noop = () => {};
const writes = [];
let DBFIX = null;
const RESPOSTA = {
  getDocsFolder: { ok: true, id: 'PASTA1', url: 'https://drive.google.com/drive/folders/PASTA1' },
  uploadFile: { ok: true, fileUrl: 'https://drive.google.com/file/d/NOVO/view' },
};
const sandbox = {
  document: doc,
  window: { addEventListener: noop, matchMedia: () => ({ matches: false, addListener: noop }), open: noop, print: noop, location: { href: '' }, innerWidth: 1200 },
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  navigator: { userAgent: 'node' },
  fetch: async (url, opts) => {
    if (String(url).includes('rentals-data')) return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(DBFIX)) };
    const b = opts && opts.body ? JSON.parse(opts.body) : {};
    writes.push(b);
    return { ok: true, status: 200, json: async () => RESPOSTA[b.action] || { ok: true } };
  },
  // fileB64 lê o arquivo com FileReader
  FileReader: class { readAsDataURL() { this.result = 'data:application/pdf;base64,QUJD'; this.onload(); } },
  alert: noop, confirm: () => true,
  setTimeout: noop, setInterval: noop, clearTimeout: noop, requestAnimationFrame: noop,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  console,
};
const nomes = Object.keys(sandbox);
const run = new Function(...nomes, '__export', m[1] +
  '\n__export({ renderMan, editMan, saveManEdit, saveMan, delMan, tipoSelectHTML,' +
  ' setDB:v=>{DB=v}, setManEditFile:v=>{manEditFile=v}, setManPhoto:v=>{manPhoto=v} });');
const P = {};
run(...nomes.map(k => sandbox[k]), o => Object.assign(P, o));

DBFIX = {
  casas: [
    { _row: 2, 'Endereço': APP, 'Inquilino': 'Karysten Braga', 'Status': 'Ocupada', 'Aluguel Mensal': 2400, 'Security Deposit': 2400, 'Mortgage Mensal': 0 },
    { _row: 3, 'Endereço': WHIT, 'Inquilino': 'Fulano', 'Status': 'Ocupada', 'Aluguel Mensal': 2100, 'Security Deposit': 2100, 'Mortgage Mensal': 0 },
  ],
  recebimentos: [], custos: [], historico: [], alertas: [],
  manutencao: [
    { _row: 2, 'Endereço': WHIT, 'Data de Conclusão': '2026-08-10', 'Competência': '2026-08', 'Tipo de Serviço': 'Tecnico maquina de lavar', 'Descrição do Serviço': '', 'Empresa Subcontratada': '', 'Contato do Subcontratado': '', 'Valor do Serviço': 140, 'Status Pagamento': 'Pago', 'Anexar Invoice': '' },
    { _row: 3, 'Endereço': APP, 'Data de Conclusão': '2026-10-29', 'Competência': '2026-10', 'Tipo de Serviço': 'Plumbing', 'Descrição do Serviço': 'Water heater', 'Empresa Subcontratada': 'Marcelo Plumber Mechanical corp.', 'Contato do Subcontratado': '', 'Valor do Serviço': 1480, 'Status Pagamento': 'Pago', 'Anexar Invoice': 'https://drive.google.com/file/d/ANTIGO/view' },
  ],
};
const carregar = () => P.setDB(JSON.parse(JSON.stringify(DBFIX)));
const valores = o => Object.entries(o).forEach(([k, v]) => { mkEl(k).value = v; });
const ultima = acao => writes.filter(w => w.action === acao).pop();
const btn = () => ({ disabled: false, innerHTML: 'Salvar alterações' });

(async () => {
  console.log('tela');
  await teste('a lista tem lápis em toda linha e "Anexar" onde falta o invoice', async () => {
    carregar(); P.renderMan();
    const h = mkEl('tab4').innerHTML;
    ok('lápis da linha sem invoice', /title="Editar" onclick="editMan\(2\)"/.test(h));
    ok('lápis da linha com invoice', /title="Editar" onclick="editMan\(3\)"/.test(h));
    ok('"Anexar" na linha sem invoice', /title="Anexar o invoice" onclick="editMan\(2\)"/.test(h));
    ok('linha com invoice mostra o link, não "Anexar"', h.includes('ANTIGO') && !/title="Anexar o invoice" onclick="editMan\(3\)"/.test(h));
  });
  await teste('a edição tem o campo de invoice e o tipo no mesmo seletor do cadastro', async () => {
    carregar(); P.editMan(2);
    let h = mkEl('modalBox').innerHTML;
    ok('sem invoice: "Anexar invoice" + campo de arquivo', h.includes('Anexar invoice (opcional)') && h.includes('id="emFile"'));
    ok('tipo fora da lista vira "Others" com o texto', /<option selected>Others<\/option>/.test(h) && h.includes('value="Tecnico maquina de lavar"'), h.slice(0, 0));
    P.editMan(3);
    h = mkEl('modalBox').innerHTML;
    ok('com invoice: link do atual + "Trocar o invoice"', h.includes('Ver o invoice atual') && h.includes('ANTIGO') && h.includes('Trocar o invoice (opcional)'));
    ok('tipo da lista vem selecionado', /<option selected>Plumbing<\/option>/.test(h));
  });
  await teste('anexar o invoice esquecido: sobe para o Drive e grava o link na mesma linha', async () => {
    carregar(); writes.length = 0;
    P.editMan(2);
    valores({ emAddr: WHIT, emData: '2026-08-10', emTipo: 'Others', emTipoOutro: 'Tecnico maquina de lavar', emDesc: '', emEmp: 'Thiago Andrade', emCont: '', emVal: '140', emStatus: 'Pago' });
    P.setManEditFile({ name: 'recibo.pdf', type: 'application/pdf' });
    await P.saveManEdit(2, btn());
    const pasta = ultima('getDocsFolder'), up = ultima('uploadFile'), w = ultima('saveManutencao');
    ok('pasta Invoices da casa', pasta && pasta.addr === WHIT && pasta.subfolder === 'Invoices');
    ok('arquivo enviado para essa pasta', up && up.folderId === 'PASTA1' && /recibo\.pdf$/.test(up.fileName) && up.mimeType === 'application/pdf');
    ok('grava na linha 2 com o link novo', w && w.rowNum === 2 && w.invoiceUrl === 'https://drive.google.com/file/d/NOVO/view', JSON.stringify(w));
    eq('manda o endereço original para a conferência', w && w.addrOriginal, WHIT);
    eq('tipo "Others" grava o texto digitado', w && w.tipo, 'Tecnico maquina de lavar');
    eq('empresa editada', w && w.empresa, 'Thiago Andrade');
  });
  await teste('editar sem arquivo novo mantém o invoice que já estava', async () => {
    carregar(); writes.length = 0;
    P.editMan(3);
    valores({ emAddr: APP, emData: '2026-10-29', emTipo: 'Plumbing', emTipoOutro: '', emDesc: 'Water heater', emEmp: 'Marcelo Plumber Mechanical corp.', emCont: '(978) 555-0100', emVal: '1480', emStatus: 'Pago' });
    await P.saveManEdit(3, btn());
    const w = ultima('saveManutencao');
    ok('não sobe arquivo', !ultima('uploadFile'));
    eq('mantém o link antigo', w && w.invoiceUrl, 'https://drive.google.com/file/d/ANTIGO/view');
    eq('contato editado', w && w.contato, '(978) 555-0100');
  });
  await teste('falha no envio do invoice não grava a manutenção sem ele', async () => {
    carregar(); writes.length = 0;
    const antes = RESPOSTA.uploadFile; RESPOSTA.uploadFile = { ok: true }; // sem fileUrl
    try {
      P.editMan(2);
      valores({ emAddr: WHIT, emTipo: 'Plumbing', emVal: '140', emStatus: 'Pago' });
      P.setManEditFile({ name: 'recibo.jpg', type: 'image/jpeg' });
      await P.saveManEdit(2, btn());
      ok('não chamou saveManutencao', !ultima('saveManutencao'));
    } finally { RESPOSTA.uploadFile = antes; }
  });
  await teste('cadastro novo continua igual (com invoice)', async () => {
    carregar(); writes.length = 0;
    valores({ mAddr: APP, mData: '2026-12-14', mTipo: 'Painting', mTipoOutro: '', mDesc: 'Pintura do quarto', mEmp: 'X', mCont: '', mVal: '600', mStatus: 'Pendente' });
    P.setManPhoto({ name: 'inv.pdf', type: 'application/pdf' });
    await P.saveMan();
    const w = ultima('saveManutencao');
    ok('grava linha nova (sem rowNum) com o link do invoice', w && !w.rowNum && w.invoiceUrl === 'https://drive.google.com/file/d/NOVO/view' && w.tipo === 'Painting', JSON.stringify(w));
  });
  await teste('excluir manda o endereço para a conferência', async () => {
    carregar(); writes.length = 0;
    await P.delMan(2);
    const w = ultima('deleteManutencao');
    ok('rowNum e endereço', w && w.rowNum === 2 && w.addr === WHIT, JSON.stringify(w));
  });

  // ═══ 2. SERVIDOR ═══════════════════════════════════════════
  console.log('servidor');
  const HEAD = ['Carimbo de data/hora', 'Endereço', 'Data de Conclusão', 'Competência', 'Tipo de Serviço', 'Descrição do Serviço',
    'Empresa Subcontratada', 'Contato do Subcontratado', 'Valor do Serviço', 'Status Pagamento', 'Anexar Invoice'];
  let planilha, updates, deletes;
  const reset = () => {
    planilha = { 2: { 'Endereço': WHIT }, 3: { 'Endereço': APP } };
    updates = []; deletes = [];
  };
  const apiDir = path.join(ROOT, 'api');
  const stub = (file, exp) => { const f = path.join(apiDir, file); require.cache[f] = { id: f, filename: f, loaded: true, exports: exp }; };
  stub('_rentals.js', {
    DOCS_FOLDER: 'NJR Casas',
    getRentalsSS: async () => 'SS',
    loadRentalIndex: async () => [{ title: 'Manutenção', sheetId: 9, headers: HEAD }],
    readRentalRow: async (ss, t, n) => Object.assign(Object.fromEntries(HEAD.map(h => [h, ''])), planilha[n] || {}),
    updateRentalCells: async (ss, t, n, h, u) => { updates.push({ n, u }); },
    deleteRentalRow: async (ss, id, n) => { deletes.push(n); },
    appendRental: async () => {}, buildRow: (h, f) => f, nowInTz: () => '2026-12-14 10:00:00',
    readRentalColumn: async () => [],
  });
  stub('_google.js', { driveApi: () => ({}) });
  stub('_drive.js', { uploadFile: async () => ({}) });
  const A = require(path.join(apiDir, '_rentals-actions.js'));
  const base = { addr: WHIT, dataConclusao: '2026-08-10', tipo: 'Plumbing', valor: '140', status: 'Pago', invoiceUrl: 'https://drive.google.com/file/d/NOVO/view' };

  await teste('editar a linha certa grava o invoice nela', async () => {
    reset();
    const r = await A.saveManutencao({ ...base, rowNum: 2, addrOriginal: WHIT });
    ok('ok', r.ok && r.updated, JSON.stringify(r));
    const inv = updates[0] && updates[0].u.find(x => x.key === 'Anexar Invoice');
    ok('linha 2, coluna Anexar Invoice', updates[0] && updates[0].n === 2 && inv && inv.val === base.invoiceUrl);
  });
  await teste('endereço com espaço/caixa diferente ainda confere', async () => {
    reset();
    const r = await A.saveManutencao({ ...base, rowNum: 2, addrOriginal: '  26 whitman st,  Leominster MA ' });
    ok('ok', r.ok, JSON.stringify(r));
  });
  await teste('linha que mudou de casa (planilha andou) não é sobrescrita', async () => {
    reset();
    planilha[2] = { 'Endereço': APP }; // a linha 2 agora é outra manutenção
    const r = await A.saveManutencao({ ...base, rowNum: 2, addrOriginal: WHIT });
    ok('recusa com aviso', /planilha mudou/i.test(r.error || ''), JSON.stringify(r));
    eq('nada gravado', updates.length, 0);
  });
  await teste('página antiga (sem endereço original) continua editando', async () => {
    reset();
    const r = await A.saveManutencao({ ...base, rowNum: 3 });
    ok('ok', r.ok && updates.length === 1);
  });
  await teste('excluir confere a casa antes de apagar', async () => {
    reset();
    let r = await A.deleteManutencao({ rowNum: 2, addr: APP });
    ok('casa errada: recusa', /planilha mudou/i.test(r.error || '') && deletes.length === 0, JSON.stringify(r));
    r = await A.deleteManutencao({ rowNum: 2, addr: WHIT });
    ok('casa certa: apaga a linha 2', r.ok && deletes[0] === 2);
  });

  console.log(fails ? '\n' + fails + ' falha(s).' : '\nmanutenção ok.');
  process.exit(fails ? 1 : 0);
})();
