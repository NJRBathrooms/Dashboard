const { verifyToken, getCookieValue, readBody } = require('./_auth');
const A = require('./_rentals-actions');
const E = require('./_entradas');

const HANDLERS = {
  saveCasa: A.saveCasa,
  deleteCasa: A.deleteCasa,
  reorderCasas: A.reorderCasas,
  removerInquilino: A.removerInquilino,
  markRecebido: A.markRecebido,
  deleteRecebimento: A.deleteRecebimento,
  saveCusto: A.saveCusto,
  lancarCusto: A.lancarCusto,
  lancarAgua: A.lancarAgua,
  marcarRepasseAgua: A.marcarRepasseAgua,
  deleteCusto: A.deleteCusto,
  saveManutencao: A.saveManutencao,
  deleteManutencao: A.deleteManutencao,
  getDocsFolder: A.getDocsFolder,
  uploadFile: A.uploadFile,
  // entrada de inquilino (POP-ALU-03) — api/_entradas.js
  entradaModelo: E.entradaModelo,
  entradaSalvar: E.entradaSalvar,
  entradaUploadInicio: E.entradaUploadInicio,
  entradaUploadParte: E.entradaUploadParte,
  entradaRegistrarKit: E.entradaRegistrarKit,
  entradaChecklist: E.entradaChecklist,
  entradaArquivo: E.entradaArquivo,
  entradaEmail: E.entradaEmail,
  entradaConfirmar: E.entradaConfirmar,
  entradaCancelar: E.entradaCancelar,
};

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const token = getCookieValue(req.headers.cookie, 'njr_token');
  if (!verifyToken(token, process.env.JWT_SECRET)) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }
  const body = await readBody(req);
  const { action, ...params } = body;
  const fn = HANDLERS[action];
  if (!fn) return res.status(400).json({ error: 'Ação desconhecida: ' + action });
  try {
    return res.status(200).json(await fn(params));
  } catch (err) {
    return res.status(500).json({ error: 'Erro: ' + err.message });
  }
};
