// Tela do Speaker (tablet): SOMENTE LEITURA. Nenhuma gravação é feita aqui.
import {
  iniciar, ouvirTudo, esc, $, hora,
  calcularNominata, chegadasPorCargo, statusMedalha, gruposMedalhas, nomeAgraciado, estadoGuardado
} from "./comum.js";

let estado = { chegadas: {}, medalhas: {}, cargosEdit: {} };
const vistos = new Map();      // id da chegada -> quando apareceu (para destacar as novas por 10 s)
let primeiraCarga = true;

// ---------- Nominata ----------
function renderNominata() {
  const lista = calcularNominata(estado.chegadas);
  $("#contador").textContent = `Autoridades presentes: ${lista.length}`;

  if (!lista.length) {
    $("#abaNominata").innerHTML = `<div class="vazio">Nenhuma autoridade registrada ainda.<br>A lista atualiza sozinha.</div>`;
    return;
  }
  const agora = Date.now();
  for (const c of lista) if (!vistos.has(c.id)) vistos.set(c.id, primeiraCarga ? 0 : agora);
  $("#abaNominata").innerHTML = lista.map((c, i) => {
    const novo = agora - vistos.get(c.id) < 10000;
    return `
      <div class="linha-nom${c.atencao ? " atencao" : ""}${novo ? " novo" : ""}" data-k="${esc(c.id)}">
        <div class="num">${i + 1}</div>
        <div class="corpo">
          ${c.atencao ? `<div class="alerta">⚠ ${esc(c.atencao)}: confirmar com o cerimonial</div>` : ""}
          ${c.tratamento ? `<div class="tratamento">${esc(c.tratamento)}</div>` : ""}
          <div class="nome">${esc(c.nome)}${c.representando ? "," : ""}</div>
          <div class="cargo">${esc(c.leitura)}</div>
          ${c.medalhas.map(m => `<span class="selo-medalha">🏅 Recebe: ${esc(m)}</span>`).join(" ")}
        </div>
      </div>`;
  }).join("");
}

// ---------- Medalhas ----------
const TEXTO_STATUS = {
  presente: "Presente",
  ausente: "Ausente – pular",
  pendente: "Confirmar"
};

function renderMedalhas() {
  const porCargo = chegadasPorCargo(estado.chegadas);
  let html = "";
  for (const g of gruposMedalhas()) {
    html += `<div class="secao-sp">${esc(g.medalha)}</div>`;
    for (const m of g.itens) {
      const st = statusMedalha(m, estado.medalhas, porCargo);
      const txt = st.status === "representado"
        ? `Representado por ${esc(st.representante)}`
        : TEXTO_STATUS[st.status];
      html += `
        <div class="linha-med st-${st.status}" data-k="m${m.n}">
          <div class="num">${m.n}</div>
          <div class="corpo">
            <div class="nome">${esc(nomeAgraciado(m).principal)}</div>
            ${nomeAgraciado(m).secundario ? `<div class="guerra-sp">${esc(nomeAgraciado(m).secundario)}</div>` : ""}
            ${m.guerra ? `<div class="guerra-sp">${esc(m.guerra)}</div>` : ""}
            <div class="status">${txt}</div>
          </div>
        </div>`;
    }
  }
  $("#abaMedalhas").innerHTML = html;
}

// Mantém no mesmo lugar da tela a linha que o speaker está lendo, mesmo que alguém
// novo entre acima dela (sem isso, a lista "pularia" para baixo).
function semPular(desenhar) {
  const topo = $(".topo").offsetHeight;
  let ancora = null, antes = 0;
  for (const el of document.querySelectorAll("main section:not([hidden]) [data-k]")) {
    const r = el.getBoundingClientRect();
    if (r.bottom > topo + 4) { ancora = el.dataset.k; antes = r.top; break; }
  }
  desenhar();
  if (ancora === null || window.scrollY === 0) return;
  const novo = document.querySelector(`main section:not([hidden]) [data-k="${CSS.escape(ancora)}"]`);
  if (novo) window.scrollBy(0, novo.getBoundingClientRect().top - antes);
}

function render() {
  semPular(() => { renderNominata(); renderMedalhas(); });
}

// ---------- abas ----------
document.querySelectorAll(".aba").forEach(b => b.addEventListener("click", () => {
  const aba = b.dataset.aba;
  document.querySelectorAll(".aba").forEach(x => x.classList.toggle("ativa", x === b));
  $("#abaNominata").hidden = aba !== "nominata";
  $("#abaMedalhas").hidden = aba !== "medalhas";
  window.scrollTo(0, 0);
}));

// ---------- tamanho da letra ----------
let escala = Number(localStorage.getItem("escalaSpeaker")) || 1;
function aplicarEscala() {
  document.documentElement.style.setProperty("--escala", escala);
  localStorage.setItem("escalaSpeaker", escala);
}
$("#btnMaior").addEventListener("click", () => { escala = Math.min(1.8, +(escala + 0.1).toFixed(1)); aplicarEscala(); });
$("#btnMenor").addEventListener("click", () => { escala = Math.max(0.7, +(escala - 0.1).toFixed(1)); aplicarEscala(); });
aplicarEscala();

// ---------- tela cheia ----------
const raiz = document.documentElement;
const pedirTelaCheia = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
if (!pedirTelaCheia) $("#btnTelaCheia").hidden = true;
$("#btnTelaCheia").addEventListener("click", () => {
  const ativa = document.fullscreenElement || document.webkitFullscreenElement;
  if (ativa) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else pedirTelaCheia.call(raiz);
  manterAcesa();
});

// ---------- manter a tela acesa (Wake Lock) ----------
let trava = null;
async function manterAcesa() {
  const aviso = $("#acesa");
  if (!("wakeLock" in navigator)) {
    aviso.hidden = false;
    aviso.textContent = "Este aparelho não permite manter a tela acesa pelo site: desative o bloqueio automático nos Ajustes.";
    return;
  }
  try {
    if (!trava || trava.released) {
      trava = await navigator.wakeLock.request("screen");
      trava.addEventListener("release", () => { aviso.hidden = false; aviso.textContent = "Toque na tela para mantê-la acesa"; });
    }
    aviso.hidden = true;
  } catch {
    aviso.hidden = false;
    aviso.textContent = "Toque na tela para mantê-la acesa";
  }
}
// Alguns navegadores só liberam após um toque; e a trava cai quando a aba fica oculta.
document.addEventListener("click", manterAcesa);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") manterAcesa(); });

// Altura do cabeçalho (para os títulos das medalhas ficarem presos logo abaixo dele)
function medirTopo() {
  document.documentElement.style.setProperty("--altura-topo", $(".topo").offsetHeight + "px");
}
window.addEventListener("resize", medirTopo);
medirTopo();

// ---------- início ----------
// Mostra na hora os últimos dados guardados no tablet (útil se a página abrir sem internet)
estado = estadoGuardado();
render();
manterAcesa();
await iniciar();
ouvirTudo(s => {
  estado = s;
  render();
  // Depois da primeira carga vinda do servidor, novas chegadas passam a ser destacadas
  if (primeiraCarga) setTimeout(() => { primeiraCarga = false; }, 1500);
});
// Redesenha a cada 5 s para apagar o destaque verde das chegadas que já não são novas
setInterval(() => semPular(renderNominata), 5000);
