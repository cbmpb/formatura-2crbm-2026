// Módulo comum: Firebase, login anônimo, PIN, indicador de conexão e regras de negócio
// compartilhadas pelas telas (Recepção, Medalhas, Speaker, Admin).

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase, ref, onValue, push, set, update, remove, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

import { firebaseConfig, PIN_ADMIN } from "./config.js";
import { CARGOS, MEDALHAS } from "./data.js";

export { ref, onValue, push, set, update, remove, serverTimestamp, CARGOS, MEDALHAS };

// Guarda as telas no aparelho para abrirem mesmo sem internet (ver sw.js)
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(err => console.warn("Service worker não registrado", err));
}

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
const auth = getAuth(app);

export const CARGO_POR_ORDEM = new Map(CARGOS.map(c => [c.ordem, c]));

// ---------- utilidades ----------
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export function normalizar(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
export function hora(ts) {
  if (!ts) return "--:--";
  return new Date(ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
export const $ = (sel, raiz = document) => raiz.querySelector(sel);

// Aviso rápido na parte de baixo da tela
export function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}

// ---------- gravação com fila guardada no aparelho ----------
// Cada gravação fica guardada no aparelho até o servidor confirmar. Se a página for
// recarregada ou fechada sem internet, ela é reenviada na próxima abertura.
// Reenviar é seguro: set/update/remove no mesmo caminho dão o mesmo resultado.
const CHAVE_FILA = "filaGravacoes";
const VALIDADE_FILA = 12 * 60 * 60 * 1000;   // descarta pendências com mais de 12 h
const lerFila = () => { try { return JSON.parse(localStorage.getItem(CHAVE_FILA)) || []; } catch { return []; } };
const salvarFila = f => localStorage.setItem(CHAVE_FILA, JSON.stringify(f));
const ouvintesFila = new Set();
const avisarFila = () => ouvintesFila.forEach(fn => fn(lerFila().length));
export const pendentes = () => lerFila().length;
export function aoMudarFila(fn) { ouvintesFila.add(fn); }

function executar(item) {
  const r = ref(db, item.caminho);
  const p = item.op === "set" ? set(r, item.dados)
          : item.op === "update" ? update(r, item.dados)
          : remove(r);
  p.then(() => {
    salvarFila(lerFila().filter(x => x.id !== item.id));
    avisarFila();
  }).catch(err => {
    console.error(err);
    salvarFila(lerFila().filter(x => x.id !== item.id));
    avisarFila();
    alert("O servidor recusou a gravação:\n" + err.message);
  });
}

// gravar("set" | "update" | "remove", "chegadas/abc", dados)
export function gravar(op, caminho, dados = null) {
  const item = { id: Math.random().toString(36).slice(2) + Date.now().toString(36), op, caminho, dados, em: Date.now() };
  salvarFila([...lerFila(), item]);
  avisarFila();
  // Antes do login, só guarda: o envio acontece quando o login terminar (reenviarPendentes)
  if (autenticado) executar(item);
}

// Nova chave para um registro (gerada no aparelho, funciona sem internet)
export function novaChave(caminho) { return push(ref(db, caminho)).key; }

function reenviarPendentes() {
  const agora = Date.now();
  const fila = lerFila().filter(x => agora - x.em < VALIDADE_FILA);
  salvarFila(fila);
  avisarFila();
  fila.forEach(executar);
}

// Nome de quem usa o aparelho (perguntado na primeira vez)
export function nomeCerimonialista() { return localStorage.getItem("cerimonialista") || ""; }

export function pedirCerimonialista(obrigatorio) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "sobreposicao";
    ov.innerHTML = `
      <form class="janela pin">
        <h2>Quem está usando este celular?</h2>
        <p>Seu posto e nome aparecem nos registros que você fizer.</p>
        <input type="text" placeholder="Ex.: Al Sd Fulano" style="letter-spacing:0;font-size:20px"
               value="${esc(nomeCerimonialista())}" required>
        <div class="acoes">
          <button class="btn primario grande" type="submit">Salvar</button>
          ${obrigatorio ? "" : '<button class="btn grande" type="button" data-cancelar>Cancelar</button>'}
        </div>
      </form>`;
    document.body.appendChild(ov);
    const input = ov.querySelector("input");
    input.focus();
    ov.querySelector("[data-cancelar]")?.addEventListener("click", () => { ov.remove(); resolve(); });
    ov.querySelector("form").addEventListener("submit", e => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      localStorage.setItem("cerimonialista", v);
      ov.remove();
      resolve();
    });
  });
}

// Identificador deste aparelho (para "Registrados por mim")
export function idAparelho() {
  let id = localStorage.getItem("idAparelho");
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem("idAparelho", id);
  }
  return id;
}

// ---------- indicador de conexão ----------
function montarIndicadorConexao() {
  const el = document.createElement("div");
  el.id = "conexao";
  el.className = "conexao conectando";
  el.textContent = "Conectando…";
  document.body.appendChild(el);
  let online = false;
  let jaConectou = false;
  const desenhar = () => {
    const n = pendentes();
    const espera = n ? ` ${n} registro(s) aguardando envio.` : "";
    if (online) {
      el.className = "conexao online";
      el.textContent = n ? `● Online · enviando ${n}…` : "● Online";
    } else {
      el.className = "conexao offline";
      el.textContent = jaConectou || n
        ? `⚠ Sem conexão: o que for registrado fica guardado e é enviado quando a internet voltar.${espera}`
        : "Conectando…";
    }
  };
  onValue(ref(db, ".info/connected"), snap => {
    online = snap.val() === true;
    if (online) jaConectou = true;
    desenhar();
  });
  aoMudarFila(desenhar);
  desenhar();
}

// ---------- PIN ----------
function pedirPin(tipo) {
  const esperado = PIN_ADMIN;
  const chave = "pin_" + tipo;
  if (localStorage.getItem(chave) === esperado) return Promise.resolve();
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "sobreposicao";
    ov.innerHTML = `
      <form class="janela pin">
        <h2>PIN do administrador</h2>
        <input type="password" inputmode="numeric" autocomplete="off" placeholder="Digite o PIN" required>
        <p class="erro" hidden>PIN incorreto</p>
        <button class="btn primario grande" type="submit">Entrar</button>
      </form>`;
    document.body.appendChild(ov);
    const input = ov.querySelector("input");
    input.focus();
    ov.querySelector("form").addEventListener("submit", e => {
      e.preventDefault();
      if (input.value.trim() === esperado) {
        localStorage.setItem(chave, esperado);
        ov.remove();
        resolve();
      } else {
        ov.querySelector(".erro").hidden = false;
        input.value = "";
        input.focus();
      }
    });
  });
}

// ---------- inicialização de cada tela ----------
// pin: "admin" | null
// Nunca trava a tela: se não houver internet, tenta de novo a cada 5 s.
// Quem já entrou uma vez continua conectado (o login fica guardado no aparelho).
let autenticado = false;
export const estaAutenticado = () => autenticado;
export async function iniciar({ pin = null } = {}) {
  montarIndicadorConexao();
  if (pin) await pedirPin(pin);
  try { await auth.authStateReady(); } catch {}
  while (!auth.currentUser) {
    try { await signInAnonymously(auth); }
    catch (err) { console.warn("Login anônimo falhou; nova tentativa em 5 s", err); await new Promise(r => setTimeout(r, 5000)); }
  }
  autenticado = true;
  reenviarPendentes();
}

// ---------- dados ao vivo ----------
// Chama callback({ chegadas, medalhas, cargosEdit }) sempre que algo mudar.
// Guarda a última versão no aparelho: se a página abrir sem internet, mostra o que havia.
const CHAVE_ESTADO = "ultimoEstado";
export function estadoGuardado() {
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE_ESTADO));
    if (g && Date.now() - g.em < VALIDADE_FILA) return { chegadas: g.chegadas || {}, medalhas: g.medalhas || {}, cargosEdit: g.cargosEdit || {}, em: g.em };
  } catch {}
  return { chegadas: {}, medalhas: {}, cargosEdit: {}, em: 0 };
}
export function ouvirTudo(callback) {
  const estado = estadoGuardado();
  let guardar = null;
  const avisar = () => {
    callback(estado);
    clearTimeout(guardar);
    guardar = setTimeout(() => {
      try { localStorage.setItem(CHAVE_ESTADO, JSON.stringify({ ...estado, em: Date.now() })); } catch {}
    }, 500);
  };
  onValue(ref(db, "chegadas"), s => { estado.chegadas = s.val() || {}; avisar(); });
  onValue(ref(db, "medalhas"), s => { estado.medalhas = s.val() || {}; avisar(); });
  onValue(ref(db, "cargos"), s => { estado.cargosEdit = s.val() || {}; avisar(); });
}

// Nome previsto (considera edição feita pelo Admin)
export function nomePrevisto(cargo, cargosEdit) {
  const ed = cargosEdit?.[cargo.ordem];
  return ed && typeof ed.nome === "string" ? ed.nome : cargo.nome;
}

// Lista de chegadas como array, com id
export function listaChegadas(chegadas) {
  return Object.entries(chegadas || {}).map(([id, c]) => ({ id, ...c }));
}

// Chegadas agrupadas por cargo (ordem do CSV)
export function chegadasPorCargo(chegadas) {
  const m = new Map();
  for (const c of listaChegadas(chegadas)) {
    if (c.cargo == null) continue;
    if (!m.has(c.cargo)) m.set(c.cargo, []);
    m.get(c.cargo).push(c);
  }
  for (const arr of m.values()) arr.sort((a, b) => (a.hora || 0) - (b.hora || 0));
  return m;
}

// Texto de leitura do cargo de uma chegada
export function cargoLeitura(c) {
  if (c.outro) return c.cargoTexto || "";
  const cargo = CARGO_POR_ORDEM.get(c.cargo);
  let txt = cargo ? cargo.cargo : "";
  if (c.complemento) txt += " – " + c.complemento;
  if (c.representando) {
    const trat = cargo?.tratamento || "";
    const art = /\(a\)/.test(trat) || !trat ? "o(a)" : /^(Excelentíssima|Senhora|Magnífica)/.test(trat) ? "a" : "o";
    // Civis agraciados: lê também o nome de quem está sendo representado
    const quem = cargo?.tipo === "Agraciado" && cargo.nome ? cargo.nome + ", " : "";
    txt = `representando ${art} ${trat ? trat + " " : ""}${quem}${txt}`;
  }
  return txt;
}

// Pronome de tratamento a ler antes do nome (só quando a própria autoridade está presente)
export function tratamentoDe(c) {
  if (c.outro || c.representando) return "";
  return CARGO_POR_ORDEM.get(c.cargo)?.tratamento || "";
}

// Nominata (para o Speaker): todos que chegaram, inclusive os civis agraciados (no fim).
export function calcularNominata(chegadas) {
  const lista = listaChegadas(chegadas).filter(c => c.outro || CARGO_POR_ORDEM.has(c.cargo));
  // duplicidade em cargos de tipo Única
  const contagem = new Map();
  for (const c of lista) if (!c.outro) contagem.set(c.cargo, (contagem.get(c.cargo) || 0) + 1);
  const medalhaPorCargo = new Map();
  for (const m of MEDALHAS) if (m.cargo != null) {
    if (!medalhaPorCargo.has(m.cargo)) medalhaPorCargo.set(m.cargo, []);
    medalhaPorCargo.get(m.cargo).push(m.medalha);
  }
  return lista.map(c => {
    const cargo = CARGO_POR_ORDEM.get(c.cargo);
    const duplicado = !c.outro && cargo && cargo.tipo !== "Várias" && contagem.get(c.cargo) > 1;
    return {
      ...c,
      posicao: c.ordemManual ?? cargo?.posicao ?? cargo?.ordem ?? 9999,
      leitura: cargoLeitura(c),
      tratamento: tratamentoDe(c),
      atencao: c.outro ? "Registro fora da lista" : duplicado ? "Possível duplicidade" : null,
      // selo de medalha só quando a própria autoridade (não representante) está presente
      medalhas: !c.outro && !c.representando ? (medalhaPorCargo.get(c.cargo) || []) : []
    };
  }).sort((a, b) => a.posicao - b.posicao || (a.hora || 0) - (b.hora || 0));
}

// Status de cada medalha: manual tem prioridade; senão automático pelo vínculo.
// Retorna { status: "presente"|"representado"|"ausente"|"pendente", representante, origem: "manual"|"auto"|null }
export function statusMedalha(m, medalhasDb, porCargo) {
  const man = medalhasDb?.[m.n];
  if (man && man.status) {
    return { status: man.status, representante: man.representante || "", origem: "manual" };
  }
  if (m.cargo != null) {
    const ch = porCargo.get(m.cargo) || [];
    if (ch.length) {
      const propria = ch.find(c => !c.representando);
      if (propria) return { status: "presente", representante: "", origem: "auto" };
      return { status: "representado", representante: ch[0].nome, origem: "auto" };
    }
  }
  return { status: "pendente", representante: "", origem: null };
}

// Nome do agraciado para leitura: posto curto vai junto ("Cap QOEM Fulano");
// cargo longo (civis) vai numa segunda linha.
export function nomeAgraciado(m) {
  const curto = m.posto.length <= 16 && !m.posto.includes(",");
  return curto ? { principal: `${m.posto} ${m.nome}`, secundario: "" }
               : { principal: m.nome, secundario: m.posto };
}

// Faixas de medalha consecutivas (mantém a ordem de entrega do CSV)
export function gruposMedalhas() {
  const grupos = [];
  for (const m of MEDALHAS) {
    const ult = grupos[grupos.length - 1];
    if (ult && ult.medalha === m.medalha) ult.itens.push(m);
    else grupos.push({ medalha: m.medalha, itens: [m] });
  }
  return grupos;
}
