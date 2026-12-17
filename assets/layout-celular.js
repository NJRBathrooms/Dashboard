// NJR — ajustes de layout no celular, comuns aos apps de Obras (/), Aluguéis
// (/rentals) e Funcionários (/funcionarios). O CSS que acompanha cada item
// está no <style> de cada página (procure por "layout-celular").
//
// 1. Login com o teclado aberto. No iPhone o teclado não encolhe a página, só
//    a área visível (visualViewport). A tela de login, fixa e do tamanho da
//    página, ficava com o cartão atrás do teclado e o botão Entrar coberto.
//    Aqui ela passa a ocupar só a área visível; quando essa área fica baixa,
//    entra no modo compacto (classe .kb): logo pequeno no alto e o cartão logo
//    acima do teclado.
// 2. Tabelas largas e barra de abas. Quando há mais conteúdo para o lado, a
//    borda some em degradê (classes .rolar-dir / .rolar-esq), avisando que dá
//    para arrastar. Sem isso a última coluna parecia cortada.
(function () {
  'use strict';

  // ── 1. Login ────────────────────────────────────────────────
  var vv = window.visualViewport;
  var tela = document.getElementById('loginScreen');
  var ALTURA_COMPACTA = 600; // área visível (px) abaixo da qual o login fica compacto

  function definir(prop, valor) {
    if (tela.style.getPropertyValue(prop) === valor) return;
    if (valor) tela.style.setProperty(prop, valor);
    else tela.style.removeProperty(prop);
  }

  function loginAberto() {
    return !!tela && getComputedStyle(tela).display !== 'none';
  }

  function ajustarLogin() {
    if (!tela) return;
    if (!vv || !loginAberto()) {
      definir('height', ''); definir('bottom', ''); definir('transform', '');
      tela.classList.remove('kb');
      return;
    }
    var altura = Math.round(vv.height);
    var desloc = Math.round(vv.offsetTop);
    definir('height', altura + 'px');
    definir('bottom', 'auto');
    definir('transform', desloc > 0 ? 'translateY(' + desloc + 'px)' : '');
    var compacto = altura < ALTURA_COMPACTA;
    if (tela.classList.contains('kb') !== compacto) tela.classList.toggle('kb', compacto);
  }

  var quadroLogin = 0;
  function agendarLogin() {
    if (!quadroLogin) quadroLogin = requestAnimationFrame(function () { quadroLogin = 0; ajustarLogin(); });
  }

  if (tela) {
    if (vv) {
      vv.addEventListener('resize', agendarLogin);
      vv.addEventListener('scroll', agendarLogin);
    }
    window.addEventListener('orientationchange', agendarLogin);
    // Depois do login a tela some: limpa o ajuste e desfaz a rolagem que o
    // teclado deixou, para o app abrir no topo.
    var estavaAberto = loginAberto();
    new MutationObserver(function () {
      var aberto = loginAberto();
      if (aberto === estavaAberto) return;
      estavaAberto = aberto;
      ajustarLogin();
      if (!aberto && (window.scrollY > 0 || (vv && vv.offsetTop > 0))) window.scrollTo(0, 0);
    }).observe(tela, { attributes: true, attributeFilter: ['style', 'class'] });
    ajustarLogin();
  }

  // ── 2. Tabelas largas e barra de abas ───────────────────────
  var ROLAVEIS = '.table-responsive, .tbl-wrap, .tab-nav';
  var FOLGA = 2; // px

  function marcar(el) {
    var max = el.scrollWidth - el.clientWidth;
    var dir = max > FOLGA && el.scrollLeft < max - FOLGA;
    var esq = max > FOLGA && el.scrollLeft > FOLGA;
    if (el.classList.contains('rolar-dir') !== dir) el.classList.toggle('rolar-dir', dir);
    if (el.classList.contains('rolar-esq') !== esq) el.classList.toggle('rolar-esq', esq);
  }

  var varredura = 0;
  function varrer() {
    varredura = 0;
    var lista = document.querySelectorAll(ROLAVEIS);
    for (var i = 0; i < lista.length; i++) marcar(lista[i]);
  }
  // As telas são redesenhadas o tempo todo (innerHTML, troca de aba): uma
  // varredura curta depois que tudo assenta basta.
  function agendarVarredura() {
    if (!varredura) varredura = setTimeout(varrer, 120);
  }

  document.addEventListener('scroll', function (e) {
    var el = e.target;
    if (el && el.nodeType === 1 && el.matches && el.matches(ROLAVEIS)) marcar(el);
  }, true);
  window.addEventListener('resize', agendarVarredura);
  new MutationObserver(agendarVarredura).observe(document.body, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style']
  });
  agendarVarredura();
})();
