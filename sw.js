/*
  Service worker: busca os arquivos na internet e, se não der, usa a cópia salva.
  Os dados de vocês não passam por aqui.
*/
const NOME_DA_COPIA = "financas-v1";
const ARQUIVOS = ["./", "index.html", "style.css", "app.js", "planejamento.js", "backup.js", "firebase-config.js", "nuvem.js"];
const FIREBASE = ["app", "auth", "firestore"].map((p) => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${p}-compat.js`);

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(NOME_DA_COPIA).then(async (copia) => {
    await copia.addAll(ARQUIVOS);
    await Promise.allSettled(FIREBASE.map(async (url) => copia.put(url, await fetch(url, { mode: "no-cors" }))));
  }));
});

self.addEventListener("fetch", (evento) => {
  const endereco = evento.request.url;
  const doApp = endereco.startsWith(self.location.origin) || endereco.startsWith("https://www.gstatic.com/firebasejs/");
  if (evento.request.method !== "GET" || !doApp) return;

  evento.respondWith(
    fetch(evento.request)
      .then((resposta) => {
        const clone = resposta.clone();
        caches.open(NOME_DA_COPIA).then((copia) => copia.put(evento.request, clone));
        return resposta;
      })
      .catch(() => caches.match(evento.request))
  );
});
