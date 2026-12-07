/* =====================================================================================
   TELAS — Agenda da equipe (3.6): ausências, aniversários e feriados das próximas 13 semanas
   -------------------------------------------------------------------------------------
   Regras: só as ausências que o RH registrou; o motivo nunca aparece; aniversário só com dia e mês;
   feriado local só na linha de quem o tem (SP ou BA pela cidade de referência).
   ===================================================================================== */
(function (raiz) {
  "use strict";
  const GP = raiz.GP;
  const { esc, icone, primeiroNome, plural } = GP.util;
  const calc = GP.calc, dom = GP.dominio, ui = GP.ui, c = GP.ui.c;
  const E = () => ui.estado;

  function pessoasDaAgenda() {
    const ctx = E().ctx;
    const pessoas = ui.membrosDaVisao().map((m) => dom.infoMembro(ctx, m));
    // A equipe inclui a liderança (4.5: "membros da equipe, incluindo a liderança")
    if (E().visao !== "rh") {
      const eu = dom.pessoa(ctx, E().eu.id);
      const meuItem = ctx.idx.membroPorUsuario[E().eu.id];
      pessoas.unshift(Object.assign({}, eu, { userId: eu.id, cidadeSigla: meuItem && /BA/.test(meuItem.cidade || "") ? "BA" : "SP", ehLideranca: true }));
    }
    return pessoas;
  }

  ui.rotas.agenda = function () {
    const ctx = E().ctx;
    const pessoas = pessoasDaAgenda();
    const ag = dom.agendaEquipe(ctx, pessoas, { inicio: ctx.hoje, semanas: 13, liderancaId: E().visao !== "rh" ? E().eu.id : null });
    let h = c.cabecalho("agenda", "Agenda da equipe", "<span>próximas 13 semanas · " + calc.fmtData(ag.inicio) + " a " + calc.fmtData(ag.fim) + "</span>");
    // Próximos 14 dias e próximo aniversário
    const prox = ag.aniversarios[0];
    h += '<div class="grade c3"><div class="card"><h3>Próximos 14 dias</h3>' +
      (ag.proximos14.fora.length ? ag.proximos14.fora.map((f) => '<div style="margin-bottom:6px">' + esc(f.pessoa.nome) + ' <span class="muted">fora até ' + calc.fmtData(f.ate) + ", volta em " + calc.fmtDiaSemana(f.volta) + ", " + calc.fmtData(f.volta) + "</span></div>").join("") : '<div class="muted">Ninguém fora.</div>') +
      ag.proximos14.feriados.map((f) => '<div class="muted" style="margin-top:6px">Feriado nacional em ' + calc.fmtData(f.data) + (f.nome && f.nome !== "Feriado" ? " · " + esc(f.nome) : "") + "</div>").join("") + "</div>" +
      '<div class="card"><h3>Próximo aniversário</h3>' + (prox ? c.pessoa(prox.pessoa, calc.fmtDiaSemana(prox.data) + ", " + calc.fmtData(prox.data), 44) : '<div class="muted">Nenhum nas próximas 13 semanas.</div>') + "</div>" +
      '<div class="card' + (ag.aviso.avisar ? " acao" : "") + '"><h3>Para planejar</h3>' + (ag.aviso.avisar && ag.pico.data
        ? "<div>" + (ag.aviso.comLideranca ? "Você e mais " + plural(ag.pico.pessoas.length - 1, "pessoa", "pessoas") : plural(ag.pico.pessoas.length, "pessoa", "pessoas")) + " fora entre " + calc.fmtData(ag.pico.data) + " e " + calc.fmtData(ag.pico.fim) + ' <span class="muted">(' + esc(ag.aviso.pct.texto) + ")</span>.</div>" +
          (ag.aviso.comLideranca ? '<p class="muted" style="font-size:12px">Uma liderança do mesmo setor pode receber as pendências e os avisos no período (4.2). Registre o substituto com a sua coordenação.</p>' : "")
        : '<div class="muted">Nenhum período com 30% ou mais da equipe fora.</div>') + "</div></div>";
    // Linha do tempo (07/12/2026: o RH achou confusa a anterior, de traços sem nome sobre uma régua). Agora é uma coluna
    // por semana, e o que acontece nela vem escrito: quem está fora e de quando a quando, os feriados com a data, quantos
    // estão fora (em âmbar a partir de 30% da equipe, a regra do "Para planejar") e os aniversários.
    const semanas = [];
    for (let i = 0; i < 13; i++) { const de = calc.addDias(ag.inicio, i * 7); semanas.push({ de, ate: calc.addDias(de, 6) }); }
    const toca = (s, a, b) => a <= s.ate && b >= s.de;
    const cidade = (sigla) => (sigla === "BA" ? "Salvador (BA)" : "São Paulo (SP)");
    const cab = semanas.map((s, i) => {
      const mes = i === 0 || s.de.slice(5, 7) !== semanas[i - 1].de.slice(5, 7) ? calc.mesDe(s.de).curto : "";
      return "<th" + (i === 0 ? ' class="agora"' : "") + '><span class="mes">' + esc(mes) + "</span>" + calc.fmtData(s.de) + '<span class="ate">a ' + calc.fmtData(s.ate) + "</span></th>";
    }).join("");
    const valem = ag.feriados.filter((f) => f.considera);
    const linhaFeriados = '<tr class="info"><td class="rotulo">Feriados</td>' + semanas.map((s) => "<td>" + valem.filter((f) => toca(s, f.data, f.data)).map((f) =>
      '<span class="feriado" title="' + esc((f.nome || "Feriado") + " · " + (f.sigla ? "só para quem segue " + cidade(f.sigla) : "para todos")) + '">' + calc.fmtData(f.data) +
      (f.sigla ? " <b>" + esc(f.sigla) + "</b>" : "") + "</span>").join("") + "</td>").join("") + "</tr>";
    const total = ag.linhas.length;
    const linhaFora = '<tr class="info"><td class="rotulo">Pessoas fora</td>' + semanas.map((s) => {
      const n = ag.linhas.filter((l) => l.ausencias.some((a) => toca(s, a.inicio, a.fim))).length;
      return "<td" + (n && total && n / total >= 0.3 ? ' class="alto" title="30% ou mais da equipe fora"' : "") + ">" + (n || '<span class="muted">—</span>') + "</td>";
    }).join("") + "</tr>";
    const linhasPessoas = ag.linhas.map((l) => '<tr><td class="quem">' + c.pessoa(l.pessoa, l.sigla + (l.pessoa.ehLideranca ? " · liderança" : ""), 26) + "</td>" + semanas.map((s, i) => {
      let cel = "";
      l.ausencias.filter((a) => toca(s, a.inicio, a.fim)).forEach((a) => {
        // o texto vai na primeira semana da ausência; nas seguintes, só a faixa azul continua
        const comeca = a.inicio >= s.de || i === 0;
        cel += '<div class="fora' + (comeca ? " inicio" : "") + (a.fim <= s.ate ? " fim" : "") + '" title="' + esc("Fora de " + calc.fmtData(a.inicio) + " a " + calc.fmtData(a.fim) + " · volta em " + calc.fmtData(a.volta)) + '">' +
          (comeca ? "<b>" + calc.fmtData(a.inicio) + "</b><small>a " + calc.fmtData(a.fim) + "</small>" : "") + "</div>";
      });
      if (l.aniversario && toca(s, l.aniversario, l.aniversario)) cel += '<div class="aniv" title="Aniversário">🎂 ' + calc.fmtData(l.aniversario) + "</div>";
      return "<td>" + cel + "</td>";
    }).join("") + "</tr>").join("");
    h += '<div class="card" style="margin-top:16px"><h3>Linha do tempo<span class="extra muted">uma coluna por semana</span></h3>' +
      (ag.linhas.some((l) => l.ausencias.length) ? "" : '<p class="muted" style="margin:0 0 10px">Ninguém da equipe tem ausência registrada nestas 13 semanas.</p>') +
      '<div class="semanas"><table><thead><tr><th></th>' + cab + "</tr></thead><tbody>" + linhaFeriados + linhaFora + linhasPessoas + "</tbody></table></div>" +
      '<div class="legenda"><span><i style="background:var(--botao)"></i>fora, de quando a quando (passe o mouse para ver a volta)</span><span>🎂 aniversário (só dia e mês)</span>' +
      "<span><b>SP</b> ou <b>BA</b>: feriado só de quem segue São Paulo ou Salvador</span></div></div>";
    // Listas (celular e leitura em ordem de data). Os feriados vêm do calendário do RH (ou da lista oficial, no ano sem
    // cadastro), inclusive os que a empresa não considera, que aparecem como dia útil.
    const para = (f) => (!f.sigla ? "todos" : "quem segue " + (f.sigla === "BA" ? "Salvador (BA)" : "São Paulo (SP)"));
    const doRH = ag.feriados.some((f) => f.fonte === "rh");
    const meuAniv = (dom.pessoa(ctx, E().eu.id) || {}).aniversario;
    h += '<div class="grade c2"><div class="card"><h3>Próximos aniversários' + (E().verComo ? "" : '<span class="extra"><button class="btn peq sec" data-acao="meu-aniversario">' + (meuAniv ? "Atualizar o meu" : "Cadastrar o meu") + "</button></span>") + "</h3>" +
      (ag.aniversarios.length ? '<div class="lista">' + ag.aniversarios.map((a) => '<div class="item">' + c.pessoa(a.pessoa, calc.fmtDiaSemana(a.data) + ", " + calc.fmtData(a.data), 30) + "</div>").join("") + "</div>" : c.vazio("Nenhum no período.")) +
      '<p class="muted" style="font-size:12px">Os aniversários vêm do perfil do Bitrix, e cada pessoa cadastra o seu aqui ou em Perfil. Quem pediu ao RH fica fora da lista.</p></div>' +
      '<div class="card"><h3>Feriados até ' + calc.fmtData(ag.fim) + (podeEditarFeriados() ? '<span class="extra"><button class="btn peq sec" data-acao="editar-feriados">Editar feriados</button></span>' : "") + "</h3>" +
      (ag.feriados.length ? '<div class="lista">' + ag.feriados.map((f) => '<div class="item' + (f.considera ? "" : " nao-vale") + '"><span class="num" style="width:44px;font-weight:700;color:var(--navy)">' + calc.fmtData(f.data) + '</span><div class="principal-item"><div>' + esc(f.nome || "Feriado") + '</div><div class="d">' +
        (f.considera ? "vale para " + esc(para(f)) : "não vale na Amorim: dia útil") + "</div></div></div>").join("") + "</div>" : c.vazio("Nenhum feriado no período.")) +
      '<p class="muted" style="font-size:12px">' + (doRH ? "Calendário de feriados cadastrado pelo RH." : "Lista oficial (feriados nacionais e os locais de SP e Salvador). O RH cadastra o calendário da empresa em Editar feriados.") + "</p></div></div>";
    return h;
  };

  /* ---------------- feriados da empresa: o RH cadastra (Políticas de Férias e Ausências, parte IV) ---------------- */
  // Um ano com itens no processo Feriados substitui, naquele ano, a lista oficial do app (dom.feriadosDoAno). Por isso
  // o cadastro de um ano começa sempre pela lista oficial inteira, e o RH ajusta: não considera, exclui ou acrescenta.
  const ABRANGENCIA = GP.schema.OPCOES.abrangenciaFeriado;
  const abrangenciaDe = (sigla) => (sigla === "SP" ? "São Paulo (SP)" : sigla === "BA" ? "Salvador (BA)" : "Todos");
  function podeEditarFeriados() { return (E().visao === "rh" || E().eu.admin) && !(E().ctx.recursos && E().ctx.recursos.feriados === false); }
  let anoFeriados = null;
  function corpoFeriados() {
    const ctx = E().ctx;
    const ano0 = Number(ctx.hoje.slice(0, 4));
    const ano = anoFeriados || ano0;
    const cad = dom.feriadosCadastrados(ctx, ano);
    let h = '<div class="abas" style="margin-bottom:14px">' + [ano0, ano0 + 1].map((a) => '<a href="#" data-acao="feriados-ano" data-ano="' + a + '" class="' + (a === ano ? "ativo" : "") + '">' + a + "</a>").join("") + "</div>";
    if (!cad.length) {
      const of = dom.feriadosOficiais(ctx, ano);
      return h + '<div class="aviso-info" style="margin-bottom:12px">O calendário de ' + ano + " ainda não foi cadastrado. Até lá valem estes " + of.length + " feriados: os nacionais da lei e os locais de SP e Salvador da Configuração. " +
        "Para mudar alguma coisa, cadastre o calendário a partir desta lista e ajuste.</div>" +
        '<div class="lista">' + of.map((f) => '<div class="item"><span class="num" style="width:44px;font-weight:700;color:var(--navy)">' + calc.fmtData(f.data) + '</span><div class="principal-item"><div>' + esc(f.nome) + '</div><div class="d">' + calc.fmtDiaSemana(f.data) + " · " + esc(abrangenciaDe(f.sigla)) + "</div></div></div>").join("") + "</div>" +
        '<button class="btn" style="margin-top:14px" data-acao="feriados-importar" data-ano="' + ano + '">Cadastrar o calendário de ' + ano + " a partir desta lista</button>";
    }
    h += '<div class="lista">' + cad.map((f) => '<div class="item' + (f.considera ? "" : " nao-vale") + '"><span class="num" style="width:44px;font-weight:700;color:var(--navy)">' + calc.fmtData(f.data) + "</span>" +
      '<div class="principal-item"><div>' + esc(f.nome) + '</div><div class="d">' + calc.fmtDiaSemana(f.data) + " · " + esc(f.abrangencia) + (f.considera ? "" : " · não vale: dia útil") + (f.observacao ? " · " + esc(f.observacao) : "") + "</div></div>" +
      '<div class="lado" style="flex-direction:row;gap:6px"><button class="btn peq sec" data-acao="feriado-considerar" data-id="' + esc(f.id) + '">' + (f.considera ? "Não considerar" : "Considerar") + "</button>" +
      '<button class="btn peq link excluir" data-acao="feriado-excluir" data-id="' + esc(f.id) + '" aria-label="Excluir">' + icone("lixeira", 14) + "</button></div></div>").join("") + "</div>" +
      '<div class="grupo-form" id="form-feriado" style="margin-top:16px"><div class="rotulo-grupo">Acrescentar ao calendário de ' + ano + "</div>" +
      '<div class="linha-campos">' + c.campo({ nome: "data", rotulo: "Data", tipo: "data", min: ano + "-01-01", max: ano + "-12-31" }) + c.campo({ nome: "nome", rotulo: "Nome", placeholder: "Ex.: Recesso de fim de ano" }) + "</div>" +
      '<div class="linha-campos">' + c.campo({ nome: "abrangencia", rotulo: "Vale para", tipo: "lista", opcoes: ABRANGENCIA, valor: "Todos" }) +
      c.campo({ nome: "considera", rotulo: "Na Amorim", tipo: "escolha", opcoes: [{ valor: "sim", rotulo: "Não é dia útil" }, { valor: "nao", rotulo: "É dia útil (só informativo)" }], valor: "sim" }) + "</div>" +
      c.campo({ nome: "observacao", rotulo: "Observação", opcional: true }) +
      '<button class="btn" data-acao="feriado-acrescentar">Acrescentar</button></div>';
    return h;
  }
  function redesenharFeriados() { const corpo = document.getElementById("painel-corpo"); if (corpo) { corpo.innerHTML = corpoFeriados(); corpo.dataset.limpo = "1"; } }
  ui.acoes["editar-feriados"] = function () {
    anoFeriados = null;
    ui.abrirPainel({
      titulo: "Feriados da empresa", largo: true,
      sub: "O que vale aqui vale nos prazos do app, nos pedidos de day off e na agenda da equipe. A política: nacionais para todos; estaduais e municipais de São Paulo ou de Salvador, pela cidade de referência de cada membro; pontos facultativos não se aplicam.",
      corpo: corpoFeriados(),
    });
    const corpo = document.getElementById("painel-corpo");
    if (corpo) corpo.dataset.limpo = "1"; // nada para perder ao fechar: cada mudança já grava
  };
  ui.acoes["feriados-ano"] = function (el) { anoFeriados = Number(el.dataset.ano); redesenharFeriados(); };
  ui.acoes["feriados-importar"] = function (el) {
    const ano = Number(el.dataset.ano);
    const lista = dom.feriadosOficiais(E().ctx, ano);
    ui.salvar(el, async () => {
      for (const f of lista) {
        await ui.criar("feriados", { titulo: f.nome, data: f.data, abrangencia: abrangenciaDe(f.sigla), considera: true, observacao: f.fonte === "configuracao" ? "Veio da Configuração do app" : "" });
      }
    }, { mensagem: "Calendário de " + ano + " cadastrado com " + lista.length + " feriados.", fechar: false, rotuloOcupado: "Cadastrando…" }).then(redesenharFeriados);
  };
  ui.acoes["feriado-considerar"] = function (el) {
    const f = (E().ctx.idx.porId.feriados || {})[el.dataset.id];
    if (!f) return;
    ui.salvar(el, () => ui.atualizar("feriados", f.id, { considera: !f.considera }), { mensagem: f.considera ? f.titulo + " passou a dia útil." : f.titulo + " voltou a valer.", fechar: false }).then(redesenharFeriados);
  };
  ui.acoes["feriado-excluir"] = function (el) {
    const f = (E().ctx.idx.porId.feriados || {})[el.dataset.id];
    if (!f || !window.confirm("Excluir " + f.titulo + " (" + calc.fmtDataAno(f.data) + ") do calendário? O item vai para a lixeira do CRM.")) return;
    ui.salvar(el, () => ui.excluir("feriados", f.id), { mensagem: "Excluído do calendário.", fechar: false }).then(redesenharFeriados);
  };
  ui.acoes["feriado-acrescentar"] = function (el) {
    const form = document.getElementById("form-feriado");
    if (!ui.validar(form, ["data", "nome", "abrangencia"])) return;
    const d = ui.lerForm(form);
    ui.salvar(el, () => ui.criar("feriados", { titulo: d.nome.trim(), data: d.data, abrangencia: d.abrangencia, considera: d.considera !== "nao", observacao: (d.observacao || "").trim() }),
      { mensagem: d.nome.trim() + " acrescentado ao calendário.", fechar: false }).then(redesenharFeriados);
  };
})(window);
