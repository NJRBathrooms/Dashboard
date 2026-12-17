// NJR Bathrooms — sino "Notificações no celular" (apps de Obras e de Aluguéis).
//
// Carregado só quando o sino é tocado (abrirNotificacoes() no index.html e no
// rentals.html). Cada aparelho escolhe os avisos que recebe; o servidor guarda
// na aba "Notificações" (api/_push.js) e o service worker (/sw.js) mostra.
//
// iPhone: só funciona com o app instalado na tela de início (iOS 16.4+), e a
// permissão precisa ser pedida dentro do toque no botão — por isso o
// requestPermission() é a primeira coisa que salvar() espera.
(function () {
  'use strict';

  const PADRAO = { obras: ['material', 'docs-sub', 'seguro-sub'], aluguel: ['contrato', 'seguro-casa'] };
  const NOME_APP = { obras: 'NJR Bathrooms', aluguel: 'NJR Aluguéis' };
  let EST = null;

  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function ambiente() {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const instalado = navigator.standalone === true
      || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    return { ios, instalado, suporta, android: /Android/.test(ua), ua };
  }
  function nomePadrao(amb) {
    if (amb.ios) return /iPad/.test(amb.ua) || !/iPhone/.test(amb.ua) ? 'iPad' : 'iPhone';
    if (amb.android) return 'Android';
    if (/Windows/.test(amb.ua)) return 'Computador (Windows)';
    if (/Macintosh/.test(amb.ua)) return 'Mac';
    return 'Aparelho';
  }
  function chaveBytes(b64) {
    const s = String(b64).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // A inscrição foi feita com a chave atual do servidor? (troca de JWT_SECRET muda a chave)
  function mesmaChave(sub, bytes) {
    const k = sub && sub.options && sub.options.applicationServerKey;
    if (!k) return true;
    const a = new Uint8Array(k);
    return a.length === bytes.length && a.every((v, i) => v === bytes[i]);
  }
  function comPrazo(p, ms, msg) {
    return Promise.race([p, new Promise((_, erro) => setTimeout(() => erro(new Error(msg)), ms))]);
  }
  async function api(action, dados) {
    const r = await fetch('/api/write', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ action }, dados || {})),
    });
    if (r.status === 401) throw new Error('Sua sessão expirou. Toque em Sair e entre de novo.');
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || ('erro ' + r.status + ' no servidor'));
    return j;
  }

  const CSS = `
.njrp-ov{position:fixed;inset:0;background:rgba(13,33,55,.55);z-index:10050;display:flex;align-items:flex-start;justify-content:center;padding:max(16px,env(safe-area-inset-top)) 12px 16px;overflow-y:auto;-webkit-overflow-scrolling:touch}
.njrp-box{background:#fff;color:#1a2b3c;border-radius:16px;width:100%;max-width:460px;box-shadow:0 18px 50px rgba(0,0,0,.3);font-size:14px;line-height:1.45;margin:auto 0;text-align:left}
.njrp-hd{display:flex;align-items:center;gap:10px;padding:15px 16px 13px 18px;border-bottom:1px solid #e6edf5}
.njrp-hd h3{margin:0;font-size:17px;font-weight:800;color:#0d2137;flex:1}
.njrp-x{background:none;border:0;font-size:24px;line-height:1;color:#6b7c90;cursor:pointer;padding:2px 8px}
.njrp-bd{padding:14px 18px 18px}
.njrp-intro{color:#4a5b6e;font-size:13px;margin:0 0 12px}
.njrp-msg{border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:13px}
.njrp-msg.info{background:#eef4fb;color:#1a3a5c}
.njrp-msg.ok{background:#e8f6ee;color:#1e7a46}
.njrp-msg.warn{background:#fff4e5;color:#8a4b00}
.njrp-msg.err{background:#fdecea;color:#a12a1d}
.njrp-msg ol{margin:6px 0 0;padding-left:20px}
.njrp-msg li{margin:3px 0}
.njrp-lbl{display:block;font-size:11px;font-weight:800;color:#6b7c90;text-transform:uppercase;letter-spacing:.05em;margin:14px 0 6px}
.njrp-in{width:100%;box-sizing:border-box;border:1px solid #cfd9e5;border-radius:9px;padding:9px 11px;font-size:16px;font-family:inherit;color:#1a2b3c}
.njrp-op{display:flex;gap:10px;align-items:flex-start;padding:7px 2px;cursor:pointer;margin:0;font-weight:500}
.njrp-op input{width:20px;height:20px;margin:1px 0 0;accent-color:#e8820c;flex-shrink:0}
.njrp-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;align-items:center}
.njrp-b{border:0;border-radius:10px;padding:10px 14px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit}
.njrp-b:disabled{opacity:.55;cursor:default}
.njrp-b.pri{background:#e8820c;color:#fff}
.njrp-b.sec{background:#eef2f7;color:#0d2137}
.njrp-b.dan{background:none;color:#c0392b;padding:10px 6px}
.njrp-lista{margin-top:18px;border-top:1px solid #e6edf5;padding-top:4px}
.njrp-ap{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-bottom:1px solid #f0f3f7}
.njrp-ap:last-child{border-bottom:0}
.njrp-ap>div{flex:1;min-width:0}
.njrp-ap b{color:#0d2137}
.njrp-ap small{display:block;color:#6b7c90;font-size:12px}
.njrp-ap small.err{color:#a12a1d}
.njrp-vazio{color:#6b7c90;font-size:13px;padding:6px 0}
`;
  function garantirCss() {
    if (document.getElementById('njrpCss')) return;
    const s = document.createElement('style');
    s.id = 'njrpCss'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function teclaEsc(e) { if (e.key === 'Escape') fechar(); }
  function fechar() {
    const ov = document.getElementById('njrpOv');
    if (ov) ov.remove();
    document.removeEventListener('keydown', teclaEsc);
    EST = null;
  }

  function abrir(opts) {
    fechar();
    garantirCss();
    EST = { app: opts && opts.app === 'aluguel' ? 'aluguel' : 'obras', amb: ambiente(),
      reg: null, sub: null, info: null, msg: null, erroSw: '', ocupado: false };
    const ov = document.createElement('div');
    ov.className = 'njrp-ov'; ov.id = 'njrpOv';
    ov.innerHTML = '<div class="njrp-box" role="dialog" aria-modal="true" aria-labelledby="njrpTit">'
      + '<div class="njrp-hd"><h3 id="njrpTit">🔔 Notificações no celular</h3>'
      + '<button type="button" class="njrp-x" aria-label="Fechar" data-acao="fechar">×</button></div>'
      + '<div class="njrp-bd" id="njrpBd"><div class="njrp-msg info">Carregando…</div></div></div>';
    ov.addEventListener('click', e => {
      if (e.target === ov) return fechar();
      const b = e.target.closest && e.target.closest('[data-acao]');
      if (b && !b.disabled) acao(b.getAttribute('data-acao'), b.getAttribute('data-id'));
    });
    document.addEventListener('keydown', teclaEsc);
    document.body.appendChild(ov);
    carregar(EST);
  }

  async function carregar(est) {
    try {
      if (est.amb.suporta) {
        try {
          await navigator.serviceWorker.register('/sw.js');
          est.reg = await comPrazo(navigator.serviceWorker.ready, 15000, 'o serviço de notificações não iniciou');
          est.sub = await est.reg.pushManager.getSubscription();
        } catch (e) { est.erroSw = (e && e.message) || String(e); }
      }
      est.info = await api('pushInfo', { endpoint: est.sub ? est.sub.endpoint : '' });
    } catch (e) {
      est.msg = { tipo: 'err', html: 'Não consegui carregar as notificações: ' + esc(e.message || e) };
    }
    if (est === EST) render();
  }

  // ── tela ──
  function estadoAparelho(est) {
    const amb = est.amb, nome = esc(NOME_APP[est.app]);
    if (!amb.suporta) {
      if (amb.ios && !amb.instalado) return { bloqueio: true, tipo: 'warn', html:
        'No iPhone, as notificações só funcionam com o app <b>instalado na tela de início</b>:<ol>'
        + '<li>Abra este endereço no <b>Safari</b>.</li>'
        + '<li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>'
        + '<li>Toque em <b>Adicionar à Tela de Início</b>.</li>'
        + '<li>Abra o app pelo ícone novo, entre com a senha e toque no sino de novo.</li></ol>' };
      if (amb.ios) return { bloqueio: true, tipo: 'warn', html:
        'Este iPhone ainda não recebe notificações de apps da tela de início. Atualize o iOS para a versão '
        + '<b>16.4 ou mais nova</b> (Ajustes › Geral › Atualização de Software) e toque no sino de novo.' };
      return { bloqueio: true, tipo: 'warn', html: 'Este navegador não recebe notificações. Use o <b>Chrome</b> '
        + '(Android ou computador) ou o app instalado na tela de início do iPhone.' };
    }
    if (est.erroSw) return { bloqueio: true, tipo: 'err', html: 'Não consegui preparar as notificações neste aparelho ('
      + esc(est.erroSw) + '). Feche o app, abra de novo e tente outra vez.' };
    if (Notification.permission === 'denied') return { bloqueio: true, tipo: 'warn', html:
      'As notificações estão <b>bloqueadas</b> neste aparelho. Para liberar:<ol>'
      + '<li><b>iPhone:</b> Ajustes › Notificações › ' + nome + ' › Permitir Notificações.</li>'
      + '<li><b>Android:</b> segure o ícone do app › Informações do app › Notificações.</li>'
      + '<li><b>Computador:</b> clique no cadeado ao lado do endereço › Notificações › Permitir.</li></ol>'
      + 'Depois feche o app, abra de novo e toque no sino.' };
    if (est.sub && est.info && est.info.meu) return { tipo: 'ok', html: '<b>Ativas neste aparelho.</b> Você pode mudar os avisos e salvar de novo.' };
    return { tipo: 'info', html: '<b>Desligadas neste aparelho.</b> Escolha os avisos e toque em <b>Salvar e ativar</b>.' };
  }

  function render() {
    const est = EST, bd = document.getElementById('njrpBd');
    if (!est || !bd) return;
    const info = est.info;
    let h = '<p class="njrp-intro">Os avisos continuam indo por e-mail. Aqui você escolhe quais também chegam como notificação <b>neste aparelho</b>.</p>';
    if (est.msg) h += '<div class="njrp-msg ' + est.msg.tipo + '">' + est.msg.html + '</div>';
    if (!info) { bd.innerHTML = h; return; }

    const st = estadoAparelho(est);
    h += '<div class="njrp-msg ' + st.tipo + '">' + st.html + '</div>';
    const ativo = st.tipo === 'ok';
    if (!st.bloqueio) {
      const marcados = info.meu ? info.meu.avisos : PADRAO[est.app];
      h += '<label class="njrp-lbl" for="njrpNome">Nome deste aparelho</label>'
        + '<input class="njrp-in" id="njrpNome" maxlength="60" placeholder="Ex.: iPhone do Nilmar" value="'
        + esc(info.meu ? info.meu.aparelho : nomePadrao(est.amb)) + '">';
      const grupos = [];
      info.avisos.forEach(a => { if (!grupos.includes(a.grupo)) grupos.push(a.grupo); });
      grupos.forEach(g => {
        h += '<span class="njrp-lbl">Avisos de ' + esc(g) + '</span>';
        info.avisos.filter(a => a.grupo === g).forEach(a => {
          h += '<label class="njrp-op"><input type="checkbox" name="njrpAviso" value="' + esc(a.id) + '"'
            + (marcados.includes(a.id) ? ' checked' : '') + '><span>' + esc(a.nome) + '</span></label>';
        });
      });
      h += '<div class="njrp-btns"><button type="button" class="njrp-b pri" data-acao="salvar">'
        + (ativo ? 'Salvar alterações' : 'Salvar e ativar') + '</button>';
      if (ativo) h += '<button type="button" class="njrp-b sec" data-acao="testar">Enviar teste</button>'
        + '<button type="button" class="njrp-b dan" data-acao="desativar">Desativar neste aparelho</button>';
      h += '</div>';
    }

    const nomes = ids => ids.map(id => (info.avisos.find(a => a.id === id) || { nome: id }).nome).join(', ');
    h += '<div class="njrp-lista"><span class="njrp-lbl">Aparelhos que recebem avisos (' + info.aparelhos.length + ')</span>';
    if (!info.aparelhos.length) h += '<div class="njrp-vazio">Nenhum aparelho ativado ainda.</div>';
    info.aparelhos.forEach(a => {
      h += '<div class="njrp-ap"><div><b>' + esc(a.aparelho) + '</b>' + (a.esteAparelho ? ' <small style="display:inline">(este aparelho)</small>' : '')
        + '<small>App ' + esc(a.app) + ' · ' + esc(nomes(a.avisos)) + '</small>'
        + (a.ultimoEnvio ? '<small>Último envio: ' + esc(a.ultimoEnvio) + '</small>' : '')
        + (a.ultimoErro ? '<small class="err">Último erro: ' + esc(a.ultimoErro) + '</small>' : '')
        + '</div>' + (a.esteAparelho ? '' : '<button type="button" class="njrp-b dan" data-acao="remover" data-id="' + esc(a.id) + '">Remover</button>')
        + '</div>';
    });
    h += '</div>';
    bd.innerHTML = h;
  }

  function travar(qual, texto, id) {
    EST.ocupado = true;
    document.querySelectorAll('#njrpOv .njrp-b').forEach(b => { b.disabled = true; });
    const b = document.querySelector('#njrpOv [data-acao="' + qual + '"]' + (id ? '[data-id="' + id + '"]' : ''));
    if (b) b.textContent = texto;
  }
  function concluir(est, msg) {
    est.ocupado = false;
    if (msg) est.msg = msg;
    if (est === EST) render();
  }

  function acao(qual, id) {
    if (qual === 'fechar') return fechar();
    if (!EST || EST.ocupado) return;
    if (qual === 'salvar') return salvar();
    if (qual === 'testar') return testar();
    if (qual === 'desativar') return desativar();
    if (qual === 'remover') return remover(id);
  }

  async function salvar() {
    const est = EST;
    const avisos = Array.from(document.querySelectorAll('#njrpOv input[name="njrpAviso"]:checked')).map(i => i.value);
    const campo = document.getElementById('njrpNome');
    const aparelho = campo ? campo.value.trim() : '';
    if (!avisos.length) {
      est.msg = { tipo: 'warn', html: 'Marque pelo menos um aviso. Para não receber nada, toque em <b>Desativar neste aparelho</b>.' };
      return render();
    }
    travar('salvar', 'Ativando…');
    try {
      let perm = Notification.permission;
      if (perm === 'default') perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        return concluir(est, perm === 'denied' ? { tipo: 'warn', html: 'Você bloqueou as notificações. Veja abaixo como liberar.' }
          : { tipo: 'warn', html: 'As notificações não foram permitidas. Toque em <b>Salvar e ativar</b> de novo e escolha <b>Permitir</b>.' });
      }
      const chave = chaveBytes(est.info.publicKey);
      let antigo = '';
      let sub = await est.reg.pushManager.getSubscription();
      if (sub && !mesmaChave(sub, chave)) { antigo = sub.endpoint; await sub.unsubscribe().catch(() => {}); sub = null; }
      if (!sub) {
        // 1ª inscrição de um navegador novo pode levar quase 1 minuto (o Chrome se registra no Google)
        const lento = setTimeout(() => {
          const b = document.querySelector('#njrpOv [data-acao="salvar"]');
          if (b && est === EST && est.ocupado) b.textContent = 'Ativando… pode levar até 1 minuto';
        }, 6000);
        try { sub = await est.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }); }
        finally { clearTimeout(lento); }
      }
      await api('pushSalvar', { subscription: sub.toJSON(), avisos, aparelho, app: est.app, antigo });
      est.sub = sub;
      est.info = await api('pushInfo', { endpoint: sub.endpoint });
      concluir(est, { tipo: 'ok', html: 'Pronto: este aparelho vai receber ' + avisos.length + (avisos.length === 1 ? ' aviso' : ' avisos')
        + '. Toque em <b>Enviar teste</b> para conferir.' });
    } catch (e) {
      concluir(est, { tipo: 'err', html: 'Não consegui ativar: ' + esc((e && e.message) || e) });
    }
  }

  async function testar() {
    const est = EST;
    travar('testar', 'Enviando…');
    // logo depois de ativar, o servidor tenta de novo por até ~20 s (registro no Google)
    const lento = setTimeout(() => {
      const b = document.querySelector('#njrpOv [data-acao="testar"]');
      if (b && est === EST && est.ocupado) b.textContent = 'Enviando… o 1º envio pode levar uns segundos';
    }, 5000);
    try {
      await api('pushTeste', { endpoint: est.sub.endpoint, app: est.app });
      concluir(est, { tipo: 'ok', html: 'Notificação de teste enviada. Ela deve aparecer em alguns segundos.' });
    } catch (e) {
      concluir(est, { tipo: 'err', html: esc((e && e.message) || e) });
    } finally {
      clearTimeout(lento);
    }
  }

  async function desativar() {
    const est = EST;
    if (!confirm('Parar de receber notificações neste aparelho?')) return;
    travar('desativar', 'Desativando…');
    try {
      const ep = est.sub ? est.sub.endpoint : '';
      if (est.sub) await est.sub.unsubscribe().catch(() => {});
      if (ep) await api('pushRemover', { endpoint: ep });
      est.sub = null;
      est.info = await api('pushInfo', {});
      concluir(est, { tipo: 'ok', html: 'Notificações desativadas neste aparelho. Os e-mails continuam.' });
    } catch (e) {
      concluir(est, { tipo: 'err', html: 'Não consegui desativar: ' + esc((e && e.message) || e) });
    }
  }

  async function remover(id) {
    const est = EST;
    const ap = (est.info.aparelhos || []).find(a => a.id === id);
    if (!confirm('Parar de enviar notificações para "' + (ap ? ap.aparelho : 'este aparelho') + '"?')) return;
    travar('remover', 'Removendo…', id);
    try {
      await api('pushRemover', { id });
      est.info = await api('pushInfo', { endpoint: est.sub ? est.sub.endpoint : '' });
      concluir(est, { tipo: 'ok', html: 'Aparelho removido da lista.' });
    } catch (e) {
      concluir(est, { tipo: 'err', html: 'Não consegui remover: ' + esc((e && e.message) || e) });
    }
  }

  window.NJRPush = { abrir, fechar, _t: { ambiente, chaveBytes, mesmaChave, nomePadrao } };
})();
