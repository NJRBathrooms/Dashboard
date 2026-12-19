// Entrada de inquilino (POP-ALU-03) — ações do servidor (api/_entradas.js) contra o
// Google simulado (scripts/_mock-google.js). Dados FICTÍCIOS: scripts/ é servido pelo site.
//
// O que mais importa:
//   - a pasta do inquilino NUNCA é aberta por link (tem documento pessoal);
//   - corrigir e gerar de novo troca só o que mudou, guarda a versão antiga em
//     "_Versões anteriores" e pede assinatura de novo do que já estava assinado;
//   - a entrada só vai para a casa (aba Casas) com os passos de antes feitos, no dia;
//   - o inquilino anterior vai para o histórico.
//
// Rodar: node scripts/test-entradas-api.js
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const MG = require('./_mock-google').instalar({ hoje: '2026-12-19 10:00:00' });
const R = require(path.join(ROOT, 'api', '_rentals.js'));
const pushes = [];
const pp = path.join(ROOT, 'api', '_push.js');
require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { notificar: async (a, m) => { pushes.push({ a, m }); return {}; } } };
const E = require(path.join(ROOT, 'api', '_entradas.js'));
const KE = require(path.join(ROOT, 'assets', 'kit-entrada.js'));
const PDFLib = require(path.join(ROOT, 'assets', 'pdf-lib.min.js'));

let fails = 0;
const ok = (nome, cond, info) => { if (cond) console.log('  ok  ' + nome); else { fails++; console.log('  FALHOU  ' + nome + (info ? '\n          ' + String(info).slice(0, 400) : '')); } };
async function teste(nome, fn) { try { await fn(); } catch (e) { fails++; console.log('  FALHOU  ' + nome + ' lançou: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')); } }

const CASA_NOVA = '12 Exemplo Rd, Fitchburg MA';
const CASA_OCUPADA = '30 Modelo St, Leominster MA';
MG.abrirPlanilha(R.TABS, [
  { 'Endereço': CASA_OCUPADA, 'Inquilino': 'Inquilino Antigo', 'Contato do Inquilino': '555-0100', 'Status': 'Ocupada', 'Aluguel Mensal': 1900, 'Security Deposit': 1900, 'Início do Contrato': '2026-02-01', 'Fim do Contrato': '2027-01-31', 'Ordem': 1 },
]);

const DADOS = {
  casa: CASA_NOVA,
  imovel: { rua: '12 Exemplo Rd.', cidade: 'Fitchburg', estado: 'MA', zip: '01420' },
  comodos: '3 Bedrooms and 1 Bathroom', anoConstrucao: '',
  inquilino: 'Maria Exemplo da Silva', telefone: '+1 (555) 010-2030', email: 'maria@exemplo.com',
  enderecoAtual: { rua: '1 Main St.', cidade: 'Lowell MA 01852' },
  documentoComFoto: true, dataDocumento: '2026-12-19', inicio: '2027-02-01',
  aluguel: 2200, deposito: 1500, ultimoAluguel: 0,
  welcome: { agua: 'Paid by the Lessor (included in the rent)' },
  obs: ['Falta o comprovante de renda.'],
};
const campos = JSON.parse(fs.readFileSync(path.join(ROOT, 'api', '_modelos', 'campos.json'), 'utf8'));
const modelo = async (id) => fs.readFileSync(path.join(ROOT, 'api', '_modelos', id + '.pdf'));

// sobe um arquivo pelas ações, em partes de 400 KB (testa a emenda das partes)
async function subir(id, nome, bytes, destino) {
  const ini = await E.entradaUploadInicio({ id, nome, mime: 'application/pdf', tamanho: bytes.length, destino });
  if (!ini.ok) throw new Error(JSON.stringify(ini));
  let pos = 0, r;
  do {
    const parte = Buffer.from(bytes).subarray(pos, pos + 400 * 1024);
    r = await E.entradaUploadParte({ sessao: ini.sessao, inicio: pos, total: bytes.length, base64: parte.toString('base64') });
    if (!r.ok) throw new Error(JSON.stringify(r));
    pos = r.feito ? bytes.length : r.proximo;
  } while (!r.feito);
  return r.fileId;
}
// faz o que o navegador faz: planeja, gera só o que mudou, sobe e registra
async function gerarKit(reg) {
  const feito = KE.feitoTexto(reg.checklist);
  const plano = KE.planejar(reg.dados, feito);
  const cmp = KE.comparar(plano, (reg.arquivos || {}).docs, reg.checklist);
  const so = cmp.novos.concat(cmp.alterados);
  const docs = await KE.gerar(reg.dados, { PDFLib, modelo, campos, feito, so });
  const enviados = [];
  for (const d of docs) enviados.push({ k: d.k, fileId: await subir(reg.id, d.nome, d.bytes) });
  const r = await E.entradaRegistrarKit({ id: reg.id, versaoBase: reg.versao, docs: enviados });
  return { r, cmp, docs };
}
const linhaEntrada = (id) => MG.linhas('Entradas').find((x) => x['ID'] === id);
const casa = (addr) => MG.linhas('Casas').find((x) => x['Endereço'] === addr);

(async () => {
  let reg;

  await teste('modelos: só os da lista, e só pela ação', async () => {
    const c = await E.entradaModelo({ nome: 'campos' });
    ok('campos.json com os três formulários da NJR', c.ok && c.campos.ficha && c.campos.application && c.campos.welcome);
    const l = await E.entradaModelo({ nome: 'rh201' });
    ok('contrato RH201 em base64', l.ok && Buffer.from(l.base64, 'base64').subarray(0, 5).toString() === '%PDF-');
    const x = await E.entradaModelo({ nome: '../_google' });
    ok('nome fora da lista é recusado', !!x.error);
  });

  // assets/ é público no site: endereço e telefone do proprietário só saem do servidor,
  // depois do login. Compara com o que o servidor entrega (sem escrever os dados aqui).
  await teste('dados do proprietário só pelo servidor, nunca no arquivo público', async () => {
    const c = await E.entradaModelo({ nome: 'campos' });
    const L = c.lessor || {};
    ok('o servidor entrega o proprietário junto com os campos', !!(L.name && L.street && L.phone));
    const pub = fs.readFileSync(path.join(ROOT, 'assets', 'kit-entrada.js'), 'utf8');
    const vazou = ['street', 'phone', 'name'].filter((k) => L[k] && pub.includes(L[k]));
    ok('assets/kit-entrada.js não traz endereço, telefone nem nome do proprietário', vazou.length === 0, vazou.join(', '));
    const sb = {}; require('vm').runInNewContext(pub, { self: sb });
    const limpo = sb.KitEntrada;
    let msg = '';
    try { limpo.especificar(KE.normalizar(DADOS), {}); } catch (e) { msg = e.message; }
    ok('sem os dados do proprietário o kit não é gerado (contrato sairia sem LESSOR)', /proprietário/.test(msg), msg);
  });

  await teste('validação: lei de MA e campos obrigatórios', async () => {
    let r = await E.entradaSalvar({ dados: { ...DADOS, deposito: 2500 } });
    ok('depósito maior que um aluguel é recusado', /não pode passar de um aluguel/.test(r.error || ''), JSON.stringify(r));
    r = await E.entradaSalvar({ dados: { ...DADOS, inquilino: '' } });
    ok('sem nome do inquilino é recusado', /nome do inquilino/.test(r.error || ''));
    ok('nada gravado', MG.linhas('Entradas').length === 0);
  });

  await teste('nova entrada numa casa nova: casa, ficha e pastas', async () => {
    const r = await E.entradaSalvar({ dados: DADOS });
    ok('ok', r.ok, JSON.stringify(r));
    reg = r.registro;
    ok('status Rascunho, versão 0', reg.status === 'Rascunho' && reg.versao === 0);
    const c = casa(CASA_NOVA);
    ok('casa nova entrou como Vacância', c && c['Status'] === 'Vacância' && !c['Inquilino']);
    const ficha = JSON.parse(c['Ficha da Casa'] || '{}');
    ok('ficha da casa guardada (rua, ZIP, cômodos)', ficha.imovel && ficha.imovel.zip === '01420' && ficha.comodos === '3 Bedrooms and 1 Bathroom');
    ok('pasta do inquilino no lugar do POP', MG.caminho(reg.pasta.entrada) === 'NJR Casas de Aluguel - Documentos / 12 Exemplo Rd, Fitchburg MA / Inquilinos / 2027-02 Maria Exemplo da Silva / 1 - Entrada', MG.caminho(reg.pasta.entrada));
    const irmas = MG.filhos(reg.pasta.inquilino).map((f) => f.name).sort();
    ok('2 - Durante e 3 - Saída criadas', JSON.stringify(irmas) === JSON.stringify(['1 - Entrada', '2 - Durante', '3 - Saída']), irmas);
    ok('nota do documento com foto', /Doc\. com foto/.test((reg.checklist.application || {}).nota || ''));
    ok('NENHUMA permissão de link criada', MG.st.permissoes.length === 0, JSON.stringify(MG.st.permissoes));
  });

  let kit1;
  await teste('gerar o kit: 9 documentos, versão 1, passos automáticos', async () => {
    kit1 = await gerarKit(reg);
    ok('ok', kit1.r.ok, JSON.stringify(kit1.r));
    reg = kit1.r.registro;
    ok('9 documentos (casa sem ano = com formulário de chumbo)', Object.keys(reg.arquivos.docs).length === 9, Object.keys(reg.arquivos.docs));
    ok('versão 1', reg.versao === 1);
    ok('contrato e adendos marcados sozinhos', reg.checklist.contrato.feito && reg.checklist.adendos.feito);
    ok('aguardando documentos', reg.status === 'Aguardando documentos');
    const nomes = MG.filhos(reg.pasta.entrada).map((f) => f.name).sort();
    ok('arquivos com os nomes do POP', nomes[2] === '02 - Lease RH201 - para assinar.pdf' && nomes.length === 9, nomes.join(' | '));
    ok('ainda sem permissão de link', MG.st.permissoes.length === 0);
  });

  await teste('baixar pelo app em partes devolve o mesmo PDF', async () => {
    const d = kit1.docs.find((x) => x.k === '02');
    const fid = reg.arquivos.docs['02'].fileId;
    let pos = 0, total = 1, partes = [];
    while (pos < total) {
      const r = await E.entradaArquivo({ id: reg.id, fileId: fid, inicio: pos });
      if (!r.ok) throw new Error(JSON.stringify(r));
      partes.push(Buffer.from(r.base64, 'base64')); total = r.total; pos = r.fim + 1;
    }
    ok('bytes iguais', Buffer.concat(partes).equals(Buffer.from(d.bytes)));
    const x = await E.entradaArquivo({ id: reg.id, fileId: 'SS' });
    ok('arquivo de fora da entrada é recusado', !!x.error);
  });

  await teste('correção: aluguel e ano da casa mudam; só o que mudou é trocado', async () => {
    let r = await E.entradaChecklist({ id: reg.id, item: 'assinados', feito: true, data: '2026-12-20' });
    r = await E.entradaChecklist({ id: reg.id, item: 'pagamentos', feito: true });
    ok('passos marcados', r.ok && r.registro.checklist.assinados.feito && r.registro.checklist.pagamentos.feito);
    r = await E.entradaSalvar({ id: reg.id, dados: { ...reg.dados, aluguel: 2300, anoConstrucao: '1990' } });
    ok('dados salvos', r.ok, JSON.stringify(r));
    const k2 = await gerarKit(r.registro);
    const cmp = k2.cmp;
    ok('mudaram 00, 01, 02, 08', JSON.stringify(cmp.alterados) === JSON.stringify(['00', '01', '02', '08']), JSON.stringify(cmp));
    ok('06 (recibo do depósito) igual', cmp.iguais.includes('06'));
    ok('05 (chumbo) saiu: casa de 1990', JSON.stringify(cmp.retirados) === JSON.stringify(['05']));
    ok('contrato assinado → assinar de novo', JSON.stringify(cmp.reassinar) === JSON.stringify(['assinados']), JSON.stringify(cmp.reassinar));
    reg = k2.r.registro;
    ok('versão 2', reg.versao === 2);
    ok('passo "assinados" voltou a pendente com aviso', !reg.checklist.assinados.feito && /assinar de novo/.test(reg.checklist.assinados.nota));
    ok('pagamentos continua feito (recibo não mudou)', reg.checklist.pagamentos.feito);
    const vers = MG.filhos(reg.pasta.versoes).map((f) => f.name).sort();
    ok('versões antigas guardadas com (v1)', vers.includes('02 - Lease RH201 - para assinar (v1).pdf') && vers.includes('05 - Tenant Lead Law Notification - para assinar (v1, retirado).pdf'), vers.join(' | '));
    const atuais = MG.filhos(reg.pasta.entrada).filter((f) => f.mimeType !== 'application/vnd.google-apps.folder').map((f) => f.name);
    ok('8 documentos na pasta do kit', atuais.length === 8, atuais.join(' | '));
    ok('recibo do depósito continua o mesmo arquivo', reg.arquivos.docs['06'].fileId === kit1.r.registro.arquivos.docs['06'].fileId);
    r = await E.entradaRegistrarKit({ id: reg.id, versaoBase: 1, docs: [] });
    ok('versão desatualizada é recusada', /mudou enquanto/.test(r.error || ''));
  });

  await teste('checklist: anexos, passo automático e agendamento', async () => {
    const fid = await subir(reg.id, '02 - Lease RH201 - ASSINADO (20-12-2026).pdf', Buffer.from('%PDF-1.4 assinado'));
    let r = await E.entradaChecklist({ id: reg.id, item: 'assinados', feito: true, anexos: [{ fileId: fid, nome: '02 - Lease RH201 - ASSINADO (20-12-2026).pdf' }] });
    ok('anexo guardado no passo', r.ok && r.registro.checklist.assinados.anexos.length === 1);
    const a = await E.entradaArquivo({ id: reg.id, fileId: fid });
    ok('anexo abre pelo app', a.ok && Buffer.from(a.base64, 'base64').toString().startsWith('%PDF'));
    r = await E.entradaChecklist({ id: reg.id, item: 'app', feito: true });
    ok('passo "app" não se marca à mão', /Confirmar entrada/.test(r.error || ''));
    for (const k of ['application', 'aprovado', 'luz']) r = await E.entradaChecklist({ id: reg.id, item: k, feito: true });
    ok('passos de antes feitos → Entrada agendada', r.registro.status === 'Entrada agendada', r.registro.status);
    r = await E.entradaChecklist({ id: reg.id, item: 'luz', feito: false });
    ok('desmarcar volta a Aguardando', r.registro.status === 'Aguardando documentos');
    r = await E.entradaChecklist({ id: reg.id, item: 'luz', feito: true });
    reg = r.registro;
    r = await E.entradaChecklist({ id: reg.id, item: 'assinados', remover: fid });
    ok('remover anexo manda o arquivo para a lixeira', r.registro.checklist.assinados.anexos.length === 0 && MG.st.arquivos[fid].trashed);
    reg = r.registro;
  });

  await teste('e-mail ao inquilino com os PDFs em anexo', async () => {
    let r = await E.entradaEmail({ id: reg.id, para: 'nao-e-email', docs: ['02'] });
    ok('e-mail inválido é recusado', !!r.error);
    const pad = KE.emailPadrao(reg.dados);
    r = await E.entradaEmail({ id: reg.id, para: 'maria@exemplo.com', cc: 'copia@exemplo.com', assunto: pad.assunto, mensagem: pad.mensagem, docs: ['01', '02', '03', '04', '06', '08'] });
    ok('enviado', r.ok, JSON.stringify(r));
    const msg = MG.emails[MG.emails.length - 1];
    ok('para e cópia', /^To: maria@exemplo\.com/m.test(msg) && /^Cc: copia@exemplo\.com/m.test(msg));
    const anexos = msg.match(/Content-Disposition: attachment/g) || [];
    ok('6 anexos', anexos.length === 6, anexos.length);
    ok('nome com acento no anexo (RFC 2231)', /filename\*=UTF-8''06%20-%20Recibo%20do%20dep%C3%B3sito/.test(msg));
    const b64 = msg.split('Content-Disposition: attachment; filename="02 - Lease RH201 - para assinar.pdf"')[1].split('\r\n\r\n')[1].split('\r\n--')[0];
    ok('anexo é o PDF do Drive', Buffer.from(b64.replace(/\r\n/g, ''), 'base64').equals(MG.st.arquivos[r.registro.arquivos.docs['02'].fileId].data));
    ok('envio registrado', r.registro.envios.length === 1 && r.registro.envios[0].versao === 2);
  });

  await teste('cron: lembretes antes da entrada', async () => {
    const avisos = [];
    const jaFoi = new Set();
    const cron = () => E.rodarCron({ jaAvisado: (g, m) => jaFoi.has(g.id + m), avisar: async (m, g, t) => { avisos.push(m); jaFoi.add(g.id + m); } });
    // outra entrada, sem documentos, na casa ocupada
    const r = await E.entradaSalvar({ dados: { ...DADOS, casa: CASA_OCUPADA, imovel: { rua: '30 Modelo St.', cidade: 'Leominster', estado: 'MA', zip: '01453' }, inquilino: 'Joao Exemplo', inicio: '2027-02-01' } });
    const k = await gerarKit(r.registro);
    ok('segunda entrada aguardando', k.r.registro.status === 'Aguardando documentos');
    MG.st.hoje = '2027-01-28 08:00:00'; await cron();
    ok('faltando 4 dias: ainda nada', !avisos.includes('faltam3'), avisos);
    MG.st.hoje = '2027-01-29 08:00:00'; await cron();
    ok('faltando 3 dias: lembrete', avisos.includes('faltam3'), avisos);
    MG.st.hoje = '2027-01-30 08:00:00'; await cron();
    ok('não repete', avisos.filter((x) => x === 'faltam3').length === 1);
    MG.st.hoje = '2027-02-01 08:00:00'; const out = await cron();
    ok('no dia: a primeira entra (agendada)', out.some((x) => x.id === reg.id && x.entrou), JSON.stringify(out));
    ok('no dia: a segunda avisa que parou', avisos.includes('atrasada'));
    const c = casa(CASA_NOVA);
    ok('casa nova agora ocupada pelo inquilino certo', c['Inquilino'] === 'Maria Exemplo da Silva' && c['Status'] === 'Ocupada' && Number(c['Aluguel Mensal']) === 2300 && Number(c['Security Deposit']) === 1500, JSON.stringify(c));
    const ocupada = casa(CASA_OCUPADA);
    ok('casa ocupada continua com o antigo (entrada sem documentos não entra)', ocupada['Inquilino'] === 'Inquilino Antigo');
    const e1 = linhaEntrada(reg.id);
    ok('entrada concluída, passo "app" marcado', e1['Status'] === 'Concluída' && JSON.parse(e1['Checklist']).app.feito && e1['Entrou em'] === '2027-02-01');
    // a segunda: completa e confirma à mão → o antigo vai para o histórico
    for (const it of ['application', 'aprovado', 'assinados', 'pagamentos', 'luz']) await E.entradaChecklist({ id: k.r.registro.id, item: it, feito: true });
    const cf = await E.entradaConfirmar({ id: k.r.registro.id });
    ok('confirmar entrada à mão', cf.ok && cf.registro.status === 'Concluída');
    ok('casa ocupada agora com o novo', casa(CASA_OCUPADA)['Inquilino'] === 'Joao Exemplo');
    const hist = MG.linhas('Histórico de Inquilinos');
    ok('antigo arquivado no histórico', hist.some((h) => h['Inquilino'] === 'Inquilino Antigo' && h['Endereço'] === CASA_OCUPADA), JSON.stringify(hist));
    const de2 = await E.entradaConfirmar({ id: k.r.registro.id });
    ok('confirmar de novo é recusado', !!de2.error);
    // depois da entrada: RH161 (E+10) e banco (E+30)
    MG.st.hoje = '2027-02-08 08:00:00'; await cron();
    ok('E+7: lembrete do RH161', avisos.includes('rh161'));
    ok('E+7: banco ainda não', !avisos.includes('banco'));
    MG.st.hoje = '2027-02-26 08:00:00'; await cron();
    ok('E+25: lembrete do banco', avisos.includes('banco'));
  });

  await teste('cancelar', async () => {
    const r = await E.entradaSalvar({ dados: { ...DADOS, inquilino: 'Pessoa Desistente', inicio: '2027-03-01' } });
    const c = await E.entradaCancelar({ id: r.registro.id, motivo: 'desistiu' });
    ok('cancelada', c.ok && c.registro.status === 'Cancelada' && /desistiu/.test(c.registro.obs));
    const s = await E.entradaSalvar({ id: r.registro.id, dados: r.registro.dados });
    ok('não edita cancelada', !!s.error);
    const concl = await E.entradaCancelar({ id: reg.id });
    ok('não cancela quem já entrou', !!concl.error);
  });

  ok('nenhuma pasta aberta por link no fim de tudo', MG.st.permissoes.length === 0);
  MG.restaurarFetch();
  console.log(fails ? '\n' + fails + ' falha(s).' : '\nentrada de inquilino (servidor) ok.');
  process.exit(fails ? 1 : 0);
})();
