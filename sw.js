// NJR Bathrooms — service worker das notificações no celular (Web Push).
//
// Só cuida de notificação: NÃO guarda páginas em cache, para o app continuar
// sempre abrindo a versão publicada mais nova. Registrado pelo sino dos apps
// (assets/notificacoes.js); o servidor envia por api/_push.js.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// O iPhone retira a permissão de quem recebe push e não mostra nada — então
// toda mensagem vira notificação, mesmo se vier fora do formato esperado.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; }
  catch (_) { try { d = { body: e.data.text() }; } catch (__) { d = {}; } }
  const opcoes = { body: String(d.body || ''), icon: '/icon-192.png', data: { url: String(d.url || '/') } };
  if (d.tag) { opcoes.tag = String(d.tag); opcoes.renotify = true; }
  e.waitUntil(self.registration.showNotification(String(d.title || 'NJR Bathrooms'), opcoes));
});

// Tocar na notificação: se o app já está aberto, traz para frente e pede a aba;
// senão abre o endereço (o app pede a senha e depois abre a aba de ?aba=N).
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin);
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aberta = janelas.find(c => new URL(c.url).pathname === alvo.pathname);
    if (aberta) {
      await aberta.focus();
      const aba = Number(alvo.searchParams.get('aba')) || 0;
      if (aba) aberta.postMessage({ tipo: 'njr-abrir-aba', aba });
      return;
    }
    await self.clients.openWindow(alvo.href);
  })());
});

// O navegador trocou a inscrição sozinho: avisa o servidor, que mantém o
// aparelho e os avisos escolhidos. Se o login tiver expirado, o sino resolve
// na próxima vez que for aberto.
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => {
    const antiga = e.oldSubscription;
    const nova = e.newSubscription || (antiga && antiga.options
      ? await self.registration.pushManager.subscribe(antiga.options) : null);
    if (!nova || !antiga) return;
    await fetch('/api/write', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'pushTrocar', antigo: antiga.endpoint, subscription: nova.toJSON() }),
    });
  })().catch(() => {}));
});
