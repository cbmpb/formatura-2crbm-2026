// Service worker: permite abrir as telas mesmo sem internet.
// Estratégia "rede primeiro": com internet, sempre busca a versão mais nova do site
// (então publicar uma atualização no GitHub continua funcionando normalmente).
// Sem internet (ou rede muito lenta), usa a última cópia guardada no aparelho.
// Os DADOS (chegadas, medalhas) não passam por aqui: vêm do Firebase.

const CACHE = "formatura-2crbm-v1";
const ESPERA_REDE = 4000; // ms; depois disso usa a cópia guardada, se existir

const ARQUIVOS = [
  "./", "index.html", "medalhas.html", "speaker.html", "admin.html", "imprimir.html",
  "css/estilo.css", "css/imprimir.css", "img/brasao.jpg",
  "js/comum.js", "js/config.js", "js/data.js", "js/recepcao.js", "js/medalhas.js",
  "js/speaker.js", "js/admin.js", "js/imprimir.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c =>
    Promise.all(ARQUIVOS.map(u => c.add(new Request(u, { cache: "reload" })).catch(() => {})))
  ));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

function guardavel(url) {
  return url.origin === self.location.origin || url.href.startsWith("https://www.gstatic.com/firebasejs/");
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!guardavel(url)) return; // Firebase (dados e login) segue direto pela rede

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // ignora "?tipo=..." da página de impressão ao procurar a cópia guardada
    const guardada = () => cache.match(req, { ignoreSearch: true });
    // "no-cache": confere com o GitHub se há versão nova (barato: só baixa se mudou)
    const busca = req.mode === "navigate"
      ? fetch(new Request(req.url, { cache: "no-cache", credentials: "same-origin" }))
      : fetch(req, { cache: "no-cache" });
    const rede = busca.then(resp => {
      if (resp && resp.ok) cache.put(req, resp.clone());
      return resp;
    });
    rede.catch(() => {}); // evita aviso de erro não tratado quando a cópia guardada é usada
    try {
      const temCopia = await guardada();
      if (!temCopia) return await rede;
      // rede primeiro, mas sem esperar para sempre numa rede ruim
      return await Promise.race([
        rede,
        new Promise((_, rej) => setTimeout(() => rej(new Error("lenta")), ESPERA_REDE))
      ]);
    } catch {
      const c = await guardada();
      if (c) return c;
      return rede; // sem cópia: deixa o navegador mostrar o erro normal
    }
  })());
});
