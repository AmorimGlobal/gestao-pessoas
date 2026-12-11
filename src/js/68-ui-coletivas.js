/* =====================================================================================
   TELA — Semanas coletivas (pedido do RH de 11/12/2026), só para o RH: #/ferias/coletivas
   -------------------------------------------------------------------------------------
   "Nesse ano como já fizemos a escala, consegue liberar para que eu coloque o período de
   todos? Apenas para já aparecer na agenda da equipe. Nos próximos, eles solicitam e vai
   diretamente pra mim."
   Uma linha por pessoa, com a semana coletiva que ela já tem no calendário (registrada ou
   pedida) e a escolha do RH: a do Natal ou a do Ano-Novo. "Salvar a escala" grava cada
   escolha: um item novo já aprovado (registrado pelo RH, sem aviso do Bitrix: o sino de
   cada pessoa e da liderança mostra), o pedido em andamento aprovado com a semana marcada,
   ou a semana trocada. Para tirar uma semana já registrada, o RH abre a ausência e exclui.
   As regras ficam em 53-ferias.js (cicloDaEscala, escalaColetiva, planoDaEscala).
   ===================================================================================== */
(function (raiz) {
  "use strict";
  const GP = raiz.GP;
  const { esc, plural } = GP.util;
  const calc = GP.calc, dom = GP.dominio, ui = GP.ui, c = GP.ui.c;
  const F = GP.ferias;
  const E = () => ui.estado;
  // as escolhas feitas na tela, por calendário e pessoa: sobrevivem aos redesenhos (busca, filtros) até salvar
  const escolhas = {};
  const escolhasDo = (ano) => (escolhas[ano] = escolhas[ano] || {});
  const semCampo = () => ((E().estrutura && E().estrutura.ausentes) || []).indexOf("ferias.coletiva") >= 0;
  const NOME_SEMANA = { 1: "Natal", 2: "Ano-Novo" };

  /** O calendário, as linhas e a escolha de cada pessoa (a marcada na tela, senão a semana que ela já tem) */
  function dados() {
    const ctx = E().ctx;
    const ciclo = F.cicloDaEscala(ctx.hoje);
    const linhas = F.escalaColetiva(ctx, ciclo);
    const marcadas = escolhasDo(ciclo.ano);
    const valor = {};
    linhas.forEach((l) => { valor[l.uid] = marcadas[l.uid] !== undefined ? marcadas[l.uid] : l.semana ? String(l.semana) : ""; });
    return { ciclo, semanas: F.semanasColetivas(ciclo), linhas, valor, plano: F.planoDaEscala(linhas, valor) };
  }
  /** As linhas que a busca e os filtros deixam ver */
  function visiveis(linhas, valor) {
    const fl = E().filtros || {};
    const busca = String(fl.coletivasBusca || "").trim().toLowerCase();
    const area = fl.coletivasArea || "";
    const sit = fl.coletivasSituacao || "";
    return linhas.filter((l) => (!busca || l.nome.toLowerCase().indexOf(busca) >= 0) && (!area || l.area === area) &&
      (!sit || (sit === "sem" ? !valor[l.uid] : sit === String(valor[l.uid]))));
  }
  function situacaoHtml(l, aSalvar) {
    let h;
    if (!l.item) h = '<span class="muted">sem semana</span>';
    else if (l.pendente) h = c.tag("Pedido em andamento" + (l.semana ? ": " + NOME_SEMANA[l.semana] : ""), "ambar");
    else if (!l.semana) h = c.tag("Registrada em " + F.periodoCurto(l.item), "cinza");
    else h = c.tag((F.ehPedido(l.item) ? "Aprovada: " : "Registrada: ") + NOME_SEMANA[l.semana], "verde");
    if (l.item) h += ' <a href="#/ferias/' + esc(l.item.id) + '" style="font-size:12px">abrir</a>';
    if (aSalvar) h += " " + c.tag(l.pendente ? "salvar aprova" : "a salvar", "azul");
    return h;
  }

  function tela() {
    const ctx = E().ctx;
    const volta = c.voltar("#/ferias", "Ausências Programadas");
    if (E().visao !== "rh") return volta + '<div class="card">' + c.vazio("Só o RH registra a escala das semanas coletivas.") + "</div>";
    if (semCampo()) return volta + c.cabecalho("ferias", "Semanas coletivas") + '<div class="aviso-atencao">A semana coletiva ainda não está no Bitrix: um administrador cria o campo em Configuração → "Criar ou completar a estrutura".</div>';
    const d = dados();
    const { ciclo, semanas, linhas, valor, plano } = d;
    const aSalvar = {};
    plano.criar.forEach((x) => { aSalvar[x.uid] = true; });
    plano.aprovar.concat(plano.mudar).forEach((x) => { aSalvar[String(x.item.responsavel)] = true; });
    const total = Object.keys(aSalvar).length;
    const conta = (n) => linhas.filter((l) => valor[l.uid] === String(n)).length;
    const fl = E().filtros || {};
    const vis = visiveis(linhas, valor);
    const areas = linhas.map((l) => l.area).filter((a, i, lista) => a && lista.indexOf(a) === i).sort((a, b) => a.localeCompare(b, "pt-BR"));
    const rotuloSemana = (s) => NOME_SEMANA[s.n] + ": " + calc.fmtData(s.inicio) + " a " + calc.fmtDataAno(s.fim);

    let h = volta + c.cabecalho("ferias", "Semanas coletivas", "<span>Calendário " + esc(ciclo.rotulo) + "</span><span>" + esc(rotuloSemana(semanas[0])) + "</span><span>" + esc(rotuloSemana(semanas[1])) + "</span>",
      '<button class="btn" data-acao="salvar-escala"' + (total ? "" : " disabled") + ">Salvar a escala" + (total ? " (" + total + ")" : "") + "</button>");
    h += '<div class="aviso-info" style="margin-bottom:16px">Marque a semana de cada pessoa e clique em "Salvar a escala". Cada semana entra já aprovada na Agenda da equipe, registrada pelo RH, sem aviso do Bitrix: a pessoa e a liderança veem no sino do app. ' +
      "Um pedido de semana coletiva em andamento é aprovado com a semana marcada. Para tirar uma semana já registrada, abra a ausência e exclua. Nos próximos anos, cada pessoa pede a sua semana e o pedido vem só para o RH.</div>";
    h += c.kpis([
      { valor: conta(1), rotulo: "Semana do Natal", tom: "azul" },
      { valor: conta(2), rotulo: "Semana do Ano-Novo", tom: "roxo" },
      { valor: linhas.filter((l) => !valor[l.uid]).length, rotulo: "Sem semana", tom: "ambar" },
      { valor: total, rotulo: "A salvar", tom: "verde" },
    ]);
    h += '<div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px">' +
      '<input class="entrada" style="max-width:260px" data-filtro="coletivasBusca" placeholder="Buscar pessoa…" aria-label="Buscar pessoa" value="' + esc(fl.coletivasBusca || "") + '">' +
      c.chips([{ valor: "", rotulo: "Todas as áreas" }].concat(areas.map((a) => ({ valor: a, rotulo: a, qt: linhas.filter((l) => l.area === a).length }))), fl.coletivasArea || "", "coletivas-area", "Área") +
      c.chips([{ valor: "", rotulo: "Todos" }, { valor: "sem", rotulo: "Sem semana" }, { valor: "1", rotulo: "Natal" }, { valor: "2", rotulo: "Ano-Novo" }], fl.coletivasSituacao || "", "coletivas-situacao", "Semana") + "</div>";
    const livres = vis.filter((l) => !l.item && !valor[l.uid]).length;
    if (livres) h += '<p class="muted" style="font-size:12.5px;margin:0 0 10px">' + plural(livres, "pessoa da lista está", "pessoas da lista estão") + ' sem semana. Marcar todas: ' +
      '<button class="btn peq sec" data-acao="coletivas-marcar" data-semana="1">Natal</button> <button class="btn peq sec" data-acao="coletivas-marcar" data-semana="2">Ano-Novo</button></p>';
    const radio = (l, v, rotulo) => '<label class="escolha" style="margin:0"><input type="radio" name="col-' + esc(l.uid) + '" value="' + v + '" data-mudar="coletivas-escolha" data-uid="' + esc(l.uid) + '"' +
      (valor[l.uid] === v ? " checked" : "") + ' aria-label="' + esc(l.nome + ": " + rotulo) + '"><span></span></label>';
    h += vis.length ? '<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Pessoa</th><th>Situação</th><th>Natal</th><th>Ano-Novo</th><th>Sem semana</th></tr></thead><tbody>' +
      vis.map((l) => "<tr><td>" + c.pessoa(dom.pessoa(ctx, l.uid), esc([l.area, l.lideranca ? "equipe de " + dom.pessoa(ctx, l.lideranca).nome : ""].filter(Boolean).join(" · ")), 28) + "</td>" +
        "<td>" + situacaoHtml(l, aSalvar[l.uid]) + "</td><td>" + radio(l, "1", "Natal") + "</td><td>" + radio(l, "2", "Ano-Novo") + "</td>" +
        // quem já tem a semana no calendário não volta para "sem semana" por aqui: o RH exclui a ausência
        "<td>" + (l.item ? '<span class="muted" title="Para tirar, abra a ausência e exclua">—</span>' : radio(l, "", "sem semana")) + "</td></tr>").join("") + "</tbody></table></div>"
      : c.vazio("Ninguém com esses filtros.");
    return h + "</div>";
  }

  ui.acoes["coletivas-escolha"] = function (el) {
    escolhasDo(F.cicloDaEscala(E().ctx.hoje).ano)[el.dataset.uid] = el.value;
    E().manterRolagem = true;
    ui.render();
  };
  ui.acoes["coletivas-marcar"] = function (el) {
    const d = dados();
    const marcadas = escolhasDo(d.ciclo.ano);
    visiveis(d.linhas, d.valor).filter((l) => !l.item && !d.valor[l.uid]).forEach((l) => { marcadas[l.uid] = el.dataset.semana; });
    E().manterRolagem = true;
    ui.render();
  };
  ui.acoes["coletivas-area"] = function (el) { E().filtros.coletivasArea = el.dataset.valor; E().manterRolagem = true; ui.render(); };
  ui.acoes["coletivas-situacao"] = function (el) { E().filtros.coletivasSituacao = el.dataset.valor; E().manterRolagem = true; ui.render(); };

  /** As escolhas gravadas viram as semanas das pessoas: saem da marcação; as que faltaram continuam marcadas */
  function limparGravadas(ciclo) {
    const marcadas = escolhasDo(ciclo.ano);
    F.escalaColetiva(E().ctx, ciclo).forEach((l) => { if (l.item && !l.pendente && String(l.semana) === String(marcadas[l.uid])) delete marcadas[l.uid]; });
  }

  ui.acoes["salvar-escala"] = function (el) {
    if (E().visao !== "rh" || semCampo()) return;
    const ctx = E().ctx, eu = E().eu;
    const { ciclo, semanas, linhas, plano } = dados();
    const total = plano.criar.length + plano.aprovar.length + plano.mudar.length;
    if (!total) { ui.avisar("Nada a salvar: marque a semana de quem falta."); return; }
    const nome = (uid) => dom.pessoa(ctx, uid).nome;
    const conta = (lista, n) => lista.filter((x) => x.semana === n).length;
    const resumo = [
      plano.criar.length ? plural(plano.criar.length, "semana nova", "semanas novas") + " (" + conta(plano.criar, 1) + " no Natal e " + conta(plano.criar, 2) + " no Ano-Novo)" : "",
      plano.aprovar.length ? plural(plano.aprovar.length, "pedido em andamento aprovado", "pedidos em andamento aprovados") + ": " + plano.aprovar.map((x) => nome(x.item.responsavel) + " (" + NOME_SEMANA[x.semana] + ")").join(", ") : "",
      plano.mudar.length ? plural(plano.mudar.length, "semana trocada", "semanas trocadas") + ": " + plano.mudar.map((x) => nome(x.item.responsavel) + " (para " + NOME_SEMANA[x.semana] + ")").join(", ") : "",
    ].filter(Boolean);
    if (!window.confirm("Salvar a escala das semanas coletivas?\n\n- " + resumo.join("\n- ") + "\n\nTudo entra já aprovado na Agenda da equipe.")) return;
    const porUid = {};
    linhas.forEach((l) => { porUid[l.uid] = l; });
    const datas = (n) => { const s = semanas[n - 1]; return { inicio: s.inicio, fim: s.fim, dias: F.diasCorridos(s.inicio, s.fim) }; };
    const agora = new Date().toISOString();
    let feitos = 0;
    ui.salvar(el, async () => {
      try {
        for (const x of plano.criar) {
          const l = porUid[x.uid];
          await ui.criar("ferias", Object.assign({
            titulo: "Férias coletivas · " + l.nome, responsavel: x.uid, autor: eu.id, lideranca: l.lideranca || "", estagio: "SUCCESS",
            tipo: "Férias", coletiva: true, rhDecisao: "Aprovada", rhEm: agora, rhComentario: "Escala de fim de ano registrada pelo RH.", justificativa: "",
          }, datas(x.semana)));
          feitos++;
        }
        for (const x of plano.aprovar) {
          const l = porUid[String(x.item.responsavel)];
          await ui.atualizar("ferias", x.item.id, Object.assign({ estagio: "SUCCESS", rhDecisao: "Aprovada", rhEm: agora, rhComentario: "Aprovada na escala de fim de ano do RH." },
            l && l.lideranca ? { lideranca: l.lideranca } : {}, datas(x.semana)));
          feitos++;
          if (String(x.item.responsavel) !== String(eu.id)) await GP.app.avisar([x.item.responsavel], "O RH aprovou a sua semana de férias coletivas: " + F.periodoCurto(datas(x.semana)) + ". Ela já está na agenda da equipe.");
        }
        for (const x of plano.mudar) {
          await ui.atualizar("ferias", x.item.id, datas(x.semana));
          feitos++;
          if (String(x.item.responsavel) !== String(eu.id)) await GP.app.avisar([x.item.responsavel], "O RH trocou a sua semana de férias coletivas para " + F.periodoCurto(datas(x.semana)) + ".");
        }
      } catch (e) {
        // o que já foi gravado fica (e a tela mostra): salvar de novo grava só o que faltou
        limparGravadas(ciclo);
        E().manterRolagem = true;
        ui.render();
        throw { codigo: e && e.codigo, descricao: "a escala parou em " + feitos + " de " + total + " (" + E().repo.mensagemErro(e) + "). Clique de novo em \"Salvar a escala\": o que já foi gravado não se repete" };
      }
      limparGravadas(ciclo);
      return true;
    }, { rotuloOcupado: "Salvando...", mensagem: "Escala salva: " + plural(total, "mudança", "mudanças") + ". As semanas estão na Agenda da equipe." });
  };

  GP.telas = GP.telas || {};
  GP.telas.coletivas = { tela };
})(typeof window !== "undefined" ? window : globalThis);
