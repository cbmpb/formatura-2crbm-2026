// Tela de Medalhas (equipe)
import {
  iniciar, ouvirTudo, db, ref, set, remove, serverTimestamp,
  MEDALHAS, CARGO_POR_ORDEM, esc, normalizar, hora, $, toast, gravar,
  chegadasPorCargo, statusMedalha, gruposMedalhas, nomeCerimonialista, pedirCerimonialista, estadoGuardado
} from "./comum.js";

let estado = { chegadas: {}, medalhas: {}, cargosEdit: {} };

const ROTULO = {
  presente: "✓ Presente",
  representado: "Representado",
  ausente: "Ausente",
  pendente: "Não confirmado"
};

function atualizarBotaoCerimonialista() {
  $("#btnCerimonialista").textContent = "👤 " + (nomeCerimonialista() || "…");
}

function render() {
  const termo = normalizar($("#busca").value.trim());
  const porCargo = chegadasPorCargo(estado.chegadas);
  const cont = { presente: 0, representado: 0, ausente: 0, pendente: 0 };
  let html = "";

  for (const g of gruposMedalhas()) {
    let itens = "";
    for (const m of g.itens) {
      const st = statusMedalha(m, estado.medalhas, porCargo);
      cont[st.status]++;
      if (termo && !termo.split(/\s+/).every(p =>
        normalizar(`${m.n} ${m.medalha} ${m.posto} ${m.nome} ${m.guerra}`).includes(p))) continue;

      const man = estado.medalhas[m.n];
      let linhaStatus = ROTULO[st.status];
      if (st.status === "representado") linhaStatus = `Representado por ${esc(st.representante)}`;
      let origem = "";
      if (st.origem === "auto") origem = "automático: cargo registrado na Recepção";
      else if (st.origem === "manual") origem = `marcado por ${esc(man.por || "?")} às ${hora(man.hora)}`;
      else if (m.cargo != null) origem = `fica Presente sozinho quando "${esc(CARGO_POR_ORDEM.get(m.cargo).opcao)}" for registrado na Recepção`;

      const ativo = s => st.origem === "manual" && st.status === s ? " ativo" : "";
      itens += `
        <div class="medalha st-${st.status}">
          <div class="med-cab">
            <span class="med-n">${m.n}</span>
            <div style="flex:1">
              ${m.guerra ? `<div class="guerra">${esc(m.guerra)}</div>` : ""}
              <div class="titulo">${esc(m.nome)}</div>
              <div class="detalhe">${esc(m.posto)}</div>
            </div>
          </div>
          <div class="med-status">${linhaStatus}</div>
          ${origem ? `<div class="detalhe">${origem}</div>` : ""}
          <div class="med-botoes">
            <button class="btn verde${ativo("presente")}" data-n="${m.n}" data-acao="presente" type="button">Presente</button>
            <button class="btn azul${ativo("representado")}" data-n="${m.n}" data-acao="representado" type="button">Representado</button>
            <button class="btn cinza${ativo("ausente")}" data-n="${m.n}" data-acao="ausente" type="button">Ausente</button>
            <button class="btn" data-n="${m.n}" data-acao="limpar" type="button" ${man ? "" : "disabled"}>Limpar</button>
          </div>
        </div>`;
    }
    if (itens) html += `<div class="secao">${esc(g.medalha)}</div>${itens}`;
  }

  $("#lista").innerHTML = html || `<div class="vazio">Nada encontrado para essa busca.</div>`;
  $("#resumo").innerHTML = `
    <span class="r-verde">${cont.presente} presentes</span>
    <span class="r-azul">${cont.representado} representados</span>
    <span class="r-cinza">${cont.ausente} ausentes</span>
    <span class="r-amarelo">${cont.pendente} a confirmar</span>`;
}

function pedirRepresentante(m, atual) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "sobreposicao";
    ov.innerHTML = `
      <form class="janela" autocomplete="off">
        <h2>Representado</h2>
        <div class="cargo-sub">${esc(m.posto)} ${esc(m.nome)}<br>${esc(m.medalha)}</div>
        <label>Nome de quem vai receber no lugar (posto e nome)</label>
        <input type="text" name="nome" required value="${esc(atual || "")}">
        <div class="acoes">
          <button class="btn azul grande" type="submit">Salvar</button>
          <button class="btn grande" type="button" data-cancelar>Cancelar</button>
        </div>
      </form>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector("input");
    inp.focus();
    ov.querySelector("[data-cancelar]").addEventListener("click", () => { ov.remove(); resolve(null); });
    ov.querySelector("form").addEventListener("submit", e => {
      e.preventDefault();
      const v = inp.value.trim();
      if (!v) return;
      ov.remove();
      resolve(v);
    });
  });
}

$("#lista").addEventListener("click", async e => {
  const b = e.target.closest("[data-acao]");
  if (!b) return;
  const n = Number(b.dataset.n);
  const m = MEDALHAS.find(x => x.n === n);
  const caminho = "medalhas/" + n;
  const acao = b.dataset.acao;

  if (acao === "limpar") {
    gravar("remove", caminho);
    toast("Marcação manual removida");
    return;
  }
  let representante = "";
  if (acao === "representado") {
    const st = statusMedalha(m, estado.medalhas, chegadasPorCargo(estado.chegadas));
    representante = await pedirRepresentante(m, st.representante);
    if (!representante) return;
  }
  gravar("set", caminho, {
    status: acao, representante, por: nomeCerimonialista(), hora: serverTimestamp()
  });
  toast(`${m.nome}: ${ROTULO[acao]}`);
});

$("#busca").addEventListener("input", render);
$("#btnCerimonialista").addEventListener("click", async () => {
  await pedirCerimonialista(false);
  atualizarBotaoCerimonialista();
});

atualizarBotaoCerimonialista();
estado = estadoGuardado();
render();
if (!nomeCerimonialista()) { await pedirCerimonialista(true); atualizarBotaoCerimonialista(); }
await iniciar();
ouvirTudo(s => { estado = s; render(); });
