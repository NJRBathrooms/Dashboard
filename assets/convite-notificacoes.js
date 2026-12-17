// NJR — convite para receber as notificações no celular, logo depois da senha.
// Apps de Obras (/) e Aluguéis (/rentals).
//
// O convite NÃO pede a permissão: "Ativar" só abre o sino (assets/notificacoes.js),
// e quem pede é o toque em "Salvar e ativar" lá dentro. O iPhone exige que o
// pedido venha de um toque, e pedir sem explicar faz a pessoa bloquear.
//
// Quando aparece:
//   - só no celular (iPhone, iPad ou Android), nunca no computador;
//   - aparelho que ainda não respondeu à permissão do app;
//   - iPhone com o app aberto no Safari (sem instalar): o convite explica que
//     primeiro é preciso pôr o app na tela de início ("Ver como" abre os passos);
//   - "Agora não" adia 30 dias; "Ativar" adia 3 dias (se a pessoa fechar o sino
//     sem ativar, o convite volta depois). Quem já ativou, bloqueou ou desativou
//     no sino não vê mais o convite.
(function () {
  'use strict';

  var DIA = 86400000;
  var ADIA_AGORA_NAO = 30 * DIA;
  var ADIA_ATIVAR = 3 * DIA;
  var TEXTO = {
    obras: 'Pedido de material, documentos e seguro de subcontratado chegam como notificação, igual aos outros apps. Os e-mails continuam.',
    aluguel: 'Contrato e seguro das casas a vencer chegam como notificação, igual aos outros apps. Os e-mails continuam.'
  };

  function ambiente() {
    var ua = navigator.userAgent || '';
    var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var android = /Android/.test(ua);
    var instalado = navigator.standalone === true
      || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    return { ios: ios, android: android, celular: ios || android, instalado: instalado, suporta: suporta };
  }

  // Decide se convida: 'ativar', 'instalar' ou null. Recebe tudo por parâmetro
  // (sem tocar no navegador) para poder ser testada.
  function decidir(amb, permissao, adiadoAte, agora) {
    if (!amb.celular) return null;
    if (adiadoAte > agora) return null;
    if (amb.ios && !amb.instalado) return 'instalar';
    if (!amb.suporta) return null;
    if (permissao !== 'default') return null;
    return 'ativar';
  }

  function chave(app) { return 'njr-convite-push-' + app; }
  function lerAdiado(app, ls) {
    try { return +ls.getItem(chave(app)) || 0; } catch (_) { return 0; }
  }
  function adiar(app, ms, ls, agora) {
    try { ls.setItem(chave(app), String(agora + ms)); } catch (_) { /* modo privado: só some nesta visita */ }
  }

  var CSS = ''
    + '.njrc{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 12px);z-index:900;max-width:460px;margin:0 auto;'
    + 'background:#0d2137;color:#fff;border-radius:18px;padding:14px 14px 13px;display:flex;gap:12px;align-items:flex-start;'
    + 'box-shadow:0 14px 40px rgba(13,33,55,.38);border:1px solid rgba(232,130,12,.35);font-family:inherit;'
    + 'transform:translateY(calc(100% + 40px));opacity:0;transition:transform .32s ease,opacity .32s ease}'
    + '.njrc.show{transform:none;opacity:1}'
    + '.njrc-ic{width:40px;height:40px;border-radius:12px;background:rgba(232,130,12,.18);color:#f59c2a;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0}'
    + '.njrc-corpo{flex:1;min-width:0}'
    + '.njrc-t{font-size:15px;font-weight:800;line-height:1.25}'
    + '.njrc-s{font-size:12.5px;color:rgba(255,255,255,.72);margin-top:4px;line-height:1.45}'
    + '.njrc-b{display:flex;gap:8px;margin-top:11px;flex-wrap:wrap}'
    + '.njrc-b button{border-radius:11px;padding:10px 16px;font-size:13.5px;cursor:pointer;font-family:inherit}'
    + '.njrc-sim{background:linear-gradient(135deg,#e8820c,#f59c2a);color:#0d2137;border:none;font-weight:800}'
    + '.njrc-nao{background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.22);font-weight:600}'
    + '@media (prefers-reduced-motion:reduce){.njrc{transition:none}}';

  function fechar(el) {
    if (!el) return;
    el.classList.remove('show');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 350);
  }

  // opts: { app: 'obras' | 'aluguel', abrir: função que abre o sino }
  // Devolve true se o convite apareceu.
  function mostrar(opts) {
    var app = opts && opts.app === 'aluguel' ? 'aluguel' : 'obras';
    if (document.getElementById('njrConvite')) return false;
    var perm = (typeof Notification !== 'undefined' && Notification.permission) || '';
    var tipo = decidir(ambiente(), perm, lerAdiado(app, window.localStorage), Date.now());
    if (!tipo) return false;

    if (!document.getElementById('njrConviteCss')) {
      var st = document.createElement('style');
      st.id = 'njrConviteCss'; st.textContent = CSS;
      document.head.appendChild(st);
    }
    var instalar = tipo === 'instalar';
    var el = document.createElement('div');
    el.className = 'njrc'; el.id = 'njrConvite';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-labelledby', 'njrConviteT');
    el.innerHTML = '<div class="njrc-ic"><i class="fas fa-bell"></i></div>'
      + '<div class="njrc-corpo">'
      + '<div class="njrc-t" id="njrConviteT">' + (instalar ? 'Receber os avisos neste iPhone?' : 'Receber os avisos neste celular?') + '</div>'
      + '<div class="njrc-s">' + (instalar
        ? 'No iPhone, primeiro é preciso colocar o app na tela de início. Toque em <b>Ver como</b> para os passos.'
        : TEXTO[app]) + '</div>'
      + '<div class="njrc-b"><button type="button" class="njrc-sim" data-c="sim">' + (instalar ? 'Ver como' : 'Ativar') + '</button>'
      + '<button type="button" class="njrc-nao" data-c="nao">Agora não</button></div>'
      + '</div>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-c]');
      if (!b) return;
      var sim = b.getAttribute('data-c') === 'sim';
      adiar(app, sim ? ADIA_ATIVAR : ADIA_AGORA_NAO, window.localStorage, Date.now());
      fechar(el);
      if (sim && opts && typeof opts.abrir === 'function') opts.abrir();
    });
    document.body.appendChild(el);
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('show'); }); });
    return true;
  }

  window.NJRConvite = {
    mostrar: mostrar,
    _t: { decidir: decidir, ambiente: ambiente, lerAdiado: lerAdiado, adiar: adiar, ADIA_AGORA_NAO: ADIA_AGORA_NAO, ADIA_ATIVAR: ADIA_ATIVAR }
  };
})();
