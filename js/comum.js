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

// Grava sem esperar a confirmação do servidor (funciona offline: envia quando a internet voltar)
export function gravar(promessa) {
  promessa.catch(err => {
    console.error(err);
    alert("O servidor recusou a gravação:\n" + err.message);
  });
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
  let jaConectou = false;
  onValue(ref(db, ".info/connected"), snap => {
    if (snap.val() === true) {
      jaConectou = true;
      el.className = "conexao online";
      el.textContent = "● Online";
    } else {
      el.className = "conexao offline";
      el.textContent = jaConectou
        ? "⚠ Sem conexão: o que for registrado será enviado quando a internet voltar. Não feche a página."
        : "Conectando…";
    }
  });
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
export async function iniciar({ pin = null } = {}) {
  montarIndicadorConexao();
  if (pin) await pedirPin(pin);
  await new Promise((resolve, reject) => {
    const parar = onAuthStateChanged(auth, user => {
      if (user) { parar(); resolve(); }
    });
    signInAnonymously(auth).catch(err => {
      console.error(err);
      alert("Não foi possível conectar ao Firebase (login anônimo).\n" + err.message);
      reject(err);
    });
  });
}

// ---------- dados ao vivo ----------
// Chama callback({ chegadas, medalhas, cargosEdit }) sempre que algo mudar.
export function ouvirTudo(callback) {
  const estado = { chegadas: {}, medalhas: {}, cargosEdit: {} };
  const avisar = () => callback(estado);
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
  if (c.representando) txt = "representando o(a) " + txt;
  return txt;
}

// Nominata (para o Speaker): só quem chegou e não é Agraciado.
export function calcularNominata(chegadas) {
  const lista = listaChegadas(chegadas).filter(c => {
    if (c.outro) return true;
    const cargo = CARGO_POR_ORDEM.get(c.cargo);
    return cargo && cargo.tipo !== "Agraciado";
  });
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
    const duplicado = !c.outro && cargo?.tipo === "Única" && contagem.get(c.cargo) > 1;
    return {
      ...c,
      posicao: c.ordemManual ?? cargo?.ordem ?? 9999,
      leitura: cargoLeitura(c),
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
