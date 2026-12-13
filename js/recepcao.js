// Tela da Recepção (celulares da equipe)
import {
  iniciar, ouvirTudo, db, ref, push, update, remove, serverTimestamp,
  CARGOS, CARGO_POR_ORDEM, esc, normalizar, hora, $, idAparelho,
  nomePrevisto, listaChegadas, chegadasPorCargo, cargoLeitura, toast, gravar,
  nomeCerimonialista, pedirCerimonialista, novaChave, estadoGuardado
} from "./comum.js";

const meuId = idAparelho();
let estado = { chegadas: {}, medalhas: {}, cargosEdit: {} };
let abaAtual = "cargos";

// ---------- cerimonialista ----------
function atualizarBotaoCerimonialista() {
  $("#btnCerimonialista").textContent = "👤 " + (nomeCerimonialista() || "…");
}

// ---------- lista de cargos ----------
function correspondeBusca(textos, termo) {
  if (!termo) return true;
  const alvo = normalizar(textos.join(" "));
  return termo.split(/\s+/).every(p => alvo.includes(p));
}

function renderCargos() {
  const termo = normalizar($("#busca").value.trim());
  const porCargo = chegadasPorCargo(estado.chegadas);
  let html = "";
  let secaoAgraciado = false;

  for (const c of CARGOS) {
    const regs = porCargo.get(c.ordem) || [];
    const previsto = nomePrevisto(c, estado.cargosEdit);
    const textos = [c.opcao, c.cargo, previsto, ...regs.map(r => r.nome + " " + (r.complemento || ""))];
    if (!correspondeBusca(textos, termo)) continue;

    if (c.tipo === "Agraciado" && !secaoAgraciado) {
      html += `<div class="secao">Civis agraciados (não entram na nominata)</div>`;
      secaoAgraciado = true;
    }

    const duplicado = c.tipo === "Única" && regs.length > 1;
    const classe = duplicado ? "atencao" : regs.length ? "chegou" : "";
    const selo = c.tipo === "Várias" ? '<span class="selo varias">vários</span>'
               : c.tipo === "Agraciado" ? '<span class="selo agraciado">agraciado</span>' : "";

    let detalhe = previsto && !regs.length ? `<div class="detalhe">${esc(previsto)}</div>` : "";
    let chegou = "";
    if (regs.length) {
      chegou = regs.map(r => `
        <div class="chegou-tag">✓ ${esc(r.nome)}${r.complemento ? " – " + esc(r.complemento) : ""}
          ${r.representando ? '<span class="selo rep">representante</span>' : ""}
          <div class="detalhe">${hora(r.hora)} · por ${esc(r.cerimonialista || "?")}</div>
        </div>`).join("");
      if (duplicado) chegou = `<div class="detalhe"><b>⚠ Possível duplicidade (${regs.length} registros)</b></div>` + chegou;
    }

    html += `
      <button class="cartao ${classe}" data-cargo="${c.ordem}" type="button">
        <div class="titulo">${esc(c.opcao)} ${selo}</div>
        ${detalhe}${chegou}
      </button>`;
  }

  // Registros "Outro"
  const outros = listaChegadas(estado.chegadas)
    .filter(r => r.outro && correspondeBusca([r.nome, r.cargoTexto], termo))
    .sort((a, b) => (a.hora || 0) - (b.hora || 0));
  if (outros.length) {
    html += `<div class="secao">Registrados como "Outro"</div>`;
    html += outros.map(r => `
      <div class="cartao atencao" style="cursor:default">
        <div class="titulo">${esc(r.nome)}</div>
        <div class="detalhe">${esc(r.cargoTexto)}</div>
        <div class="detalhe">${hora(r.hora)} · por ${esc(r.cerimonialista || "?")}</div>
      </div>`).join("");
  }

  $("#listaCargos").innerHTML = html || `<div class="vazio">Nada encontrado para essa busca.<br>Use o botão "Outro" acima.</div>`;
}

// ---------- registrados por mim ----------
function renderMeus() {
  const termo = normalizar($("#busca").value.trim());
  const meus = listaChegadas(estado.chegadas)
    .filter(r => r.dispositivo === meuId)
    .filter(r => correspondeBusca([r.nome, cargoLeitura(r), r.complemento], termo))
    .sort((a, b) => (b.hora || 0) - (a.hora || 0));

  document.querySelector('[data-aba="meus"]').textContent = `Registrados por mim (${
    listaChegadas(estado.chegadas).filter(r => r.dispositivo === meuId).length})`;

  if (!meus.length) {
    $("#listaMeus").innerHTML = `<div class="vazio">Você ainda não registrou nenhuma chegada neste celular.</div>`;
    return;
  }
  $("#listaMeus").innerHTML = meus.map(r => `
    <div class="cartao ${r.outro ? "atencao" : "chegou"}" style="cursor:default">
      <div class="titulo">${esc(r.nome)}</div>
      <div class="detalhe">${esc(cargoLeitura(r))}</div>
      <div class="detalhe">Registrado às ${hora(r.hora)}</div>
      <div style="display:flex;gap:10px;margin-top:12px">
        <button class="btn" style="flex:1" data-editar="${r.id}" type="button">✏️ Editar</button>
        <button class="btn perigo" style="flex:1" data-desfazer="${r.id}" type="button">↩ Desfazer</button>
      </div>
    </div>`).join("");
}

function render() {
  renderCargos();
  renderMeus();
}

// ---------- janela de registro / edição ----------
function opcoesEncaixe(selecionado) {
  let html = `<option value="1">No início da nominata</option>`;
  for (const c of CARGOS) {
    if (c.tipo === "Agraciado") continue;
    const v = c.ordem + 0.5;   // fica entre este cargo e o próximo
    html += `<option value="${v}" ${v === selecionado ? "selected" : ""}>Depois de: ${esc(c.opcao)}</option>`;
  }
  html += `<option value="899" ${selecionado === 899 || selecionado == null ? "selected" : ""}>No final da nominata</option>`;
  return html;
}

// abrirJanela({ cargo: ordem }) | abrirJanela({ outro: true }) | abrirJanela({ registro })
function abrirJanela({ cargo: ordemCargo, outro = false, registro = null }) {
  const editando = !!registro;
  if (registro) { outro = !!registro.outro; ordemCargo = registro.cargo; }
  const cargo = outro ? null : CARGO_POR_ORDEM.get(ordemCargo);
  const previsto = cargo ? nomePrevisto(cargo, estado.cargosEdit) : "";
  const regsExistentes = cargo
    ? (chegadasPorCargo(estado.chegadas).get(cargo.ordem) || []).filter(r => r.id !== registro?.id)
    : [];

  let representando = registro?.representando || false;

  let aviso = "";
  if (!editando && regsExistentes.length) {
    const lista = regsExistentes.map(r =>
      `<li>${esc(r.nome)}${r.complemento ? " – " + esc(r.complemento) : ""} (${hora(r.hora)}, por ${esc(r.cerimonialista || "?")})</li>`).join("");
    aviso = cargo.tipo === "Única"
      ? `<div class="aviso"><b>⚠ Este cargo já foi registrado:</b><ul style="margin:6px 0 0;padding-left:20px">${lista}</ul>
         É um cargo de uma só pessoa. Se registrar de novo, o speaker verá um alerta de possível duplicidade.</div>`
      : `<div class="aviso" style="background:#eef;border-color:#99c"><b>Já registrados neste cargo:</b>
         <ul style="margin:6px 0 0;padding-left:20px">${lista}</ul></div>`;
  }

  const titulo = outro ? "Outro (não está na lista)" : esc(cargo.opcao);
  const sub = outro ? "Será destacado em amarelo para o speaker confirmar com o cerimonial."
                    : esc(cargo.cargo);

  const ov = document.createElement("div");
  ov.className = "sobreposicao";
  ov.innerHTML = `
    <form class="janela" autocomplete="off">
      <h2>${titulo}</h2>
      <div class="cargo-sub">${sub}</div>
      ${aviso}
      <label id="rotNome">Nome (posto e nome)</label>
      <input type="text" name="nome" required>
      ${outro ? `
        <label>Cargo / instituição</label>
        <input type="text" name="cargoTexto" required value="${esc(registro?.cargoTexto || "")}">
        <label>Encaixar na nominata</label>
        <select name="encaixe">${opcoesEncaixe(registro?.ordemManual)}</select>
      ` : ""}
      ${cargo?.tipo === "Várias" ? `
        <label>Complemento (pasta, vara, unidade…) – opcional</label>
        <input type="text" name="complemento" value="${esc(registro?.complemento || "")}">
      ` : ""}
      ${!outro ? `
        <button class="interruptor" type="button" id="btnRep"><span class="bola"></span> É representante</button>
      ` : ""}
      <div class="aviso" style="background:#f4f4f4;border-color:#ccc;margin-top:16px">
        <div style="font-size:13px;color:#666;font-weight:700">O SPEAKER VAI LER:</div>
        <div id="previa" style="margin-top:4px"></div>
      </div>
      <div class="acoes">
        <button class="btn verde grande" type="submit">${editando ? "Salvar alterações"
          : regsExistentes.length && cargo?.tipo === "Única" ? "Registrar mesmo assim" : "✓ Confirmar chegada"}</button>
        <button class="btn grande" type="button" data-cancelar>Cancelar</button>
      </div>
    </form>`;
  document.body.appendChild(ov);

  const f = ov.querySelector("form");
  const inpNome = f.elements.nome;
  inpNome.value = registro ? registro.nome : (cargo?.tipo === "Única" || cargo?.tipo === "Agraciado" ? previsto : "");

  const btnRep = ov.querySelector("#btnRep");
  function atualizarRep() {
    if (!btnRep) return;
    btnRep.classList.toggle("ligado", representando);
    $("#rotNome", ov).textContent = representando
      ? "Nome do REPRESENTANTE (quem chegou)"
      : "Nome (posto e nome)";
  }
  function atualizarPrevia() {
    const nome = inpNome.value.trim() || "…";
    let txt;
    if (outro) txt = (f.elements.cargoTexto.value.trim() || "…");
    else txt = cargoLeitura({
      cargo: cargo.ordem, representando,
      complemento: f.elements.complemento?.value.trim()
    });
    const extra = cargo?.tipo === "Agraciado"
      ? `<div style="color:#666;font-size:14px;margin-top:6px">(Agraciado: não entra na leitura da nominata, só aparece como presente na lista de medalhas.)</div>` : "";
    $("#previa", ov).innerHTML = `<b style="font-size:19px">${esc(nome)}</b>${representando ? "," : ""}<br>${esc(txt)}${extra}`;
  }
  btnRep?.addEventListener("click", () => {
    representando = !representando;
    // Ao ligar "representante", limpa o nome previsto (o nome agora é de quem chegou)
    if (representando && inpNome.value.trim() === previsto) inpNome.value = "";
    if (!representando && !inpNome.value.trim() && previsto) inpNome.value = previsto;
    atualizarRep(); atualizarPrevia();
    inpNome.focus();
  });
  f.addEventListener("input", atualizarPrevia);
  atualizarRep(); atualizarPrevia();
  if (!inpNome.value) inpNome.focus();

  ov.querySelector("[data-cancelar]").addEventListener("click", () => ov.remove());

  f.addEventListener("submit", e => {
    e.preventDefault();
    const nome = inpNome.value.trim();
    if (!nome) { inpNome.focus(); return; }
    const dados = {
      nome,
      representando: outro ? false : representando,
      complemento: f.elements.complemento?.value.trim() || "",
    };
    if (outro) {
      dados.outro = true;
      dados.cargo = null;
      dados.cargoTexto = f.elements.cargoTexto.value.trim();
      dados.ordemManual = Number(f.elements.encaixe.value);
    } else {
      dados.outro = false;
      dados.cargo = cargo.ordem;
    }

    if (editando) {
      if (!estado.chegadas[registro.id]) {
        alert("Este registro foi apagado por outro aparelho (Admin).\nSe a autoridade chegou, registre de novo pelo cartão.");
        ov.remove();
        return;
      }
      gravar("update", "chegadas/" + registro.id, dados);
      toast("Alterações salvas ✓");
    } else {
      dados.cerimonialista = nomeCerimonialista();
      dados.dispositivo = meuId;
      dados.hora = serverTimestamp();
      gravar("set", "chegadas/" + novaChave("chegadas"), dados);
      toast("Chegada registrada ✓");
    }
    ov.remove();
    $("#busca").value = "";
    render();
  });
}

// ---------- eventos ----------
function trocarAba(aba) {
  abaAtual = aba;
  document.querySelectorAll(".aba").forEach(b => b.classList.toggle("ativa", b.dataset.aba === aba));
  $("#abaCargos").hidden = aba !== "cargos";
  $("#abaMeus").hidden = aba !== "meus";
  window.scrollTo(0, 0);
}

document.querySelectorAll(".aba").forEach(b => b.addEventListener("click", () => trocarAba(b.dataset.aba)));
$("#busca").addEventListener("input", render);
$("#btnOutro").addEventListener("click", () => abrirJanela({ outro: true }));
$("#btnCerimonialista").addEventListener("click", async () => {
  await pedirCerimonialista(false);
  atualizarBotaoCerimonialista();
});

$("#listaCargos").addEventListener("click", e => {
  const card = e.target.closest("[data-cargo]");
  if (card) abrirJanela({ cargo: Number(card.dataset.cargo) });
});

$("#listaMeus").addEventListener("click", e => {
  const ed = e.target.closest("[data-editar]");
  const df = e.target.closest("[data-desfazer]");
  if (ed) {
    const r = estado.chegadas[ed.dataset.editar];
    if (r) abrirJanela({ registro: { id: ed.dataset.editar, ...r } });
  } else if (df) {
    const r = estado.chegadas[df.dataset.desfazer];
    if (!r) return;
    if (confirm(`Desfazer o registro de "${r.nome}"?\n\nEle sai da nominata do speaker.`)) {
      gravar("remove", "chegadas/" + df.dataset.desfazer);
      toast("Registro desfeito");
    }
  }
});

// ---------- início ----------
// Mostra os cartões na hora (com os últimos dados guardados), antes mesmo de conectar
atualizarBotaoCerimonialista();
estado = estadoGuardado();
render();
if (!nomeCerimonialista()) { await pedirCerimonialista(true); atualizarBotaoCerimonialista(); }
await iniciar();
ouvirTudo(s => { estado = s; render(); });
