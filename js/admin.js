// Tela de Administração (PIN do admin)
import {
  iniciar, ouvirTudo, db, ref, set, remove,
  CARGOS, MEDALHAS, CARGO_POR_ORDEM, esc, normalizar, hora, $, toast, gravar,
  listaChegadas, chegadasPorCargo, calcularNominata, cargoLeitura, statusMedalha, nomePrevisto
} from "./comum.js";

let estado = { chegadas: {}, medalhas: {}, cargosEdit: {} };

// ---------- resumo ----------
function renderResumo() {
  const todas = listaChegadas(estado.chegadas);
  const nominata = calcularNominata(estado.chegadas);
  const porCargo = chegadasPorCargo(estado.chegadas);
  const cont = { presente: 0, representado: 0, ausente: 0, pendente: 0 };
  for (const m of MEDALHAS) cont[statusMedalha(m, estado.medalhas, porCargo).status]++;
  $("#resumo").innerHTML = `
    <div>Chegadas registradas: <b>${todas.length}</b></div>
    <div>Na nominata do speaker: <b>${nominata.length}</b> (${nominata.filter(n => n.atencao).length} com alerta amarelo)</div>
    <div>Medalhas: <b>${cont.presente}</b> presentes, <b>${cont.representado}</b> representados,
         <b>${cont.ausente}</b> ausentes, <b>${cont.pendente}</b> a confirmar</div>
    <div>Nomes previstos alterados: <b>${Object.keys(estado.cargosEdit).length}</b></div>`;
}

// ---------- todas as chegadas ----------
function renderChegadas() {
  const lista = listaChegadas(estado.chegadas).sort((a, b) => (b.hora || 0) - (a.hora || 0));
  const alerta = new Map(calcularNominata(estado.chegadas).filter(n => n.atencao).map(n => [n.id, n.atencao]));
  $("#chegadas").innerHTML = lista.length ? lista.map(r => `
    <div class="item-admin${alerta.has(r.id) ? " com-alerta" : ""}">
      <div style="flex:1;min-width:0">
        ${alerta.has(r.id) ? `<div class="alerta-admin">⚠ ${esc(alerta.get(r.id))}</div>` : ""}
        <b>${esc(r.nome)}</b>
        <div class="detalhe">${esc(cargoLeitura(r))}</div>
        <div class="detalhe">${hora(r.hora)} · por ${esc(r.cerimonialista || "?")}</div>
      </div>
      <button class="btn perigo" data-apagar="${r.id}" type="button">Apagar</button>
    </div>`).join("") : `<div class="vazio">Nenhuma chegada registrada.</div>`;
}

$("#chegadas").addEventListener("click", e => {
  const b = e.target.closest("[data-apagar]");
  if (!b) return;
  const r = estado.chegadas[b.dataset.apagar];
  if (r && confirm(`Apagar o registro de "${r.nome}"?`)) {
    gravar("remove", "chegadas/" + b.dataset.apagar);
    toast("Registro apagado");
  }
});

// ---------- nomes previstos ----------
function renderCargos() {
  const termo = normalizar($("#buscaCargo").value.trim());
  // Só cargos de uma pessoa (Única/Agraciado) têm nome previsto
  const lista = CARGOS.filter(c => c.tipo !== "Várias")
    .filter(c => !termo || normalizar(c.opcao + " " + nomePrevisto(c, estado.cargosEdit)).includes(termo));
  $("#cargos").innerHTML = lista.map(c => {
    const editado = estado.cargosEdit[c.ordem] != null;
    return `
      <div class="item-admin coluna">
        <div><b>${esc(c.opcao)}</b> ${editado ? '<span class="selo rep">alterado</span>' : ""}</div>
        <div class="lado-a-lado">
          <input type="text" data-cargo="${c.ordem}" value="${esc(nomePrevisto(c, estado.cargosEdit))}"
                 placeholder="(sem nome previsto)" class="campo">
          <button class="btn verde" data-salvar="${c.ordem}" type="button">Salvar</button>
        </div>
        ${editado ? `<div class="detalhe">Original: ${esc(c.nome || "(vazio)")}
          <button class="btn" style="min-height:36px;padding:4px 10px;margin-left:6px" data-restaurar="${c.ordem}" type="button">Restaurar</button></div>` : ""}
      </div>`;
  }).join("");
}

$("#cargos").addEventListener("click", e => {
  const s = e.target.closest("[data-salvar]");
  const r = e.target.closest("[data-restaurar]");
  if (s) {
    const ordem = Number(s.dataset.salvar);
    const valor = $(`input[data-cargo="${ordem}"]`).value.trim();
    const cargo = CARGO_POR_ORDEM.get(ordem);
    if (valor === cargo.nome) gravar("remove", "cargos/" + ordem);
    else gravar("set", "cargos/" + ordem, { nome: valor });
    toast("Nome previsto salvo ✓");
    s.blur();
    renderCargos();
  } else if (r) {
    gravar("remove", "cargos/" + r.dataset.restaurar);
    toast("Nome original restaurado");
  }
});
$("#buscaCargo").addEventListener("input", renderCargos);

// ---------- exportar ----------
function baixarCsv(nomeArquivo, linhas) {
  // ";" e BOM: abre direto com acentos no Excel em português
  const txt = "﻿" + linhas.map(l => l.map(v => {
    const s = String(v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = nomeArquivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const dataHora = ts => ts ? new Date(ts).toLocaleString("pt-BR") : "";

$("#expChegadas").addEventListener("click", () => {
  const nominata = calcularNominata(estado.chegadas);
  const posicao = new Map(nominata.map((n, i) => [n.id, i + 1]));
  const lista = listaChegadas(estado.chegadas).sort((a, b) =>
    (posicao.get(a.id) ?? 9999) - (posicao.get(b.id) ?? 9999) || (a.hora || 0) - (b.hora || 0));
  const linhas = [["Ordem na nominata", "Hora", "Nome", "Leitura do cargo", "Opção (cargo)", "Complemento",
                   "Representante", "Fora da lista", "Alerta", "Registrado por"]];
  for (const r of lista) {
    const n = nominata.find(x => x.id === r.id);
    linhas.push([
      posicao.get(r.id) ?? "(agraciado – fora da nominata)",
      dataHora(r.hora), r.nome, cargoLeitura(r),
      r.outro ? "" : CARGO_POR_ORDEM.get(r.cargo)?.opcao, r.complemento,
      r.representando ? "Sim" : "", r.outro ? "Sim" : "", n?.atencao || "", r.cerimonialista
    ]);
  }
  baixarCsv("chegadas-formatura-2crbm-2026.csv", linhas);
});

$("#expMedalhas").addEventListener("click", () => {
  const porCargo = chegadasPorCargo(estado.chegadas);
  const linhas = [["Nº", "Medalha", "Posto ou cargo", "Nome", "Nome de guerra", "Situação", "Representante", "Origem da marcação", "Marcado por"]];
  const nomes = { presente: "Presente", representado: "Representado", ausente: "Ausente", pendente: "Não confirmado" };
  for (const m of MEDALHAS) {
    const st = statusMedalha(m, estado.medalhas, porCargo);
    const man = estado.medalhas[m.n];
    linhas.push([m.n, m.medalha, m.posto, m.nome, m.guerra, nomes[st.status], st.representante,
      st.origem === "manual" ? "Manual" : st.origem === "auto" ? "Automática (Recepção)" : "",
      st.origem === "manual" ? `${man.por || ""} ${dataHora(man.hora)}` : ""]);
  }
  baixarCsv("medalhas-formatura-2crbm-2026.csv", linhas);
});

// ---------- zerar (dupla confirmação) ----------
$("#btnZerar").addEventListener("click", () => {
  const total = listaChegadas(estado.chegadas).length + Object.keys(estado.medalhas).length;
  const ov = document.createElement("div");
  ov.className = "sobreposicao";
  ov.innerHTML = `
    <form class="janela" autocomplete="off">
      <h2>Zerar todos os registros?</h2>
      <div class="aviso">Isso apaga <b>${listaChegadas(estado.chegadas).length} chegadas</b> e
        <b>${Object.keys(estado.medalhas).length} marcações de medalha</b> em todos os aparelhos.
        <b>Não dá para desfazer.</b><br><br>Os nomes previstos alterados são mantidos.</div>
      <label>Para confirmar, digite ZERAR</label>
      <input type="text" name="conf" autocapitalize="characters">
      <div class="acoes">
        <button class="btn primario grande" type="submit" disabled>Apagar tudo</button>
        <button class="btn grande" type="button" data-cancelar>Cancelar</button>
      </div>
    </form>`;
  document.body.appendChild(ov);
  const f = ov.querySelector("form");
  const btn = f.querySelector("[type=submit]");
  f.elements.conf.addEventListener("input", () => {
    btn.disabled = f.elements.conf.value.trim().toUpperCase() !== "ZERAR";
  });
  ov.querySelector("[data-cancelar]").addEventListener("click", () => ov.remove());
  f.addEventListener("submit", e => {
    e.preventDefault();
    if (btn.disabled) return;
    gravar("remove", "chegadas");
    gravar("remove", "medalhas");
    ov.remove();
    toast(total ? "Todos os registros foram apagados" : "Não havia registros");
  });
});

// ---------- início ----------
await iniciar({ pin: "admin" });
ouvirTudo(s => {
  estado = s;
  renderResumo();
  renderChegadas();
  // Não redesenha a lista de nomes enquanto alguém digita nela (perderia o texto)
  if (!document.activeElement?.matches?.("#cargos input")) renderCargos();
});
