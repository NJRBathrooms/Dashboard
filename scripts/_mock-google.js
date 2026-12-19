// Google simulado em memória para testar o app de aluguéis sem tocar na conta real:
// planilha (Sheets v4), Drive (pastas, arquivos, upload "resumable" em partes, Range)
// e Gmail (mensagens enviadas ficam guardadas). Substitui api/_google.js no
// require.cache e o fetch global; o resto do servidor (api/_rentals.js etc.) roda de verdade.
//
// Uso: const G = require('./_mock-google').instalar(); … G.planilha, G.drive, G.emails
const path = require('path');
const { Readable } = require('stream');

const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

function instalar(opts = {}) {
  const st = {
    abas: {},                 // título → matriz de valores (linha 0 = cabeçalho)
    ids: {},                  // título → sheetId
    arquivos: {},             // id → { id, name, mimeType, parents, trashed, data }
    permissoes: [],           // { fileId, role, type }
    emails: [],               // texto MIME de cada e-mail enviado
    sessoes: {},              // upload resumable em andamento
    seq: 1,
    hoje: opts.hoje || '2026-12-19 10:00:00',
  };
  const novoId = (p) => p + (st.seq++);

  // ── Sheets ──
  const tit = (range) => { const m = /^'((?:[^']|'')*)'/.exec(range); return m ? m[1].replace(/''/g, "'") : String(range).split('!')[0]; };
  const colIdx = (letras) => letras.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const valor = (v, modo) => {
    if (modo === 'USER_ENTERED' && typeof v === 'string' && v.startsWith("'")) return v.slice(1);
    return v;
  };
  function ler(range) {
    const t = tit(range), m = st.abas[t] || [];
    const sub = range.includes('!') ? range.split('!')[1] : '';
    if (!sub) return m.map((r) => r.slice());
    let mm;
    if ((mm = /^(\d+):(\d+)$/.exec(sub))) return [(m[+mm[1] - 1] || []).slice()];
    if ((mm = /^([A-Z]+)1:([A-Z]+)$/.exec(sub))) { const c = colIdx(mm[1]); return m.map((r) => [r[c] === undefined ? '' : r[c]]); }
    throw new Error('mock: range não suportado ' + range);
  }
  function escrever(range, valores, modo) {
    const t = tit(range); st.abas[t] = st.abas[t] || [];
    const mm = /!([A-Z]+)(\d+)$/.exec(range);
    if (!mm) throw new Error('mock: escrita não suportada ' + range);
    const c = colIdx(mm[1]), r = +mm[2] - 1;
    valores.forEach((linha, i) => linha.forEach((v, j) => {
      const m = st.abas[t];
      while (m.length <= r + i) m.push([]);
      const row = m[r + i];
      while (row.length <= c + j) row.push('');
      row[c + j] = valor(v, modo);
    }));
  }
  const sheets = {
    spreadsheets: {
      get: async () => ({ data: { sheets: Object.keys(st.abas).map((title) => ({ properties: { title, sheetId: st.ids[title] } })) } }),
      create: async () => { throw new Error('mock: create não suportado'); },
      batchUpdate: async ({ requestBody }) => {
        for (const rq of requestBody.requests) {
          if (rq.addSheet) { const t = rq.addSheet.properties.title; st.abas[t] = []; st.ids[t] = st.seq++; }
          else if (rq.deleteDimension) {
            const t = Object.keys(st.ids).find((k) => st.ids[k] === rq.deleteDimension.range.sheetId);
            st.abas[t].splice(rq.deleteDimension.range.startIndex, 1);
          } else throw new Error('mock: batchUpdate ' + Object.keys(rq));
        }
        return { data: {} };
      },
      values: {
        get: async ({ range }) => ({ data: { values: ler(range) } }),
        batchGet: async ({ ranges }) => ({ data: { valueRanges: ranges.map((r) => ({ values: ler(r) })) } }),
        append: async ({ range, valueInputOption, requestBody }) => {
          const t = tit(range); st.abas[t] = st.abas[t] || [];
          requestBody.values.forEach((l) => st.abas[t].push(l.map((v) => valor(v, valueInputOption))));
          return { data: {} };
        },
        batchUpdate: async ({ requestBody }) => {
          requestBody.data.forEach((d) => escrever(d.range, d.values, requestBody.valueInputOption));
          return { data: {} };
        },
        update: async ({ range, valueInputOption, requestBody }) => { escrever(range, requestBody.values, valueInputOption); return { data: {} }; },
      },
    },
  };

  // ── Drive ──
  async function corpo(b) {
    if (Buffer.isBuffer(b)) return b;
    if (typeof b === 'string') return Buffer.from(b);
    const partes = [];
    for await (const c of b) partes.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    return Buffer.concat(partes);
  }
  function filtrar(q) {
    const nome = /name='((?:[^'\\]|\\.)*)'/.exec(q);
    const pai = /'([^']+)' in parents/.exec(q);
    const pasta = /mimeType='application\/vnd\.google-apps\.folder'/.test(q);
    return Object.values(st.arquivos).filter((f) => !f.trashed
      && (!nome || f.name === nome[1].replace(/\\(.)/g, '$1'))
      && (!pai || (f.parents || []).includes(pai[1]))
      && (!pasta || f.mimeType === 'application/vnd.google-apps.folder'));
  }
  const drive = {
    files: {
      list: async ({ q }) => ({ data: { files: filtrar(q).map((f) => ({ id: f.id, name: f.name })) } }),
      create: async ({ requestBody, media }) => {
        const id = novoId(requestBody.mimeType === 'application/vnd.google-apps.folder' ? 'pasta' : 'arq');
        st.arquivos[id] = { id, name: requestBody.name, mimeType: requestBody.mimeType || (media && media.mimeType), parents: requestBody.parents || [], trashed: false, data: media ? await corpo(media.body) : null };
        return { data: { id, webViewLink: 'https://drive.google.com/file/d/' + id + '/view' } };
      },
      get: async ({ fileId, alt }, o = {}) => {
        const f = st.arquivos[fileId];
        if (!f) throw new Error('mock: arquivo não existe ' + fileId);
        if (alt !== 'media') return { data: { id: f.id, name: f.name, mimeType: f.mimeType, size: String(f.data ? f.data.length : 0), parents: f.parents.slice() } };
        let d = f.data;
        const rg = o.headers && /bytes=(\d+)-(\d+)/.exec(o.headers.Range || '');
        if (rg) d = d.subarray(+rg[1], +rg[2] + 1);
        return { data: d.buffer.slice(d.byteOffset, d.byteOffset + d.length) };
      },
      update: async ({ fileId, addParents, removeParents, requestBody = {} }) => {
        const f = st.arquivos[fileId];
        if (!f) throw new Error('mock: arquivo não existe ' + fileId);
        if (removeParents) f.parents = f.parents.filter((p) => !removeParents.split(',').includes(p));
        if (addParents) f.parents.push(...addParents.split(','));
        if (requestBody.name) f.name = requestBody.name;
        if (requestBody.trashed !== undefined) f.trashed = requestBody.trashed;
        return { data: { id: fileId } };
      },
    },
    permissions: { create: async ({ fileId, requestBody }) => { st.permissoes.push({ fileId, ...requestBody }); return { data: {} }; } },
  };

  // ── Gmail ──
  const gmail = { users: { messages: { send: async ({ media, requestBody }) => {
    st.emails.push(media ? (await corpo(media.body)).toString('utf8') : Buffer.from(requestBody.raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return { data: { id: 'msg' + st.seq++ } };
  } } } };

  // ── fetch (upload resumable do Drive) ──
  const fetchReal = global.fetch;
  global.fetch = async (url, init = {}) => {
    url = String(url);
    if (!url.startsWith(UPLOAD)) {
      if (opts.fetchExterno) return fetchReal(url, init);
      throw new Error('mock: fetch inesperado ' + url);
    }
    const h = init.headers || {};
    if (!/^Bearer /.test(h.Authorization || '')) return resposta(401, '{}');
    if (init.method === 'POST') {
      const meta = JSON.parse(init.body);
      const sid = 'S' + st.seq++;
      st.sessoes[sid] = { meta, total: +h['X-Upload-Content-Length'], mime: h['X-Upload-Content-Type'], partes: [] };
      return resposta(200, '', { location: UPLOAD + '?uploadType=resumable&upload_id=' + sid });
    }
    const sid = /upload_id=([^&]+)/.exec(url)[1];
    const s = st.sessoes[sid];
    const cr = /bytes (\d+)-(\d+)\/(\d+)/.exec(h['Content-Range']);
    const buf = Buffer.from(init.body);
    if (+cr[1] !== s.partes.reduce((n, b) => n + b.length, 0)) return resposta(400, 'offset errado');
    if (+cr[2] - +cr[1] + 1 !== buf.length) return resposta(400, 'tamanho errado');
    s.partes.push(buf);
    const recebido = s.partes.reduce((n, b) => n + b.length, 0);
    if (recebido < s.total) return resposta(308, '', { range: 'bytes=0-' + (recebido - 1) });
    const id = novoId('arq');
    st.arquivos[id] = { id, name: s.meta.name, mimeType: s.mime, parents: s.meta.parents, trashed: false, data: Buffer.concat(s.partes) };
    delete st.sessoes[sid];
    return resposta(200, JSON.stringify({ id, name: s.meta.name, size: String(recebido) }));
  };
  function resposta(status, texto, headers = {}) {
    return { status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] || null }, text: async () => texto, json: async () => JSON.parse(texto) };
  }

  // ── api/_google.js simulado ──
  const colLetter = (idx0) => { let n = idx0, s = ''; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };
  const g = {
    sheetsApi: () => sheets, driveApi: () => drive, gmailApi: () => gmail,
    googleToken: async () => 'tok-teste',
    q: (t) => `'${String(t).replace(/'/g, "''")}'`,
    colLetter,
    nowInTz: (tz) => (tz === 'America/New_York' ? st.hoje : st.hoje),
    buildRow: (headers, mapping) => {
      const row = new Array(headers.length).fill('');
      for (const m of mapping) {
        if (m.val === undefined) continue;
        let v = m.val;
        if (m.forceText && v !== '' && v != null) v = "'" + String(v);
        const i = m.fuzzy ? headers.findIndex((h) => h.toLowerCase().includes(m.key.toLowerCase())) : headers.indexOf(m.key);
        if (i >= 0) row[i] = v;
      }
      return row;
    },
    rowsToObjects: (values) => {
      if (!values || values.length < 2) return [];
      const h = values[0].map((x) => String(x).trim());
      const out = [];
      for (let r = 1; r < values.length; r++) {
        const o = { _row: r + 1 };
        h.forEach((k, i) => { if (k && !(k in o)) o[k] = values[r][i] === undefined || values[r][i] === null ? '' : values[r][i]; });
        if (Object.keys(o).some((k) => k !== '_row' && o[k] !== '')) out.push(o);
      }
      return out;
    },
    sendEmail: async (to, subject) => { st.emails.push('To: ' + to + '\r\nSubject: ' + subject); },
  };
  const api = path.join(__dirname, '..', 'api');
  const gp = path.join(api, '_google.js');
  require.cache[gp] = { id: gp, filename: gp, loaded: true, exports: g };

  return {
    st,
    get planilha() { return st.abas; },
    get emails() { return st.emails; },
    // cria a planilha "NJR Casas de Aluguel" com as abas do schema
    abrirPlanilha(TABS, casas = []) {
      st.arquivos.SS = { id: 'SS', name: 'NJR Casas de Aluguel - Base de Dados', mimeType: 'application/vnd.google-apps.spreadsheet', parents: [], trashed: false };
      for (const [t, h] of Object.entries(TABS)) { st.abas[t] = [h.slice()]; st.ids[t] = st.seq++; }
      casas.forEach((c) => st.abas.Casas.push(TABS.Casas.map((h) => (c[h] === undefined ? '' : c[h]))));
    },
    linhas(title) { return g.rowsToObjects(st.abas[title]); },
    filhos(paiId) { return Object.values(st.arquivos).filter((f) => !f.trashed && f.parents.includes(paiId)); },
    caminho(id) { const n = []; let f = st.arquivos[id]; while (f) { n.unshift(f.name); f = st.arquivos[f.parents[0]]; } return n.join(' / '); },
    restaurarFetch() { global.fetch = fetchReal; },
  };
}

module.exports = { instalar, UPLOAD };
