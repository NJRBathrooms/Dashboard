// ============================================================
// Kit de entrada de inquilino (POP-ALU-03) — app NJR Casas de Aluguel.
//
// Monta os 9 documentos do kit a partir dos dados do formulário "Novo inquilino":
//   00 Ficha de Entrada (interna) · 01 Rental Application · 02 Lease RH201 ·
//   03 Mold RH237 · 04 No-Smoking RH250 · 05 Lead Law (casa de antes de 1978) ·
//   06 Recibo RHA151 · 07 Vistoria RH161 (dia E) · 08 Welcome Letter
//
// Os PDFs são gerados NO NAVEGADOR (pdf-lib): a Vercel limita a resposta a 4,5 MB e
// o kit inteiro passa disso. Os modelos vêm da ação "entradaModelo" (api/_modelos).
// O mesmo arquivo roda no Node: o servidor usa a checklist e os prazos, os testes
// geram o kit inteiro. Origem: POPs e PGPs NJR/_fonte/preencher-entrada.mjs (dez/2026).
//
// Posições dos GBREB: as mesmas do contrato de referência de nov/2026 (Helvetica 10,
// azul-escuro). Posições dos formulários da NJR: api/_modelos/campos.json, medidas
// pelo POPs e PGPs NJR/_fonte/modelos-app.mjs.
// ============================================================
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.KitEntrada = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Proprietário (LESSOR): não fica neste arquivo, que é público no site. O servidor
  // guarda os dados (api/_entradas.js) e o navegador os recebe depois do login,
  // junto com as posições dos campos (ação entradaModelo, nome "campos").
  const LESSOR = { name: '', street: '', city: '', state: '', zip: '', phone: '' };
  function definirLessor(o) { Object.keys(LESSOR).forEach((k) => { LESSOR[k] = String((o && o[k]) || '').trim(); }); return LESSOR; }

  // Mudou um modelo ou uma posição? Suba a versão do documento: na próxima correção
  // o app trata o documento como alterado e gera de novo.
  const DOCS = [
    { k: '00', modelo: 'ficha', v: 1, nome: '00 - Ficha de Entrada (NJR).pdf', titulo: 'Ficha de Entrada', interno: true },
    { k: '01', modelo: 'application', v: 1, nome: '01 - Rental Application - para assinar.pdf', titulo: 'Rental Application', assinar: true },
    { k: '02', modelo: 'rh201', v: 1, nome: '02 - Lease RH201 - para assinar.pdf', titulo: 'Contrato (Lease RH201)', assinar: true },
    { k: '03', modelo: 'rh237', v: 1, nome: '03 - Mold Addendum RH237 - para assinar.pdf', titulo: 'Adendo de mofo (RH237)', assinar: true },
    { k: '04', modelo: 'rh250', v: 1, nome: '04 - No-Smoking Addendum RH250 - para assinar.pdf', titulo: 'Adendo de não fumar (RH250)', assinar: true },
    { k: '05', modelo: 'lead', v: 1, nome: '05 - Tenant Lead Law Notification - para assinar.pdf', titulo: 'Formulário de chumbo (Lead Law)', assinar: true },
    { k: '06', modelo: 'rha151', v: 1, nome: '06 - Recibo do depósito RHA151 - para assinar.pdf', titulo: 'Recibo do depósito (RHA151)', assinar: true },
    { k: '07', modelo: 'rh161', v: 1, nome: '07 - Vistoria de entrada RH161 - para o dia E.pdf', titulo: 'Vistoria de entrada (RH161)', diaE: true },
    { k: '08', modelo: 'welcome', v: 1, nome: '08 - Welcome Letter - para assinar.pdf', titulo: 'Welcome Letter', assinar: true },
  ];
  const docDe = (k) => DOCS.find((x) => x.k === k);

  // Checklist da Ficha de Entrada (mesma ordem e texto do formularios.mjs).
  //   p      = prazo em dias a partir de E (dia da entrada = início do contrato)
  //   antes  = obrigatório para a entrada ficar agendada
  //   docs   = documentos do kit que este passo assina/entrega: corrigir um deles
  //            depois do passo feito pede assinatura de novo
  //   auto   = 'kit' (marca sozinho ao gerar) · 'entrada' (marca sozinho na entrada)
  const CHECK = [
    { k: 'application', t: 'Rental Application + documento com foto + comprovante de renda + referência', quem: 'Paulinha', p: -15, antes: true, docs: ['01'] },
    { k: 'aprovado', t: 'Inquilino aprovado pelo Nilmar', quem: 'Nilmar', p: -15, antes: true },
    { k: 'contrato', t: 'Contrato RH201 gerado (Nilmar = LESSOR) + item 34 com o nível do óleo', quem: 'Paulinha', p: -7, antes: true, auto: 'kit' },
    { k: 'adendos', t: 'Adendos: Mold RH237 · No-Smoking RH250 · Lead Law (casa de antes de 1978)', quem: 'Paulinha', p: -7, antes: true, auto: 'kit' },
    { k: 'assinados', t: 'Contrato e adendos assinados pelos dois lados; cópia entregue', quem: 'Nilmar', p: -7, antes: true, docs: ['02', '03', '04', '05'] },
    { k: 'pagamentos', t: '1º aluguel + depósito recebidos e compensados; recibo RHA151 entregue', quem: 'Paulinha', p: -1, antes: true, docs: ['06'] },
    { k: 'luz', t: 'Luz no nome do inquilino a partir de E (nº de confirmação abaixo)', quem: 'Paulinha', p: -1, antes: true },
    { k: 'vistoria', t: 'Vistoria RH161 + fotos/vídeo + detectores de fumaça e CO testados', quem: 'Nilmar', p: 0, docs: ['07'] },
    { k: 'chaves', t: 'Chaves e Welcome Letter entregues', quem: 'Nilmar', p: 0, docs: ['08'] },
    { k: 'app', t: 'App atualizado + pasta do inquilino no Drive', quem: 'Paulinha', p: 0, auto: 'entrada' },
    { k: 'rh161', t: 'RH161 entregue ao inquilino (ele devolve em até 15 dias)', quem: 'Paulinha', p: 10 },
    { k: 'banco', t: 'Depósito em conta separada com juros + recibo com os dados do banco', quem: 'Paulinha', p: 30 },
  ];
  const codigo = (p) => (p === 0 ? 'E' : p > 0 ? 'E+' + p : 'E' + p);

  const PADRAO = {
    item34Base: 'The tenant will be responsible for mowing grass and driveway/walkway snow removal.',
    agua: 'Paid by the Lessor to the city (billed back only if your lease says so)',
    neve: 'Tenant responsibility (lease item 34)',
  };

  // ── datas (texto AAAA-MM-DD, sem fuso) ─────────────────────
  const p2 = (n) => String(n).padStart(2, '0');
  function dataDe(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  }
  const isoDe = (t) => t.getUTCFullYear() + '-' + p2(t.getUTCMonth() + 1) + '-' + p2(t.getUTCDate());
  function somaDias(iso, n) { const t = dataDe(iso); if (!t) return ''; t.setUTCDate(t.getUTCDate() + n); return isoDe(t); }
  function somaMeses(iso, n) {
    const t = dataDe(iso); if (!t) return '';
    const d = t.getUTCDate();
    const r = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + n, 1));
    const ultimo = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
    r.setUTCDate(Math.min(d, ultimo));
    return isoDe(r);
  }
  const fmtUS = (iso) => { const t = dataDe(iso); return t ? p2(t.getUTCMonth() + 1) + '/' + p2(t.getUTCDate()) + '/' + t.getUTCFullYear() : ''; };
  const fmtBR = (iso) => { const t = dataDe(iso); return t ? p2(t.getUTCDate()) + '/' + p2(t.getUTCMonth() + 1) + '/' + t.getUTCFullYear() : ''; };
  const fmtBRc = (iso) => { const t = dataDe(iso); return t ? p2(t.getUTCDate()) + '/' + p2(t.getUTCMonth() + 1) + '/' + String(t.getUTCFullYear()).slice(2) : ''; };
  const MES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  function money(n) {
    const v = Math.round((Number(n) || 0) * 100) / 100;
    const [i, c] = v.toFixed(2).split('.');
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + c;
  }
  function meses(inicio, fim) {
    const a = dataDe(inicio), b = dataDe(fim);
    if (!a || !b) return 0;
    return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() + 1;
  }
  // prazos de cada código (E-15 … E+30), em AAAA-MM-DD
  function prazos(inicio) {
    const out = {};
    CHECK.forEach((c) => { out[codigo(c.p)] = somaDias(inicio, c.p); });
    return out;
  }

  // ── dados ──────────────────────────────────────────────────
  const txt = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : Math.round(n * 100) / 100; };

  // completa e limpa os dados do formulário (o que vai no kit e no registro)
  function normalizar(e) {
    e = e || {};
    const im = e.imovel || {}, ea = e.enderecoAtual || {}, w = e.welcome || {};
    const d = {
      casa: txt(e.casa),
      imovel: { rua: txt(im.rua), cidade: txt(im.cidade), estado: txt(im.estado) || 'MA', zip: txt(im.zip) },
      unidade: txt(e.unidade),
      comodos: txt(e.comodos),
      anoConstrucao: txt(e.anoConstrucao),
      item34Base: e.item34Base == null ? PADRAO.item34Base : String(e.item34Base).trim(),
      oleo: txt(e.oleo),
      welcome: {
        pagamento: txt(w.pagamento), luz: txt(w.luz), aquecimento: txt(w.aquecimento), combustivel: txt(w.combustivel),
        agua: txt(w.agua), lixo: txt(w.lixo), neve: txt(w.neve),
      },
      inquilino: txt(e.inquilino),
      telefone: txt(e.telefone),
      email: txt(e.email),
      enderecoAtual: { rua: txt(ea.rua), cidade: txt(ea.cidade) },
      documentoComFoto: !!e.documentoComFoto,
      dataDocumento: txt(e.dataDocumento),
      inicio: txt(e.inicio),
      fim: txt(e.fim),
      aluguel: num(e.aluguel),
      deposito: num(e.deposito),
      ultimoAluguel: num(e.ultimoAluguel),
      obs: (Array.isArray(e.obs) ? e.obs : String(e.obs || '').split('\n')).map(txt).filter(Boolean),
    };
    if (!d.fim && d.inicio) d.fim = somaDias(somaMeses(d.inicio, 12), -1);
    return d;
  }

  const chumbo = (d) => !(Number(d.anoConstrucao) >= 1978);
  const premises = (d) => `${d.imovel.rua}, ${d.imovel.cidade}, ${d.imovel.estado} ${d.imovel.zip}`;
  function item34(d) {
    const base = [d.item34Base, d.oleo ? `Oil level at move-in: ${d.oleo}.` : ''].filter(Boolean).join(' ');
    const dep = d.deposito > 0 ? `Security deposit of $${money(d.deposito)} is due upon signing of this lease and will be held in accordance with M.G.L. c. 186, § 15B.` : '';
    return [base, dep].filter(Boolean).join('\n');
  }
  const pastaInquilino = (d) => (d.inicio || '').slice(0, 7) + ' ' + d.inquilino.replace(/[\/\\:*?"<>|]/g, '-').slice(0, 80);

  // O que impede gerar (erros) e o que vale avisar (avisos). hoje = AAAA-MM-DD.
  function validar(d, hoje) {
    const erros = [], avisos = [];
    if (!d.casa) erros.push('Escolha a casa.');
    if (!d.imovel.rua || !d.imovel.cidade || !d.imovel.zip) erros.push('Preencha rua, cidade e ZIP da casa (vão no contrato).');
    if (!d.comodos) erros.push('Preencha os cômodos (ex.: 2 Bedrooms and 1 Bathroom).');
    if (!d.inquilino) erros.push('Preencha o nome do inquilino.');
    if (!d.telefone) erros.push('Preencha o telefone do inquilino.');
    if (!dataDe(d.dataDocumento)) erros.push('Preencha a data dos documentos.');
    if (!dataDe(d.inicio)) erros.push('Preencha o início do contrato.');
    if (!dataDe(d.fim)) erros.push('Preencha o fim do contrato.');
    if (dataDe(d.inicio) && dataDe(d.fim) && d.fim <= d.inicio) erros.push('O fim do contrato tem que ser depois do início.');
    if (!(d.aluguel > 0)) erros.push('Preencha o aluguel mensal.');
    // M.G.L. c.186 §15B: depósito e último aluguel não podem passar de um mês de aluguel
    if (d.deposito > d.aluguel) erros.push(`Pela lei de MA o security deposit não pode passar de um aluguel ($${money(d.aluguel)}).`);
    if (d.ultimoAluguel > d.aluguel) erros.push(`Pela lei de MA o último aluguel cobrado adiantado não pode passar de um aluguel ($${money(d.aluguel)}).`);
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) erros.push('O e-mail do inquilino parece errado.');
    if (hoje && dataDe(d.inicio)) {
      const pz = prazos(d.inicio);
      if (pz['E-15'] < hoje && d.inicio >= hoje) avisos.push(`O prazo E-15 (${fmtBR(pz['E-15'])}) já passou: feche a seleção e o contrato juntos até E-7 (${fmtBR(pz['E-7'])}).`);
      if (d.inicio < hoje) avisos.push('O início do contrato já passou.');
    }
    if (!d.anoConstrucao) avisos.push('Ano de construção em branco: o formulário de chumbo entra no kit (obrigatório para casa de antes de 1978).');
    if (!d.email) avisos.push('Sem e-mail do inquilino: o envio por e-mail fica para depois.');
    return { erros, avisos };
  }

  // ── o que vai em cada documento ────────────────────────────
  // Cada documento vira uma "especificação" (valores e posições). A impressão
  // digital (hash) dela diz se o documento mudou numa correção, sem gerar o PDF.
  function especificar(d, feito) {
    if (!LESSOR.name) throw new Error('Os dados do proprietário não foram carregados. Recarregue o app e tente de novo.');
    const P = d.imovel, end = d.enderecoAtual;
    const pl = premises(d);
    const ass = d.dataDocumento;
    const t = dataDe(ass);
    const assDia = t ? ordinal(t.getUTCDate()) : '', assMes = t ? MES_EN[t.getUTCMonth()] : '', assAno = t ? String(t.getUTCFullYear()).slice(2) : '';
    const dep = money(d.deposito);
    const n = meses(d.inicio, d.fim);
    const anoIni = (d.inicio || '').slice(0, 4);
    const pz = prazos(d.inicio);
    const ini = dataDe(d.inicio);
    const out = {};

    out['00'] = { tipo: 'njr', campos: {
      endereco: pl, unidade: d.unidade, inquilino: d.inquilino, telefone: d.telefone, email: d.email,
      entrada: fmtBR(d.inicio), inicio: fmtBR(d.inicio), fim: fmtBR(d.fim),
      aluguel: money(d.aluguel), deposito: dep, ultimo: d.ultimoAluguel ? money(d.ultimoAluguel) : 'Não cobrado',
      ...Object.fromEntries(Object.entries(pz).map(([c, iso]) => ['prazo:' + c, fmtBRc(iso)])),
      ...Object.fromEntries(CHECK.map((c, i) => ['feito:' + i, (feito && feito[i]) || ''])),
      ...Object.fromEntries([
        [ini ? `1º aluguel (${MES_PT[ini.getUTCMonth()]}/${ini.getUTCFullYear()})` : '1º aluguel', money(d.aluguel)],
        ['Security deposit', dep],
        ...(d.ultimoAluguel ? [['Último aluguel', money(d.ultimoAluguel)]] : []),
      ].flatMap(([item, valor], i) => [['valor:' + i + ':item', item], ['valor:' + i + ':valor', valor]])),
    }, obs: d.obs };

    out['01'] = { tipo: 'njr', campos: {
      imovel: pl, unidade: d.unidade, entrada: fmtUS(d.inicio), aluguel: money(d.aluguel),
      nome: d.inquilino, telefone: d.telefone, email: d.email,
      enderecoAtual: [end.rua, end.cidade].filter(Boolean).join(', '),
    }, check: d.documentoComFoto ? ['Photo ID'] : [] };

    const lease = {
      '01_date': fmtUS(d.dataDocumento),
      '02_lessor_name': LESSOR.name,
      '03_lessor_address': LESSOR.street,
      '04_lessor_city_state_zip': `${LESSOR.city} - ${LESSOR.state} - ${LESSOR.zip}`,
      '05_lessor_phone': LESSOR.phone,
      '06_lessee_name': d.inquilino,
      '07_lessee_address': [end.rua, end.cidade].filter(Boolean).join(' '),
      '08_lessee_phone': d.telefone,
      '09_apartment_suite': d.unidade,
      '10_premises_street': `${P.rua} ${P.cidade}`,
      '11_premises_zip': P.zip,
      '13_consisting_of_cont': d.comodos,
      '14_lease_term': `${n} months`,
      '15_term_begin': fmtUS(d.inicio),
      '16_term_end': fmtUS(d.fim),
      '17_total_term_rent': money(d.aluguel * n),
      '18_monthly_installment': money(d.aluguel),
      '19_rent_due_day': '1st',
      '20_tax_fiscal_year': anoIni,
      '21_tax_base_year': anoIni ? String(+anoIni + 1) : '',
      '22_tax_percent': '-',
      '27_maintenance_name': LESSOR.name,
      '28_maintenance_phone': LESSOR.phone,
      '29_maintenance_address': LESSOR.street,
      '30_maintenance_city': `${LESSOR.city} - ${LESSOR.state} - ${LESSOR.zip}`,
      '34_other_provisions': item34(d),
      '42_lessee_sign_2': d.inquilino.toUpperCase(),
      '43_lessor_sign_2': LESSOR.name.toUpperCase(),
    };
    out['02'] = { tipo: 'form', campos: lease, tamanho: { '34_other_provisions': 8 } };

    out['03'] = { tipo: 'carimbo', itens: [
      [0, 477, 713.5, fmtUS(d.dataDocumento)], [0, 341, 665.5, pl],
      [0, 309, 322, assDia], [0, 375, 322, assMes], [0, 447, 322, assAno],
    ] };
    out['04'] = { tipo: 'carimbo', itens: [
      [0, 268, 669.2, pl],
      [0, 260, 419.5, assDia], [0, 318, 419.5, assMes], [0, 382, 419.5, assAno],
    ] };
    if (chumbo(d)) {
      // página 5 (Tenant Certification Form): imóvel ao lado do título e nomes junto das
      // assinaturas. As opções (a) e (b) são do proprietário: ficam em branco para o Nilmar.
      out['05'] = { tipo: 'carimbo', itens: [
        [4, 318, 719, `Premises: ${pl}`, 9],
        [4, 116, 176.8, `(${LESSOR.name})`, 8],
        [4, 85, 140, `(${d.inquilino})`, 8],
      ] };
    }
    out['06'] = { tipo: 'carimbo', itens: [
      [0, 36, 712, d.inquilino], [0, 36, 677.5, end.rua], [0, 36, 645.5, end.cidade],
      [0, 332, 677.5, P.rua], [0, 332, 645.5, `${P.cidade}, ${P.estado} ${P.zip}`],
      [0, 443, 595.5, dep], [0, 480, 513.5, dep], [0, 334, 465.8, dep],
      [1, 36, 395.2, LESSOR.name], [1, 36, 368.2, LESSOR.street], [1, 36, 341.8, `${LESSOR.city}, ${LESSOR.state} ${LESSOR.zip}`], [1, 36, 315.2, LESSOR.phone],
    ] };
    out['07'] = { tipo: 'carimbo', itens: [
      [0, 40, 532.2, d.inquilino], [0, 40, 498.5, end.rua], [0, 40, 468.5, end.cidade],
      [0, 356, 498.5, P.rua], [0, 356, 468.5, `${P.cidade}, ${P.estado}`], [0, 486, 468.5, P.zip],
      [0, 19, 247.5, LESSOR.name], [0, 19, 203.2, LESSOR.street], [0, 19, 174.8, `${LESSOR.city}, ${LESSOR.state}`], [0, 199, 174.8, LESSOR.zip], [0, 19, 146.2, LESSOR.phone],
    ] };
    const w = d.welcome;
    out['08'] = { tipo: 'njr', campos: {
      inquilino: d.inquilino, entrada: fmtUS(d.inicio), imovel: pl, unidade: d.unidade, aluguel: money(d.aluguel),
      pagamento: w.pagamento, luz: w.luz, aquecimento: w.aquecimento, combustivel: w.combustivel,
      agua: w.agua || PADRAO.agua, lixo: w.lixo, neve: w.neve || PADRAO.neve,
    } };
    return out;
  }

  // impressão digital curta (cyrb53) — só para comparar versões, não é segurança
  function hash(s) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  // Lista dos documentos do kit com a impressão digital de cada um (sem gerar PDF).
  // feito = { índice da checklist: texto da coluna "Feito em" da Ficha }
  function planejar(dados, feito) {
    const d = normalizar(dados);
    const spec = especificar(d, feito);
    return DOCS.filter((x) => spec[x.k]).map((x) => ({
      k: x.k, nome: x.nome, titulo: x.titulo, assinar: !!x.assinar, interno: !!x.interno, diaE: !!x.diaE,
      hash: hash(JSON.stringify([x.k, x.v, spec[x.k]])),
    }));
  }

  // O que muda ao gerar de novo: documentos novos/alterados/iguais/retirados, e os
  // passos da checklist já feitos que vão precisar de assinatura de novo.
  // anteriores = { k: { hash } } (o que está no Drive); checklist = estado atual.
  function comparar(plano, anteriores, checklist) {
    anteriores = anteriores || {}; checklist = checklist || {};
    const novos = [], alterados = [], iguais = [];
    plano.forEach((doc) => {
      const a = anteriores[doc.k];
      if (!a) novos.push(doc.k); else if (a.hash !== doc.hash) alterados.push(doc.k); else iguais.push(doc.k);
    });
    const retirados = Object.keys(anteriores).filter((k) => !plano.some((x) => x.k === k));
    const mexidos = alterados.concat(retirados);
    const reassinar = CHECK.filter((c) => c.docs && (checklist[c.k] || {}).feito && c.docs.some((k) => mexidos.includes(k))).map((c) => c.k);
    return { novos, alterados, iguais, retirados, reassinar };
  }

  // ── checklist ─────────────────────────────────────────────
  // estado: { [k]: { feito, data, nota, versao, anexos: [{ fileId, nome, data, versao }] } }
  function pendentesAntes(checklist) {
    checklist = checklist || {};
    return CHECK.filter((c) => c.antes && !(checklist[c.k] || {}).feito);
  }
  // texto da coluna "Feito em" da Ficha
  function feitoTexto(checklist) {
    const out = {};
    CHECK.forEach((c, i) => {
      const s = (checklist || {})[c.k] || {};
      if (s.feito) out[i] = fmtBRc(s.data);
      else if (s.nota) out[i] = String(s.nota).slice(0, 26);
    });
    return out;
  }

  // ── e-mail para o inquilino (texto inicial, editável no app) ──
  function emailPadrao(dados) {
    const d = normalizar(dados);
    const nome = d.inquilino.split(' ')[0] || '';
    const pz = prazos(d.inicio);
    const assunto = `Documents for your new home – ${premises(d)} / Documentos da sua nova casa`;
    const linhasPT = [
      `Olá, ${nome}!`,
      '',
      `Seguem em anexo os documentos da locação de ${premises(d)}, com início em ${fmtBR(d.inicio)}.`,
      `Por favor, leia com atenção, assine onde indicado e devolva até ${fmtBR(pz['E-7'])} (pode ser foto ou escaneado, respondendo este e-mail).`,
      d.deposito > 0 ? `O security deposit de $${money(d.deposito)} é pago na assinatura do contrato; o 1º aluguel, de $${money(d.aluguel)}, até o dia da entrada.` : `O 1º aluguel, de $${money(d.aluguel)}, é pago até o dia da entrada.`,
      `Qualquer dúvida, fale com ${LESSOR.name}: ${LESSOR.phone}.`,
    ];
    const linhasEN = [
      `Hello ${nome},`,
      '',
      `Attached are the lease documents for ${premises(d)}, starting on ${fmtUS(d.inicio)}.`,
      `Please read them carefully, sign where indicated and send them back by ${fmtUS(pz['E-7'])} (a photo or scan is fine — just reply to this e-mail).`,
      d.deposito > 0 ? `The security deposit of $${money(d.deposito)} is due when the lease is signed, and the first month's rent of $${money(d.aluguel)} by move-in day.` : `The first month's rent of $${money(d.aluguel)} is due by move-in day.`,
      `If you have any questions, please contact ${LESSOR.name} at ${LESSOR.phone}.`,
    ];
    return { assunto, mensagem: linhasPT.join('\n') + '\n\n— English —\n\n' + linhasEN.join('\n') + '\n\nNJR · ' + LESSOR.name };
  }

  // ── geração dos PDFs (pdf-lib) ─────────────────────────────
  // opts: { PDFLib, modelo: async (id) => bytes, campos: campos.json, feito, so: [k…] }
  async function gerar(dados, opts) {
    const { PDFLib, modelo, campos } = opts;
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const d = normalizar(dados);
    const spec = especificar(d, opts.feito);
    const plano = planejar(dados, opts.feito);
    const AZUL = rgb(0, 0, 0.55), TINTA = rgb(0.114, 0.114, 0.106);

    // troca o que a fonte padrão (WinAnsi) não escreve: letra com acento estranho vira
    // a letra sem acento; o resto vira "?". Português e espanhol passam inteiros.
    function limpador(font) {
      const cache = {};
      const pode = (ch) => {
        if (!(ch in cache)) { try { font.encodeText(ch); cache[ch] = true; } catch (_) { cache[ch] = false; } }
        return cache[ch];
      };
      return (s) => Array.from(String(s == null ? '' : s).normalize('NFC')).map((ch) => {
        if (ch === '\n') return ch;
        if (/\s/.test(ch)) return ' ';
        if (pode(ch)) return ch;
        const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
        return base && Array.from(base).every(pode) ? base : '?';
      }).join('');
    }
    // texto que cabe na largura: diminui a fonte até o mínimo e, se ainda não couber, corta
    function caber(font, s, w, size, min) {
      let z = size;
      while (z > min && font.widthOfTextAtSize(s, z) > w) z -= 0.2;
      if (font.widthOfTextAtSize(s, z) <= w) return { s, z };
      let t = s;
      while (t.length > 1 && font.widthOfTextAtSize(t + '…', z) > w) t = t.slice(0, -1);
      return { s: t + '…', z };
    }
    function quebrar(font, s, w, z) {
      const linhas = [];
      let atual = '';
      s.split(' ').forEach((pal) => {
        const tenta = atual ? atual + ' ' + pal : pal;
        if (font.widthOfTextAtSize(tenta, z) <= w || !atual) atual = tenta;
        else { linhas.push(atual); atual = pal; }
      });
      if (atual) linhas.push(atual);
      return linhas;
    }

    async function form(bytes, s) {
      const doc = await PDFDocument.load(bytes);
      const helv = await doc.embedFont(StandardFonts.Helvetica);
      const limpo = limpador(helv);
      const f = doc.getForm();
      for (const [nome, valor] of Object.entries(s.campos)) {
        const fld = f.getTextField(nome);
        if (s.tamanho && s.tamanho[nome]) fld.setFontSize(s.tamanho[nome]);
        fld.setText(limpo(valor || ''));
      }
      // sem object streams os valores aparecem em todo leitor (com eles os campos ficavam vazios na tela)
      return doc.save({ useObjectStreams: false });
    }
    async function carimbo(bytes, s) {
      const doc = await PDFDocument.load(bytes);
      const helv = await doc.embedFont(StandardFonts.Helvetica);
      const limpo = limpador(helv);
      const pages = doc.getPages();
      for (const [pg, x, y, t, size = 10] of s.itens) {
        if (!t) continue;
        pages[pg].drawText(limpo(t), { x, y, size, font: helv, color: AZUL });
      }
      return doc.save();
    }
    async function njr(bytes, s, pos) {
      const doc = await PDFDocument.load(bytes);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const limpo = limpador(bold);
      const pages = doc.getPages();
      const reg = s.obs && s.obs.length ? await doc.embedFont(StandardFonts.Helvetica) : null;
      // a fonte do formulário (Source Sans 3) é mais estreita que a Helvetica: −0,6 pt fica do mesmo tamanho aparente
      for (const [nome, valor] of Object.entries(s.campos)) {
        if (!valor) continue;
        for (const o of pos.campos[nome] || []) {
          const t = limpo(valor), z = o.s - 0.6;
          // "Feito em" da Ficha: a linha da checklist tem duas linhas de altura (código e data do
          // prazo); texto que não cabe numa quebra em duas, alinhadas com o código e a data
          if (nome.startsWith('feito:') && bold.widthOfTextAtSize(t, z) > (o.w || 60)) {
            const linhas = quebrar(bold, t, o.w || 60, 7.6).slice(0, 2);
            linhas.forEach((l, i) => {
              const r = caber(bold, l, o.w || 60, 7.6, 6);
              pages[o.p].drawText(r.s, { x: o.x, y: o.y + (i ? -6 : 6.5), size: r.z, font: bold, color: TINTA });
            });
            continue;
          }
          const r = caber(bold, t, o.w || 400, z, 6);
          pages[o.p].drawText(r.s, { x: o.x, y: o.y, size: r.z, font: bold, color: TINTA });
        }
      }
      if (s.obs && s.obs.length) {
        const vagas = Object.keys(pos.campos).filter((k) => k.startsWith('obs:')).map((k) => pos.campos[k][0]);
        const linhas = [];
        s.obs.forEach((o) => quebrar(reg, limpo(o), (vagas[0].w || 500) - 12, 9).forEach((l, i) => linhas.push((i ? '   ' : '• ') + l)));
        if (linhas.length > vagas.length) { linhas.length = vagas.length; linhas[vagas.length - 1] += ' (continua no app)'; }
        linhas.forEach((l, i) => {
          const o = vagas[i];
          const r = caber(reg, l, o.w || 500, 9, 6);
          pages[o.p].drawText(r.s, { x: o.x, y: o.y, size: r.z, font: reg, color: TINTA });
        });
      }
      // marca ✓ na caixa à esquerda do rótulo (caixa de 11 px + 4 px de margem = 11,25 pt)
      (s.check || []).forEach((rot) => {
        const o = pos.rotulos[rot];
        if (!o) return;
        const bx = o.x - 11.25, by = o.y - 0.9;
        const pg = pages[o.p];
        pg.drawLine({ start: { x: bx + 1.6, y: by + 4.2 }, end: { x: bx + 3.6, y: by + 1.6 }, thickness: 1.4, color: TINTA });
        pg.drawLine({ start: { x: bx + 3.6, y: by + 1.6 }, end: { x: bx + 7.4, y: by + 7.6 }, thickness: 1.4, color: TINTA });
      });
      return doc.save();
    }

    const out = [];
    for (const p of plano) {
      if (opts.so && !opts.so.includes(p.k)) continue;
      const x = docDe(p.k), s = spec[p.k];
      const bytes = await modelo(x.modelo);
      let pdf;
      if (s.tipo === 'form') pdf = await form(bytes, s);
      else if (s.tipo === 'carimbo') pdf = await carimbo(bytes, s);
      else pdf = await njr(bytes, s, campos[x.modelo]);
      out.push(Object.assign({}, p, { bytes: pdf }));
    }
    return out;
  }

  // ── ZIP (sem compressão: PDF já vem comprimido) ────────────
  let _crc = null;
  function crc32(b) {
    if (!_crc) { _crc = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; _crc[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = _crc[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return Uint8Array.from(Buffer.from(s, 'utf8'));
  }
  function zip(arquivos, quando) {
    const t = quando || new Date();
    const hora = (t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1);
    const dia = ((t.getFullYear() - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate();
    const partes = [], central = [];
    let pos = 0;
    arquivos.forEach((a) => {
      const nome = utf8(a.nome), dados = a.bytes instanceof Uint8Array ? a.bytes : new Uint8Array(a.bytes);
      const crc = crc32(dados);
      const loc = new DataView(new ArrayBuffer(30));
      loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true);
      loc.setUint16(8, 0, true); loc.setUint16(10, hora, true); loc.setUint16(12, dia, true);
      loc.setUint32(14, crc, true); loc.setUint32(18, dados.length, true); loc.setUint32(22, dados.length, true);
      loc.setUint16(26, nome.length, true); loc.setUint16(28, 0, true);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true); cen.setUint16(12, hora, true); cen.setUint16(14, dia, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, dados.length, true); cen.setUint32(24, dados.length, true);
      cen.setUint16(28, nome.length, true); cen.setUint32(42, pos, true);
      partes.push(new Uint8Array(loc.buffer), nome, dados);
      central.push(new Uint8Array(cen.buffer), nome);
      pos += 30 + nome.length + dados.length;
    });
    const tamCentral = central.reduce((s, b) => s + b.length, 0);
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
    fim.setUint32(12, tamCentral, true); fim.setUint32(16, pos, true);
    const tudo = partes.concat(central, [new Uint8Array(fim.buffer)]);
    const out = new Uint8Array(tudo.reduce((s, b) => s + b.length, 0));
    let o = 0;
    tudo.forEach((b) => { out.set(b, o); o += b.length; });
    return out;
  }

  return {
    LESSOR, definirLessor, DOCS, CHECK, PADRAO, docDe, codigo,
    dataDe, somaDias, somaMeses, fmtUS, fmtBR, fmtBRc, money, meses, prazos,
    normalizar, validar, chumbo, premises, item34, pastaInquilino,
    especificar, planejar, comparar, pendentesAntes, feitoTexto, emailPadrao,
    gerar, zip, crc32, hash,
  };
});
