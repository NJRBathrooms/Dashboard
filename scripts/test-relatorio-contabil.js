// Relatório contábil (aba Controle de Obras › "Relatório contábil") — assets/relatorio-contabil.js
//
// Origem (16/12/2026): a planilha do contador era montada à mão (pasta Contador/_fonte) e conferida
// contra o painel. O botão deixa o Nilmar gerar quando quiser — casas de aluguel + obras, só obras ou
// só aluguéis, de um ano. Estes testes travam o que foi conferido à mão:
//   - custo/horas/receita de cada obra = o que o painel mostra (calcAddr / receitaObra)
//   - só entram os lançamentos do ano escolhido (obra que atravessa o ano leva só o custo daquele ano)
//   - reforma de casa de aluguel lançada também como manutenção é apontada (parte duplicada e parte só na obra)
//   - toda fórmula sai com o resultado gravado (iPhone e visualização protegida não recalculam)
//   - o botão lê os dados na hora (sem cache) e baixa o arquivo
//
// Rodar: node scripts/test-relatorio-contabil.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const NJR = require(path.join(ROOT, 'assets', 'relatorio-contabil.js'));
const ExcelJS = require(path.join(ROOT, 'assets', 'vendor', 'exceljs.min.js'));
let fails = 0;
const teste = async (nome, fn) => {
  try { await fn(); console.log('  ok  ' + nome); }
  catch (e) { fails++; console.log('  FALHOU  ' + nome + '\n          ' + String(e.message).split('\n')[0]); }
};

// ═══ dados fictícios ═════════════════════════════════════════
const A = '10 Rua Teste, Testville', W = '24 Withman St Leominster MA', N = '145 Bathrick Rd Westminster Ma', V = '5 Old Job Rd';
const WH = '24 Whitman St, Leominster MA', FU = '15 Foch Ave, Fitchburg MA (upstairs)';
const obra = (row, addr, orc, cliente, ini) => ({ _row: row, 'Endereço': addr, 'Nome do Cliente': cliente, 'Contato': '555-0100',
  'Escopo': 'Bathroom renovation', 'Orçamento': orc, 'Data Início Prevista': ini, 'Data Fim Prevista': '', 'Link Fotos Antes': '',
  'Finalizada': 'Não', 'Data Finalização': '', 'Link Fotos Depois': '', 'ID Cliente': '' });
const hora = (row, addr, dia, h) => ({ _row: row, 'Carimbo de data/hora': dia + ' 18:00:00', 'Endereço da obra': addr, 'Nome do funcionário': 'João La Pastina',
  'Hora de entrada': '08:00', 'Hora de saída': '16:00', 'Comprou materiais hoje?': 'Não', 'Valor total gasto': '', 'Quem pagou?': '',
  'Foto do recibo (se aplicável)': '', 'Algum material é necessário para amanhã?': '', 'Observações / Sugestões (Opcional, para feedback espontâneo)': '', 'Horas tabalhadas': h });
const mat = (row, addr, dia, desc, pago, extra, cobrado) => ({ _row: row, 'Carimbo de data/hora': dia + ' 10:00:00', 'Data da Compra': dia, 'Endereço da obra': addr,
  'Descrição dos Itens': desc, 'Valor Total Pago ($)': pago, 'Anexar Comprovante/NF': '', 'Observações (Opcional)': '', 'Selecione a empresa': 'NJR Bathrooms',
  'É um custo extra para o cliente pagar?': extra ? 'Sim' : 'Não', 'Valor Cobrado do Cliente ($)': cobrado });
const DBFIX = {
  lastUpdated: '2026-12-16 10:00:00',
  obras: [obra(2, A, 14000, 'Cliente Teste', '2026-11-01'), obra(3, W, 1, 'Casa aluguel', '2026-12-01'), obra(4, N, 1, 'Nilmar', '2026-10-01'),
    obra(5, V, 3000, 'Antigo', '2025-12-01')],
  labor: [hora(2, A, '2026-11-18', 8), hora(3, W, '2026-12-11', 8), hora(4, W, '2026-12-15', 8), hora(5, N, '2026-10-01', 2),
    hora(6, V, '2025-12-20', 4), hora(7, V, '2026-01-05', 4)],
  materials: [mat(2, A, '2026-11-18', 'Thinset', 300, false, ''), mat(3, A, '2026-11-19', 'Bench de pedra', 500, true, 600),
    mat(4, A, '2026-11-20', 'Hotel / janta', 150, false, ''), mat(5, W, '2026-12-14', 'Tub, toilet', 680, false, '')],
  subcontractors: [{ _row: 2, 'Carimbo de data/hora': '2026-12-14 09:00:00', 'Endereço da obra': W, 'Data de conclusão': '2026-12-14',
    'Tipo de serviço': 'Painting', 'Descrição do serviço': 'Jp Instagran fez cash', 'Empresa Subcontratada': 'JP painting', 'Contato do Subcontratado': '',
    'Valor do serviço': 1840, 'Status pagamento': 'Paid', 'Anexar invoice': '' }],
  drywall: [{ _row: 2, addr: '181A Teste St', pessoa: 'Kaka', data: '2026-11-02', companhia: 'NJR Drywall', diaria: 320, cliente: 'DW Client', valorCobrado: 2000 },
    { _row: 3, addr: '1 Exemplo Rd', pessoa: 'Fulano', data: '2026-11-03', companhia: '', diaria: 100, cliente: 'exemplo', valorCobrado: 500 }],
  clients: [], ajustes: [{ 'Nome do funcionário': 'João La Pastina', 'Semana': '2026-11-15', 'Bonificação': 50, 'Desconto': 0 }],
  subProfiles: [], crmContatos: [], descontosProg: [], rateHistory: [], cursoSchluter: [], servicosExtras: [],
  funcionarios: [{ _row: 2, nome: 'João La Pastina', rate: 25, temSenha: true }],
};
const OBS_VENC = 'Lançado em 16/12/2026 com informação do proprietário. Data do pagamento não informada: registrada no vencimento (dia 1).';
const rec = (addr, comp, valor, multa, status, obs) => ({ 'Endereço': addr, 'Competência': comp, 'Valor do Aluguel': valor, 'Data do Pagamento': comp + '-01',
  'Multa': multa, 'Total Recebido': valor + multa, 'Status': status, 'Observações': obs || '', 'Carimbo de data/hora': '2026-12-16 10:00:00' });
const agua = (addr, comp, valor, pagador, statusRep) => ({ 'Endereço': addr, 'Competência': comp, 'Tipo': 'Água', 'Descrição': 'Conta do prédio rateada entre as duas unidades',
  'Valor': valor, 'Data do Pagamento': '', 'Pagador': pagador, 'Status Repasse': statusRep || '', 'Data do Repasse': statusRep === 'Pago' ? '2026-04-05' : '', 'Observações': '' });
const man = (comp, tipo, empresa, valor) => ({ 'Endereço': WH, 'Data de Conclusão': comp + '-14', 'Competência': comp, 'Tipo de Serviço': tipo, 'Descrição do Serviço': tipo,
  'Empresa Subcontratada': empresa, 'Contato do Subcontratado': '', 'Valor do Serviço': valor, 'Status Pagamento': 'Pago', 'Anexar Invoice': '', 'Carimbo de data/hora': '2026-12-14 10:00:00' });
const RTFIX = {
  casas: [{ 'Endereço': WH, 'Inquilino': '', 'Status': 'Vacância', 'Aluguel Mensal': 2100, 'Ordem': 1 },
    { 'Endereço': FU, 'Inquilino': 'Tenant X', 'Status': 'Ocupada', 'Aluguel Mensal': 1700, 'Ordem': 2 }],
  recebimentos: [...Array.from({ length: 10 }, (_, i) => rec(WH, '2026-' + String(i + 1).padStart(2, '0'), 2100, 0, 'Pago no prazo')),
    rec(WH, '2025-12', 2100, 0, 'Pago no prazo'),
    rec(FU, '2026-03', 1700, 0, 'Pago no prazo', OBS_VENC), rec(FU, '2026-04', 1700, 0, 'Pago no prazo', OBS_VENC), rec(FU, '2026-05', 1700, 50, 'Atraso com multa')],
  manutencao: [man('2026-12', 'Tub, toilet', 'Cost of materials', 680), man('2026-12', 'labour', 'NJR Bathroom', 200), man('2026-12', 'Painting', 'JP painting', 1840)],
  custos: [agua(WH, '2026-01', 53.38, 'Proprietário'), agua(FU, '2026-02', 191.16, 'Proprietário'), agua(FU, '2026-03', 70, 'Inquilino', 'Pago'),
    agua(FU, '2026-04', 60, 'Inquilino', 'Pendente'), agua(WH, '2025-12', 40, 'Proprietário')],
  historico: [{ 'Endereço': WH, 'Inquilino': 'Thiago', 'Início do Contrato': '2025-12-01', 'Fim do Contrato': '2026-11-30', 'Encerrado em': '2026-12-14', 'Motivo': 'Saída do inquilino' },
    { 'Endereço': WH, 'Inquilino': 'TESTE x', 'Motivo': '' }],
};

// ═══ painel (index.html num DOM simulado) ═════════════════════
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const code = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/.exec(html)[1];
const els = {};
function mkEl(id) {
  if (els[id]) return els[id];
  return (els[id] = {
    id, innerHTML: '', textContent: '', value: '', disabled: false, checked: false, files: [], options: [], className: '', href: '', download: '',
    style: new Proxy({}, { get: (t, k) => (k in t ? t[k] : ''), set: (t, k, v) => (t[k] = v, true) }),
    classList: { add(c) { this._c = c; }, remove() { this._c = ''; }, toggle() {}, contains: () => false },
    dataset: {}, children: [], appendChild() {}, removeChild() {}, insertAdjacentHTML() {}, remove() {},
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, click() { cliques.push(this); }, setAttribute() {},
    getAttribute: () => null, scrollIntoView() {}, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 600, right: 800, bottom: 600 }),
    getContext: () => ({}), offsetWidth: 800, scrollLeft: 0,
  });
}
const cliques = [], blobs = [], fetches = [], errosConsole = [];
let escopoTela = 'ambos';
const noop = () => {};
const sandbox = {
  document: { getElementById: mkEl, querySelector: s => (/relContEscopo/.test(s) ? { value: escopoTela } : null), querySelectorAll: () => [],
    createElement: () => mkEl('_t' + Math.random()), addEventListener() {}, removeEventListener() {}, body: mkEl('body'), documentElement: mkEl('html'),
    head: { appendChild() { throw new Error('não devia baixar script (bibliotecas já carregadas)'); } }, cookie: '' },
  window: { addEventListener: noop, removeEventListener: noop, open: noop, print: noop, location: { href: '', reload: noop },
    matchMedia: () => ({ matches: false, addListener: noop, addEventListener: noop }), innerWidth: 1200, scrollTo: noop, ExcelJS, NJRContabil: NJR },
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  navigator: { userAgent: 'node' },
  fetch: async (url, opts) => {
    fetches.push({ url, opts });
    const corpo = url === '/api/data' ? DBFIX : url === '/api/rentals-data' ? RTFIX : { ok: true };
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(corpo)), text: async () => JSON.stringify(corpo) };
  },
  Blob: function (partes, o) { this.partes = partes; this.type = o && o.type; blobs.push(this); },
  URL: { createObjectURL: () => 'blob:teste', revokeObjectURL: noop },
  Chart: Object.assign(function () { return { destroy: noop }; }, { register: noop, getChart: () => null }), ChartDataLabels: {},
  alert: noop, confirm: () => true, prompt: () => null,
  setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop, requestAnimationFrame: noop,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  console: { ...console, error: (...a) => errosConsole.push(a.map(String).join(' ')) },
};
const nomes = Object.keys(sandbox);
const P = {};
new Function(...nomes, '__export', code + '\n__export({ processAll, calcAddr, receitaObra, cobradoEff, dwServicos, abrirRelContabil, gerarRelContabil, relContAnos,' +
  ' setDB: v => { DB = v }, getDB: () => DB, getPROC: () => PROC });')(...nomes.map(k => sandbox[k]), o => Object.assign(P, o));
function carregar() { P.setDB(JSON.parse(JSON.stringify(DBFIX))); P.processAll(); }
const HOJE = new Date(2026, 11, 16, 15, 0, 0);
const ctx = () => ({ ExcelJS, DB: P.getDB(), PROC: P.getPROC(), RT: JSON.parse(JSON.stringify(RTFIX)),
  calcAddr: P.calcAddr, receitaObra: P.receitaObra, cobradoEff: P.cobradoEff, dwServicos: P.dwServicos });

// ═══ leitura da planilha gerada ═══
async function abrir(buffer) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buffer); return wb; }
const res = c => { const v = c.value; if (v && typeof v === 'object' && 'formula' in v) return v.result === undefined ? 0 : v.result; return v; };
const leiaMe = (wb, rotulo) => { let out; wb.getWorksheet('Read Me').eachRow(r => { if (String(r.getCell(1).value || '').trim() === rotulo.trim()) out = res(r.getCell(2)); }); return out; };
const textoLeiaMe = wb => { const t = []; wb.getWorksheet('Read Me').eachRow(r => r.eachCell(c => t.push(String(res(c) == null ? '' : res(c))))); return t.join('\n'); };
const linhaObra = (wb, addr) => { let row; wb.getWorksheet('Jobs - Summary').eachRow(r => { if (r.getCell(1).value === addr) row = r; }); return row; };
const perto = (a, b, msg) => assert.ok(Math.abs(Number(a) - Number(b)) < 0.005, (msg || '') + ': ' + a + ' ≠ ' + b);

(async () => {
  carregar();
  const PROC = P.getPROC();
  const custoHora = d => PROC.labor.find(r => r.addr === V && r.ts.getFullYear() === d).laborCost;
  let wb26, r26;

  await teste('casas + obras 2026: abas na ordem e nome do arquivo', async () => {
    r26 = await NJR.gerar(ctx(), { escopo: 'ambos', ano: '2026', hoje: HOJE });
    wb26 = await abrir(r26.buffer);
    const abas = []; wb26.eachSheet(ws => abas.push(ws.name));
    assert.deepStrictEqual(abas, ['Read Me', 'Rentals - Summary', 'Rentals - Rent Received', 'Rentals - Maintenance', 'Rentals - Water', 'Rentals - Properties', 'Jobs - Summary', 'Jobs - Detail']);
    assert.strictEqual(r26.nome, 'NJR Bathrooms - Accounting report 2026 - Rentals and jobs (12-16-2026).xlsx');
  });
  await teste('aluguéis do ano: recebido (com multa), manutenção e água — 2025 fica de fora', async () => {
    perto(leiaMe(wb26, 'Rent received'), 10 * 2100 + 1700 * 2 + 1750, 'aluguel');
    perto(leiaMe(wb26, 'Rental maintenance'), 680 + 200 + 1840, 'manutenção');
    perto(leiaMe(wb26, 'Water paid by NJR'), 53.38 + 191.16 + 70 + 60, 'água paga');
    perto(leiaMe(wb26, 'Water reimbursed by tenants'), 70, 'reembolso (só o "Pago")');
  });
  await teste('cada obra bate com o painel (calcAddr / receitaObra)', async () => {
    for (const addr of [A, W, N]) {
      const r = linhaObra(wb26, addr), d = P.calcAddr(addr);
      assert.ok(r, 'obra ausente: ' + addr);
      perto(res(r.getCell(18)), d.grand, 'custo ' + addr);
      perto(res(r.getCell(12)), d.lc.reduce((s, x) => s + x.hrs, 0), 'horas ' + addr);
      perto(res(r.getCell(11)), P.receitaObra(PROC.obras.find(o => o.addr === addr), d).total, 'receita ' + addr);
    }
    const dw = linhaObra(wb26, '181A Teste St');
    assert.ok(dw, 'serviço de drywall ausente'); perto(res(dw.getCell(18)), 320, 'custo drywall');
    assert.ok(!linhaObra(wb26, '1 Exemplo Rd'), 'linha de teste do drywall entrou');
  });
  await teste('obra que atravessa o ano leva só o custo de 2026 (e o Leia-me avisa)', async () => {
    perto(res(linhaObra(wb26, V).getCell(18)), P.calcAddr(V).grand - custoHora(2025), 'custo 2026');
    assert.match(textoLeiaMe(wb26), /1 job\(s\) also have costs in another year/);
  });
  await teste('total de obras = soma do painel no ano', async () => {
    const esperado = [A, W, N].reduce((s, a) => s + P.calcAddr(a).grand, 0) + custoHora(2026) + 320;
    perto(leiaMe(wb26, 'Jobs — total cost'), esperado, 'custo total');
  });
  await teste('reforma da casa de aluguel: parte duplicada e parte só na obra', async () => {
    perto(leiaMe(wb26, '   of which: 24 Whitman St renovation, also in rentals'), 680 + 200 + 1840, 'duplicado');
    const t = textoLeiaMe(wb26);
    assert.match(t, /\$2,720\.00 of it is the same spending entered twice/);
    assert.match(t, /\$200\.00 of labor \(12\/15\/2026\) that is only in the jobs dashboard/);
    const notas = []; wb26.getWorksheet('Jobs - Detail').eachRow((r, n) => { if (n > 4 && r.getCell(3).value === W) notas.push(r.getCell(15).value); });
    assert.strictEqual(notas.filter(x => /^Same expense also entered/.test(x || '')).length, 3);
    assert.strictEqual(notas.filter(x => /^Not in "Rentals - Maintenance"/.test(x || '')).length, 1);
    const nm = []; wb26.getWorksheet('Rentals - Maintenance').eachRow((r, n) => { if (n > 4) nm.push(r.getCell(12).value); });
    assert.strictEqual(nm.filter(x => /jobs dashboard/.test(x || '')).length, 3);
  });
  await teste('avisos: casa do dono, imóveis do dono, despesa que não é material, data de vencimento', async () => {
    const t = textoLeiaMe(wb26);
    assert.match(t, /"145 Bathrick Rd Westminster Ma" \(owner’s home/);
    assert.match(t, /"24 Withman St Leominster MA" \(rental property 24 Whitman St, Leominster MA/);
    assert.match(t, /hotel and dinner on out-of-town jobs \(\$150\.00\)/);
    assert.match(t, /due date \(the 1st\) is shown/);
    assert.match(t, /Weekly payroll bonuses \(\$50\.00\)/);
  });
  await teste('meses sem aluguel lançado aparecem na matriz (até o mês atual)', async () => {
    let nota = ''; wb26.getWorksheet('Rentals - Summary').eachRow(r => { const v = String(r.getCell(1).value || ''); if (/^By rent month/.test(v)) nota = v; });
    assert.match(nota, /24 Whitman St: Nov, Dec/);
    assert.match(nota, /15 Foch Ave \(upstairs\): Jan, Feb, Jun/);
  });
  await teste('textos traduzidos (status, pagador, descrição conhecida)', async () => {
    const ag = wb26.getWorksheet('Rentals - Water');
    assert.strictEqual(ag.getRow(5).getCell(6).value, 'Owner (NJR)');
    assert.strictEqual(ag.getRow(5).getCell(3).value, 'Building bill split between the two units');
    const st = []; wb26.getWorksheet('Rentals - Rent Received').eachRow((r, n) => { if (n > 4) st.push(r.getCell(7).value); });
    assert.ok(st.includes('Late, with fee') && st.includes('Paid on time'));
  });
  await teste('somente obras: sem abas e números de aluguel', async () => {
    const r = await NJR.gerar(ctx(), { escopo: 'obras', ano: '2026', hoje: HOJE });
    const wb = await abrir(r.buffer); const abas = []; wb.eachSheet(ws => abas.push(ws.name));
    assert.deepStrictEqual(abas, ['Read Me', 'Jobs - Summary', 'Jobs - Detail']);
    assert.strictEqual(leiaMe(wb, 'Rent received'), undefined);
    perto(leiaMe(wb, 'Jobs — total cost'), leiaMe(wb26, 'Jobs — total cost'), 'mesmo custo da versão completa');
    assert.match(r.nome, / - Jobs \(12-16-2026\)\.xlsx$/);
  });
  await teste('somente casas de aluguel: sem abas e avisos de obra', async () => {
    const r = await NJR.gerar(ctx(), { escopo: 'aluguel', ano: '2026', hoje: HOJE });
    const wb = await abrir(r.buffer); const abas = []; wb.eachSheet(ws => abas.push(ws.name));
    assert.deepStrictEqual(abas, ['Read Me', 'Rentals - Summary', 'Rentals - Rent Received', 'Rentals - Maintenance', 'Rentals - Water', 'Rentals - Properties']);
    assert.strictEqual(leiaMe(wb, 'Jobs — total cost'), undefined);
    const t = textoLeiaMe(wb);
    assert.doesNotMatch(t, /owner’s properties|agreed price|Weekly payroll/);
    assert.match(t, /Mortgage payments are not included/);
    perto(leiaMe(wb, 'Rent received'), leiaMe(wb26, 'Rent received'), 'mesmo aluguel da versão completa');
  });
  await teste('ano 2025: só os lançamentos de 2025', async () => {
    const r = await NJR.gerar(ctx(), { escopo: 'ambos', ano: '2025', hoje: HOJE });
    const wb = await abrir(r.buffer);
    perto(leiaMe(wb, 'Rent received'), 2100, 'aluguel 2025');
    perto(leiaMe(wb, 'Water paid by NJR'), 40, 'água 2025');
    perto(leiaMe(wb, 'Jobs — total cost'), custoHora(2025), 'obras 2025');
    const obras = []; wb.getWorksheet('Jobs - Summary').eachRow((row, n) => { if (n > 4 && row.getCell(1).value !== 'Total') obras.push(row.getCell(1).value); });
    assert.deepStrictEqual(obras, [V]);
  });
  await teste('toda fórmula sai com resultado gravado, igual à soma das linhas', async () => {
    const base = NJR.montarBase(ctx(), '2026');
    const wb = NJR.montarPlanilha(ExcelJS, base, { escopo: 'ambos', hoje: HOJE });
    const n = NJR.avaliarFormulas(wb);
    let sem = 0, total = 0;
    wb.eachSheet(ws => ws.eachRow(r => r.eachCell(c => { if (c.value && c.value.formula !== undefined) { total++; if (c.model.result === undefined) sem++; } })));
    assert.strictEqual(sem, 0, sem + ' fórmulas sem resultado'); assert.strictEqual(n, total); assert.ok(total > 100, 'poucas fórmulas: ' + total);
    perto(wb.getWorksheet('Jobs - Detail').getCell('J3').value.result, base.linhas.reduce((s, l) => s + l.custo, 0), 'SUBTOTAL do detalhe');
  });
  await teste('avaliador: SUMIFS com curinga, IF/AND, aspas e função desconhecida', async () => {
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("It's data");
    [['a (x)', 'Paid', 10], ['A (X)', 'Pending', 5], ['b', 'Paid', 7]].forEach((v, i) => ws.getRow(i + 1).values = v);
    const f = wb.addWorksheet('F');
    f.getCell('A1').value = { formula: "SUMIFS('It''s data'!$C$1:$C$3,'It''s data'!$A$1:$A$3,\"a (x)\")" };
    f.getCell('A2').value = { formula: "SUMIFS('It''s data'!C1:C3,'It''s data'!B1:B3,\"Pa*\")" };
    f.getCell('A3').value = { formula: "IF(AND('It''s data'!B1=\"paid\",'It''s data'!C1>9),-'It''s data'!C1*2,0)" };
    f.getCell('A4').value = { formula: 'IF(A1>100,A1/0,"")' };
    NJR.avaliarFormulas(wb);
    assert.strictEqual(f.getCell('A1').value.result, 15, 'critério sem diferenciar maiúsculas');
    assert.strictEqual(f.getCell('A2').value.result, 17, 'curinga');
    assert.strictEqual(f.getCell('A3').value.result, -20);
    // .value esconde resultado 0 e "" (o arquivo grava <v>0</v> e <v></v>): conferir pelo model
    assert.strictEqual(f.getCell('A4').model.result, '', 'IF com "" (e sem dividir por zero no ramo não usado)');
    f.getCell('A5').value = { formula: 'VLOOKUP(1,A1:A2,1)' };
    assert.throws(() => NJR.avaliarFormulas(wb), /VLOOKUP/);
  });
  await teste('painel: botão e modal no HTML', async () => {
    assert.match(html, /id="relContAbrirBtn"[^>]*onclick="abrirRelContabil\(\)"/);
    for (const id of ['relContModal', 'relContAno', 'relContBtn', 'relContMsg']) assert.match(html, new RegExp('id="' + id + '"'));
    assert.strictEqual((html.match(/type="radio" name="relContEscopo"/g) || []).length, 3);
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'vendor', 'exceljs.LICENSE.txt')), 'licença da biblioteca');
  });
  await teste('painel: anos no seletor (lançamentos + ano corrente)', async () => {
    const anos = P.relContAnos();
    assert.ok(anos.includes('2025') && anos.includes('2026'), JSON.stringify(anos));
    assert.deepStrictEqual(anos, [...anos].sort().reverse());
    P.abrirRelContabil();
    assert.match(mkEl('relContAno').innerHTML, /<option value="2025">/);
    assert.strictEqual(mkEl('relContModal').classList._c, 'open');
  });
  await teste('painel: gera com os dados lidos na hora e baixa o arquivo', async () => {
    P.setDB({ labor: [], materials: [], subcontractors: [], obras: [], clients: [], subProfiles: [], lastUpdated: null }); // cache velho/vazio
    escopoTela = 'obras'; mkEl('relContAno').value = '2026'; fetches.length = 0; cliques.length = 0; blobs.length = 0;
    await P.gerarRelContabil();
    assert.strictEqual(mkEl('relContMsg').className, 'f-alert ok', mkEl('relContMsg').innerHTML.replace(/<[^>]+>/g, ''));
    for (const u of ['/api/data', '/api/rentals-data']) assert.ok(fetches.some(f => f.url === u && f.opts && f.opts.cache === 'no-store'), 'sem leitura nova de ' + u);
    assert.strictEqual(cliques.length, 1, 'não clicou no link de download');
    assert.match(cliques[0].download, /^NJR Bathrooms - Accounting report 2026 - Jobs \(\d{2}-\d{2}-\d{4}\)\.xlsx$/);
    const wb = await abrir(blobs[0].partes[0]); const abas = []; wb.eachSheet(ws => abas.push(ws.name));
    assert.deepStrictEqual(abas, ['Read Me', 'Jobs - Summary', 'Jobs - Detail']);
    assert.strictEqual(P.getPROC().obras.length, 4, 'a tela não foi atualizada com os dados novos');
    assert.strictEqual(mkEl('relContBtn').disabled, false);
  });
  await teste('painel: erro da API aparece no modal e o botão volta', async () => {
    const orig = sandbox.fetch;
    RTFIX.error = 'Erro ao buscar dados: quota';
    await P.gerarRelContabil();
    delete RTFIX.error;
    assert.strictEqual(mkEl('relContMsg').className, 'f-alert err');
    assert.match(mkEl('relContMsg').innerHTML, /quota/);
    assert.ok(errosConsole.some(e => /quota/.test(e)), 'erro não foi para o console (diagnóstico)');
    assert.strictEqual(mkEl('relContBtn').disabled, false);
    assert.strictEqual(sandbox.fetch, orig);
  });

  console.log(fails ? '\n' + fails + ' teste(s) falharam' : '\nrelatório contábil: tudo certo');
  process.exit(fails ? 1 : 0);
})();
