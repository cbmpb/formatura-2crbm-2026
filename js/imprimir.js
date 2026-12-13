// Página de impressão: nominata, medalhas e cartões do cerimonial.
// Os modelos "completa", "medalhas" e "cartoes" funcionam mesmo sem internet (usam os dados do CSV).
// O modelo "presentes" usa as chegadas registradas no app (precisa de conexão).
import {
  iniciar, ouvirTudo, CARGOS, esc, $, hora, db, ref, onValue,
  calcularNominata, chegadasPorCargo, statusMedalha, gruposMedalhas, nomePrevisto, nomeAgraciado, estadoGuardado
} from "./comum.js";
import { EVENTO } from "./config.js";

const DATA_EVENTO = "14 de dezembro de 2026 · 14h · Garden Hotel, Campina Grande-PB";
// Começa com os últimos dados guardados neste aparelho: assim dá para imprimir
// mesmo se a página for aberta conectada só à rede da impressora (sem internet).
let estado = estadoGuardado();
let conectado = false;
let jaRecebeu = false;
const temGuardado = () => estado.em > 0;
const horaGuardada = () => new Date(estado.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const params = new URLSearchParams(location.search);
let tipo = params.get("tipo") || "presentes";

const cabecalho = (titulo, sub = "") => `
  <div class="cab">
    <img src="img/brasao.jpg" alt="">
    <div>
      <div class="cab-org">Corpo de Bombeiros Militar da Paraíba · 2º CRBM</div>
      <h1>${titulo}</h1>
      <div class="cab-sub">${EVENTO} · ${DATA_EVENTO}${sub ? "<br>" + sub : ""}</div>
    </div>
  </div>`;

const agora = () => new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// ---------- Nominata dos presentes (ao vivo) ----------
function htmlPresentes() {
  if (!conectado && !temGuardado()) return cabecalho("Nominata") + `<p class="aviso nao-imprimir">Conectando ao banco de dados…
    Este modelo precisa de internet. Sem internet, use a "Nominata completa (para marcar)".</p>`;
  const lista = calcularNominata(estado.chegadas);
  const pendentes = lista.filter(c => c.atencao).length;
  const quando = conectado ? `gerada em ${agora()}` : `situação às ${horaGuardada()}`;
  return cabecalho("Nominata", `Autoridades presentes: <b>${lista.length}</b> · ${quando}`) +
    (conectado ? "" : `<p class="aviso nao-imprimir">⚠ Sem conexão: mostrando os dados guardados neste computador às ${horaGuardada()}.
      Quem chegou depois disso não aparece.</p>`) +
    (pendentes ? `<p class="aviso nao-imprimir">⚠ ${pendentes} registro(s) com alerta amarelo (fora da lista ou possível duplicidade).
      Confira na Admin antes de imprimir para entregar às autoridades.</p>` : "") +
    (lista.length ? `<ol class="nominata">${lista.map(c => `
      <li>
        ${c.tratamento ? `<div class="n-trat">${esc(c.tratamento)}</div>` : ""}
        <div class="n-nome">${esc(c.nome)}${c.representando ? "," : ""}</div>
        <div class="n-cargo">${esc(c.leitura)}</div>
      </li>`).join("")}</ol>` : `<p class="vazio">Nenhuma autoridade registrada ainda.</p>`);
}

// "?nomes=1": nominata e cartões só com os cargos que já têm nome, numerados em sequência
const soNomes = params.get("nomes") === "1";
// (inclui os homenageados civis, no fim da lista)
const cargosDaLista = () => CARGOS.filter(c => soNomes
  ? c.tipo !== "Várias" && nomePrevisto(c, estado.cargosEdit)
  : c.tipo !== "Agraciado");

// ---------- Nominata completa, para marcar à mão ----------
function htmlCompleta() {
  let linhas = "";
  let i = 0;
  for (const c of cargosDaLista()) {
    i++;
    const nome = nomePrevisto(c, estado.cargosEdit);
    const qtd = c.tipo === "Várias" ? 3 : 1;
    for (let k = 0; k < qtd; k++) {
      linhas += `
        <tr${k ? ' class="cont"' : ""}>
          <td class="c-num">${k ? "" : i}</td>
          <td class="c-box">☐</td>
          <td class="c-cargo">${k ? "" : `${c.tratamento ? `<span class="n-trat">${esc(c.tratamento)}</span><br>` : ""}<b>${esc(c.cargo)}</b>${c.tipo === "Várias" ? ' <span class="varias">(pode haver mais de um)</span>' : ""}`}</td>
          <td class="c-nome">${nome && !k ? esc(nome) : '<span class="linha"></span>'}</td>
          <td class="c-rep"><span class="linha"></span></td>
        </tr>`;
    }
  }
  return cabecalho(soNomes ? "Nominata – para marcar" : "Nominata completa – para marcar", "Marque ☐ quem chegou. Ordem de precedência. Se for representante, escreva o nome dele na última coluna.") + `
    <table class="tabela">
      <thead><tr><th>#</th><th>✓</th><th>Cargo</th><th>Nome</th><th>Representante (se houver)</th></tr></thead>
      <tbody>${linhas}</tbody>
    </table>
    <p class="rodape">Outras autoridades (fora da lista): ________________________________________________</p>
    <p class="rodape">______________________________________________________________________________</p>`;
}

// ---------- Medalhas ----------
// Há alguma medalha já marcada (manual ou automática)?
function MEDALHAS_TEM_SITUACAO(porCargo) {
  return gruposMedalhas().some(g => g.itens.some(m => statusMedalha(m, estado.medalhas, porCargo).status !== "pendente"));
}
function htmlMedalhas() {
  const porCargo = chegadasPorCargo(estado.chegadas);
  const temDados = (conectado || temGuardado()) && MEDALHAS_TEM_SITUACAO(porCargo);
  const nomes = { presente: "Presente", representado: "Representado", ausente: "AUSENTE – pular", pendente: "" };
  let html = "";
  for (const g of gruposMedalhas()) {
    html += `<tr class="grupo"><td colspan="4">${esc(g.medalha)}</td></tr>`;
    for (const m of g.itens) {
      const st = temDados ? statusMedalha(m, estado.medalhas, porCargo) : { status: "pendente" };
      const situacao = st.status === "representado" ? `Representado por ${esc(st.representante)}` : nomes[st.status];
      const ag = nomeAgraciado(m);
      html += `
        <tr class="${st.status === "ausente" ? "riscado" : ""}">
          <td class="c-num">${m.n}</td>
          <td><b>${esc(ag.principal)}</b>${ag.secundario ? `<div class="guerra">${esc(ag.secundario)}</div>` : ""}${m.guerra ? `<div class="guerra">${esc(m.guerra)}</div>` : ""}</td>
          <td class="c-sit">${situacao || "☐ Presente&nbsp;&nbsp;☐ Ausente"}</td>
          <td class="c-rep">${st.status === "representado" ? "" : '<span class="linha"></span>'}</td>
        </tr>`;
    }
  }
  return cabecalho("Medalhas – ordem de entrega",
      temDados ? `Situação registrada no app até ${conectado ? agora() : horaGuardada()}` : "Marque à mão a situação de cada agraciado") + `
    <table class="tabela">
      <thead><tr><th>Nº</th><th>Agraciado</th><th>Situação</th><th>Representante (se houver)</th></tr></thead>
      <tbody>${html}</tbody>
    </table>`;
}

// ---------- Cartões do cerimonial (modelo dos documentos base) ----------
// Cartão pequeno (sem brasão): número de ordem em destaque, para recortar
function cartao({ ordem = "", nome = "", cargo = "" }) {
  const campo = v => v ? `<span class="valor">${esc(v)}</span>` : `<span class="linha"></span>`;
  return `
    <div class="cartao">
      <div class="cartao-ordem">${ordem || "&nbsp;"}</div>
      <div class="cartao-corpo">
        <div class="campo"><b>Nome:</b> ${campo(nome)}</div>
        <div class="campo"><b>Cargo:</b> ${campo(cargo)}</div>
        <div class="campo"><b>Repres.:</b> <span class="linha"></span></div>
        <div class="campo"><b>Cargo:</b> <span class="linha"></span></div>
      </div>
    </div>`;
}
function htmlCartoes() {
  const lista = [];
  let i = 0;
  for (const c of cargosDaLista()) {
    i++;
    const qtd = c.tipo === "Várias" ? 2 : 1;
    for (let k = 0; k < qtd; k++) {
      lista.push({ ordem: i, nome: c.tipo === "Várias" ? "" : nomePrevisto(c, estado.cargosEdit), cargo: c.cargo });
    }
  }
  for (let k = 0; k < 10; k++) lista.push({});   // cartões em branco
  // Cartões por folha: 16 (padrão), 12 ou 14 – sempre em 2 colunas
  const porFolha = [12, 14, 16].includes(Number(params.get("por"))) ? Number(params.get("por")) : 16;
  const amostra = params.get("amostra") === "1";
  const usados = amostra ? lista.slice(0, porFolha) : lista;
  let html = "";
  for (let p = 0; p < usados.length; p += porFolha) {
    html += `<div class="folha" style="--linhas:${porFolha / 2}">${usados.slice(p, p + porFolha).map(cartao).join("")}</div>`;
  }
  return `<p class="aviso nao-imprimir">${lista.length} cartões, ${porFolha} por folha (${Math.ceil(lista.length / porFolha)} folhas A4):
    um por cargo na ordem de precedência, 2 para cada cargo com várias pessoas e 10 em branco.
    O número grande é a ordem de leitura. Recorte nas linhas tracejadas.</p>` + html;
}

// ---------- desenhar ----------
function render() {
  document.body.dataset.tipo = tipo;
  document.querySelectorAll("[data-tipo]").forEach(b => b.classList.toggle("ativo", b.dataset.tipo === tipo));
  const f = { presentes: htmlPresentes, completa: htmlCompleta, medalhas: htmlMedalhas, cartoes: htmlCartoes }[tipo] || htmlPresentes;
  $("#conteudo").innerHTML = f();
}

document.querySelectorAll("[data-tipo]").forEach(b => b.addEventListener("click", () => {
  tipo = b.dataset.tipo;
  history.replaceState(null, "", "?tipo=" + tipo);
  render();
}));
$("#btnImprimir").addEventListener("click", () => window.print());

render();   // desenha já com os dados do CSV (funciona sem internet)

$("#status").textContent = temGuardado() ? `Conectando… (mostrando dados de ${horaGuardada()})` : "Conectando…";
await iniciar();
ouvirTudo(s => {
  estado = { ...s, em: Date.now() };
  conectado = true;
  jaRecebeu = true;
  $("#status").textContent = "Dados ao vivo ✓";
  render();
});
// Se a conexão cair (por exemplo, ao trocar para a rede da impressora), a página
// continua com os dados que já tinha e avisa a hora deles.

onValue(ref(db, ".info/connected"), snap => {
  if (snap.val() === true) {
    if (jaRecebeu && !conectado) { conectado = true; $("#status").textContent = "Dados ao vivo ✓"; render(); }
    return;
  }
  if (!conectado) return;
  conectado = false;
  estado = { ...estado, em: Date.now() };
  $("#status").textContent = `Sem conexão: dados de ${horaGuardada()}`;
  render();
});
