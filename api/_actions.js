// ============================================================
// NJR Bathrooms — ações de escrita na planilha (via Sheets API)
// Porte fiel das funções do Apps Script (addObra, closeObra, addMaterial, etc.)
// ============================================================

const G = require('./_google');
const CRM = require('./_crm');

const KW = {
  obras:   ['nome do cliente', 'orçamento'],
  mats:    ['data da compra', 'descrição dos itens'],
  subs:    ['empresa subcontratada', 'valor do serviço'],
  clientes:['contato do cliente', 'email do cliente'],
  labor:   ['nome do funcionário', 'hora de entrada'],
};

function addrColIndex(headers) {
  const i = headers.findIndex(h => G.normStr(h).includes('endere'));
  return i < 0 ? 0 : i;
}
const round2 = v => Math.round(parseFloat(v) * 100) / 100;

// ── OBRAS ─────────────────────────────────────────────────
async function addObra(params) {
  // As abas vêm do CRM: ele garante as colunas novas (ID Cliente etc.) antes de
  // montar a linha, e o cabeçalho usado aqui já as enxerga.
  let sh, shC;
  try { ({ shO: sh, shC } = await CRM.abasCrm()); }
  catch (e) { return { error: e.message }; }
  const addr = (params.addr || '').trim();
  if (!addr) return { error: 'Endereço obrigatório.' };

  const aIdx = addrColIndex(sh.headers);
  const col = await G.readColumn(sh.title, aIdx);
  if (col.slice(1).some(v => G.normStr(v) === G.normStr(addr))) {
    return { error: 'Já existe uma obra cadastrada para esse endereço.' };
  }

  // Vínculo com a ficha do cliente: existente (clienteId) ou nova (clienteTipo).
  // Obra antiga criada sem nenhum dos dois continua funcionando — a montagem do
  // CRM a vincula depois.
  let idCliente = String(params.clienteId || '').trim();
  if (!idCliente && params.clienteTipo) {
    if (!CRM.TIPOS.includes(params.clienteTipo)) return { error: 'Escolha se o cliente é Empreiteiro ou Cliente.' };
    idCliente = await CRM.fichaPorNomeOuCriar(shC, {
      nome: params.cliente, telefone: params.contato, tipo: params.clienteTipo });
  }

  const row = G.buildRow(sh.headers, [
    { key: 'ID Cliente', val: idCliente },
    { key: 'endere', fuzzy: true, val: addr },
    { key: 'Nome do Cliente', val: params.cliente || '' },
    { key: 'Contato', val: params.contato || '', forceText: true },
    { key: 'Escopo', val: params.escopo || '' },
    { key: 'Orçamento', val: params.orcamento ? parseFloat(params.orcamento) : '' },
    { key: 'Data Início Prevista', val: params.dtInicio || '' },
    { key: 'Data Fim Prevista', val: params.dtFim || '' },
    { key: 'Link Fotos Antes', val: params.fotosBefore || '' },
    { key: 'Finalizada', val: 'Não' },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true };
}

async function closeObra(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.obras);
  if (!sh) return { error: 'Aba "Cadastro de Obras" não encontrada.' };
  const addr = (params.addr || '').trim();
  if (!addr) return { error: 'Endereço obrigatório.' };

  let headers = sh.headers.slice();
  const aIdx = addrColIndex(headers);
  const col = await G.readColumn(sh.title, aIdx);

  // garante a coluna "Link Fotos Depois" se houver foto e ela não existir
  const ensureFotosDepois = async () => {
    let c = headers.indexOf('Link Fotos Depois');
    if (c < 0 && params.fotosAfter) {
      c = headers.length;
      await G.updateCell(sh.title, 1, c, 'Link Fotos Depois');
      headers.push('Link Fotos Depois');
    }
    return c;
  };

  for (let i = 1; i < col.length; i++) {
    if (G.normStr(col[i]) === G.normStr(addr)) {
      const rowNum = i + 1;
      const updates = [
        { key: 'Finalizada', val: 'Sim' },
        { key: 'Data Finalização', val: params.dtFinal || '' },
      ];
      if (params.fotosAfter) {
        await ensureFotosDepois();
        updates.push({ key: 'Link Fotos Depois', val: params.fotosAfter });
      }
      await G.updateRowCells(sh.title, rowNum, headers, updates);
      return { ok: true };
    }
  }

  // obra não cadastrada antes — cria linha mínima já finalizada
  if (params.fotosAfter) await ensureFotosDepois();
  const row = G.buildRow(headers, [
    { key: headers[aIdx], val: addr },
    { key: 'Finalizada', val: 'Sim' },
    { key: 'Data Finalização', val: params.dtFinal || '' },
    { key: 'Link Fotos Depois', val: params.fotosAfter || '' },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true, created: true };
}

async function updateObra(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.obras);
  if (!sh) return { error: 'Aba "Cadastro de Obras" não encontrada.' };
  const addr = (params.addr || '').trim();
  if (!addr) return { error: 'Endereço obrigatório.' };

  const aIdx = addrColIndex(sh.headers);
  const col = await G.readColumn(sh.title, aIdx);
  const fieldMap = {
    cliente: 'Nome do Cliente', contato: 'Contato', escopo: 'Escopo', orcamento: 'Orçamento',
    dtInicio: 'Data Início Prevista', dtFim: 'Data Fim Prevista', fotosBefore: 'Link Fotos Antes',
    finalizada: 'Finalizada', dtFinal: 'Data Finalização', fotosAfter: 'Link Fotos Depois',
  };
  for (let i = 1; i < col.length; i++) {
    if (G.normStr(col[i]) === G.normStr(addr)) {
      const updates = [];
      Object.entries(fieldMap).forEach(([pk, hdr]) => {
        if (params[pk] !== undefined) updates.push({ key: hdr, val: params[pk], forceText: pk === 'contato' });
      });
      await G.updateRowCells(sh.title, i + 1, sh.headers, updates);
      return { ok: true };
    }
  }
  return { error: 'Obra não encontrada para esse endereço.' };
}

// Completa o cadastro das obras do modelo antigo, quando o app ainda não pedia
// cliente nem estimate. Se a obra existe só através dos lançamentos de custo
// (sem linha em "Cadastro de Obras"), cria a linha — nenhum lançamento é tocado.
async function completarObra(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.obras);
  if (!sh) return { error: 'Aba "Cadastro de Obras" não encontrada.' };
  const addr = (params.addr || '').trim();
  if (!addr) return { error: 'Endereço obrigatório.' };

  const cliente = params.cliente === undefined ? '' : String(params.cliente).trim();
  let orcamento;
  if (params.orcamento !== undefined && String(params.orcamento).trim() !== '') {
    orcamento = round2(params.orcamento);
    if (!(orcamento > 0)) return { error: 'Estimate inválido — informe um valor maior que zero.' };
  }
  if (!cliente && orcamento === undefined) {
    return { error: 'Informe ao menos o nome do cliente ou o estimate.' };
  }

  const aIdx = addrColIndex(sh.headers);
  const col = await G.readColumn(sh.title, aIdx);
  for (let i = 1; i < col.length; i++) {
    if (G.normStr(col[i]) === G.normStr(addr)) {
      const updates = [];
      if (cliente) updates.push({ key: 'Nome do Cliente', val: cliente });
      if (orcamento !== undefined) updates.push({ key: 'Orçamento', val: orcamento });
      await G.updateRowCells(sh.title, i + 1, sh.headers, updates);
      return { ok: true, created: false };
    }
  }

  // Sem linha na aba: obra antiga que nunca foi cadastrada. O status vem do
  // formulário porque a maioria dessas obras já foi concluída há tempo.
  const finalizada = String(params.finalizada || '').trim().toLowerCase() === 'sim';
  const dtFinal = String(params.dtFinal || '').trim();
  if (finalizada && !/^\d{4}-\d{2}-\d{2}$/.test(dtFinal)) {
    return { error: 'Informe a data de finalização da obra.' };
  }
  const row = G.buildRow(sh.headers, [
    { key: sh.headers[aIdx], val: addr },
    { key: 'Nome do Cliente', val: cliente },
    { key: 'Orçamento', val: orcamento !== undefined ? orcamento : '' },
    { key: 'Finalizada', val: finalizada ? 'Sim' : 'Não' },
    { key: 'Data Finalização', val: finalizada ? dtFinal : '' },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true, created: true };
}

// ── MATERIAIS ─────────────────────────────────────────────
const COL_COBRADO = 'Valor Cobrado do Cliente ($)';

// garante que a coluna exista na aba (cria o cabeçalho na primeira coluna livre)
async function ensureColumn(sh, colName) {
  if (sh.headers.includes(colName)) return;
  await G.updateCell(sh.title, 1, sh.headers.length, colName);
  sh.headers.push(colName);
}

async function addMaterial(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.mats);
  if (!sh) return { error: 'Aba de materiais não encontrada. Verifique se existe uma aba com as colunas "Data da Compra" e "Descrição dos Itens".' };
  const addr = (params.addr || '').trim();
  if (!addr) return { error: 'Endereço obrigatório.' };
  await ensureColumn(sh, COL_COBRADO);

  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Data da Compra', val: params.dataCom || '' },
    { key: 'Endereço da obra', val: addr },
    { key: 'É um custo extra para o cliente pagar?', val: params.isExtra || 'Não' },
    { key: 'Descrição dos Itens', val: params.desc || '' },
    { key: 'Valor Total Pago ($)', val: params.amount ? round2(params.amount) : '' },
    { key: COL_COBRADO, val: params.valorCobrado ? round2(params.valorCobrado) : '' },
    { key: 'Anexar Comprovante/NF', val: params.comprovante || '' },
    { key: 'Observa', fuzzy: true, val: params.obs || '' },
    { key: 'Selecione a empresa', val: params.empresa || '' },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true };
}

async function updateMaterial(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.mats);
  if (!sh) return { error: 'Aba de materiais não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Número de linha inválido.' };
  if (params.valorCobrado !== undefined) await ensureColumn(sh, COL_COBRADO);
  const updates = [];
  if (params.dataCom) updates.push({ key: 'Data da Compra', val: params.dataCom });
  if (params.desc !== undefined) updates.push({ key: 'Descrição dos Itens', val: params.desc });
  if (params.amount !== undefined) updates.push({ key: 'Valor Total Pago ($)', val: params.amount ? round2(params.amount) : '' });
  if (params.valorCobrado !== undefined) updates.push({ key: COL_COBRADO, val: params.valorCobrado ? round2(params.valorCobrado) : '' });
  if (params.isExtra !== undefined) updates.push({ key: 'É um custo extra para o cliente pagar?', val: params.isExtra });
  if (params.empresa !== undefined) updates.push({ key: 'Selecione a empresa', val: params.empresa });
  if (params.obs !== undefined) updates.push({ key: 'Observa', fuzzy: true, val: params.obs });
  await G.updateRowCells(sh.title, rowNum, sh.headers, updates);
  return { ok: true };
}

async function deleteMaterial(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.mats);
  if (!sh) return { error: 'Aba de materiais não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Número de linha inválido.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// ── EXTRAS DO CLIENTE: SERVIÇO EXTRA (docs/2026-11-30-extras-do-cliente.md) ──
// A receita da obra tem três partes: valor combinado (Orçamento, em Cadastro de
// Obras), serviço extra (esta aba) e material extra (aba de compras, com pago e
// cobrado). O serviço extra guarda só RECEITA: o custo dele (horas da equipe,
// material usado) entra na obra pelos lançamentos de sempre — por isso não há
// coluna de custo aqui, e o lucro fecha no total da obra.
const SERVEXTRA_SHEET = 'Serviços Extras';
// Nenhum cabeçalho pode casar com a busca por palavra-chave de outra aba
// (ex.: "Valor do serviço" é da aba de subcontratos). A aba é lida pelo título.
const SERVEXTRA_HEADERS = ['Carimbo de data/hora', 'Endereço da Obra', 'Data do Acordo', 'Descrição',
  'Valor Acordado ($)', 'Nº Joist', 'Observações'];

async function servExtraSheet(criar) {
  let { index } = await G.loadSheetIndex();
  let sh = index.find(s => s.title === SERVEXTRA_SHEET);
  if (!sh && criar) {
    await G.createSheet(SERVEXTRA_SHEET, SERVEXTRA_HEADERS);
    ({ index } = await G.loadSheetIndex());
    sh = index.find(s => s.title === SERVEXTRA_SHEET);
  }
  return sh || null;
}

// Valor em dólar: aceita número ou texto numérico puro. "3,200" é recusado em vez
// de virar 3 — a tela já manda o valor normalizado.
function dinheiro(v) {
  const n = typeof v === 'number' ? v : Number(String(v == null ? '' : v).trim());
  return String(v == null ? '' : v).trim() !== '' && isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

function validaServExtra(params) {
  const addr = String(params.addr || '').trim();
  if (!addr) return { error: 'Endereço da obra obrigatório.' };
  const desc = String(params.desc || '').trim();
  if (!desc) return { error: 'Descreva o que vai ser feito no serviço extra.' };
  const valor = dinheiro(params.valor);
  if (!(valor > 0)) return { error: 'Informe o valor acordado com o cliente (maior que zero).' };
  const data = String(params.data || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { error: 'Informe a data do acordo.' };
  return { addr, desc, valor, data, joist: String(params.joist || '').trim(), obs: String(params.obs || '').trim() };
}

// Editar/excluir chegam com o nº da linha que a tela viu. Se alguém apagou uma
// linha acima nesse meio-tempo, o nº aponta para outro extra — confere antes.
async function conferirLinhaServExtra(sh, rowNum, addr, desc) {
  if (!(rowNum > 1)) return 'Linha inválida.';
  const col = await G.readColumn(sh.title, sh.headers.indexOf('Endereço da Obra'));
  let ok = G.normStr(col[rowNum - 1]) === G.normStr(addr);
  if (ok && desc !== undefined) {
    const cd = await G.readColumn(sh.title, sh.headers.indexOf('Descrição'));
    ok = G.normStr(cd[rowNum - 1]) === G.normStr(desc);
  }
  return ok ? '' : 'A planilha mudou desde que a tela foi aberta. Toque em Atualizar e tente de novo.';
}

async function addServicoExtra(params) {
  const v = validaServExtra(params);
  if (v.error) return v;
  const sh = await servExtraSheet(true);
  if (!sh) return { error: 'Não foi possível criar a aba "' + SERVEXTRA_SHEET + '".' };
  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Endereço da Obra', val: v.addr },
    { key: 'Data do Acordo', val: v.data, forceText: true },
    { key: 'Descrição', val: v.desc },
    { key: 'Valor Acordado ($)', val: v.valor },
    { key: 'Nº Joist', val: v.joist, forceText: true },
    { key: 'Observações', val: v.obs },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true };
}

async function updateServicoExtra(params) {
  const rowNum = Math.trunc(Number(params.rowNum));
  const v = validaServExtra(params);
  if (v.error) return v;
  const sh = await servExtraSheet(false);
  if (!sh) return { error: 'Aba "' + SERVEXTRA_SHEET + '" não encontrada.' };
  const erro = await conferirLinhaServExtra(sh, rowNum, v.addr);
  if (erro) return { error: erro };
  await G.updateRowCells(sh.title, rowNum, sh.headers, [
    { key: 'Data do Acordo', val: v.data, forceText: true },
    { key: 'Descrição', val: v.desc },
    { key: 'Valor Acordado ($)', val: v.valor },
    { key: 'Nº Joist', val: v.joist, forceText: true },
    { key: 'Observações', val: v.obs },
  ]);
  return { ok: true };
}

async function deleteServicoExtra(params) {
  const rowNum = Math.trunc(Number(params.rowNum));
  const addr = String(params.addr || '').trim();
  if (!addr) return { error: 'Endereço da obra obrigatório.' };
  const sh = await servExtraSheet(false);
  if (!sh) return { error: 'Aba "' + SERVEXTRA_SHEET + '" não encontrada.' };
  const erro = await conferirLinhaServExtra(sh, rowNum, addr, String(params.desc || ''));
  if (erro) return { error: erro };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// ── SUBCONTRATOS ──────────────────────────────────────────
async function addSubcontrato(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.subs);
  if (!sh) return { error: 'Aba de subcontratos não encontrada. Verifique se existe uma aba com as colunas "Empresa Subcontratada" e "Valor do serviço".' };
  const addr = (params.addr || '').trim();
  if (!addr) return { error: 'Endereço obrigatório.' };

  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Endereço da obra', val: addr },
    { key: 'Data de conclus', fuzzy: true, val: params.dataCon || '' },
    { key: 'Tipo de serviço', val: params.tipo || '' },
    { key: 'Descrição do serviço', val: params.desc || '' },
    { key: 'Empresa Subcontratada', val: params.empresa || '' },
    { key: 'Contato do Subcontratado', val: params.contato || '', forceText: true },
    { key: 'Valor do serviço', val: params.amount ? round2(params.amount) : '' },
    { key: 'Status pagamento', val: params.status || '' },
    { key: 'invoice', fuzzy: true, val: params.invoice || '' },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true };
}

async function updateSubcontrato(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.subs);
  if (!sh) return { error: 'Aba de subcontratos não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Número de linha inválido.' };
  const updates = [];
  if (params.dataCon) updates.push({ key: 'Data de conclus', fuzzy: true, val: params.dataCon });
  if (params.tipo !== undefined) updates.push({ key: 'Tipo de serviço', val: params.tipo });
  if (params.desc !== undefined) updates.push({ key: 'Descrição do serviço', val: params.desc });
  if (params.empresa !== undefined) updates.push({ key: 'Empresa Subcontratada', val: params.empresa });
  if (params.contato !== undefined) updates.push({ key: 'Contato do Subcontratado', val: params.contato, forceText: true });
  if (params.amount !== undefined) updates.push({ key: 'Valor do serviço', val: params.amount ? round2(params.amount) : '' });
  if (params.status !== undefined) updates.push({ key: 'Status pagamento', val: params.status });
  await G.updateRowCells(sh.title, rowNum, sh.headers, updates);
  return { ok: true };
}

async function deleteSubcontrato(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.subs);
  if (!sh) return { error: 'Aba de subcontratos não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Número de linha inválido.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// ── CLIENTES ──────────────────────────────────────────────
// Toda ficha nasce com ID, tipo e origem (CRM). Duplicata pelo nome é recusada —
// era assim que o mesmo cliente acabava com várias grafias.
async function addCliente(params) {
  const nome = (params.nome || '').trim();
  if (!nome) return { error: 'Nome do cliente é obrigatório.' };
  const contato = (params.contato || '').trim();
  if (!contato) return { error: 'Contato do cliente é obrigatório.' };
  if (!CRM.TIPOS.includes(params.tipo)) return { error: 'Escolha se o cliente é Empreiteiro ou Cliente.' };

  let shC;
  try { ({ shC } = await CRM.abasCrm()); }
  catch (e) { return { error: e.message }; }

  const nomes = await G.readColumn(shC.title, shC.headers.indexOf('Nome do Cliente'));
  const existe = nomes.slice(1).find(n => CRM.norm(n) && CRM.norm(n) === CRM.norm(nome));
  if (existe) return { error: 'Já existe um cliente cadastrado como "' + String(existe).trim() + '".' };

  const fone = CRM.foneDe(contato);
  const id = await CRM.criarFicha(shC, {
    nome, telefone: fone ? CRM.fmtFone(fone) : contato,
    empresa: params.empresa, email: params.email, obs: params.obs,
    tipo: params.tipo, origem: 'Nilmar',
  });
  return { ok: true, id };
}

// ── REGISTRO DE HORAS (app de funcionário) ────────────────

// true quando o endereço tem ficha em Cadastro de Obras marcada como finalizada.
// Endereço sem ficha (obra legada) não é encerrado — devolve false.
async function obraEncerrada(index, addr) {
  const alvo = G.normStr(addr);
  if (!alvo) return false;
  const sh = G.findSheetEntry(index, KW.obras);
  if (!sh) return false;
  const fIdx = sh.headers.findIndex(h => G.normStr(h) === 'finalizada');
  if (fIdx < 0) return false;
  const [addrs, fins] = await Promise.all([
    G.readColumn(sh.title, addrColIndex(sh.headers)),
    G.readColumn(sh.title, fIdx),
  ]);
  for (let i = 1; i < addrs.length; i++) {
    if (G.normStr(addrs[i]) === alvo) return /^s/i.test(String(fins[i] || '').trim());
  }
  return false;
}

async function addLabor(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.labor);
  if (!sh) return { error: 'Aba de registro de trabalho não encontrada.' };
  const emp = (params.emp || '').trim();
  if (!emp) return { error: 'Nome do funcionário obrigatório.' };

  // Obra encerrada não aceita lançamento. A lista do app já não mostra essas
  // obras, mas a tela do funcionário pode estar aberta desde antes do
  // encerramento — sem esta trava as horas entram na obra fechada e distorcem
  // o resultado financeiro dela.
  if (await obraEncerrada(index, params.addr)) {
    return { error: 'Esta obra já foi encerrada e não aceita novos lançamentos. Fale com o Nilmar para reabri-la se ainda houver trabalho nela.' };
  }

  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Nome do funcionário', val: emp },
    { key: 'Endereço da obra', val: params.addr || '' },
    { key: 'Hora de entrada', val: params.entryTime || '' },
    { key: 'Hora de saída', val: params.exitTime || '' },
    { key: 'horas trab', fuzzy: true, val: params.hrs || '' },
    { key: 'Comprou materiais hoje?', val: params.boughtMaterials || 'Não' },
    { key: 'Valor total gasto', val: params.totalSpent ? round2(params.totalSpent) : '' },
    { key: 'Quem pagou?', val: params.whoPaid || '' },
    { key: 'foto', fuzzy: true, val: params.receiptUrl || '' },
    { key: 'material', fuzzy: true, val: params.materialNeeded || '' },
    { key: 'observa', fuzzy: true, val: params.obs || '' },
  ]);
  const linha = await G.appendRow(sh.title, row);

  // Aviso ao Nilmar quando o funcionário pede material para amanhã. O registro
  // já está gravado e o aviso nunca derruba o lançamento — mas o resultado fica
  // anotado na própria linha, em "Status do Aviso". Antes a falha era engolida
  // sem rastro, e não havia como saber se o e-mail tinha saído (Edelson, 26/10).
  // A notificação no celular sai junto com o e-mail; "Status do Aviso" continua
  // sendo só o do e-mail (o resultado da notificação fica na aba "Notificações").
  if (params.materialNeeded && String(params.materialNeeded).trim()) {
    const [status] = await Promise.all([
      avisarMaterial({ emp, addr: params.addr, material: params.materialNeeded }),
      notificarMaterial({ emp, addr: params.addr, material: params.materialNeeded }),
    ]);
    if (linha) {
      try {
        await ensureColumn(sh, COL_STATUS_AVISO);
        await G.updateRowCells(sh.title, linha, sh.headers, [{ key: COL_STATUS_AVISO, val: status }]);
      } catch (e) { console.error('Status do Aviso (linha ' + linha + '):', e.message); }
    }
  }

  return { ok: true };
}

// Nome escolhido para não casar com as buscas por trecho usadas no lançamento
// ("material", "foto", "observa", "horas trab").
const COL_STATUS_AVISO = 'Status do Aviso';

// Notificação no celular de quem ativou "Pedido de material" no sino do app.
// Nunca lança (api/_push.js) — o lançamento do funcionário não pode cair por ela.
async function notificarMaterial({ emp, addr, material }) {
  try {
    const nome = String(emp || '').trim().split(/\s+/)[0] || 'Funcionário';
    const end = String(addr || '').split(',')[0].trim();
    const itens = String(material || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).join(', ');
    return await require('./_push').notificar('material', {
      title: 'Material para amanhã' + (end ? ' — ' + end : ''),
      body: nome + ' pediu: ' + itens,
      tag: 'material-' + Date.now(),
    });
  } catch (e) {
    console.error('notificação de material:', e.message);
    return null;
  }
}

// Assunto único por pedido. O Mail do iPhone agrupa assuntos iguais numa
// conversa só; com o assunto fixo de antes, o aviso novo ia parar no fim de uma
// conversa antiga. Agora o Nilmar lê material, quem pediu e a obra na notificação.
function assuntoMaterial(emp, addr, material) {
  const primeira = String(material || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0] || '';
  const curto = primeira.length > 50 ? primeira.slice(0, 47).trim() + '…' : primeira;
  const nome = String(emp || '').trim().split(/\s+/)[0] || '';
  const end = String(addr || '').split(',')[0].trim();
  return 'Material para amanhã: ' + curto + (nome ? ' — ' + nome : '') + (end ? ' · ' + end : '');
}

// Envia o aviso, com uma segunda tentativa. Nunca lança: devolve o texto que
// vai para "Status do Aviso" — "enviado …" ou "FALHOU …: motivo".
async function avisarMaterial({ emp, addr, material }) {
  const to = process.env.NOTIFY_EMAIL || 'tenilmar@icloud.com';
  let ultimoErro = '';
  try {
    const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const materiais = esc(material).replace(/\n/g, '<br>');
    const quando = G.nowFriendly();
    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#222;line-height:1.6;max-width:620px">
  <p>Olá, Nilmar.</p>
  <p>🔧 <strong>SOLICITAÇÃO DE MATERIAL PARA PRÓXIMO DIA DE TRABALHO</strong></p>
  <p>Um membro da equipe registrou a necessidade de materiais para a obra de amanhã:</p>
  <p>
    👤 <strong>Funcionário:</strong> ${esc(emp)}<br>
    📍 <strong>Endereço da Obra:</strong> ${esc(addr)}<br>
    📦 <strong>Materiais Solicitados:</strong> ${materiais}<br>
    🕐 <strong>Data/Hora da Solicitação:</strong> ${quando}
  </p>
  <p>✅ <strong>Próximos passos sugeridos:</strong></p>
  <ol>
    <li>Verificar estoque para os itens solicitados</li>
    <li>Programar compra ou separação dos materiais</li>
    <li>Confirmar disponibilidade com o funcionário antes do início da obra</li>
  </ol>
  <hr style="border:none;border-top:1px solid #ddd;margin:18px 0">
  <p style="font-size:12px;color:#888;margin:0">
    <em>Este e-mail foi enviado automaticamente pelo sistema de Registro Diário de Trabalho e Despesas da NJR Bathrooms.</em><br>
    <em>Em caso de dúvidas, entre em contato com Felipe (Admin).</em>
  </p>
</div>`;
    const assunto = assuntoMaterial(emp, addr, material);
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      try {
        await G.sendEmail(to, assunto, html, true);
        return 'enviado ' + G.nowFriendly() + ' → ' + to + (tentativa > 1 ? ' (2ª tentativa)' : '');
      } catch (e) {
        ultimoErro = String((e && e.message) || e).slice(0, 180);
        console.error('aviso de material, tentativa ' + tentativa + ':', ultimoErro);
        if (tentativa === 1) await new Promise(r => setTimeout(r, 1500));
      }
    }
  } catch (e) {
    ultimoErro = String((e && e.message) || e).slice(0, 180);
    console.error('aviso de material:', ultimoErro);
  }
  let agora = '';
  try { agora = ' ' + G.nowFriendly(); } catch (_) {}
  return 'FALHOU' + agora + ': ' + ultimoErro;
}

// ── AJUSTES DE PAGAMENTO (bonificação / desconto por funcionário e semana) ──
const AJUSTE_SHEET = 'Ajustes de Pagamento';
const AJUSTE_HEADERS = ['Carimbo de data/hora', 'Nome do funcionário', 'Semana', 'Bonificação', 'Justificativa Bonificação', 'Desconto', 'Justificativa Desconto'];

async function saveAjuste(params) {
  const emp = (params.emp || '').trim();
  const week = (params.week || '').trim();
  if (!emp || !week) return { error: 'Funcionário e semana obrigatórios.' };

  let { index } = await G.loadSheetIndex();
  let sh = index.find(s => s.title === AJUSTE_SHEET);
  if (!sh) {
    await G.createSheet(AJUSTE_SHEET, AJUSTE_HEADERS);
    ({ index } = await G.loadSheetIndex());
    sh = index.find(s => s.title === AJUSTE_SHEET);
  }
  if (!sh) return { error: 'Não foi possível criar a aba "Ajustes de Pagamento".' };

  const headers = sh.headers;
  const nomeIdx = headers.indexOf('Nome do funcionário');
  const semIdx = headers.indexOf('Semana');
  const nomeCol = await G.readColumn(sh.title, nomeIdx);
  const semCol = await G.readColumn(sh.title, semIdx);
  let rowNum = 0;
  for (let i = 1; i < Math.max(nomeCol.length, semCol.length); i++) {
    if (String(nomeCol[i] || '').trim() === emp && String(semCol[i] || '').trim() === week) { rowNum = i + 1; break; }
  }

  const bonif = (params.bonif !== '' && params.bonif != null) ? round2(params.bonif) : 0;
  const desc  = (params.desc !== '' && params.desc != null) ? round2(params.desc) : 0;

  if (rowNum) {
    await G.updateRowCells(sh.title, rowNum, headers, [
      { key: 'Carimbo de data/hora', val: G.nowInTz() },
      { key: 'Bonificação', val: bonif },
      { key: 'Justificativa Bonificação', val: params.justBonif || '' },
      { key: 'Desconto', val: desc },
      { key: 'Justificativa Desconto', val: params.justDesc || '' },
    ]);
  } else {
    const row = G.buildRow(headers, [
      { key: 'Carimbo de data/hora', val: G.nowInTz() },
      { key: 'Nome do funcionário', val: emp },
      { key: 'Semana', val: week, forceText: true },
      { key: 'Bonificação', val: bonif },
      { key: 'Justificativa Bonificação', val: params.justBonif || '' },
      { key: 'Desconto', val: desc },
      { key: 'Justificativa Desconto', val: params.justDesc || '' },
    ]);
    await G.appendRow(sh.title, row);
  }
  return { ok: true };
}

// ── DESCONTOS PROGRAMADOS (parcelamento de dívida do funcionário) ──
// Ex.: a NJR pagou $529 do conserto do carro do Leandro e desconta em 5 semanas.
// A tabela é só de consulta: ela NÃO escreve no pagamento. Quem lança o desconto
// no card da semana continua sendo o Nilmar, à mão. O que esta aba guarda é o
// plano e quais parcelas ele já marcou como descontadas.
const DESCPROG_SHEET = 'Descontos Programados';
const DESCPROG_HEADERS = ['Carimbo de data/hora', 'Nome do funcionário', 'Descrição',
  'Valor Total', 'Nº de Parcelas', 'Semana de Início', 'Semanas Quitadas', 'Status', 'Observações'];

// Divide o total em n parcelas fechando no centavo: as primeiras levam o resto.
// $529 / 5 = 105,80 exato; $100 / 3 = 33,34 + 33,33 + 33,33.
function parcelasDe(total, n) {
  const cents = Math.round(Number(total) * 100);
  const per = Math.floor(cents / n);
  const resto = cents - per * n;
  return Array.from({ length: n }, (_, i) => (per + (i < resto ? 1 : 0)) / 100);
}

// Semana (domingo ISO) + N semanas, em UTC para não escorregar de fuso.
function semanaMais(iso, semanas) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return '';
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  dt.setUTCDate(dt.getUTCDate() + semanas * 7);
  const p = n => String(n).padStart(2, '0');
  return dt.getUTCFullYear() + '-' + p(dt.getUTCMonth() + 1) + '-' + p(dt.getUTCDate());
}

const ehDomingoISO = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return false;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() === 0;
};

async function descProgSheet() {
  let { index } = await G.loadSheetIndex();
  let sh = index.find(s => s.title === DESCPROG_SHEET);
  if (!sh) {
    await G.createSheet(DESCPROG_SHEET, DESCPROG_HEADERS);
    ({ index } = await G.loadSheetIndex());
    sh = index.find(s => s.title === DESCPROG_SHEET);
  }
  return sh;
}

function validaDescProg(params) {
  const emp = (params.emp || '').trim();
  if (!emp) return { error: 'Funcionário obrigatório.' };
  const desc = (params.descricao || '').trim();
  if (!desc) return { error: 'Descrição obrigatória — diga do que é o desconto.' };
  const valor = round2(params.valor);
  if (!(valor > 0)) return { error: 'Valor total deve ser maior que zero.' };
  const n = Math.trunc(Number(params.parcelas));
  if (!(n >= 1 && n <= 52)) return { error: 'Número de parcelas deve ser de 1 a 52.' };
  const ini = (params.semanaInicio || '').trim();
  if (!ehDomingoISO(ini)) return { error: 'Semana de início inválida — precisa ser um domingo (yyyy-mm-dd).' };
  return { emp, desc, valor, n, ini };
}

async function addDescontoProgramado(params) {
  const v = validaDescProg(params);
  if (v.error) return v;
  const sh = await descProgSheet();
  if (!sh) return { error: 'Não foi possível criar a aba "Descontos Programados".' };

  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Nome do funcionário', val: v.emp },
    { key: 'Descrição', val: v.desc },
    { key: 'Valor Total', val: v.valor },
    { key: 'Nº de Parcelas', val: v.n },
    { key: 'Semana de Início', val: v.ini, forceText: true },
    { key: 'Semanas Quitadas', val: '', forceText: true },
    { key: 'Status', val: 'Ativo' },
    { key: 'Observações', val: params.obs || '' },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true, parcela: parcelasDe(v.valor, v.n)[0] };
}

async function updateDescontoProgramado(params) {
  const rowNum = Math.trunc(Number(params.rowNum));
  if (!(rowNum > 1)) return { error: 'Linha inválida.' };
  const v = validaDescProg(params);
  if (v.error) return v;
  const sh = await descProgSheet();
  if (!sh) return { error: 'Aba "Descontos Programados" não encontrada.' };

  // Reduzir o número de parcelas não pode apagar parcela já marcada como quitada.
  const quitadas = await lerQuitadas(sh, rowNum);
  // -1 = a semana nem cai mais na grade do plano (início movido para frente);
  // >= n = caiu fora do fim (parcelas reduzidas). Os dois perdem histórico.
  const fora = quitadas.filter(s => { const i = indiceDaSemana(v.ini, s); return i < 0 || i >= v.n; });
  if (fora.length) {
    return { error: 'Já existem parcelas quitadas fora do novo plano (' + fora.join(', ') +
      '). Desmarque-as antes de reduzir as parcelas ou mudar a semana de início.' };
  }

  await G.updateRowCells(sh.title, rowNum, sh.headers, [
    { key: 'Nome do funcionário', val: v.emp },
    { key: 'Descrição', val: v.desc },
    { key: 'Valor Total', val: v.valor },
    { key: 'Nº de Parcelas', val: v.n },
    { key: 'Semana de Início', val: v.ini, forceText: true },
    { key: 'Observações', val: params.obs || '' },
  ]);
  return { ok: true };
}

async function deleteDescontoProgramado(params) {
  const rowNum = Math.trunc(Number(params.rowNum));
  if (!(rowNum > 1)) return { error: 'Linha inválida.' };
  const sh = await descProgSheet();
  if (!sh) return { error: 'Aba "Descontos Programados" não encontrada.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// posição (0-based) de uma semana dentro do plano; -1 se não bate com nenhuma
function indiceDaSemana(inicio, semana) {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(inicio || '').trim());
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(semana || '').trim());
  if (!a || !b) return -1;
  const d1 = Date.UTC(+a[1], +a[2] - 1, +a[3]), d2 = Date.UTC(+b[1], +b[2] - 1, +b[3]);
  const dias = (d2 - d1) / 86400000;
  return dias >= 0 && dias % 7 === 0 ? dias / 7 : -1;
}

async function lerQuitadas(sh, rowNum) {
  const idx = sh.headers.indexOf('Semanas Quitadas');
  if (idx < 0) return [];
  const col = await G.readColumn(sh.title, idx);
  return String(col[rowNum - 1] || '').split(',').map(s => s.trim()).filter(Boolean);
}

// Marca/desmarca UMA parcela como já descontada. Só muda o controle — o valor
// que entra no pagamento continua sendo digitado pelo Nilmar no card da semana.
async function marcarParcelaDesconto(params) {
  const rowNum = Math.trunc(Number(params.rowNum));
  if (!(rowNum > 1)) return { error: 'Linha inválida.' };
  const semana = (params.semana || '').trim();
  if (!ehDomingoISO(semana)) return { error: 'Semana inválida.' };

  const sh = await descProgSheet();
  if (!sh) return { error: 'Aba "Descontos Programados" não encontrada.' };

  const iniCol = await G.readColumn(sh.title, sh.headers.indexOf('Semana de Início'));
  const nCol = await G.readColumn(sh.title, sh.headers.indexOf('Nº de Parcelas'));
  const inicio = String(iniCol[rowNum - 1] || '').trim();
  const n = Math.trunc(Number(nCol[rowNum - 1])) || 0;
  const i = indiceDaSemana(inicio, semana);
  if (i < 0 || i >= n) return { error: 'Essa semana não faz parte do parcelamento.' };

  const atuais = await lerQuitadas(sh, rowNum);
  const quer = params.quitada !== false;
  const nova = quer
    ? (atuais.includes(semana) ? atuais : [...atuais, semana])
    : atuais.filter(s => s !== semana);
  nova.sort();

  await G.updateRowCells(sh.title, rowNum, sh.headers, [
    { key: 'Semanas Quitadas', val: nova.join(','), forceText: true },
    { key: 'Status', val: nova.length >= n ? 'Quitado' : 'Ativo' },
  ]);
  return { ok: true, quitadas: nova.length, total: n };
}

// ── RELATÓRIO DE PAGAMENTO (envia por e-mail ao financeiro) ──
async function emailReport(params) {
  const to = process.env.REPORT_EMAIL || 'Paulinhajusten@hotmail.com';
  const subject = (params.subject || 'Relatório de Pagamento — NJR Bathrooms').toString().slice(0, 200);
  const html = params.html || '';
  if (!html) return { error: 'Relatório vazio.' };
  await G.sendEmail(to, subject, html, true);
  return { ok: true, to };
}

// ── HORAS: edição/exclusão pelo ADMIN (nunca pelo funcionário) ──
function timeToDec(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const h = +m[1], min = +m[2];
  if (h > 23 || min > 59) return null;
  return h + min / 60;
}

async function updateLabor(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.labor);
  if (!sh) return { error: 'Aba de registro de trabalho não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };

  const updates = [];
  if (params.addr !== undefined) updates.push({ key: 'Endereço da obra', val: String(params.addr || '').trim() });
  if (params.entryTime !== undefined) updates.push({ key: 'Hora de entrada', val: String(params.entryTime || '').trim() });
  if (params.exitTime !== undefined) updates.push({ key: 'Hora de saída', val: String(params.exitTime || '').trim() });
  // data do registro (mantém 12:00 para não mudar de dia por fuso)
  if (params.data && /^\d{4}-\d{2}-\d{2}$/.test(params.data)) {
    updates.push({ key: 'Carimbo de data/hora', val: params.data + ' 12:00:00' });
  }
  // a coluna "horas trabalhadas" tem prioridade no dashboard — recalcula junto
  const en = timeToDec(params.entryTime), ex = timeToDec(params.exitTime);
  if (en != null && ex != null) {
    if (ex <= en) return { error: 'Hora de saída deve ser depois da entrada.' };
    updates.push({ key: 'horas trab', fuzzy: true, val: Math.round((ex - en) * 100) / 100 });
  }
  if (!updates.length) return { error: 'Nada para atualizar.' };
  await G.updateRowCells(sh.title, rowNum, sh.headers, updates);
  return { ok: true };
}

async function deleteLabor(params) {
  const { index } = await G.loadSheetIndex();
  const sh = G.findSheetEntry(index, KW.labor);
  if (!sh) return { error: 'Aba de registro de trabalho não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// ── USUÁRIOS / FUNCIONÁRIOS (nome, senha de login, rate/h) ──
const FUNC_RATE_COL = 'Rate ($/h)';

async function getFuncSheet() {
  const { index } = await G.loadSheetIndex();
  return G.findSheetEntry(index, ['nome', 'senha']);
}

// upsert por Nome: cria funcionário novo (nome+senha obrigatórios) ou
// atualiza rate e/ou senha do existente (campos vazios = manter)
async function saveFuncionario(params) {
  const nome = (params.nome || '').trim();
  if (!nome) return { error: 'Nome obrigatório.' };
  const senha = (params.senha || '').trim();
  const rate = (params.rate !== undefined && params.rate !== '') ? round2(params.rate) : undefined;

  const sh = await getFuncSheet();
  if (!sh) return { error: 'Aba "Funcionários" (colunas Nome/Senha) não encontrada na planilha.' };
  await ensureColumn(sh, FUNC_RATE_COL);

  const nomeIdx = sh.headers.indexOf('Nome');
  const col = await G.readColumn(sh.title, nomeIdx);
  let rowNum = 0;
  for (let i = 1; i < col.length; i++) {
    if (G.normStr(col[i]) === G.normStr(nome)) { rowNum = i + 1; break; }
  }

  // senha não pode se repetir: o login do app de horas identifica o funcionário só pela senha
  if (senha) {
    const senhaIdx = sh.headers.indexOf('Senha');
    if (senhaIdx >= 0) {
      const senhas = await G.readColumn(sh.title, senhaIdx);
      for (let i = 1; i < senhas.length; i++) {
        if ((i + 1) !== rowNum && String(senhas[i] || '').trim() === senha) {
          return { error: 'Esta senha já está em uso por outro funcionário — escolha outra.' };
        }
      }
    }
  }

  if (rowNum) {
    // Reajuste de rate em funcionário existente NÃO passa por aqui: alteraria o
    // custo de todas as horas já lançadas. Use addRateChange (com data de vigência).
    if (rate !== undefined) {
      return { error: 'Para alterar o rate use "Alterar rate" (botão $), informando a data de vigência — assim os registros anteriores não são recalculados.' };
    }
    const updates = [];
    if (senha) updates.push({ key: 'Senha', val: senha, forceText: true });
    if (!updates.length) return { error: 'Nada para atualizar — informe a nova senha.' };
    await G.updateRowCells(sh.title, rowNum, sh.headers, updates);
    return { ok: true, updated: true };
  }

  if (!senha) return { error: 'Senha é obrigatória para funcionário novo.' };
  const row = G.buildRow(sh.headers, [
    { key: 'Nome', val: nome },
    { key: 'Senha', val: senha, forceText: true },
    { key: FUNC_RATE_COL, val: rate !== undefined ? rate : '' },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true, created: true };
}

async function deleteFuncionario(params) {
  const sh = await getFuncSheet();
  if (!sh) return { error: 'Aba "Funcionários" não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// ── HISTÓRICO DE RATES (rate/h com data de vigência) ───────
// Cada linha = "a partir de <Vigente Desde>, <Nome> passa a ganhar <Rate>".
// Registros de horas ANTERIORES à data continuam valendo o rate antigo.
const RATEHIST_SHEET = 'Histórico de Rates';
const RATEHIST_HEADERS = ['Carimbo de data/hora', 'Nome', 'Rate ($/h)', 'Vigente Desde'];

async function ensureRateHistSheet() {
  let { index } = await G.loadSheetIndex();
  let sh = index.find(s => s.title === RATEHIST_SHEET);
  if (!sh) {
    await G.createSheet(RATEHIST_SHEET, RATEHIST_HEADERS);
    ({ index } = await G.loadSheetIndex());
    sh = index.find(s => s.title === RATEHIST_SHEET);
  }
  return sh;
}

async function addRateChange(params) {
  const nome = (params.nome || '').trim();
  if (!nome) return { error: 'Nome do funcionário obrigatório.' };
  const rate = round2(params.rate);
  if (!(rate > 0)) return { error: 'Rate deve ser maior que zero.' };
  const desde = String(params.vigenteDesde || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return { error: 'Data de vigência inválida (use AAAA-MM-DD).' };

  const sh = await ensureRateHistSheet();
  if (!sh) return { error: 'Não foi possível criar a aba "Histórico de Rates".' };
  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Nome', val: nome },
    { key: 'Rate ($/h)', val: rate },
    { key: 'Vigente Desde', val: desde, forceText: true },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true };
}

async function deleteRateChange(params) {
  const sh = await ensureRateHistSheet();
  if (!sh) return { error: 'Aba "Histórico de Rates" não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// ── DRYWALL (lançamentos rápidos) ──────────────────────────
// Aba única e desnormalizada: cada linha = 1 lançamento (pessoa + dia + serviço).
// O "Valor Cobrado" é gravado só na 1ª linha de cada endereço — ver addDrywall.
const DRYWALL_SHEET = 'Drywall';
const DRYWALL_HEADERS = ['Carimbo de data/hora', 'Data', 'Cliente', 'Endereço', 'Valor Cobrado ($)', 'Pessoa', 'Companhia', 'Diária ($)', 'Observações'];

async function ensureDrywallSheet() {
  let { index } = await G.loadSheetIndex();
  let sh = index.find(s => s.title === DRYWALL_SHEET);
  if (!sh) {
    await G.createSheet(DRYWALL_SHEET, DRYWALL_HEADERS);
    ({ index } = await G.loadSheetIndex());
    sh = index.find(s => s.title === DRYWALL_SHEET);
  }
  return sh;
}

// true se o endereço já tem um "Valor Cobrado" preenchido em alguma linha
async function drywallJaTemReceita(sh, addr) {
  const addrIdx = sh.headers.indexOf('Endereço');
  const valIdx = sh.headers.indexOf('Valor Cobrado ($)');
  if (addrIdx < 0 || valIdx < 0) return false;
  const addrCol = await G.readColumn(sh.title, addrIdx);
  const valCol = await G.readColumn(sh.title, valIdx);
  for (let i = 1; i < addrCol.length; i++) {
    if (G.normStr(addrCol[i]) === G.normStr(addr) && String(valCol[i] == null ? '' : valCol[i]).trim() !== '') return true;
  }
  return false;
}

// Índice das linhas do Drywall agrupadas por endereço. A aba é desnormalizada:
// um "serviço" é o conjunto de linhas com o mesmo endereço, e a receita fica
// gravada em UMA linha só (dwServicos lê o primeiro valor não-vazio).
async function drywallIndicePorEndereco(sh) {
  const aIdx = sh.headers.indexOf('Endereço');
  const vIdx = sh.headers.indexOf('Valor Cobrado ($)');
  if (aIdx < 0 || vIdx < 0) return new Map();
  const aCol = await G.readColumn(sh.title, aIdx);
  const vCol = await G.readColumn(sh.title, vIdx);
  const por = new Map();
  for (let i = 1; i < aCol.length; i++) {
    const k = G.normStr(aCol[i]);
    if (!k) continue;
    if (!por.has(k)) por.set(k, { addr: String(aCol[i]).trim(), rows: [] });
    por.get(k).rows.push({ rowNum: i + 1, valor: String(vCol[i] == null ? '' : vCol[i]).trim() });
  }
  return por;
}

// Deixa a receita do serviço numa linha só (a de menor número) e limpa as demais,
// para não sobrar valor órfão que a tela ignora mas a planilha mostra.
async function drywallFixarReceita(sh, rows, valor) {
  // o valor pode chegar como texto (lido da planilha) — grava sempre como número
  const num = String(valor).trim() === '' ? '' : round2(valor);
  const ordenadas = rows.slice().sort((a, b) => a.rowNum - b.rowNum);
  for (let i = 0; i < ordenadas.length; i++) {
    const alvo = i === 0 ? num : '';
    if (String(ordenadas[i].valor) === String(alvo)) continue;
    await G.updateRowCells(sh.title, ordenadas[i].rowNum, sh.headers, [{ key: 'Valor Cobrado ($)', val: alvo }]);
  }
}

async function addDrywall(params) {
  const addr = (params.addr || '').trim();
  if (!addr) return { error: 'Endereço obrigatório.' };
  const data = String(params.data || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { error: 'Data inválida (use AAAA-MM-DD).' };
  const pessoa = (params.pessoa || '').trim();
  const temDiaria = params.diaria !== undefined && params.diaria !== null && params.diaria !== '';
  const diaria = temDiaria ? round2(params.diaria) : 0;
  if (pessoa && !(diaria > 0)) return { error: 'Informe a diária da pessoa.' };
  if (!pessoa && temDiaria) return { error: 'Informe a pessoa para lançar uma diária.' };

  const sh = await ensureDrywallSheet();
  if (!sh) return { error: 'Não foi possível criar a aba "Drywall".' };

  // Receita grava só uma vez por endereço — se já existe, ignora o valor recebido.
  let valorFinal = '';
  const temValor = params.valorCobrado !== undefined && params.valorCobrado !== null && String(params.valorCobrado).trim() !== '';
  if (temValor && !(await drywallJaTemReceita(sh, addr))) valorFinal = round2(params.valorCobrado);

  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Data', val: data, forceText: true },
    { key: 'Cliente', val: (params.cliente || '').trim() },
    { key: 'Endereço', val: addr },
    { key: 'Valor Cobrado ($)', val: valorFinal },
    { key: 'Pessoa', val: pessoa },
    { key: 'Companhia', val: (params.companhia || '').trim() },
    { key: 'Diária ($)', val: pessoa ? diaria : '' },
    { key: 'Observações', val: (params.obs || '').trim() },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true };
}

async function updateDrywall(params) {
  const sh = await ensureDrywallSheet();
  if (!sh) return { error: 'Aba "Drywall" não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };

  const updates = [];
  if (params.data !== undefined) {
    const d = String(params.data || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { error: 'Data inválida (use AAAA-MM-DD).' };
    updates.push({ key: 'Data', val: d, forceText: true });
  }
  if (params.cliente !== undefined) updates.push({ key: 'Cliente', val: String(params.cliente || '').trim() });
  if (params.addr !== undefined) {
    const a = String(params.addr || '').trim();
    if (!a) return { error: 'Endereço não pode ficar vazio.' };
    updates.push({ key: 'Endereço', val: a });
  }
  if (params.valorCobrado !== undefined) {
    const v = String(params.valorCobrado).trim();
    updates.push({ key: 'Valor Cobrado ($)', val: v === '' ? '' : round2(v) });
  }
  if (params.pessoa !== undefined) updates.push({ key: 'Pessoa', val: String(params.pessoa || '').trim() });
  if (params.companhia !== undefined) updates.push({ key: 'Companhia', val: String(params.companhia || '').trim() });
  if (params.diaria !== undefined) {
    const v = String(params.diaria).trim();
    updates.push({ key: 'Diária ($)', val: v === '' ? '' : round2(v) });
  }
  if (params.obs !== undefined) updates.push({ key: 'Observações', val: String(params.obs || '').trim() });
  if (!updates.length) return { error: 'Nada para atualizar.' };

  // Mover o lançamento para outro serviço: a receita pertence ao serviço de origem,
  // não ao lançamento. Se é justo esta linha que carrega o valor e sobram outras no
  // endereço antigo, o valor passa para elas antes da mudança.
  if (params.addr !== undefined && params.valorCobrado === undefined) {
    const idx = await drywallIndicePorEndereco(sh);
    const origem = [...idx.values()].find(s => s.rows.some(r => r.rowNum === rowNum));
    if (origem && G.normStr(origem.addr) !== G.normStr(String(params.addr).trim())) {
      const saindo = origem.rows.find(r => r.rowNum === rowNum);
      const restantes = origem.rows.filter(r => r.rowNum !== rowNum);
      if (saindo && saindo.valor !== '' && restantes.length) {
        await drywallFixarReceita(sh, restantes, saindo.valor);
      }
      updates.push({ key: 'Valor Cobrado ($)', val: '' });
    }
  }

  await G.updateRowCells(sh.title, rowNum, sh.headers, updates);
  return { ok: true };
}

// Edita o serviço inteiro: cliente e endereço valem para todas as linhas do
// endereço; a receita é gravada numa linha só.
async function updateDrywallServico(params) {
  const sh = await ensureDrywallSheet();
  if (!sh) return { error: 'Aba "Drywall" não encontrada.' };
  const orig = String(params.addrOrig || '').trim();
  if (!orig) return { error: 'Endereço do serviço é obrigatório.' };

  const temValor = params.valorCobrado !== undefined;
  const campos = [];
  if (params.cliente !== undefined) campos.push({ key: 'Cliente', val: String(params.cliente || '').trim() });

  let novoAddr = null;
  if (params.addr !== undefined) {
    novoAddr = String(params.addr).trim();
    if (!novoAddr) return { error: 'Endereço não pode ficar vazio.' };
  }
  if (!campos.length && novoAddr === null && !temValor) return { error: 'Nada para atualizar.' };

  let valor = '';
  if (temValor) {
    const v = String(params.valorCobrado).trim();
    if (v !== '') {
      valor = round2(v);
      if (!(valor > 0)) return { error: 'Valor cobrado inválido — informe um número maior que zero.' };
    }
  }

  const idx = await drywallIndicePorEndereco(sh);
  const alvo = idx.get(G.normStr(orig));
  if (!alvo) return { error: 'Serviço não encontrado para o endereço "' + orig + '".' };

  if (novoAddr !== null) {
    if (G.normStr(novoAddr) !== G.normStr(orig) && idx.has(G.normStr(novoAddr))) {
      return { error: 'Já existe um serviço no endereço "' + novoAddr + '". Renomear juntaria os dois num só.' };
    }
    campos.push({ key: 'Endereço', val: novoAddr });
  }

  if (campos.length) {
    for (const r of alvo.rows) await G.updateRowCells(sh.title, r.rowNum, sh.headers, campos);
  }
  if (temValor) await drywallFixarReceita(sh, alvo.rows, valor);

  return { ok: true, linhas: alvo.rows.length };
}

// Apaga um ou mais serviços inteiros — todas as linhas daqueles endereços.
// Aceita `addr` (um) ou `addrs` (vários, para excluir os serviços de um cliente).
async function deleteDrywallServico(params) {
  const sh = await ensureDrywallSheet();
  if (!sh) return { error: 'Aba "Drywall" não encontrada.' };

  const lista = Array.isArray(params.addrs) ? params.addrs : [params.addr];
  const addrs = lista.map(a => String(a == null ? '' : a).trim()).filter(Boolean);
  if (!addrs.length) return { error: 'Endereço obrigatório.' };

  const idx = await drywallIndicePorEndereco(sh);
  const nums = [];
  for (const a of addrs) {
    const alvo = idx.get(G.normStr(a));
    if (!alvo) return { error: 'Serviço não encontrado para o endereço "' + a + '".' };
    alvo.rows.forEach(r => nums.push(r.rowNum));
  }

  // de baixo para cima: apagar uma linha desloca todas as de baixo. Ordenar o
  // conjunto INTEIRO, não serviço por serviço, senão a 2ª remoção erra a linha.
  const ordem = [...new Set(nums)].sort((a, b) => b - a);
  for (const n of ordem) await G.deleteRow(sh.sheetId, n);
  return { ok: true, apagadas: ordem.length, servicos: addrs.length };
}

// Renomeia o cliente em todas as linhas onde ele aparece — em qualquer mês,
// porque o nome do cliente não pertence a um mês. Exige nome de origem: o grupo
// "(sem cliente)" não é uma identidade e é preenchido serviço a serviço.
async function renameDrywallCliente(params) {
  const sh = await ensureDrywallSheet();
  if (!sh) return { error: 'Aba "Drywall" não encontrada.' };
  const orig = String(params.clienteOrig || '').trim();
  if (!orig) return { error: 'Informe o cliente a renomear.' };
  const novo = String(params.cliente == null ? '' : params.cliente).trim();
  if (!novo) return { error: 'O novo nome do cliente não pode ficar vazio.' };
  if (G.normStr(novo) === G.normStr(orig) && novo === orig) return { error: 'O nome informado é igual ao atual.' };

  const cIdx = sh.headers.indexOf('Cliente');
  if (cIdx < 0) return { error: 'Coluna "Cliente" não encontrada na aba Drywall.' };
  const col = await G.readColumn(sh.title, cIdx);

  let n = 0;
  for (let i = 1; i < col.length; i++) {
    if (G.normStr(col[i]) !== G.normStr(orig)) continue;
    await G.updateRowCells(sh.title, i + 1, sh.headers, [{ key: 'Cliente', val: novo }]);
    n++;
  }
  if (!n) return { error: 'Nenhum lançamento encontrado para o cliente "' + orig + '".' };
  return { ok: true, linhas: n };
}

async function deleteDrywall(params) {
  const sh = await ensureDrywallSheet();
  if (!sh) return { error: 'Aba "Drywall" não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// ── INSURANCE & W9 (compliance de subcontratados) ──────────
const SUBPROF_SHEET = 'Insurance & W9';
const SUBPROF_HEADERS = ['Carimbo de data/hora', 'Owner Name', 'Company Name', 'Company Address', 'Email', 'Phone', 'COI Policy Number', 'Insurance Expiration', 'COI URL', 'EIN', 'W9 URL', 'Alerted30', 'AlertedExpired'];

// localiza (ou cria) a aba "Insurance & W9" — mesmo padrão do saveAjuste
async function ensureSubProfSheet() {
  let { index } = await G.loadSheetIndex();
  let sh = index.find(s => s.title === SUBPROF_SHEET);
  if (!sh) {
    await G.createSheet(SUBPROF_SHEET, SUBPROF_HEADERS);
    ({ index } = await G.loadSheetIndex());
    sh = index.find(s => s.title === SUBPROF_SHEET);
  }
  return sh;
}

// chamado pelo endpoint PÚBLICO (sub-form.js) após validar a chave do link
async function addSubProfile(fields) {
  const sh = await ensureSubProfSheet();
  if (!sh) return { error: 'Could not create the "Insurance & W9" tab.' };
  const row = G.buildRow(sh.headers, [
    { key: 'Carimbo de data/hora', val: G.nowInTz() },
    { key: 'Owner Name', val: fields.ownerName },
    { key: 'Company Name', val: fields.companyName },
    { key: 'Company Address', val: fields.companyAddress },
    { key: 'Email', val: fields.email },
    { key: 'Phone', val: fields.phone, forceText: true },
    { key: 'COI Policy Number', val: fields.coiPolicyNumber, forceText: true },
    { key: 'Insurance Expiration', val: fields.insuranceExpiration, forceText: true },
    { key: 'COI URL', val: fields.coiUrl },
    { key: 'EIN', val: fields.ein, forceText: true },
    { key: 'W9 URL', val: fields.w9Url },
  ]);
  await G.appendRow(sh.title, row);
  return { ok: true };
}

async function updateSubProfile(params) {
  const sh = await ensureSubProfSheet();
  if (!sh) return { error: 'Aba "Insurance & W9" não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };
  const forceText = ['phone', 'coiPolicyNumber', 'insuranceExpiration', 'ein'];
  const map = {
    ownerName: 'Owner Name', companyName: 'Company Name', companyAddress: 'Company Address',
    email: 'Email', phone: 'Phone', coiPolicyNumber: 'COI Policy Number',
    insuranceExpiration: 'Insurance Expiration', ein: 'EIN',
  };
  const updates = [];
  Object.entries(map).forEach(([pk, hdr]) => {
    if (params[pk] !== undefined) updates.push({ key: hdr, val: String(params[pk] || '').trim(), forceText: forceText.includes(pk) });
  });
  // vencimento alterado → rearma os alertas do cron
  if (params.insuranceExpiration !== undefined) {
    updates.push({ key: 'Alerted30', val: '' }, { key: 'AlertedExpired', val: '' });
  }
  if (!updates.length) return { error: 'Nada para atualizar.' };
  await G.updateRowCells(sh.title, rowNum, sh.headers, updates);
  return { ok: true };
}

async function deleteSubProfile(params) {
  const sh = await ensureSubProfSheet();
  if (!sh) return { error: 'Aba "Insurance & W9" não encontrada.' };
  const rowNum = parseInt(params.rowNum);
  if (!rowNum || rowNum < 2) return { error: 'Linha inválida.' };
  await G.deleteRow(sh.sheetId, rowNum);
  return { ok: true };
}

// URL do formulário público — sempre aponta para o domínio de produção
function subFormUrl(origin) {
  const { subFormKey } = require('./_subform');
  const prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = prodHost ? ('https://' + prodHost) : String(origin || '').replace(/\/+$/, '');
  if (!base) return null;
  return base + '/subcontractors?key=' + encodeURIComponent(subFormKey());
}

async function getSubFormLink(params) {
  const url = subFormUrl(params.origin);
  if (!url) return { error: 'URL do site indisponível.' };
  return { ok: true, url };
}

// convite (em inglês) para o subcontratado enviar COI + W-9 pelo link seguro
async function sendSubInvite(params) {
  const email = String(params.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'E-mail inválido.' };
  const formUrl = subFormUrl(params.origin);
  if (!formUrl) return { error: 'URL do site indisponível.' };
  const eu = String(formUrl).replace(/&/g, '&amp;');
  const html = `
<div style="font-family:Arial,sans-serif;max-width:560px;color:#1a2b3c;line-height:1.55">
  <p>Hello,</p>
  <p>To keep you active as a subcontractor with <strong>NJR Bathrooms</strong>, we need a current
  Certificate of Insurance (Workers' Compensation) and a completed, signed IRS Form W-9 on file.</p>
  <p>Please use this secure link to submit everything — it takes about 5 minutes and no account is needed:</p>
  <p style="margin:18px 0">
    <a href="${eu}" style="background:#e8820c;color:#0d2137;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700">Submit your Insurance &amp; W-9</a>
  </p>
  <p style="font-size:13px;color:#6b7c90">Or copy this link into your browser:<br><a href="${eu}">${eu}</a></p>
  <p>Have ready:</p>
  <ul>
    <li>Your company legal name and address</li>
    <li>Business email and phone</li>
    <li>COI policy number and expiration date, with a PDF or photo of the certificate</li>
    <li>Your EIN and a completed, signed Form W-9 (PDF or photo)</li>
  </ul>
  <p>When your insurance renews, please use the same link to submit the updated certificate.</p>
  <p>Thank you,<br><strong>Nilmar Rebellatto</strong> — NJR Bathrooms</p>
</div>`;
  await G.sendEmail(email, 'Action Required — Insurance & W-9 on File with NJR Bathrooms', html, true);
  return { ok: true, to: email };
}

// ── INVOICE (consulta) — envia por e-mail a Nilmar Rebellatto ──
async function emailInvoice(params) {
  const to = process.env.INVOICE_EMAIL || 'tenilmar@icloud.com';
  const subject = (params.subject || 'Invoice para consulta — NJR Bathrooms').toString().slice(0, 200);
  const html = params.html || '';
  if (!html) return { error: 'Invoice vazio.' };
  await G.sendEmail(to, subject, html, true);
  return { ok: true, to };
}

module.exports = {
  addObra, closeObra, updateObra, completarObra, saveAjuste, emailReport, emailInvoice,
  addDescontoProgramado, updateDescontoProgramado, deleteDescontoProgramado, marcarParcelaDesconto,
  addMaterial, updateMaterial, deleteMaterial,
  SERVEXTRA_SHEET, SERVEXTRA_HEADERS, addServicoExtra, updateServicoExtra, deleteServicoExtra,
  addSubcontrato, updateSubcontrato, deleteSubcontrato,
  addCliente, addLabor, updateLabor, deleteLabor,
  saveFuncionario, deleteFuncionario,
  addRateChange, deleteRateChange,
  addDrywall, updateDrywall, deleteDrywall, updateDrywallServico, deleteDrywallServico, renameDrywallCliente,
  SUBPROF_SHEET, ensureSubProfSheet, addSubProfile, updateSubProfile, deleteSubProfile,
  getSubFormLink, sendSubInvite,
};
