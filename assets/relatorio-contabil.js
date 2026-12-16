/* Relatório contábil da NJR — planilha Excel EM INGLÊS para o contador (o contador lê inglês).
 *
 * Gerado no navegador, a partir dos dados do painel (/api/data) e do app de aluguéis (/api/rentals-data).
 * Botão: aba Controle de Obras › "Relatório contábil" (index.html, abrirRelContabil / gerarRelContabil).
 * Este arquivo e assets/vendor/exceljs.min.js só são baixados no primeiro clique.
 *
 * É a mesma planilha montada à mão em 14–16/12/2026 (pasta Contador/_fonte), agora com:
 *   - escopo: 'ambos' (casas de aluguel + obras) | 'obras' | 'aluguel'
 *   - ano: só os lançamentos daquele ano (obras pela data do lançamento; aluguéis pela competência)
 *   - o resultado de cada fórmula já gravado no arquivo (avaliarFormulas): sem isso o iPhone, a
 *     visualização protegida do Excel e o preview do e-mail mostram as células de fórmula vazias.
 *
 * Os números de obra saem das funções do próprio painel (processAll, calcAddr, receitaObra, cobradoEff,
 * dwServicos), recebidas em ctx, para baterem com o que o Nilmar vê na tela.
 * Teste: scripts/test-relatorio-contabil.js (roda no npm test).
 */
(function (root) {
  'use strict';

  // ═══════════════════ TRADUÇÃO ═══════════════════
  // Textos que a equipe digita em português. Chave = texto exato como está no app.
  // Texto que não está aqui sai como foi digitado (nomes, endereços e o que já está em inglês).
  const LIVRE = {
    "Preparação com instalação de piso": "Prep with floor installation",
    "Dois pisos com demolição e material de prep": "Two floors with demolition and prep material",
    "Serviço pequeno drywall instalação": "Small drywall installation job",
    "Renovação banheiro e lavanderia": "Bathroom and laundry renovation",
    "Segunda fase, fazer backsplash": "Second phase, backsplash",
    "Dois pisos pequenos": "Two small floors",
    "Piso mais Deywall": "Floor plus drywall",
    "Bathroom piso/paredes aquecido": "Bathroom floor/walls, heated floor",
    "Drywall e plastering": "Drywall and plastering",
    "Dois banheiros uma laundry piso até o teto em todas as paredes": "Two bathrooms and a laundry, floor-to-ceiling tile on all walls",
    "Três banheiros": "Three bathrooms",
    "Tile prep e instalação paredes e chão fora da shower": "Tile prep and installation, walls and floor outside the shower",
    "Piso basement": "Basement floor",
    "Piso main floor e shower": "Main floor and shower floor",
    "Dois banheiros dois pisos": "Two bathrooms, two floors",
    "Casa aluguel renovação": "Rental house renovation",
    "material de prep": "Prep material",
    "Material preparação tile": "Tile prep material",
    "Folhas que faltaram": "Additional sheets (were short)",
    "Materiais de preparação, cardboard e blue tape": "Prep materials, cardboard and blue tape",
    "Drywall — Instalação Kaka 320": "Drywall — Installation, Kaka 320",
    "Prep p/ instalação piso": "Prep for floor installation",
    "Trim edge - tinha na van": "Trim edge - was in the van",
    "Parafuso 2 1/2": "Screws 2 1/2",
    "6 folhas blueboard": "6 blueboard sheets",
    "Estímulo 150$ Edelson": "Incentive $150 Edelson",
    "Drywall — Mão de obra NJR": "Drywall — NJR labor",
    "Drywall — Mão de obra NJR Drywall": "Drywall — NJR Drywall labor",
    "2x4 é screws": "2x4 and screws",
    "Plastering — Executou drywall e plastering no water damage": "Plastering — Drywall and plastering on the water damage",
    "Plastering — 1/2” - 135, 5/8” - 93, 85 unikal, 4 papel, 17 meshtape, 30 corner de 9": "Plastering — 1/2” - 135, 5/8” - 93, 85 unikal, 4 paper, 17 mesh tape, 30 corner bead 9 ft",
    "Plastering — 85 folhas, X38, 3230$ mais peth e garagem 1300$": "Plastering — 85 sheets, X38, $3,230, plus peth and garage $1,300",
    "Tinta": "Paint",
    "2x6 e parafusos": "2x6 and screws",
    "Máquina d’água, quick level cement board": "Wet saw, quick level, cement board",
    "Material preparação showers": "Shower prep material",
    "91 de hotel, 65 de janta": "$91 hotel, $65 dinner",
    "Material preparação": "Prep material",
    "Materiais refazer parede/insulation": "Materials to redo wall/insulation",
    "Drywall/porta/fan/": "Drywall/door/fan/",
    "95$ de hotel e 40$ janta": "$95 hotel and $40 dinner",
    "Hotel / janta": "Hotel / dinner",
    "Other — Claudinei - 2000$ instalação cerâmica trabalho north andover": "Other — Claudinei - $2,000 tile installation, North Andover job",
    "Preparação casa": "House prep",
    "Inclusão por Felipe, a pedido de Nilmar": "Added by Felipe at Nilmar’s request",
    "Material para a obra - 1": "Material for the job - 1",
    "Material para obra - 2": "Material for the job - 2",
    "Plumbing — Serviço em Sutton 180 stone school rd, encanados": "Plumbing — Plumbing work at 180 Stone School Rd, Sutton",
    "Material para a obra": "Material for the job",
    "Cara, desconta esse valor do job em Sutton. Estou devolvendo material": "Employee note: deduct this amount from the Sutton job, material being returned",
    "Inclusão materiais": "Materials added",
    "Material extra cliente": "Client extra material",
    "Problemas elétricos": "Electrical issues",
    "Joint compound cola etc": "Joint compound, glue, etc.",
    "Trim porta": "Door trim",
    "Plastering — Executou Plsstering nos banheiros e patches": "Plastering — Plastering in the bathrooms and patches",
    "2x4 é plywood": "2x4 and plywood",
    "Pintura": "Painting",
    "6 stones mais um bench Mai’s threshold - 715$ Extra por instalar ceiling - 750$ Acesso heater shut off - 100$": "6 stones plus a bench and threshold - $715; extra for installing the ceiling - $750; heater shut-off access - $100",
    "Drywall — Ed fez o hang": "Drywall — Ed did the hanging",
    "Cola washers": "Glue, washers",
    "Plastering — Patches no ceiling little closet": "Plastering — Ceiling patches, little closet",
    "Drywall — Instalação folhas drywall": "Drywall — Drywall sheet installation",
    "Plastering — Plastering com material": "Plastering — Plastering with material",
    "Material de preparação": "Prep material",
    "Cola subfloor": "Subfloor glue",
    "Material instalação": "Installation material",
    "Dutra mat for laundry e office": "Ditra mat for laundry and office",
    "Duro o chão": "Durock for the floor",
    "Plumbing — Válvulas, dreno d vaso": "Plumbing — Valves, toilet drain",
    "Other — Instalação LVT": "Other — LVT installation",
    "Tinta trim caulking threshold azec cola grout silicone": "Paint, trim, caulking, threshold, Azek, glue, grout, silicone",
    "Plastering — Banheiro plastering": "Plastering — Bathroom plastering",
    "Piso aquecido, durock, mud floor, waterproofin": "Heated floor, Durock, mud floor, waterproofing",
    "Membrana banheiro de baixo triangular bench tileable grate uncoupling": "Membrane for the downstairs bathroom, triangular bench, tileable grate, uncoupling",
    "Plumbing e go board": "Plumbing and GoBoard",
    "Other — Piso laminado": "Other — Laminate flooring",
    "Painting — Jp Instagran fez cash": "Painting — JP (Instagram), paid in cash",
    "Válvula/dreno": "Valve/drain",
    "Lançamento consolidado - corrigia duplicidade": "Consolidated entry (fixed a duplicate)",
    "Agua de $144,40 movida para a linha propria de agua (02/09/2026)": "Water of $144.40 moved to its own water line (09/02/2026)",
    "João pagou a metade": "João paid half",
    "Falta pagamento do outro inquilino": "Other tenant’s share still missing",
    "Junior pagou metade": "Junior paid half",
    "Técnico máquina de lavar": "Washing machine technician",
    "Tecnico maquina de lavar": "Washing machine technician",
    "Manutenção maquina de secar": "Dryer maintenance",
    "Maquina de secar": "Dryer",
    "Conserto water heater": "Water heater repair",
    "Piso laminado": "Laminate flooring",
    "Jp Instagran fez cash": "JP (Instagram), paid in cash",
    "Conta do prédio rateada entre as duas unidades": "Building bill split between the two units",
    "pagamento trimestral da agua": "Quarterly water bill",
    "Drywall (aba Drywall do painel)": "Drywall (from the dashboard’s Drywall tab)",
    "Thin set (argamassa)": "Thin set (mortar)",
    "Removedor grout": "Grout remover",
    "Removedor": "Remover",
    "Plastering — Tiago plastering 400$ plaster trabalho north andover": "Plastering — Tiago plastering $400, North Andover job",
    "Material estrutura": "Framing material",
    "Limpeza": "Cleaning",
    "Cunha": "Tile leveling wedges",
    "Prep inicio trabalho": "Prep, start of job",
    "Thinset dreno": "Thinset, drain",
    "Drywall plaster plastico": "Drywall, plaster, plastic sheeting",
    "Lixa": "Sandpaper",
    "Não sei": "Unknown",
    "Casa aluguel": "Rental house (NJR)",
    "Danny americano - pagamento cash": "Danny americano - paid in cash",
    "Denis eletricista": "Denis (electrician)",
    "Conta única 24 e 26 Whitman, 10/out/2025 a 08/jan/2026 ($427.04) ÷ 4 meses ÷ 2 casas": "One bill for 24 and 26 Whitman, 10/10/2025–01/08/2026 ($427.04) ÷ 4 months ÷ 2 houses",
    "Conta única 24 e 26 Whitman, 08/jan/2026 a 14/abr/2026 ($417.12) ÷ 4 meses ÷ 2 casas": "One bill for 24 and 26 Whitman, 01/08/2026–04/14/2026 ($417.12) ÷ 4 months ÷ 2 houses",
    "Conta única 24 e 26 Whitman, 14/abr/2026 a 13/jul/2026 ($456.80) ÷ 4 meses ÷ 2 casas": "One bill for 24 and 26 Whitman, 04/14/2026–07/13/2026 ($456.80) ÷ 4 months ÷ 2 houses",
    "Conta única 24 e 26 Whitman, 13/jul/2026 a 10/nov/2026 ($387.76) ÷ 4 meses ÷ 2 casas": "One bill for 24 and 26 Whitman, 07/13/2026–11/10/2026 ($387.76) ÷ 4 months ÷ 2 houses",
    "Lançado em 16/12/2026 com informação do proprietário. Data do pagamento não informada: registrada no vencimento (dia 1).": "Entered on 12/16/2026 from the owner’s records. Actual payment date not available: shown as the due date (the 1st).",
  };
  const ENUM = {
    'Ocupada': 'Occupied', 'Vacância': 'Vacant',
    'Pago no prazo': 'Paid on time', 'Atraso sem multa': 'Late, no fee (paid by the 10th)', 'Atraso com multa': 'Late, with fee',
    'Pago': 'Paid', 'Pendente': 'Pending', 'Paid': 'Paid', 'Pending': 'Pending',
    'Proprietário': 'Owner (NJR)', 'Inquilino': 'Tenant',
    'Saída do inquilino': 'Tenant moved out',
    'Anual': 'Annual', 'Mensal': 'Monthly', 'Semestral': 'Semiannual', 'Trimestral': 'Quarterly',
    'Sim': 'Yes', 'Não': 'No', 'Água': 'Water',
  };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const T = s => { const k = String(s == null ? '' : s); return has(LIVRE, k) ? LIVRE[k] : k; };
  const E = s => { const k = String(s == null ? '' : s); return has(ENUM, k) ? ENUM[k] : k; };
  const TIPO_EN = {
    'Mão de obra': 'Labor', 'Mão de obra (diária de drywall)': 'Labor (drywall day rate)', 'Material': 'Materials',
    'Material comprado pelo funcionário (pago pela NJR)': 'Materials bought by employee (paid by NJR)',
    'Material comprado pelo funcionário (reembolso)': 'Materials bought by employee (reimbursed)',
    'Material extra (cobrado do cliente)': 'Extra materials (billed to client)', 'Subcontratado': 'Subcontractor',
  };
  const descGerada = s => {
    if (s === 'Horas trabalhadas') return 'Hours worked';
    if (s === 'Material comprado no dia — reembolso ao funcionário') return 'Bought by the employee on the job — reimbursed';
    if (s === 'Material comprado no dia — pago pela NJR') return 'Bought by the employee on the job — paid by NJR';
    const m = /^Diária( rateada entre (\d+) serviços no dia)?$/.exec(s);
    if (m) return 'Day rate' + (m[2] ? ' (split across ' + m[2] + ' jobs that day)' : '');
    return null;
  };
  const origemEN = s => s.replace(/^Horas, linha /, 'Hours log, row ').replace(/^Compras de Materiais, linha /, 'Material purchases, row ')
    .replace(/^Subcontratados, linha /, 'Subcontractors, row ').replace(/^Drywall, linha /, 'Drywall tab, row ');

  // ═══════════════════ HELPERS ═══════════════════
  const iso = v => {
    if (v instanceof Date) { if (isNaN(v)) return ''; const p = n => String(n).padStart(2, '0'); return v.getFullYear() + '-' + p(v.getMonth() + 1) + '-' + p(v.getDate()); }
    const m = /^(\d{4})[\/-](\d{2})[\/-](\d{2})/.exec(String(v || '').trim());
    return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
  };
  // texto gravado em Latin-1 por curl virou "�" — só os casos conhecidos
  const FIX = [[/Lan�amento/g, 'Lançamento'], [/pr�dio/g, 'prédio']];
  const txt = v => { let s = String(v == null ? '' : v).trim().replace(/\s+/g, ' '); FIX.forEach(([a, b]) => { s = s.replace(a, b); }); return s; };
  const empresaNJR = s => { const t = txt(s); return /drywall/i.test(t) ? 'NJR Drywall and Plaster' : t; };
  const usDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? m[2] + '/' + m[3] + '/' + m[1] : ''; };
  const fmt$ = v => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const soma = a => a.reduce((s, x) => s + (Number(x) || 0), 0);
  const MES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MES_LONGO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // linhas de teste da aba Drywall do painel
  const DW_TESTE = r => /exemplo|poneis malditos/i.test([r.cliente, r.addr, r.pessoa].join(' '));
  // cliente "Nilmar" = obra na casa do próprio dono (145 Bathrick Rd, confirmado em 16/12/2026)
  const OBRA_DO_DONO = o => /^nilmar\b/i.test(o.cliente || '');

  // ═══════════════════ BASE (dados do ano, em português) ═══════════════════
  function montarBase(ctx, ano) {
    const { DB, PROC, RT } = ctx;
    ano = String(ano);
    const noAno = d => String(d || '').slice(0, 4) === ano;
    const obraByAddr = {};
    PROC.obras.forEach(o => { obraByAddr[o.addr] = o; });
    const todas = [];
    const labRaw = {}; (DB.labor || []).forEach(r => { labRaw[r._row] = r; });
    PROC.labor.forEach(r => {
      const o = obraByAddr[r.addr] || {};
      if (r.hrs > 0 || r.laborCost > 0) {
        todas.push({ tipo: 'Mão de obra', data: iso(r.ts), addr: r.addr, cliente: txt(o.cliente), desc: 'Horas trabalhadas',
          quem: r.emp, empresa: '', horas: r.hrs, rate: r.rate, custo: r.laborCost, cobrado: '', status: '', link: '', origem: 'Horas, linha ' + r._row });
      }
      const raw = labRaw[r._row] || {};
      if (r.reimb > 0) todas.push({ tipo: 'Material comprado pelo funcionário (reembolso)', data: iso(r.ts), addr: r.addr, cliente: txt(o.cliente),
        desc: 'Material comprado no dia — reembolso ao funcionário', quem: r.emp, empresa: '', horas: '', rate: '', custo: r.reimb, cobrado: '',
        status: '', link: (r.receipts || []).join(', '), origem: 'Horas, linha ' + r._row });
      if (r.njrMat > 0) todas.push({ tipo: 'Material comprado pelo funcionário (pago pela NJR)', data: iso(r.ts), addr: r.addr, cliente: txt(o.cliente),
        desc: 'Material comprado no dia — pago pela NJR', quem: r.emp, empresa: txt(raw['Quem pagou?']), horas: '', rate: '', custo: r.njrMat, cobrado: '',
        status: '', link: (r.receipts || []).join(', '), origem: 'Horas, linha ' + r._row });
    });
    PROC.materials.forEach(r => {
      const o = obraByAddr[r.addr] || {};
      todas.push({ tipo: r.isExtra ? 'Material extra (cobrado do cliente)' : 'Material', data: iso(r.dataCom) || iso(r.ts), addr: r.addr,
        cliente: txt(o.cliente), desc: txt(r.desc), quem: '', empresa: empresaNJR(r.company), horas: '', rate: '', custo: r.amount,
        cobrado: r.isExtra ? ctx.cobradoEff(r) : '', status: '', link: txt(r.comprovante), origem: 'Compras de Materiais, linha ' + r._row });
    });
    PROC.subs.forEach(r => {
      const o = obraByAddr[r.addr] || {};
      const st = txt(r.status);
      todas.push({ tipo: 'Subcontratado', data: iso(r.dataCon) || iso(r.ts), addr: r.addr, cliente: txt(o.cliente),
        desc: [txt(r.type), txt(r.desc)].filter(Boolean).join(' — '), quem: txt(r.company), empresa: '', horas: '', rate: '', custo: r.amount,
        cobrado: '', status: st === 'Paid' ? 'Pago' : st === 'Pending' ? 'Pendente' : st, link: txt(r.invoice), origem: 'Subcontratados, linha ' + r._row });
    });
    const dwReal = (DB.drywall || []).filter(r => !DW_TESTE(r));
    const dwTeste = (DB.drywall || []).length - dwReal.length;
    const dwObras = [];
    ctx.dwServicos(dwReal).forEach(s => {
      s.lancamentos.forEach(l => {
        todas.push({ tipo: 'Mão de obra (diária de drywall)', data: l.data, addr: txt(s.addr), cliente: txt(s.cliente),
          desc: 'Diária' + (l.divisor > 1 ? ' rateada entre ' + l.divisor + ' serviços no dia' : ''), quem: txt(l.pessoa),
          empresa: txt(l.companhia), horas: '', rate: '', custo: l.custo, cobrado: '', status: '', link: '', origem: 'Drywall, linha ' + l._row });
      });
      dwObras.push({ addr: txt(s.addr), cliente: txt(s.cliente), idCliente: '', escopo: 'Drywall (aba Drywall do painel)', inicio: s.inicio,
        finalizada: '', dtFinal: '', combinado: s.receita, servExtra: 0, drywall: true });
    });
    todas.sort((a, b) => (a.data || '9999').localeCompare(b.data || '9999') || a.addr.localeCompare(b.addr) || a.tipo.localeCompare(b.tipo));
    const linhas = todas.filter(l => noAno(l.data));
    const comLinha = new Set(linhas.map(l => l.addr));
    const foraDoAno = new Set(todas.filter(l => !noAno(l.data)).map(l => l.addr));

    const obras = PROC.obras.map(o => {
      const d = ctx.calcAddr(o.addr);
      const R = ctx.receitaObra(o, d);
      return { addr: o.addr, cliente: txt(o.cliente), idCliente: o.idCliente, escopo: txt(o.escopo), inicio: iso(o.dtInicio),
        finalizada: o.finalizada ? 'Sim' : 'Não', dtFinal: iso(o.dtFinal), combinado: R.base, servExtra: R.serv,
        // o que o painel mostra (todos os anos) — o teste confere contra isto
        app: { horas: d.lc.reduce((s, r) => s + r.hrs, 0), maoObra: d.totL, reemb: d.totR, mat: d.totM, sub: d.totS, matExtra: d.totX,
          matExtraCob: d.totXCob, custo: d.grand, receita: R.total } };
    }).concat(dwObras)
      .filter(o => comLinha.has(o.addr) || (!o.drywall && (noAno(o.inicio) || noAno(o.dtFinal))));
    obras.sort((a, b) => (a.inicio || '9999').localeCompare(b.inicio || '9999') || a.addr.localeCompare(b.addr));
    const obrasOutroAno = obras.filter(o => foraDoAno.has(o.addr)).map(o => o.addr);
    const ajustes = (DB.ajustes || []).map(a => ({ emp: txt(a['Nome do funcionário']), semana: iso(a['Semana']),
      bonif: Number(a['Bonificação']) || 0, desc: Number(a['Desconto']) || 0 })).filter(a => noAno(a.semana));

    const casas = (RT.casas || []).map(c => ({ addr: txt(c['Endereço']), status: txt(c['Status']), inquilino: txt(c['Inquilino']),
      aluguel: Number(c['Aluguel Mensal']) || 0, deposito: Number(c['Security Deposit']) || 0,
      inicio: iso(c['Início do Contrato']), fim: iso(c['Fim do Contrato']), mortgage: Number(c['Mortgage Mensal']) || 0,
      seguradora: txt(c['Seguradora']), vigSeguro: iso(c['Vigência do Seguro']), valorSeguro: Number(c['Valor do Seguro']) || 0,
      perSeguro: txt(c['Periodicidade do Seguro']), obs: txt(c['Observações']), ordem: Number(c['Ordem']) || 99 }))
      .filter(c => c.addr).sort((a, b) => a.ordem - b.ordem || a.addr.localeCompare(b.addr));
    const receb = (RT.recebimentos || []).map(r => ({ addr: txt(r['Endereço']), comp: txt(r['Competência']), dataPag: iso(r['Data do Pagamento']),
      aluguel: Number(r['Valor do Aluguel']) || 0, multa: Number(r['Multa']) || 0, total: Number(r['Total Recebido']) || 0,
      status: txt(r['Status']), obs: txt(r['Observações']), lancado: iso(r['Carimbo de data/hora']), linha: r._row }))
      .filter(r => noAno(r.comp)).sort((a, b) => a.comp.localeCompare(b.comp) || a.addr.localeCompare(b.addr));
    const manut = (RT.manutencao || []).map(m => ({ addr: txt(m['Endereço']), data: iso(m['Data de Conclusão']), comp: txt(m['Competência']),
      tipo: txt(m['Tipo de Serviço']), desc: txt(m['Descrição do Serviço']), empresa: txt(m['Empresa Subcontratada']),
      contato: txt(m['Contato do Subcontratado']), valor: Number(m['Valor do Serviço']) || 0, status: txt(m['Status Pagamento']),
      link: txt(m['Anexar Invoice']), lancado: iso(m['Carimbo de data/hora']), linha: m._row }))
      .filter(m => noAno(m.comp || m.data)).sort((a, b) => (a.data || '').localeCompare(b.data || '') || a.addr.localeCompare(b.addr));
    const agua = (RT.custos || []).map(c => ({ addr: txt(c['Endereço']), comp: txt(c['Competência']), tipo: txt(c['Tipo']), desc: txt(c['Descrição']),
      valor: Number(c['Valor']) || 0, dataPag: iso(c['Data do Pagamento']), pagador: txt(c['Pagador']), statusRep: txt(c['Status Repasse']),
      dataRep: iso(c['Data do Repasse']), obs: txt(c['Observações']), linha: c._row }))
      .filter(c => noAno(c.comp)).sort((a, b) => a.comp.localeCompare(b.comp) || a.addr.localeCompare(b.addr));
    const hist = (RT.historico || []).filter(h => !/TESTE/i.test(h['Inquilino'])).map(h => ({ addr: txt(h['Endereço']), inquilino: txt(h['Inquilino']),
      inicio: iso(h['Início do Contrato']), fim: iso(h['Fim do Contrato']), encerrado: iso(h['Encerrado em']), motivo: txt(h['Motivo']) }));

    return { ano, linhas, obras, obrasOutroAno, ajustes, casas, receb, manut, agua, hist, dwReais: dwObras.filter(o => comLinha.has(o.addr)).map(o => o.addr), dwTeste };
  }

  // passa para o inglês o que a equipe digitou (guarda o original onde a regra precisa dele)
  function traduzir(R) {
    return {
      ...R,
      linhas: R.linhas.map(l => {
        const g = descGerada(l.desc);
        return { ...l, tipoPT: l.tipo, tipo: TIPO_EN[l.tipo] || l.tipo, descPT: l.desc, desc: g !== null ? g : T(l.desc),
          quem: T(l.quem), cliente: T(l.cliente), status: E(l.status), origem: origemEN(l.origem) };
      }),
      obras: R.obras.map(o => ({ ...o, clientePT: o.cliente, escopo: T(o.escopo), cliente: T(o.cliente), finalizada: E(o.finalizada) })),
      casas: R.casas.map(c => ({ ...c, status: E(c.status), perSeguro: E(c.perSeguro), obs: T(c.obs) })),
      receb: R.receb.map(r => ({ ...r, obsPT: r.obs, status: E(r.status), obs: T(r.obs) })),
      manut: R.manut.map(m => ({ ...m, tipo: T(m.tipo), desc: T(m.desc), status: E(m.status) })),
      agua: R.agua.map(a => ({ ...a, desc: T(a.desc), pagador: E(a.pagador), statusRep: E(a.statusRep), obs: T(a.obs) })),
      hist: R.hist.map(h => ({ ...h, motivo: E(h.motivo) })),
    };
  }

  // ═══════════════════ PLANILHA ═══════════════════
  const FONT = 'Arial';
  const NAVY = 'FF1F3A5F', ZEBRA = 'FFF3F6FA', TOTAL = 'FFE4EAF2', GRAY = 'FF5F6B7A', LINK = 'FF0563C1';
  const MONEY = '$#,##0.00;($#,##0.00);"-"';
  const HRS = '#,##0.00;(#,##0.00);"-"';
  const DATE = 'mm/dd/yyyy';
  const PCT = '0.0%;(0.0%);"-"';
  const thin = { style: 'thin', color: { argb: 'FFD0D7E2' } };
  const H = 4, D0 = 5;
  const q = s => "'" + s.replace(/'/g, "''") + "'";
  const L = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const toDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
  const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };

  function montarPlanilha(ExcelJS, base, opts) {
    const escopo = opts.escopo || 'ambos';
    const comAluguel = escopo !== 'obras', comObras = escopo !== 'aluguel';
    const hoje = iso(opts.hoje || new Date());
    const ano = base.ano;
    const B = traduzir(base);
    const MESES = Array.from({ length: 12 }, (_, i) => ano + '-' + String(i + 1).padStart(2, '0'));

    const wb = new ExcelJS.Workbook();
    wb.creator = 'NJR Bathrooms';
    wb.created = opts.hoje || new Date();
    wb.calcProperties = { fullCalcOnLoad: true };

    function titulo(ws, t, sub) {
      ws.getCell('A1').value = t;
      ws.getCell('A1').font = { name: FONT, size: 14, bold: true, color: { argb: NAVY } };
      ws.getCell('A2').value = sub;
      ws.getCell('A2').font = { name: FONT, size: 9, italic: true, color: { argb: GRAY } };
    }
    function cabecalho(ws, row, cols) {
      const r = ws.getRow(row);
      cols.forEach((c, i) => {
        const cell = r.getCell(i + 1);
        cell.value = c.h;
        cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = { top: thin, left: thin, bottom: thin, right: thin };
        ws.getColumn(i + 1).width = c.w;
      });
      r.height = 32;
    }
    function linha(ws, rowNum, cols, vals, zebra) {
      const r = ws.getRow(rowNum);
      cols.forEach((c, i) => {
        const cell = r.getCell(i + 1);
        let v = vals[i];
        if (typeof v === 'function') v = { formula: v(rowNum) };
        if (c.t === 'date') v = toDate(v);
        if (c.t === 'link' && v) {
          const first = String(v).split(',')[0].trim();
          v = /^https?:\/\//.test(first) ? { text: String(v), hyperlink: first } : String(v);
        }
        if (v === '' || v === undefined) v = null;
        cell.value = v;
        cell.font = { name: FONT, size: 10, ...(c.t === 'link' && v ? { color: { argb: LINK }, underline: true } : {}) };
        if (c.t === 'money') cell.numFmt = MONEY;
        if (c.t === 'hrs') cell.numFmt = HRS;
        if (c.t === 'date') cell.numFmt = DATE;
        if (c.t === 'pct') cell.numFmt = PCT;
        cell.alignment = { vertical: 'top', wrapText: c.wrap === true, horizontal: c.t === 'date' || c.center ? 'center' : undefined };
        cell.border = { bottom: thin };
        if (zebra) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA } };
      });
    }
    function linhaTotal(ws, rowNum, cols, vals) {
      const r = ws.getRow(rowNum);
      cols.forEach((c, i) => {
        const cell = r.getCell(i + 1);
        let v = vals[i];
        if (typeof v === 'function') v = { formula: v(rowNum) };
        cell.value = v === undefined || v === '' ? null : v;
        cell.font = { name: FONT, size: 10, bold: true };
        if (c.t === 'money') cell.numFmt = MONEY;
        if (c.t === 'hrs') cell.numFmt = HRS;
        if (c.t === 'pct') cell.numFmt = PCT;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL } };
        cell.border = { top: { style: 'medium', color: { argb: NAVY } }, bottom: { style: 'medium', color: { argb: NAVY } } };
      });
    }
    function detalhe(nome, tit, sub, cols, rows, o = {}) {
      const ws = wb.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: H, xSplit: o.xSplit || 0 }] });
      titulo(ws, tit, sub);
      cabecalho(ws, H, cols);
      rows.forEach((vals, i) => linha(ws, D0 + i, cols, vals, i % 2 === 1));
      const last = D0 + Math.max(rows.length, 1) - 1;
      const r3 = ws.getRow(3);
      r3.getCell(1).value = 'Total of visible rows (follows the filter):';
      r3.getCell(1).font = { name: FONT, size: 10, bold: true, color: { argb: NAVY } };
      cols.forEach((c, i) => {
        if (c.sum) {
          const cell = r3.getCell(i + 1);
          cell.value = { formula: `SUBTOTAL(9,${L(i)}${D0}:${L(i)}${last})` };
          cell.numFmt = c.t === 'hrs' ? HRS : MONEY;
          cell.font = { name: FONT, size: 10, bold: true, color: { argb: NAVY } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL } };
        }
      });
      ws.autoFilter = { from: { row: H, column: 1 }, to: { row: last, column: cols.length } };
      return { ws, last, col: k => L(cols.findIndex(c => c.k === k)) };
    }

    // ═══ notas (casos que o contador precisa saber) ═══
    const casaDaObra = o => {
      const m = /^(\d+)\s+(\S+)/.exec(o.addr); if (!m) return null;
      return B.casas.find(c => { const k = /^(\d+)\s+(\S+)/.exec(c.addr); return k && k[1] === m[1] && lev(k[2].toLowerCase(), m[2].toLowerCase()) <= 2; }) || null;
    };
    const custoNoAno = addr => soma(B.linhas.filter(l => l.addr === addr).map(l => l.custo));
    const obsObra = {}, obsLinha = new Map(), obsManut = {}, duplicadas = [], obrasDoDono = [];
    B.obras.forEach(o => {
      const casa = casaDaObra(o);
      if (casa) {
        obrasDoDono.push(o.addr);
        // casa cada lançamento da obra com uma manutenção da casa de mesmo valor, nos meses da obra
        const linhasObra = B.linhas.filter(l => l.addr === o.addr);
        const meses = new Set(linhasObra.map(l => l.data.slice(0, 7)));
        const livres = B.manut.filter(m => m.addr === casa.addr && meses.has(m.comp));
        const parLinhas = [], parMan = [], soObra = [];
        linhasObra.forEach(l => { const i = livres.findIndex(m => Math.abs(m.valor - l.custo) < 0.005); if (i >= 0) { parLinhas.push(l); parMan.push(livres.splice(i, 1)[0]); } else soObra.push(l); });
        const valorDup = soma(parMan.map(m => m.valor)), valorSo = soma(soObra.map(l => l.custo));
        const dts = soObra.map(l => l.data).sort(), soMO = soObra.length && soObra.every(l => l.horas > 0);
        if (valorDup > 0.005) {
          const resto = valorSo > 0.005 ? fmt$(valorSo) + ' of ' + (soMO ? 'labor' : 'costs') + ' (' + usDate(dts[0]) + (dts.length > 1 && dts[dts.length - 1] !== dts[0] ? '–' + usDate(dts[dts.length - 1]) : '') + ')' : '';
          obsObra[o.addr] = 'Renovation of NJR’s own rental property ' + casa.addr + '. ' + fmt$(valorDup) + ' of it is also in "Rentals - Maintenance": count that once, as a rental property expense.' +
            (resto ? ' The other ' + resto + ' is only here so far.' : '');
          parLinhas.forEach(l => obsLinha.set(l, 'Same expense also entered in "Rentals - Maintenance" (' + casa.addr + ').'));
          soObra.forEach(l => obsLinha.set(l, 'Not in "Rentals - Maintenance": only in the jobs dashboard so far.'));
          parMan.forEach(m => { obsManut[m.linha] = 'Same expense also entered in the jobs dashboard (job "' + o.addr + '").'; });
          const ms = [...meses].sort();
          const mesTxt = c => MES_LONGO[+c.slice(5) - 1] + ' ' + c.slice(0, 4);
          duplicadas.push({ obra: o.addr, casa: casa.addr, valor: valorDup, resto, quando: ms.length > 1 ? mesTxt(ms[0]) + ' to ' + mesTxt(ms[ms.length - 1]) : mesTxt(ms[0]) });
        } else {
          obsObra[o.addr] = 'Job at an NJR rental property (' + casa.addr + '): check whether these costs are also in "Rentals - Maintenance".';
        }
      } else if (OBRA_DO_DONO({ cliente: o.clientePT })) {
        obrasDoDono.push(o.addr);
        obsObra[o.addr] = 'Owner’s own home (client entered as "Nilmar"' + (o.combinado === 1 ? ', $1 agreed price' : '') + '): not a client job.';
      } else if (!o.combinado) {
        obsObra[o.addr] = 'No agreed price in the dashboard: revenue and profit for this job are incomplete.';
      } else if (o.combinado === 1) {
        obsObra[o.addr] = '$1 agreed price in the dashboard (placeholder, not the real price).';
      }
    });
    const notaLinha = l => {
      const n = [];
      if (obsLinha.has(l)) n.push(obsLinha.get(l));
      if (/hotel|janta/i.test(l.descPT)) n.push('Travel expense (hotel/meals) entered as material.');
      if (/^est[ií]mulo/i.test(l.descPT)) n.push('Employee incentive entered as material (not a material purchase).');
      if (l.custo < 0) n.push('Negative amount: material returned (credit).');
      return n.join(' ');
    };
    const naoMaterial = B.linhas.filter(l => /hotel|janta|^est[ií]mulo/i.test(l.descPT));

    const wsLeia = wb.addWorksheet('Read Me');

    // ═══════════════════ RENTALS ═══════════════════
    let wsAlRes, dRec, dMan, dAgua;
    if (comAluguel) {
      const colsRec = [
        { k: 'addr', h: 'Property', w: 38 }, { k: 'comp', h: 'Rent month', w: 11, center: true },
        { k: 'dataPag', h: 'Payment date', w: 12, t: 'date' }, { k: 'aluguel', h: 'Rent ($)', w: 13, t: 'money', sum: true },
        { k: 'multa', h: 'Late fee ($)', w: 11, t: 'money', sum: true }, { k: 'total', h: 'Total received ($)', w: 14, t: 'money', sum: true },
        { k: 'status', h: 'Payment status', w: 24, wrap: true }, { k: 'obs', h: 'Notes', w: 44, wrap: true }, { k: 'lancado', h: 'Entered in app on', w: 12, t: 'date' },
      ];
      const colsMan = [
        { k: 'addr', h: 'Property', w: 38 }, { k: 'data', h: 'Completion date', w: 12, t: 'date' },
        { k: 'comp', h: 'Month', w: 10, center: true }, { k: 'tipo', h: 'Service type', w: 24, wrap: true },
        { k: 'desc', h: 'Service description', w: 30, wrap: true }, { k: 'empresa', h: 'Vendor (company or person)', w: 28, wrap: true },
        { k: 'contato', h: 'Vendor contact', w: 14 }, { k: 'valor', h: 'Amount ($)', w: 13, t: 'money', sum: true },
        { k: 'status', h: 'Payment status', w: 11, center: true }, { k: 'link', h: 'Invoice / receipt (link)', w: 40, t: 'link' },
        { k: 'lancado', h: 'Entered in app on', w: 12, t: 'date' }, { k: 'obs', h: 'Note', w: 42, wrap: true },
      ];
      const colsAgua = [
        { k: 'addr', h: 'Property', w: 38 }, { k: 'comp', h: 'Bill month', w: 10, center: true },
        { k: 'desc', h: 'Description', w: 32, wrap: true }, { k: 'valor', h: 'Bill amount ($)', w: 13, t: 'money', sum: true },
        { k: 'dataPag', h: 'Bill paid on', w: 12, t: 'date' },
        { k: 'pagador', h: 'Who bears the cost', w: 13, center: true },
        { k: 'reemb', h: 'Reimbursed by tenant ($)', w: 15, t: 'money', sum: true },
        { k: 'statusRep', h: 'Reimbursement status', w: 14, center: true }, { k: 'dataRep', h: 'Reimbursed on', w: 12, t: 'date' },
        { k: 'obs', h: 'Notes', w: 30, wrap: true },
      ];
      wsAlRes = wb.addWorksheet('Rentals - Summary', { views: [{ state: 'frozen', ySplit: 4, xSplit: 1 }] });
      dRec = detalhe('Rentals - Rent Received', 'Rent received — one row per payment',
        'Source: NJR rentals app, Rent payments. Year ' + ano + ', by rent month.', colsRec,
        B.receb.map(r => [r.addr, r.comp, r.dataPag, r.aluguel, r.multa, n => `D${n}+E${n}`, r.status, r.obs, r.lancado]), { xSplit: 1 });
      dMan = detalhe('Rentals - Maintenance', 'Rental property maintenance — one row per service',
        'Source: NJR rentals app, Maintenance. Includes materials bought for the property (vendor "Cost of materials").', colsMan,
        B.manut.map(m => [m.addr, m.data, m.comp, m.tipo, m.desc, m.empresa, m.contato, m.valor, m.status, m.link, m.lancado, obsManut[m.linha] || '']), { xSplit: 1 });
      dAgua = detalhe('Rentals - Water', 'Water bills — NJR pays every bill to the utility',
        'Who bears the cost = Owner (NJR): NJR absorbs it. = Tenant: NJR pays and the tenant reimburses (column G, once the reimbursement was received).', colsAgua,
        B.agua.map(a => [a.addr, a.comp, a.desc, a.valor, a.dataPag, a.pagador, n => `IF(AND(F${n}="Tenant",H${n}="Paid"),D${n},0)`, a.statusRep, a.dataRep, a.obs]), { xSplit: 1 });

      // --- Properties ---
      const wsCasas = wb.addWorksheet('Rentals - Properties', { views: [{ state: 'frozen', ySplit: 4, xSplit: 1 }] });
      titulo(wsCasas, 'Rental properties', 'As of ' + usDate(hoje) +
        '. Security deposits are tenant money held by NJR, not income. Monthly mortgage is the amount on file: mortgage payments are not recorded in the app.');
      const colsCasa = [
        { k: 'addr', h: 'Property', w: 38 }, { k: 'status', h: 'Current status', w: 11, center: true }, { k: 'inq', h: 'Current tenant', w: 34, wrap: true },
        { k: 'aluguel', h: 'Monthly rent ($)', w: 13, t: 'money' }, { k: 'dep', h: 'Security deposit ($)', w: 13, t: 'money' },
        { k: 'ini', h: 'Lease start', w: 12, t: 'date' }, { k: 'fim', h: 'Lease end', w: 12, t: 'date' },
        { k: 'mort', h: 'Monthly mortgage ($)', w: 13, t: 'money' }, { k: 'seg', h: 'Insurer', w: 16 },
        { k: 'vig', h: 'Insurance expires', w: 12, t: 'date' }, { k: 'vseg', h: 'Insurance premium ($)', w: 13, t: 'money' },
        { k: 'pseg', h: 'Premium frequency', w: 12, center: true }, { k: 'obs', h: 'Notes', w: 30, wrap: true },
      ];
      cabecalho(wsCasas, 4, colsCasa);
      B.casas.forEach((c, i) => linha(wsCasas, 5 + i, colsCasa, [c.addr, c.status, c.inquilino, c.aluguel, c.deposito, c.inicio, c.fim, c.mortgage,
        c.seguradora, c.vigSeguro, c.valorSeguro, c.perSeguro, c.obs], i % 2 === 1));
      const rH = 5 + B.casas.length + 2;
      wsCasas.getCell('A' + rH).value = 'Previous tenants';
      wsCasas.getCell('A' + rH).font = { name: FONT, size: 12, bold: true, color: { argb: NAVY } };
      const hr = wsCasas.getRow(rH + 1);
      ['Property', '', 'Tenant', 'Lease start', 'Lease end', 'Moved out on', 'Reason'].forEach((h, i) => {
        const cell = hr.getCell(i + 1); cell.value = h || null;
        cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });
      hr.height = 28;
      const colsHist = [{ k: 'a' }, { k: 'b' }, { k: 'c', wrap: true }, { k: 'd', t: 'date' }, { k: 'e', t: 'date' }, { k: 'f', t: 'date' }, { k: 'g' }];
      B.hist.forEach((h, i) => linha(wsCasas, rH + 2 + i, colsHist, [h.addr, '', h.inquilino, h.inicio, h.fim, h.encerrado, h.motivo], i % 2 === 1));

      // --- Rentals summary ---
      const ws = wsAlRes;
      titulo(ws, 'Rental properties — summary by property, ' + ano, 'Formulas over the Rent Received, Maintenance and Water tabs. Net = total received + water reimbursed − maintenance − water. Mortgage is not included: payments are not recorded in the app.');
      const R = `${q('Rentals - Rent Received')}!`, M = `${q('Rentals - Maintenance')}!`, A = `${q('Rentals - Water')}!`;
      const rg = (pfx, d, col) => `${pfx}$${col}$${D0}:$${col}$${d.last}`;
      const cols = [
        { k: 'addr', h: 'Property', w: 38 }, { k: 'st', h: 'Current status', w: 11, center: true }, { k: 'al', h: 'Monthly rent ($)', w: 13, t: 'money' },
        { k: 'rec', h: 'Rent received ($)', w: 14, t: 'money' }, { k: 'mul', h: 'Late fees received ($)', w: 13, t: 'money' },
        { k: 'tot', h: 'Total received ($)', w: 14, t: 'money' }, { k: 'man', h: 'Maintenance ($)', w: 14, t: 'money' },
        { k: 'agua', h: 'Water paid by NJR ($)', w: 14, t: 'money' }, { k: 'reemb', h: 'Water reimbursed by tenants ($)', w: 15, t: 'money' },
        { k: 'res', h: 'Net ($)', w: 15, t: 'money' },
      ];
      cabecalho(ws, 4, cols);
      ws.getRow(4).height = 45;
      const first = 5;
      B.casas.forEach((c, i) => {
        linha(ws, first + i, cols, [c.addr, c.status, c.aluguel,
          n => `SUMIFS(${rg(R, dRec, dRec.col('aluguel'))},${rg(R, dRec, 'A')},$A${n})`,
          n => `SUMIFS(${rg(R, dRec, dRec.col('multa'))},${rg(R, dRec, 'A')},$A${n})`,
          n => `D${n}+E${n}`,
          n => `SUMIFS(${rg(M, dMan, dMan.col('valor'))},${rg(M, dMan, 'A')},$A${n})`,
          n => `SUMIFS(${rg(A, dAgua, dAgua.col('valor'))},${rg(A, dAgua, 'A')},$A${n})`,
          n => `SUMIFS(${rg(A, dAgua, dAgua.col('reemb'))},${rg(A, dAgua, 'A')},$A${n})`,
          n => `F${n}+I${n}-G${n}-H${n}`], i % 2 === 1);
      });
      const lastC = first + Math.max(B.casas.length, 1) - 1, tr = lastC + 1;
      linhaTotal(ws, tr, cols, ['Total', '', '', ...['D', 'E', 'F', 'G', 'H', 'I', 'J'].map(c => () => `SUM(${c}${first}:${c}${lastC})`)]);
      ws.__totRow = tr;

      // meses sem aluguel lançado (no ano corrente, só até o mês atual)
      const ultimoMes = ano < hoje.slice(0, 4) ? 12 : ano === hoje.slice(0, 4) ? +hoje.slice(5, 7) : 0;
      const semAluguel = B.casas.map(c => {
        const tem = new Set(B.receb.filter(r => r.addr === c.addr).map(r => r.comp));
        const falta = MESES.slice(0, ultimoMes).filter(m => !tem.has(m)).map(m => MES_EN[+m.slice(5) - 1]);
        return falta.length && falta.length < ultimoMes ? c.addr.split(',')[0] + (/\(([^)]+)\)\s*$/.exec(c.addr) ? ' (' + /\(([^)]+)\)\s*$/.exec(c.addr)[1] + ')' : '') + ': ' + falta.join(', ') : '';
      }).filter(Boolean);

      const matriz = (r0, tit, nota, pfx, d, colVal, colComp) => {
        ws.getCell('A' + r0).value = tit;
        ws.getCell('A' + r0).font = { name: FONT, size: 12, bold: true, color: { argb: NAVY } };
        ws.getCell('A' + (r0 + 1)).value = nota;
        ws.getCell('A' + (r0 + 1)).font = { name: FONT, size: 9, italic: true, color: { argb: GRAY } };
        const mc = [{ k: 'addr', h: 'Property', w: 38 }, ...MESES.map((m, j) => ({ k: m, h: MES_EN[j], w: 11, t: 'money' })), { k: 't', h: 'Total ' + ano + ' ($)', w: 13, t: 'money' }];
        const hrow = r0 + 2;
        const rr = ws.getRow(hrow);
        mc.forEach((c, i) => {
          const cell = rr.getCell(i + 1); cell.value = c.h; if ((ws.getColumn(i + 1).width || 9) < c.w) ws.getColumn(i + 1).width = c.w;
          cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        });
        rr.height = 22;
        const lastCol = L(mc.length - 2);
        B.casas.forEach((c, i) => {
          linha(ws, hrow + 1 + i, mc, [c.addr, ...MESES.map(m => n => `SUMIFS(${rg(pfx, d, colVal)},${rg(pfx, d, 'A')},$A${n},${rg(pfx, d, colComp)},"${m}")`),
            n => `SUM(B${n}:${lastCol}${n})`], i % 2 === 1);
        });
        const f = hrow + 1, l = hrow + Math.max(B.casas.length, 1);
        linhaTotal(ws, l + 1, mc, ['Total', ...mc.slice(1).map((c, j) => () => `SUM(${L(j + 1)}${f}:${L(j + 1)}${l})`)]);
        return l + 1;
      };
      let r = tr + 3;
      const fimRec = matriz(r, 'Rent received by month — ' + ano, 'By rent month.' + (semAluguel.length ? ' No rent recorded — ' + semAluguel.join('; ') + '.' : ''),
        R, dRec, dRec.col('total'), dRec.col('comp'));
      r = fimRec + 3;
      matriz(r, 'Maintenance by month — ' + ano, 'By the month the service was completed.', M, dMan, dMan.col('valor'), dMan.col('comp'));
    }

    // ═══════════════════ JOBS ═══════════════════
    const TIPOS = {
      mo: 'Labor', dw: 'Labor (drywall day rate)', mat: 'Materials', njr: 'Materials bought by employee (paid by NJR)',
      reemb: 'Materials bought by employee (reimbursed)', extra: 'Extra materials (billed to client)', sub: 'Subcontractor',
    };
    let wsObRes, dDet;
    if (comObras) {
      const colsDet = [
        { k: 'tipo', h: 'Cost type', w: 26, wrap: true }, { k: 'data', h: 'Date', w: 11, t: 'date' },
        { k: 'addr', h: 'Job address', w: 36, wrap: true }, { k: 'cliente', h: 'Client', w: 20, wrap: true },
        { k: 'desc', h: 'Description', w: 34, wrap: true }, { k: 'quem', h: 'Employee / subcontractor', w: 22, wrap: true },
        { k: 'empresa', h: 'NJR company / paid by', w: 18, wrap: true }, { k: 'horas', h: 'Hours', w: 8, t: 'hrs', sum: true },
        { k: 'rate', h: 'Rate ($/h)', w: 9, t: 'money' }, { k: 'custo', h: 'Cost ($)', w: 13, t: 'money', sum: true },
        { k: 'cobrado', h: 'Billed to client ($)', w: 13, t: 'money', sum: true }, { k: 'status', h: 'Payment status', w: 11, center: true },
        { k: 'link', h: 'Receipt / invoice (link)', w: 36, t: 'link' }, { k: 'origem', h: 'Source in dashboard', w: 24 }, { k: 'obs', h: 'Note', w: 40, wrap: true },
      ];
      wsObRes = wb.addWorksheet('Jobs - Summary', { views: [{ state: 'frozen', ySplit: 4, xSplit: 1 }] });
      dDet = detalhe('Jobs - Detail', 'Job costs — one row per entry',
        'Source: NJR jobs dashboard (hours log, material purchases, subcontractors and drywall). Entries dated in ' + ano + '. Labor = hours × the employee’s hourly rate in effect on that date.', colsDet,
        B.linhas.map(l => [l.tipo, l.data, l.addr, l.cliente, l.desc, l.quem, l.empresa, l.horas, l.rate,
          l.tipo === TIPOS.mo ? (n => `H${n}*I${n}`) : l.custo, l.cobrado, l.status, l.link, l.origem, notaLinha(l)]));
      const ws = wsObRes;
      titulo(ws, 'Jobs — summary by job, ' + ano, 'Costs are formulas over "Jobs - Detail". Revenue = agreed price in the dashboard + billed extras (price agreed with the client, not cash received: invoices and payments are tracked in Joist).');
      const P = `${q('Jobs - Detail')}!`;
      const rg = col => `${P}$${col}$${D0}:$${col}$${dDet.last}`;
      const cA = rg('C'), cT = rg('A');
      const sumT = (col, tipo, n) => `SUMIFS(${rg(col)},${cA},$A${n},${cT},"${tipo}")`;
      const cols = [
        { k: 'addr', h: 'Job address', w: 38, wrap: true }, { k: 'cli', h: 'Client', w: 22, wrap: true }, { k: 'id', h: 'Client ID', w: 8, center: true },
        { k: 'esc', h: 'Scope', w: 28, wrap: true }, { k: 'ini', h: 'Planned start', w: 11, t: 'date' }, { k: 'fin', h: 'Completed', w: 11, center: true },
        { k: 'dtf', h: 'Completion date', w: 11, t: 'date' }, { k: 'comb', h: 'Agreed price ($)', w: 13, t: 'money' },
        { k: 'se', h: 'Extra services billed ($)', w: 12, t: 'money' }, { k: 'mec', h: 'Extra materials billed ($)', w: 12, t: 'money' },
        { k: 'rec', h: 'Total revenue ($)', w: 13, t: 'money' }, { k: 'hrs', h: 'Hours worked', w: 12, t: 'hrs' },
        { k: 'mo', h: 'Labor ($)', w: 13, t: 'money' }, { k: 'mat', h: 'Materials ($)', w: 13, t: 'money' },
        { k: 'reemb', h: 'Materials bought by employees — reimbursed ($)', w: 15, t: 'money' },
        { k: 'mex', h: 'Extra materials — cost ($)', w: 12, t: 'money' }, { k: 'sub', h: 'Subcontractors ($)', w: 15, t: 'money' },
        { k: 'ct', h: 'Total cost ($)', w: 13, t: 'money' }, { k: 'luc', h: 'Profit ($)', w: 13, t: 'money' }, { k: 'mg', h: 'Margin (%)', w: 13, t: 'pct' }, { k: 'obs', h: 'Note', w: 48, wrap: true },
      ];
      cabecalho(ws, 4, cols);
      ws.getRow(4).height = 58;
      const first = 5;
      B.obras.forEach((o, i) => {
        linha(ws, first + i, cols, [o.addr, o.cliente, o.idCliente, o.escopo, o.inicio, o.finalizada, o.dtFinal, o.combinado, o.servExtra,
          n => sumT('K', TIPOS.extra, n), n => `H${n}+I${n}+J${n}`,
          n => `SUMIFS(${rg('H')},${cA},$A${n})`,
          n => `${sumT('J', TIPOS.mo, n)}+${sumT('J', TIPOS.dw, n)}`,
          n => `${sumT('J', TIPOS.mat, n)}+${sumT('J', TIPOS.njr, n)}`,
          n => sumT('J', TIPOS.reemb, n), n => sumT('J', TIPOS.extra, n), n => sumT('J', TIPOS.sub, n),
          n => `SUM(M${n}:Q${n})`, n => `K${n}-R${n}`, n => `IF(K${n}>0,S${n}/K${n},"")`, obsObra[o.addr] || ''], i % 2 === 1);
      });
      const last = first + Math.max(B.obras.length, 1) - 1, tr = last + 1;
      linhaTotal(ws, tr, cols, ['Total', '', '', '', '', '', '', ...'HIJKLMNOPQRS'.split('').map(c => () => `SUM(${c}${first}:${c}${last})`), n => `IF(K${n}>0,S${n}/K${n},"")`]);
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: cols.length } };
      ws.__totRow = tr;
    }

    // ═══════════════════ READ ME ═══════════════════
    {
      const ws = wsLeia;
      ws.getColumn(1).width = 42; ws.getColumn(2).width = 18; ws.getColumn(3).width = 90;
      ws.getCell('A1').value = 'NJR Bathrooms — accounting report ' + ano;
      ws.getCell('A1').font = { name: FONT, size: 16, bold: true, color: { argb: NAVY } };
      const conteudo = comAluguel && comObras ? 'rental properties and jobs' : comObras ? 'jobs only' : 'rental properties only';
      ws.getCell('A2').value = 'Contents: ' + conteudo + '. Generated on ' + usDate(hoje) + ' from NJR’s apps (jobs dashboard and rentals app). Amounts in US dollars; dates are mm/dd/yyyy.';
      ws.getCell('A2').font = { name: FONT, size: 10, italic: true, color: { argb: GRAY } };
      let r = 4;
      const sec = t => { ws.getCell('A' + r).value = t; ws.getCell('A' + r).font = { name: FONT, size: 12, bold: true, color: { argb: NAVY } }; r++; };
      const kv = (a, f, fmt, c) => {
        ws.getCell('A' + r).value = a; ws.getCell('A' + r).font = { name: FONT, size: 10 };
        const cb = ws.getCell('B' + r); cb.value = f; cb.font = { name: FONT, size: 10, bold: true }; if (fmt) cb.numFmt = fmt;
        if (c) { ws.getCell('C' + r).value = c; ws.getCell('C' + r).font = { name: FONT, size: 9, color: { argb: GRAY } }; }
        r++;
      };
      const txtl = (a, c) => {
        ws.getCell('A' + r).value = a; ws.getCell('A' + r).font = { name: FONT, size: 10, bold: !!c };
        if (c) { ws.mergeCells(`B${r}:C${r}`); ws.getCell('B' + r).value = c; ws.getCell('B' + r).font = { name: FONT, size: 10 };
          ws.getCell('B' + r).alignment = { wrapText: true, vertical: 'top' }; ws.getCell('A' + r).alignment = { vertical: 'top', wrapText: true };
          ws.getRow(r).height = Math.max(15, Math.ceil(c.length / 120) * 14);
        }
        r++;
      };
      const alerta = (a, c) => { const r0 = r; txtl(a, c); ['A', 'B'].forEach(k => { ws.getCell(k + r0).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4CC' } }; }); };

      const alertas = [];
      duplicadas.forEach(d => alertas.push(['Same expense in both databases', 'The renovation of ' + d.casa + ' (' + d.quando + ') is in both databases: as the job "' + d.obra + '" in the jobs dashboard and as maintenance of the property in the rentals app. ' + fmt$(d.valor) + ' of it is the same spending entered twice: count it once, as a rental property expense.' +
        (d.resto ? ' The job also has ' + d.resto + ' that is only in the jobs dashboard so far.' : '') + ' The rows are marked in the Note column.']));
      if (comObras) {
        if (obrasDoDono.length) {
          const desc = obrasDoDono.map(a => {
            const o = B.obras.find(x => x.addr === a), casa = casaDaObra(o);
            return '"' + a + '" (' + (casa ? 'rental property ' + casa.addr : 'owner’s home; client entered as "Nilmar"' + (o.combinado === 1 ? ', $1 agreed price' : '')) +
              '; cost in ' + ano + ' ' + fmt$(custoNoAno(a)) + ')';
          });
          alertas.push(['Work at the owner’s properties', 'These jobs are on properties owned by the owner, not client jobs: ' + desc.join('; ') + '.' +
            (B.casas.length ? ' The owner’s rental properties are ' + B.casas.map(c => c.addr).join(' / ') + '.' : '')]);
        }
        if (naoMaterial.length) alertas.push(['Non-material expenses entered as materials', naoMaterial.length + ' rows entered as material purchases are other expenses: ' +
          [[/hotel|janta/i, 'hotel and dinner on out-of-town jobs'], [/^est[ií]mulo/i, 'employee incentives']].map(([re, nome]) => { const v = soma(naoMaterial.filter(l => re.test(l.descPT)).map(l => l.custo)); return v ? nome + ' (' + fmt$(v) + ')' : ''; }).filter(Boolean).join(' and ') +
          '. They are marked in the Note column of "Jobs - Detail".']);
        const n = B.obras.filter(o => !o.combinado).length;
        if (n) alertas.push(['Jobs without an agreed price', n + ' jobs have no agreed price in the dashboard (mostly completed before it had this field, or not entered yet): their revenue shows as zero and their profit as negative. Their costs are complete.']);
      }
      if (alertas.length) { sec('Please note'); alertas.forEach(([a, c]) => alerta(a, c)); r++; }

      sec('Key figures — ' + ano);
      if (comAluguel) {
        const SR = q('Rentals - Summary'), tr = wsAlRes.__totRow;
        kv('Rent received', { formula: `${SR}!F${tr}` }, MONEY, 'rent + late fees, all properties');
        kv('Rental maintenance', { formula: `${SR}!G${tr}` }, MONEY, 'all properties');
        kv('Water paid by NJR', { formula: `${SR}!H${tr}` }, MONEY, 'all water bills NJR paid to the utility, including those tenants pay back');
        kv('Water reimbursed by tenants', { formula: `${SR}!I${tr}` }, MONEY);
      }
      if (comObras) {
        const SJ = q('Jobs - Summary'), tr = wsObRes.__totRow, DJ = q('Jobs - Detail');
        kv('Jobs — total cost', { formula: `${SJ}!R${tr}` }, MONEY, 'labor + materials + reimbursements + extra materials + subcontractors');
        duplicadas.forEach(d => kv('   of which: ' + d.casa.split(',')[0] + ' renovation, also in rentals',
          { formula: `SUMIFS(${DJ}!$J$${D0}:$J$${dDet.last},${DJ}!$C$${D0}:$C$${dDet.last},"${d.obra.replace(/"/g, '""')}",${DJ}!$${dDet.col('obs')}$${D0}:$${dDet.col('obs')}$${dDet.last},"Same expense also entered*")` },
          MONEY, 'already in rental maintenance: do not add again'));
        kv('   Labor', { formula: `${SJ}!M${tr}` }, MONEY);
        kv('   Hours worked', { formula: `${SJ}!L${tr}` }, '#,##0.00');
        kv('   Materials (incl. reimbursements and extras)', { formula: `${SJ}!N${tr}+${SJ}!O${tr}+${SJ}!P${tr}` }, MONEY);
        kv('   Subcontractors', { formula: `${SJ}!Q${tr}` }, MONEY);
        kv('Jobs — agreed price + billed extras', { formula: `${SJ}!K${tr}` }, MONEY, 'agreed with clients, not cash received');
      }
      r++;
      sec('Tabs');
      [
        comAluguel && ['Rentals - Summary', 'One row per property: rent received, late fees, maintenance, water and net. Below it, rent received and maintenance month by month.'],
        comAluguel && ['Rentals - Rent Received', 'Every rent payment: property, rent month, payment date, rent, late fee and notes.'],
        comAluguel && ['Rentals - Maintenance', 'Every maintenance item: property, date, type, description, vendor, amount, payment status and invoice link.'],
        comAluguel && ['Rentals - Water', 'Every water bill paid by NJR, who bears the cost and the tenant reimbursement.'],
        comAluguel && ['Rentals - Properties', 'Property records: tenant, rent, security deposit, lease, mortgage and insurance. Below it, previous tenants.'],
        comObras && ['Jobs - Summary', 'One row per job: client, dates, agreed price, hours, labor, materials, subcontractors, total cost and profit.'],
        comObras && ['Jobs - Detail', 'Every job cost entry: each employee’s hours per day, each material purchase and each subcontract.'],
      ].filter(Boolean).forEach(([a, c]) => txtl(a, c));
      r++;
      sec('How to read the numbers');
      const datas = B.linhas.map(l => l.data).filter(Boolean).sort();
      const nil = B.linhas.filter(l => l.tipo === TIPOS.mo && /nilmar/i.test(l.quem));
      const vencimento = B.receb.some(r => /data do pagamento n[ãa]o informada/i.test(r.obsPT || ''));
      const naoInclui = [];
      if (comObras) {
        naoInclui.push('Weekly payroll bonuses (' + fmt$(soma(B.ajustes.map(a => a.bonif))) + ') and deductions (' + fmt$(soma(B.ajustes.map(a => a.desc))) + ') are not tied to a job and are not included.');
        naoInclui.push('Neither are payroll taxes' + (comAluguel ? ', mortgage payments' : '') + ' or cash received from clients.');
        if (nil.length) naoInclui.push('Labor includes ' + soma(nil.map(l => l.horas)).toFixed(2) + ' h by Nilmar Rebellatto (owner), ' + fmt$(soma(nil.map(l => l.custo))) + ', as the dashboard counts them.');
      } else naoInclui.push('Mortgage payments are not included: they are not recorded in the app.');
      [
        ['Period', 'Year ' + ano + '.' + (comObras ? ' Jobs: entries dated in ' + ano + (datas.length ? ' (' + usDate(datas[0]) + ' to ' + usDate(datas[datas.length - 1]) + ')' : '') + '.' : '') +
          (comAluguel ? ' Rentals: rent by rent month, maintenance by completion month, water by bill month.' : '') +
          (comAluguel && vencimento ? ' When the actual rent payment date was not available, the due date (the 1st) is shown and the Notes column says so.' : '')],
        comObras && ['Labor', 'Hours logged by employees in the app × the employee’s hourly rate in effect on that date (when a rate changed, each day uses that day’s rate). This is the wage cost of the hours; it does not include payroll taxes or benefits.'],
        ['Not in this file', naoInclui.join(' ')],
        comObras && ['Materials', '"Materials" = purchases entered in the material purchases log. "Materials bought by employee" = a purchase an employee made on the job and reported in the daily hours log: either NJR reimbursed the employee (reimbursed) or NJR paid it directly (paid by NJR).'],
        comObras && ['Extra materials', 'Materials NJR bought and billed to the client separately. The cost is in "Cost" and the billed amount in "Billed to client". When no billed amount was entered, the dashboard assumes billed = cost.'],
        comObras && ['Job revenue', 'Agreed price (the "budget" field in the dashboard) + billed extras. This is the price agreed with the client, not cash received: invoices and payments are tracked in Joist.' +
          (B.obrasOutroAno.length ? ' ' + B.obrasOutroAno.length + ' job(s) also have costs in another year: their agreed price and extras are the full amounts, while their costs here are only those dated in ' + ano + '.' : '')],
        comObras && ['NJR company', 'The NJR company selected when the material purchase was entered (NJR Bathrooms, NJR Tile or NJR Drywall and Plaster).'],
        comObras && ['Drywall', (B.dwReais.length ? 'Jobs from the dashboard’s Drywall tab are included as jobs (' + B.dwReais.join('; ') + ').' : 'The dashboard’s Drywall tab has no entries in ' + ano + '.') + (B.dwTeste ? ' Test rows in that tab were left out.' : '')],
        comAluguel && ['Rental water', 'NJR pays every water bill to the utility. "Who bears the cost" says whether NJR absorbs it (Owner) or the tenant pays it back (Tenant); the reimbursement shows in its own column once received. A bill shared by two houses or two units is split equally between them, and a bill that covers several months is spread evenly over those months: the Description column says how each bill was split. Only the months of ' + ano + ' are included.'],
        ['Translation', 'The team enters descriptions, scopes and notes in Portuguese. Known texts were translated for this file; a text entered recently may still appear in Portuguese. Names of people, companies and addresses are as entered.' + (comObras ? ' The "Source in dashboard" column points to the original record.' : '')],
        ['Links', 'Receipts and invoices are stored in NJR’s Google Drive. Links open only for people with access to those folders.'],
        ['Filters', 'Detail tabs have filters on the header row. Row 3 adds up only the visible rows, so it follows the filter (by ' + [comObras && 'job', comAluguel && 'property', comObras && 'cost type', comObras && 'employee', 'month'].filter(Boolean).join(', ') + ').'],
      ].filter(Boolean).forEach(([a, c]) => txtl(a, c));
    }

    wb.eachSheet(ws => { ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 }; });
    return wb;
  }

  // ═══════════════════ RESULTADO DAS FÓRMULAS ═══════════════════
  // Calcula as fórmulas que esta planilha usa (SUM, SUMIFS, SUBTOTAL 9, IF, AND, + − × ÷, comparações)
  // e grava o resultado junto da fórmula. O Excel recalcula ao abrir (fullCalcOnLoad); o resultado
  // gravado é o que aparece onde nada recalcula. Fórmula fora desse conjunto → erro (o teste pega).
  function avaliarFormulas(wb) {
    const folhas = {};
    wb.eachSheet(ws => { folhas[ws.name.toLowerCase()] = ws; });
    const memo = new Map(), faixas = new Map();
    const colNum = s => { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n; };
    const a1 = a => { const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(a); if (!m) throw new Error('Referência inválida: ' + a); return { c: colNum(m[1]), r: +m[2] }; };
    const folhaDe = (nome, atual) => { if (!nome) return atual; const ws = folhas[nome.toLowerCase()]; if (!ws) throw new Error('Aba não encontrada: ' + nome); return ws; };

    function valor(ws, r, c) {
      const k = ws.id + ':' + r + ':' + c;
      if (memo.has(k)) return memo.get(k);
      memo.set(k, 0);  // referência circular vira 0 em vez de laço infinito
      const row = ws.findRow(r), cell = row && row.findCell(c);
      let v = cell ? cell.value : null;
      if (v && typeof v === 'object') {
        if (v instanceof Date) v = v.getTime() / 86400000 + 25569;
        else if ('formula' in v) v = calcular(v.formula, ws);
        else if ('text' in v) v = v.text;
        else if (v.richText) v = v.richText.map(t => t.text).join('');
        else v = null;
      }
      if (v === undefined) v = null;
      memo.set(k, v);
      return v;
    }
    function faixa(sheet, a, b, ws) {
      const s = folhaDe(sheet, ws), p = a1(a), qq = a1(b);
      const k = s.id + '!' + p.r + ':' + p.c + ':' + qq.r + ':' + qq.c;
      if (faixas.has(k)) return faixas.get(k);
      const out = [];
      for (let r = Math.min(p.r, qq.r); r <= Math.max(p.r, qq.r); r++) for (let c = Math.min(p.c, qq.c); c <= Math.max(p.c, qq.c); c++) out.push(valor(s, r, c));
      const res = { faixa: out };
      faixas.set(k, res);
      return res;
    }

    const RE = /\s+|("(?:[^"]|"")*")|((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?[A-Z]{1,3}\$?\d+)(?::(\$?[A-Z]{1,3}\$?\d+))?(?![A-Za-z0-9_(])|([A-Za-z][A-Za-z0-9.]*)\s*\(|(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(<>|<=|>=|[-+*\/&=<>(),])/y;
    function tokens(f) {
      const out = []; RE.lastIndex = 0;
      while (RE.lastIndex < f.length) {
        const i = RE.lastIndex, m = RE.exec(f);
        if (!m || m.index !== i) throw new Error('Fórmula não suportada: ' + f);
        if (m[1] !== undefined) out.push({ t: 'str', v: m[1].slice(1, -1).replace(/""/g, '"') });
        else if (m[3] !== undefined) {
          let sh = m[2] ? m[2].slice(0, -1) : null;
          if (sh && sh[0] === "'") sh = sh.slice(1, -1).replace(/''/g, "'");
          out.push({ t: 'ref', sh, a: m[3], b: m[4] });
        } else if (m[5] !== undefined) out.push({ t: 'fn', v: m[5].toUpperCase() });
        else if (m[6] !== undefined) out.push({ t: 'num', v: parseFloat(m[6]) });
        else if (m[7] !== undefined) out.push({ t: 'op', v: m[7] });
      }
      return out;
    }
    function parse(f) {
      const tk = tokens(f); let p = 0;
      const op = v => tk[p] && tk[p].t === 'op' && tk[p].v === v;
      const opIn = vs => tk[p] && tk[p].t === 'op' && vs.includes(tk[p].v);
      const espera = v => { if (!op(v)) throw new Error('Esperava "' + v + '" em ' + f); p++; };
      const bin = (prox, ops) => () => { let a = prox(); while (opIn(ops)) { const o = tk[p++].v; a = { k: 'bin', o, a, b: prox() }; } return a; };
      const prim = () => {
        const t = tk[p++];
        if (!t) throw new Error('Fórmula incompleta: ' + f);
        if (t.t === 'num' || t.t === 'str') return { k: 'lit', v: t.v };
        if (t.t === 'ref') return { k: 'ref', sh: t.sh, a: t.a, b: t.b };
        if (t.t === 'fn') { const args = []; if (!op(')')) { args.push(cmp()); while (op(',')) { p++; args.push(cmp()); } } espera(')'); return { k: 'fn', nome: t.v, args }; }
        if (t.t === 'op' && t.v === '(') { const e = cmp(); espera(')'); return e; }
        if (t.t === 'op' && t.v === '-') return { k: 'neg', a: prim() };
        if (t.t === 'op' && t.v === '+') return prim();
        throw new Error('Fórmula não suportada: ' + f);
      };
      const mul = bin(prim, ['*', '/']);
      const add = bin(mul, ['+', '-']);
      const cat = bin(add, ['&']);
      const cmp = bin(cat, ['=', '<>', '<', '>', '<=', '>=']);
      const e = cmp();
      if (p < tk.length) throw new Error('Fórmula não suportada: ' + f);
      return e;
    }
    const num = v => v == null || v === '' ? 0 : typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : (isNaN(+v) ? (() => { throw new Error('Texto em conta: ' + v); })() : +v);
    const compara = (a, b) => {
      const tipo = v => v == null ? 'vazio' : typeof v;
      if (tipo(a) === 'vazio') a = typeof b === 'string' ? '' : 0;
      if (tipo(b) === 'vazio') b = typeof a === 'string' ? '' : 0;
      if (typeof a === 'string' && typeof b === 'string') { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
      if (typeof a === 'string') return 1;
      if (typeof b === 'string') return -1;
      return num(a) - num(b);
    };
    const criterio = crit => {
      if (typeof crit === 'number') return v => typeof v === 'number' && v === crit;
      let s = String(crit == null ? '' : crit), o = '=';
      const m = /^(<=|>=|<>|=|<|>)/.exec(s); if (m) { o = m[1]; s = s.slice(m[1].length); }
      if (o !== '=' && o !== '<>') { const n = +s; return v => typeof v === 'number' && (o === '<' ? v < n : o === '>' ? v > n : o === '<=' ? v <= n : v >= n); }
      const rx = new RegExp('^' + s.replace(/~([*?~])|([*?])|([.+^${}()|[\]\\\/])/g, (x, esc, cur, re) => esc ? '\\' + esc : cur ? (cur === '*' ? '[\\s\\S]*' : '[\\s\\S]') : '\\' + re) + '$', 'i');
      const ok = v => rx.test(v == null ? '' : String(v));
      return o === '<>' ? v => !ok(v) : ok;
    };
    const somaArgs = (args, ws) => args.reduce((s, a) => { const v = ev(a, ws); return s + (v && v.faixa ? v.faixa.reduce((t, x) => t + (typeof x === 'number' ? x : 0), 0) : num(v)); }, 0);
    function ev(n, ws) {
      switch (n.k) {
        case 'lit': return n.v;
        case 'neg': return -num(ev(n.a, ws));
        case 'ref': if (n.b) return faixa(n.sh, n.a, n.b, ws); { const s = folhaDe(n.sh, ws), p = a1(n.a); return valor(s, p.r, p.c); }
        case 'bin': {
          const a = ev(n.a, ws), b = ev(n.b, ws);
          switch (n.o) {
            case '+': return num(a) + num(b);
            case '-': return num(a) - num(b);
            case '*': return num(a) * num(b);
            case '/': if (num(b) === 0) throw new Error('Divisão por zero'); return num(a) / num(b);
            case '&': return String(a == null ? '' : a) + String(b == null ? '' : b);
            case '=': return compara(a, b) === 0;
            case '<>': return compara(a, b) !== 0;
            case '<': return compara(a, b) < 0;
            case '>': return compara(a, b) > 0;
            case '<=': return compara(a, b) <= 0;
            case '>=': return compara(a, b) >= 0;
          }
          break;
        }
        case 'fn': {
          const A = n.args;
          switch (n.nome) {
            case 'SUM': return somaArgs(A, ws);
            case 'SUBTOTAL': if (num(ev(A[0], ws)) !== 9) throw new Error('SUBTOTAL só com 9'); return somaArgs(A.slice(1), ws);
            case 'IF': return num(ev(A[0], ws)) !== 0 ? ev(A[1], ws) : (A.length > 2 ? ev(A[2], ws) : false);
            case 'AND': return A.every(a => num(ev(a, ws)) !== 0);
            case 'SUMIFS': {
              const alvo = ev(A[0], ws).faixa;
              const conds = [];
              for (let i = 1; i < A.length; i += 2) {
                const f = ev(A[i], ws).faixa;
                if (f.length !== alvo.length) throw new Error('SUMIFS com faixas de tamanhos diferentes');
                conds.push([f, criterio(ev(A[i + 1], ws))]);
              }
              let s = 0;
              for (let i = 0; i < alvo.length; i++) if (typeof alvo[i] === 'number' && conds.every(([f, ok]) => ok(f[i]))) s += alvo[i];
              return s;
            }
          }
          throw new Error('Função não suportada: ' + n.nome);
        }
      }
      throw new Error('Fórmula não suportada');
    }
    const arvores = new Map();
    function calcular(f, ws) {
      if (!arvores.has(f)) arvores.set(f, parse(f));
      const v = ev(arvores.get(f), ws);
      return v && v.faixa ? (() => { throw new Error('Faixa onde se esperava um valor: ' + f); })() : v;
    }

    let n = 0;
    wb.eachSheet(ws => ws.eachRow(row => row.eachCell(cell => {
      const v = cell.value;
      if (v && typeof v === 'object' && 'formula' in v) {
        let res;
        try { res = valor(ws, row.number, cell.col); } catch (e) { throw new Error(ws.name + '!' + cell.address + ': ' + e.message); }
        if (typeof res === 'number') res = Math.round(res * 1e8) / 1e8;
        cell.value = { formula: v.formula, result: res == null ? 0 : res };
        n++;
      }
    })));
    return n;
  }

  // ═══════════════════ GERAR ═══════════════════
  // ctx = { ExcelJS, DB, PROC, RT, calcAddr, receitaObra, cobradoEff, dwServicos }
  // opts = { escopo: 'ambos'|'obras'|'aluguel', ano: '2026', hoje: Date }
  async function gerar(ctx, opts) {
    const hoje = opts.hoje || new Date();
    const base = montarBase(ctx, opts.ano);
    const wb = montarPlanilha(ctx.ExcelJS, base, { escopo: opts.escopo, hoje });
    const formulas = avaliarFormulas(wb);
    const buffer = await wb.xlsx.writeBuffer();
    const d = iso(hoje);
    const rotulo = opts.escopo === 'obras' ? 'Jobs' : opts.escopo === 'aluguel' ? 'Rentals' : 'Rentals and jobs';
    const nome = 'NJR Bathrooms - Accounting report ' + base.ano + ' - ' + rotulo + ' (' + d.slice(5, 7) + '-' + d.slice(8, 10) + '-' + d.slice(0, 4) + ').xlsx';
    return { buffer, nome, formulas, resumo: { obras: base.obras.length, linhas: base.linhas.length, recebimentos: base.receb.length, manutencoes: base.manut.length, agua: base.agua.length } };
  }

  const api = { gerar, montarBase, montarPlanilha, avaliarFormulas };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NJRContabil = api;
})(typeof window !== 'undefined' ? window : globalThis);
