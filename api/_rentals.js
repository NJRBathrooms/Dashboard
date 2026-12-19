// ============================================================
// NJR Casas de Aluguel — base de dados própria (planilha + pasta no Drive)
// Criada automaticamente na conta admnjrbathrooms via API. Reutiliza a
// autenticação/os helpers do _google.js. Isolada do NJR Bathrooms.
// ============================================================

const { sheetsApi, driveApi, rowsToObjects, buildRow, colLetter, nowInTz, q } = require('./_google');

const SS_NAME = 'NJR Casas de Aluguel - Base de Dados';
const DOCS_FOLDER = 'NJR Casas de Aluguel - Documentos';

// Esquema das abas (título → cabeçalhos)
const TABS = {
  Casas: ['Carimbo de data/hora','Endereço','Inquilino','Contato do Inquilino','Status','Aluguel Mensal','Security Deposit','Início do Contrato','Fim do Contrato','Seguradora','Vigência do Seguro','Valor do Seguro','Periodicidade do Seguro','Mortgage Mensal','Valor da Água','Periodicidade da Água','Observações','Ordem','Ficha da Casa'],
  Recebimentos: ['Carimbo de data/hora','Endereço','Competência','Valor do Aluguel','Data do Pagamento','Multa','Total Recebido','Status','Observações'],
  // "Data do Pagamento" = quando a NJR pagou a concessionária.
  // "Status Repasse"/"Data do Repasse" = quando o inquilino reembolsou a NJR
  // (só fazem sentido em Água com Pagador = Inquilino). São dois eventos distintos.
  Custos: ['Carimbo de data/hora','Endereço','Competência','Tipo','Descrição','Valor','Data do Pagamento','Pagador','Status Repasse','Data do Repasse','Observações'],
  Manutenção: ['Carimbo de data/hora','Endereço','Data de Conclusão','Competência','Tipo de Serviço','Descrição do Serviço','Empresa Subcontratada','Contato do Subcontratado','Valor do Serviço','Status Pagamento','Anexar Invoice'],
  'Histórico de Inquilinos': ['Carimbo de data/hora','Endereço','Inquilino','Contato do Inquilino','Início do Contrato','Fim do Contrato','Encerrado em','Motivo','Observações'],
  Alertas: ['Tipo','Endereço','Marco','Enviado em'],
  // Processo de entrada de inquilino (POP-ALU-03) — api/_entradas.js. Dados, Arquivos,
  // Checklist, Envios e Pasta guardam JSON; datas vão como texto AAAA-MM-DD.
  Entradas: ['Carimbo de data/hora','ID','Endereço','Inquilino','Status','Início','Versão do Kit','Dados','Arquivos','Checklist','Envios','Pasta','Entrou em','Observações'],
};

// Casas iniciais pré-cadastradas (o usuário edita/completa e pode incluir novas)
const SEED_CASAS = [
  '24 Whitman St, Leominster MA',
  '26 Whitman St, Leominster MA',
  '15 Foch Ave, Fitchburg MA (downstairs)',
  '15 Foch Ave, Fitchburg MA (upstairs)',
  '79 Appleton Cir, Fitchburg MA',
  '85 Edward St, Fitchburg MA',
];

let _ssId = null;

// ── Localiza ou cria a planilha da base de dados ──────────────
async function getRentalsSS() {
  if (_ssId) return _ssId;
  const drive = driveApi();
  const res = await drive.files.list({
    q: `name='${SS_NAME.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
    fields: 'files(id)', spaces: 'drive', pageSize: 1,
  });
  if (res.data.files && res.data.files.length) {
    _ssId = res.data.files[0].id;
    await ensureTabs(_ssId);
    return _ssId;
  }
  // criar planilha com todas as abas
  const created = await sheetsApi().spreadsheets.create({
    requestBody: {
      properties: { title: SS_NAME },
      sheets: Object.keys(TABS).map(title => ({ properties: { title } })),
    },
    fields: 'spreadsheetId',
  });
  _ssId = created.data.spreadsheetId;
  // escrever cabeçalhos
  const data = Object.entries(TABS).map(([title, headers]) => ({ range: `${q(title)}!A1`, values: [headers] }));
  await sheetsApi().spreadsheets.values.batchUpdate({
    spreadsheetId: _ssId, requestBody: { valueInputOption: 'RAW', data },
  });
  // pré-cadastrar as casas iniciais (só endereço + status Vacância)
  const casaHeaders = TABS.Casas;
  const seedRows = SEED_CASAS.map(addr => {
    const row = new Array(casaHeaders.length).fill('');
    row[casaHeaders.indexOf('Endereço')] = addr;
    row[casaHeaders.indexOf('Status')] = 'Vacância';
    return row;
  });
  await sheetsApi().spreadsheets.values.append({
    spreadsheetId: _ssId, range: q('Casas'), valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS', requestBody: { values: seedRows },
  });
  return _ssId;
}

// Garante que todas as abas do esquema existem (com cabeçalho). Evolução de schema segura.
async function ensureTabs(ssId) {
  const meta = await sheetsApi().spreadsheets.get({ spreadsheetId: ssId, fields: 'sheets.properties.title' });
  const existing = new Set(meta.data.sheets.map(s => s.properties.title));
  const missing = Object.keys(TABS).filter(t => !existing.has(t));
  if (missing.length) {
    await sheetsApi().spreadsheets.batchUpdate({
      spreadsheetId: ssId,
      requestBody: { requests: missing.map(title => ({ addSheet: { properties: { title } } })) },
    });
    const data = missing.map(title => ({ range: `${q(title)}!A1`, values: [TABS[title]] }));
    await sheetsApi().spreadsheets.values.batchUpdate({
      spreadsheetId: ssId, requestBody: { valueInputOption: 'RAW', data },
    });
  }
  // evolução de colunas: garante que cada aba existente tenha todos os cabeçalhos do schema
  const present = Object.keys(TABS).filter(t => existing.has(t));
  if (present.length) {
    const ranges = present.map(t => `${q(t)}!1:1`);
    const hr = await sheetsApi().spreadsheets.values.batchGet({ spreadsheetId: ssId, ranges, valueRenderOption: 'UNFORMATTED_VALUE' });
    const addData = [];
    present.forEach((t, i) => {
      const cur = (((hr.data.valueRanges[i] || {}).values || [[]])[0] || []).map(h => String(h).trim());
      let next = cur.length;
      TABS[t].forEach(h => { if (!cur.includes(h)) { addData.push({ range: `${q(t)}!${colLetter(next)}1`, values: [[h]] }); next++; } });
    });
    if (addData.length) {
      await sheetsApi().spreadsheets.values.batchUpdate({ spreadsheetId: ssId, requestBody: { valueInputOption: 'RAW', data: addData } });
    }
  }
}

// escreve valores numa coluna (por cabeçalho) em várias linhas de uma vez
async function batchSetColumn(ssId, title, headers, colName, pairs) {
  const idx = headers.indexOf(colName);
  if (idx < 0 || !pairs.length) return;
  const data = pairs.map(p => ({ range: `${q(title)}!${colLetter(idx)}${p.rowNum}`, values: [[p.val]] }));
  await sheetsApi().spreadsheets.values.batchUpdate({ spreadsheetId: ssId, requestBody: { valueInputOption: 'RAW', data } });
}

// ── Leitura ───────────────────────────────────────────────
async function readAllRentals() {
  const ssId = await getRentalsSS();
  const titles = Object.keys(TABS);
  const resp = await sheetsApi().spreadsheets.values.batchGet({
    spreadsheetId: ssId,
    ranges: titles.map(q),
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'SERIAL_NUMBER',
  });
  const out = {};
  titles.forEach((t, i) => {
    const vals = (resp.data.valueRanges[i] && resp.data.valueRanges[i].values) || [];
    out[t] = rowsToObjects(vals);
  });
  return {
    casas: out.Casas || [],
    recebimentos: out.Recebimentos || [],
    custos: out.Custos || [],
    manutencao: out['Manutenção'] || [],
    historico: out['Histórico de Inquilinos'] || [],
    alertas: out.Alertas || [],
    entradas: out.Entradas || [],
    lastUpdated: new Date().toISOString(),
  };
}

// ── Escrita (helpers parametrizados pela planilha de aluguel) ──
async function loadRentalIndex(ssId) {
  const meta = await sheetsApi().spreadsheets.get({ spreadsheetId: ssId, fields: 'sheets.properties(title,sheetId)' });
  const props = meta.data.sheets.map(s => s.properties);
  const ranges = props.map(p => `${q(p.title)}!1:1`);
  const hr = await sheetsApi().spreadsheets.values.batchGet({ spreadsheetId: ssId, ranges, valueRenderOption: 'UNFORMATTED_VALUE' });
  return props.map((p, i) => ({
    title: p.title, sheetId: p.sheetId,
    headers: (((hr.data.valueRanges[i] || {}).values || [[]])[0] || []).map(h => String(h).trim()),
  }));
}

async function appendRental(ssId, title, row) {
  await sheetsApi().spreadsheets.values.append({
    spreadsheetId: ssId, range: q(title), valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS', requestBody: { values: [row] },
  });
}

async function appendRows(ssId, title, rows) {
  if (!rows || !rows.length) return;
  await sheetsApi().spreadsheets.values.append({
    spreadsheetId: ssId, range: q(title), valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS', requestBody: { values: rows },
  });
}

async function updateRentalCells(ssId, title, rowNum, headers, updates) {
  const data = [];
  for (const u of updates) {
    let idx = u.fuzzy ? headers.findIndex(h => h.toLowerCase().includes(u.key.toLowerCase())) : headers.indexOf(u.key);
    if (idx < 0) continue;
    let v = u.val;
    if (u.forceText && v !== '' && v != null) v = "'" + String(v);
    data.push({ range: `${q(title)}!${colLetter(idx)}${rowNum}`, values: [[v]] });
  }
  if (!data.length) return;
  await sheetsApi().spreadsheets.values.batchUpdate({
    spreadsheetId: ssId, requestBody: { valueInputOption: 'USER_ENTERED', data },
  });
}

async function deleteRentalRow(ssId, sheetId, rowNum) {
  await sheetsApi().spreadsheets.batchUpdate({
    spreadsheetId: ssId,
    requestBody: { requests: [{ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: rowNum - 1, endIndex: rowNum } } }] },
  });
}

// lê uma linha inteira (nº real) → objeto { header: valor }
async function readRentalRow(ssId, title, rowNum, headers) {
  const resp = await sheetsApi().spreadsheets.values.get({
    spreadsheetId: ssId, range: `${q(title)}!${rowNum}:${rowNum}`, valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const vals = (resp.data.values && resp.data.values[0]) || [];
  const obj = {};
  (headers || []).forEach((h, i) => { obj[h] = vals[i] !== undefined ? vals[i] : ''; });
  return obj;
}

async function readRentalColumn(ssId, title, colIdx0) {
  const col = colLetter(colIdx0);
  const resp = await sheetsApi().spreadsheets.values.get({
    spreadsheetId: ssId, range: `${q(title)}!${col}1:${col}`, valueRenderOption: 'UNFORMATTED_VALUE',
  });
  return (resp.data.values || []).map(r => (r[0] !== undefined ? r[0] : ''));
}

module.exports = {
  TABS, getRentalsSS, ensureTabs, readAllRentals,
  loadRentalIndex, appendRental, appendRows, updateRentalCells, deleteRentalRow, readRentalColumn, readRentalRow, batchSetColumn,
  buildRow, nowInTz, DOCS_FOLDER,
};
