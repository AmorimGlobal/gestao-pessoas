/* =====================================================================================
   TELAS — Início, Painel (liderança, coordenação, RH, CEO), Perfil e tour (4.4, 4.6, 4.7)
   ===================================================================================== */
(function (raiz) {
  "use strict";
  const GP = raiz.GP;
  const { esc, icone, primeiroNome, plural } = GP.util;
  const calc = GP.calc, dom = GP.dominio, ui = GP.ui, c = GP.ui.c;
  const E = () => ui.estado;

  /** Topo das telas de entrada (Início, Painéis, Meu setor), no visual da referência de 30/10/2026: data, título,
      a ação principal e o quadro de números (o "Ao vivo" saiu em 05/11/2026, a pedido do usuário). o = { titulo, sub, numeros: [{ valor, rotulo, tom }], links, acao } */
  function faixa(o) {
    return '<header class="topo-tela"><div class="texto">' + c.sobre() + '<h1 class="titulo-pagina">' + esc(o.titulo) + "</h1>" +
      (o.sub ? '<div class="sub">' + esc(o.sub) + "</div>" : "") + "</div>" +
      '<div class="acoes">' + (o.acao || "") + "</div></header>" +
      (o.numeros ? c.kpis(o.numeros) : "") + (o.links ? '<div class="links-topo">' + o.links + "</div>" : "");
  }
  function saudacao() {
    const h = new Date().getHours();
    return (h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite") + ", " + primeiroNome(E().eu.nome);
  }

  /* ================================================================ INÍCIO */
  ui.rotas.inicio = function () {
    const ctx = E().ctx;
    if (E().visao === "ceo") return inicioCEO();
    const visao = E().visao;
    // Liderança: a própria equipe. Coordenação sem equipe direta e RH: o que a visão enxerga.
    const equipe = ui.minhaEquipe();
    const amplo = visao === "rh" || (visao === "coordenacao" && !equipe.length);
    const base = amplo ? ui.membrosDaVisao() : equipe;
    const pend = dom.pendenciasDe(ctx, base, { uid: E().eu.id });
    const atrasadas = pend.filter((p) => p.atrasado).length;
    const semana = pend.filter((p) => !p.atrasado && p.prazo && calc.diffDias(ctx.hoje, p.prazo) <= 7).length;
    const links = (E().config && E().config.links) || {};
    const onde = visao === "rh" ? "em todas as equipes" : amplo ? "no setor" : "";
    const numeros = [
      { valor: atrasadas, rotulo: (atrasadas === 1 ? "pendência atrasada" : "pendências atrasadas") + (onde ? " " + onde : ""), tom: "vermelho" },
      { valor: semana, rotulo: "vencem nos próximos 7 dias" + (onde ? " " + onde : ""), tom: "ambar" },
      { valor: base.length, rotulo: (base.length === 1 ? "membro" : "membros") + (onde ? " " + onde : " na equipe"), tom: "azul" },
    ];
    let linksFaixa = '<a href="#/painel">Ver o que depende de você →</a>';
    if (links.manual) linksFaixa += '<a href="' + esc(links.manual) + '" target="_blank" rel="noopener">' + icone("manual", 14) + " Manual da liderança</a>";
    linksFaixa += '<a href="#" data-acao="abrir-tour">Rever o tour</a>';
    const acao = visao === "rh" ? '<a class="btn" href="#/painel/hoje">Abrir a fila do RH</a>'
      : '<button class="btn" data-acao="novo-feedback">' + icone("mais", 15) + " Registrar feedback</button>";
    let h = faixa({ titulo: saudacao(), sub: ctx.tri.rotulo, numeros, links: linksFaixa, acao });

    if (E().visao === "coordenacao") h += atalhosCoordenacao();
    if (E().visao === "rh") h += atalhosRH();
    h += proximos14();
    // a liderança vê o alinhamento semanal da própria equipe direta (WhatsApp)
    if (equipe.length && visao !== "rh") h += semanalDaEquipe(equipe);
    h += '<div class="card"><div class="destinos">' +
      destino("equipe", "equipe", "Minha equipe", "Card de cada membro, com o histórico") +
      destino("recrutamento", "recrutamento", "Recrutamento", "Solicitar vaga e acompanhar") +
      destino("onboarding", "onboarding", "Onboarding", "Ficha e avaliações dos 3 primeiros meses") +
      destino("rotinas", "rotinas", "Feedbacks", "Feedbacks SCI, 1:1 do mês, O2O e plano de melhoria") +
      (dom.DESEMPENHO_ATIVO ? destino("desempenho", "desempenho", "Desempenho", "Entregas, evidências e o ano") : "") +
      destino("offboarding", "offboarding", "Offboarding", "Solicitações e histórico de encerramentos") +
      '<div class="sep">Para consultar</div>' +
      destino("agenda", "agenda", "Agenda", "Ausências, aniversários e feriados") +
      (links.manual ? '<a href="' + esc(links.manual) + '" target="_blank" rel="noopener"><span class="ic">' + icone("manual", 18) + '</span><span><span class="t">Manual</span><br><span class="d">Manual da liderança</span></span></a>'
        : destino("perfil", "manual", "Manual", "Link a cadastrar pelo RH")) +
      destino("perfil", "perfil", "Perfil", "Seus dados e preferências") +
      "</div></div>";
    return h;
  };
  /** Alinhamento semanal pelo WhatsApp (05/11/2026): a semana mais recente da equipe, quem respondeu (as respostas
      abrem na própria linha) e quem não tem resposta guardada nela. Nada guardado ainda: o cartão não aparece. */
  function semanalDaEquipe(equipe) {
    const ctx = E().ctx, S = GP.semanal;
    if (!S || (ctx.recursos && ctx.recursos.semanal === false)) return "";
    const r = S.daEquipe(ctx, equipe);
    if (!r) return "";
    const membroDe = (it) => dom.infoMembro(ctx, ctx.idx.membro[it.membroId] || { responsavel: it.responsavel });
    const revs = r.revisoes.map((it) => ({ it, m: membroDe(it) })).sort((a, b) => a.m.nome.localeCompare(b.m.nome, "pt-BR"));
    const linha = (x) => {
      const qs = S.lerRespostas(x.it.respostas);
      return '<details class="semanal-equipe"><summary>' + c.avatar(x.m, 30) + '<div class="principal-item"><div class="t">' + esc(x.m.nome) + '</div><div class="d">' +
        esc(plural(qs.length, "pergunta respondida", "perguntas respondidas")) + (x.it.papel === "Liderança" ? " · respondeu como liderança" : "") + "</div></div>" +
        '<span class="abre"><span class="fechado">Ver respostas</span><span class="aberto">Fechar</span></span></summary><div class="respostas">' +
        qs.map((q) => '<div class="resposta-semanal"><div class="k">' + esc(q.titulo || q.pergunta) + "</div>" + (q.titulo ? '<div class="muted pergunta">' + esc(q.pergunta) + "</div>" : "") +
          '<div class="texto-registro">' + esc(q.resposta) + "</div></div>").join("") +
        '<p class="muted" style="font-size:12px;margin:8px 0 0"><a href="#/membro/' + esc(x.m.id) + '/semanal">Todas as semanas de ' + esc(primeiroNome(x.m.nome)) + " →</a></p></div></details>";
    };
    const faltam = r.semRevisao.map((m) => dom.infoMembro(ctx, m)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return '<div class="card"><h3>Alinhamento semanal pelo WhatsApp<span class="extra muted">semana de ' + esc(S.rotuloSemana(r.semana)) + "</span></h3>" +
      '<p class="muted" style="margin:0 0 6px;font-size:13px">' + esc(revs.length + " de " + equipe.length + (equipe.length === 1 ? " pessoa da equipe respondeu." : " pessoas da equipe responderam.")) +
      " As respostas ficam guardadas no card de cada um, na aba Semanal.</p>" +
      "<div>" + revs.map(linha).join("") + "</div>" +
      (faltam.length ? '<p class="muted" style="font-size:12px;margin:10px 0 0">Sem resposta guardada nesta semana: ' + faltam.map((m) => '<a href="#/membro/' + esc(m.id) + '">' + esc(m.nome) + "</a>").join(", ") + ".</p>" : "") + "</div>";
  }
  function destino(rota, ic, t, d) {
    return '<a href="#/' + rota + '"><span class="ic">' + icone(ic, 18) + '</span><span><span class="t">' + esc(t) + '</span><br><span class="d">' + esc(d) + "</span></span></a>";
  }
  function proximos14() {
    const ctx = E().ctx;
    const pessoas = ui.minhaEquipe().map((m) => dom.infoMembro(ctx, m));
    const ag = dom.agendaEquipe(ctx, pessoas, { inicio: ctx.hoje, semanas: 2 });
    const itens = [];
    ag.proximos14.fora.forEach((f) => itens.push(esc(primeiroNome(f.pessoa.nome)) + " fora até " + calc.fmtData(f.ate) + ", volta " + calc.fmtData(f.volta)));
    ag.aniversarios.forEach((a) => itens.push("🎂 " + esc(primeiroNome(a.pessoa.nome)) + " · " + calc.fmtDiaSemana(a.data) + ", " + calc.fmtData(a.data)));
    ag.proximos14.feriados.forEach((f) => itens.push("Feriado " + calc.fmtData(f.data) + (f.nome && f.nome !== "Feriado" ? " · " + esc(f.nome) : "")));
    if (!itens.length) return "";
    return '<div class="card" style="margin-bottom:16px;padding:14px 20px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12.5px">' +
      '<b style="color:var(--navy)">' + icone("agenda", 15) + " Próximos 14 dias</b>" + itens.map((t) => '<span class="tag cinza">' + t + "</span>").join("") +
      '<a href="#/agenda" style="margin-left:auto">Agenda da equipe →</a></div></div>';
  }
  function atalhosCoordenacao() {
    const ctx = E().ctx, uid = E().eu.id;
    const aprov = dom.aprovacoesPendentes(ctx, uid);
    const promo = dom.promocoesAguardando(ctx, uid);
    const mapa = dom.mapaCoordenacao(ctx, uid);
    const atrasos = mapa.reduce((s, l) => s + l.atrasos.length, 0);
    const atencao = mapa.filter((l) => l.ind.situacao.chave !== "em-dia");
    return c.kpis([
      { valor: aprov.length + promo.length, rotulo: "aprovações aguardando você", tom: "ambar", rota: promo.length && !aprov.length ? "#/recrutamento" : "#/offboarding" },
      { valor: atrasos, rotulo: "itens atrasados nas outras equipes", tom: "vermelho", rota: "#/painel/setor" },
      { valor: atencao.length, rotulo: atencao.length === 1 ? "liderança em Atenção ou Precisa de apoio" : "lideranças em Atenção ou Precisa de apoio", tom: "roxo", rota: "#/painel/setor" },
    ]);
  }
  function atalhosRH() {
    const d = dom.demandasRH(E().ctx);
    const n = d.offboarding + d.recrutamento + dom.filaRH(E().ctx).filter((f) => ["ENVIADA_RH", "AG_COORD"].indexOf(f.item.estagio) < 0).length + (GP.ferias ? GP.ferias.paraRH(E().ctx).length : 0);
    if (!n) return "";
    return '<div class="card acao vermelho" style="margin-bottom:16px"><h3>' + icone("alerta", 16) + " " + plural(n, "solicitação aguarda o RH", "solicitações aguardam o RH") +
      '<a class="extra" href="#/painel">Abrir a fila do RH →</a></h3></div>';
  }
  function inicioCEO() {
    const g = geral();
    if (!g) return faixa({ titulo: saudacao(), sub: "Visão geral" }) + semResumoCEO();
    return faixa({ titulo: saudacao(), sub: "Visão geral", numeros: [
      { valor: g.ind.um1a1.curto, rotulo: "O2O do trimestre agendados", tom: "azul" },
      { valor: g.areasEmDia.texto.split(" · ")[1] || g.areasEmDia.texto, rotulo: "áreas em dia", tom: "verde" },
      { valor: g.ind.atrasadas, rotulo: "itens atrasados", tom: "vermelho" },
    ], acao: '<a class="btn" href="#/painel">Abrir o painel geral</a>' }) +
      '<div class="aviso-info">Esta visão mostra números, prazos e situação das equipes. O conteúdo escrito dos registros (feedbacks, leituras, planos e motivos) não aparece aqui.</div>';
  }

  /* ================================================================ PAINEL */
  ui.rotas.painel = function (partes) {
    const v = E().visao;
    if (v === "ceo") return painelGeral(false, partes[0]);
    if (v === "rh") return painelGeral(true, partes[0]);
    if (v === "coordenacao") {
      // Coordenação sem equipe direta abre direto em "Meu setor"
      const aba = partes[0] === "setor" || (!partes[0] && !ui.minhaEquipe().length) ? "setor" : "equipe";
      const abas = c.abas([{ chave: "equipe", rotulo: "Minha equipe", rota: "#/painel" }, { chave: "setor", rotulo: "Meu setor", rota: "#/painel/setor" }], aba);
      return aba === "setor" ? painelSetor(abas) : painelLideranca(abas);
    }
    return painelLideranca("");
  };

  function painelLideranca(abas) {
    const ctx = E().ctx;
    const equipe = ui.minhaEquipe();
    const ind = dom.indicadoresEquipe(ctx, equipe, { uid: E().eu.id });
    const h0 = faixa({ titulo: "Painel da sua equipe", sub: ctx.tri.rotulo, numeros: [
      { valor: ind.atrasadas, rotulo: "atrasadas", tom: "vermelho" },
      { valor: ind.rotinas.curto, rotulo: "rotinas no prazo", tom: "azul" },
      { valor: ind.situacao.rotulo, rotulo: "situação da equipe", tom: ind.situacao.cor },
    ] });
    const lista = ind.pendencias;
    const pendHtml = lista.length ? '<div class="lista">' + lista.map((p) => c.pendencia(p)).join("") + "</div>" : '<div class="vazio">✓ Tudo em dia nesta semana.</div>';
    const conq = ind.conquistas;
    const dicas = dom.dicas(ctx, equipe, { uid: E().eu.id, dispensadas: E().dispensadas });
    const nomesFaltam = (lista2) => lista2.map((m) => esc(primeiroNome(dom.infoMembro(ctx, m).nome))).join(", ");
    const fb = ind.feedback90;
    const rotinas = '<div class="card"><h3>Rotinas da equipe<span class="extra muted">' + esc(ctx.tri.rotulo) + "</span></h3>" +
      (ind.mensal.ativo ? c.barra({ rotulo: "1:1 de " + ind.mensal.mes.curto + " registrados", r: ind.mensal, nota: ind.mensal.faltam.length ? "Falta: " + nomesFaltam(ind.mensal.faltam) + " · até " + calc.fmtData(ind.mensal.prazo) : (ind.mensal.d ? "Todos registrados." : "") }) : "") +
      c.barra({ rotulo: "O2O do trimestre agendados", r: ind.um1a1, meta: 100, atraso: ind.um1a1.faltam.some((m) => dom.statusCiclo(ctx, dom.cicloDo(ctx, m.id, ctx.tri.chave)).cor === "vermelho"), nota: ind.um1a1.faltam.length ? "Falta: " + nomesFaltam(ind.um1a1.faltam) : (ind.um1a1.d ? "Todos agendados." : "") }) +
      (dom.DESEMPENHO_ATIVO ? c.barra({ rotulo: "Evidências do " + ctx.triAnterior.curto + " registradas", r: ind.evidencias, nota: ind.evidencias.faltam.length ? "Falta: " + nomesFaltam(ind.evidencias.faltam) + " · prazo " + calc.fmtData(calc.prazoEvidencias(ctx.triAnterior)) : "" }) : "") +
      c.barra({ rotulo: "Membros com feedback nos últimos 90 dias", r: fb, meta: 90, nota: fb.faltam.length ? "Sem feedback: " + nomesFaltam(fb.faltam) : (fb.maisAntigo ? "O mais antigo é de " + esc(primeiroNome(dom.infoMembro(ctx, fb.maisAntigo.membro).nome)) + ", " + calc.fmtData(fb.maisAntigo.data) : "") }) +
      c.barra({ rotulo: "Etapas do onboarding no prazo", r: ind.onboarding }) +
      '<div class="barra-nota" style="margin-top:14px">Equilíbrio dos feedbacks em 90 dias (reconhecimento : desenvolvimento): ' + c.tag(ind.equilibrio.texto, ind.equilibrio.cor) + "</div></div>";
    return abas + h0 + (dicas.length ? dicaHtml(dicas) : "") +
      '<div class="grade lado"><div><div class="card"><h3>O que depende de você<span class="extra muted">' + plural(lista.length, "item", "itens") + "</span></h3>" + pendHtml + "</div>" + rotinas + "</div>" +
      '<div><div class="card"><h3>Conquistas recentes<span class="extra muted">últimos 30 dias</span></h3>' +
      (conq.length ? '<div class="lista">' + conq.slice(0, 8).map((x) => '<div class="item"><span class="ponto verde"></span><div class="principal-item"><div>' + esc(x.texto) + '</div><div class="d">' + calc.fmtData(x.data) + "</div></div></div>").join("") + "</div>" : c.vazio("Nenhuma ainda neste período.")) +
      "</div>" + calendarioAno(equipe) + "</div></div>";
  }

  function dicaHtml(dicas) {
    const d = dicas[0];
    const outras = dicas.slice(1, 4);
    return '<div class="card dica" style="margin-bottom:16px"><div class="marca-amora">' + icone("amora", 16) + " Dica da semana · Amora</div>" +
      '<div class="titulo-dica">' + esc(d.titulo) + "</div><div>" + esc(d.texto) + '</div><div class="ref">Referência: ' + esc(d.referencia) + "</div>" +
      '<div class="acoes-dica"><a class="btn peq" href="' + esc(d.acao.rota) + '">' + esc(d.acao.rotulo) + '</a><button class="btn link" data-acao="dispensar-dica" data-id="' + esc(d.id) + '">Não foi útil</button></div>' +
      "<details><summary>Por que estou vendo isso?</summary>" + esc(d.porque) + " A dica usa só datas, tipos e situações, nunca o texto dos registros.</details>" +
      (outras.length ? '<details><summary>Outras sugestões (' + outras.length + ")</summary>" + outras.map((o) => '<div style="margin-top:8px"><a href="' + esc(o.acao.rota) + '"><b>' + esc(o.titulo) + "</b></a><br>" + esc(o.texto) + "</div>").join("") + "</details>" : "") + "</div>";
  }
  ui.acoes["dispensar-dica"] = function (el) {
    // "Não foi útil" esconde aquela dica por 30 dias (4.7)
    E().dispensadas[el.dataset.id] = calc.addDias(E().ctx.hoje, 30);
    try { localStorage.setItem("gp_dicas_" + E().eu.id, JSON.stringify(E().dispensadas)); } catch (e) { /* sem storage */ }
    ui.avisar("Dica escondida por 30 dias. Obrigado pelo retorno.");
    ui.render();
  };

  /** Calendário do ano (4.4): marcos fixos do ciclo + datas da equipe, próximos 3 meses */
  function calendarioAno(equipe) {
    const ctx = E().ctx;
    const fim = calc.addDias(ctx.hoje, 92);
    const ev = [];
    const ano = Number(ctx.hoje.slice(0, 4));
    [ano, ano + 1].forEach((a) => [1, 2, 3, 4].forEach((t) => {
      const tri = calc.trimestre(a, t);
      ev.push({ data: tri.inicio, texto: "Abertura do " + tri.curto + " (O2O no início do trimestre)", fixo: true });
      if (dom.DESEMPENHO_ATIVO) ev.push({ data: calc.prazoEvidencias(tri), texto: "Prazo das evidências do " + tri.curto, fixo: true });
    }));
    if (dom.DESEMPENHO_ATIVO) [ano, ano + 1].forEach((a) => {
      ev.push({ data: a + "-11-01", texto: "Autoavaliação anual enviada aos membros", fixo: true });
      ev.push({ data: a + "-12-09", texto: "Calibração da avaliação anual", fixo: true });
      ev.push({ data: a + "-12-18", texto: "Devolutiva da avaliação anual (até)", fixo: true });
    });
    if (dom.temMensal(ctx)) [0, 1, 2].forEach((k) => {
      const mes = calc.mesDe(calc.addDias(calc.mesDe(ctx.hoje).inicio, k * 31));
      ev.push({ data: dom.ultimoDiaUtil(ctx, mes.fim), texto: "Último dia para os 1:1 de " + mes.curto, fixo: true });
    });
    equipe.forEach((m0) => {
      const m = dom.infoMembro(ctx, m0);
      const cic = dom.cicloDo(ctx, m.id, ctx.tri.chave);
      if (cic && cic.data1a1 && !cic.realizadoEm) ev.push({ data: cic.data1a1, texto: "O2O de " + primeiroNome(m.nome) });
      const ob = dom.onboardingDo(ctx, m.id);
      if (ob && ["SUCCESS", "FAIL"].indexOf(ob.estagio) < 0) dom.statusOnboarding(ctx, ob).alinhamentos.filter((a) => !a.registrado).forEach((a) => ev.push({ data: a.data, texto: a.rotulo + " de " + primeiroNome(m.nome) }));
      const p = dom.planoAtivoDo(ctx, m.id);
      if (p) ev.push({ data: dom.statusPlano(ctx, p).termino, texto: "Fim do plano de melhoria de " + primeiroNome(m.nome) });
    });
    // datas antes do início das cobranças (07/12/2026) não entram: o 1:1 de dezembro de 2026 não é cobrado, por exemplo
    const lista = ev.filter((e) => e.data >= ctx.hoje && e.data <= fim && dom.cobra(ctx, e.data)).sort((a, b) => (a.data < b.data ? -1 : 1));
    return '<div class="card"><h3>' + icone("calendario", 16) + " Próximas datas do ciclo</h3>" + (lista.length ? '<div class="lista">' + lista.slice(0, 10).map((e) =>
      '<div class="item"><span class="num" style="width:44px;font-weight:700;color:var(--navy)">' + calc.fmtData(e.data) + '</span><div class="principal-item">' + (e.fixo ? "<b>" + esc(e.texto) + "</b>" : esc(e.texto)) + "</div></div>").join("") + "</div>" : c.vazio("Nada nos próximos 3 meses.")) + "</div>";
  }

  /* ---------------- coordenação: meu setor ---------------- */
  function corDe(r, meta) { if (r.valor === null) return "cinza"; if (r.valor >= (meta || 85)) return "verde"; if (r.valor >= 60) return "ambar"; return "vermelho"; }
  function painelSetor(abas) {
    const ctx = E().ctx, uid = E().eu.id;
    const mapa = dom.mapaCoordenacao(ctx, uid);
    const aprov = dom.aprovacoesPendentes(ctx, uid);
    const promo = dom.promocoesAguardando(ctx, uid);
    const perto = mapa.reduce((acc, l) => acc.concat(l.atrasos.filter((a) => a.atrasoDias >= 7 && a.atrasoDias <= 13)), []);
    const planos = mapa.reduce((acc, l) => acc.concat(l.equipe.map((m) => dom.planoAtivoDo(ctx, m.id)).filter(Boolean)), []);
    const membrosSetor = mapa.reduce((n, l) => n + l.tamanho, 0);
    const atrasosSetor = mapa.reduce((n, l) => n + l.atrasos.length, 0);
    const emDia = mapa.filter((l) => l.ind.situacao.chave === "em-dia").length;
    let h = abas + faixa({ titulo: "Meu setor", sub: "Lideranças do seu departamento", numeros: [
      { valor: mapa.length, rotulo: mapa.length === 1 ? "liderança" : "lideranças", tom: "azul" },
      { valor: membrosSetor, rotulo: "membros no setor", tom: "roxo" },
      { valor: atrasosSetor, rotulo: atrasosSetor === 1 ? "item atrasado" : "itens atrasados", tom: "vermelho" },
      { valor: emDia + " de " + mapa.length, rotulo: "equipes em dia", tom: "verde" },
    ] }) + c.kpis([
      { valor: aprov.length + promo.length, rotulo: "Suas aprovações", nota: aprov.length ? "a mais antiga há " + Math.max.apply(null, aprov.map((a) => a.dias)) + " dias (prazo de 3)" + (promo.length ? " · " + plural(promo.length, "promoção", "promoções") : "") : promo.length ? plural(promo.length, "promoção aguarda", "promoções aguardam") + " você" : "nenhuma aguardando", tom: "ambar", rota: promo.length && !aprov.length ? "#/recrutamento" : "#/offboarding" },
      { valor: perto.length, rotulo: "Perto do aviso de 14 dias", nota: perto.length ? "aviso a partir de " + calc.fmtData(perto.map((p) => p.avisoCoordenacao).sort()[0]) : "nenhum item com 7 a 13 dias de atraso", tom: "vermelho", rota: "#/painel/setor" },
      { valor: planos.length, rotulo: "Planos de melhoria", nota: planos.length ? "em andamento no setor" : "nenhum em andamento", tom: "roxo", rota: "#/rotinas" },
    ]);
    h += '<div class="card"><h3>Lideranças do setor<span class="extra muted">ordem alfabética, sem ranking</span></h3><div class="tabela-wrap"><table class="tabela"><thead><tr>' +
      "<th>Liderança</th><th class='n'>Equipe</th><th>1:1 do mês</th><th>O2O do tri</th><th>Feedback 90 dias</th><th>Onboarding</th><th class='n'>Atrasadas</th><th>Reconhec. : desenv.</th><th>Situação</th></tr></thead><tbody>" +
      mapa.map((l) => {
        const i = l.ind;
        const cel = (r, meta) => '<span class="calor ' + corDe(r, meta) + '" title="' + esc(r.texto) + '">' + esc(r.valor === null ? "sem dado" : r.curto + " · " + r.n + "/" + r.d) + "</span>";
        return '<tr class="clicavel" data-rota="#/equipe/lideranca/' + esc(l.lideranca.id) + '"><td>' + c.pessoa(l.lideranca, "", 28) + '</td><td class="n">' + l.tamanho + "</td>" +
          "<td>" + cel(i.mensal) + "</td><td>" + cel(i.um1a1, 100) + "</td><td>" + cel(i.feedback90, 90) + "</td><td>" + cel(i.onboarding) + '</td><td class="n">' +
          (i.atrasadas ? '<b style="color:var(--vermelho)">' + i.atrasadas + "</b>" : "0") + "</td><td>" + c.tag(i.equilibrio.texto, i.equilibrio.cor) + "</td><td>" + c.tag(i.situacao.rotulo, i.situacao.cor) + "</td></tr>";
      }).join("") + '</tbody></table></div><div class="legenda"><span><i style="background:var(--verde-bg)"></i>em dia</span><span><i style="background:var(--ambar-bg)"></i>atenção</span><span><i style="background:var(--vermelho-bg)"></i>precisa de apoio</span>' +
      "<span>O equilíbrio dos feedbacks não entra no cálculo da situação: é um sinal para a conversa de apoio.</span></div></div>";
    const comAtraso = mapa.filter((l) => l.atrasos.length);
    h += '<div class="card"><h3>Atrasos das equipes<span class="extra muted">sem o conteúdo dos registros</span></h3>' + (comAtraso.length ? comAtraso.map((l) =>
      '<div style="margin-bottom:12px"><div class="h3" style="font-size:13px;margin-bottom:4px">' + esc(l.lideranca.nome) + '</div><div class="lista">' + l.atrasos.map((a) =>
        '<div class="item"><div class="principal-item"><div class="t">' + esc(a.tipo) + (a.membro ? " · " + esc(a.membro.nome) : "") + '</div><div class="d">prazo ' + calc.fmtData(a.prazo) + " · " + a.atrasoDias + " dias de atraso</div></div>" +
        '<div class="lado"><span class="prazo' + (a.atrasoDias >= 14 ? " atrasado" : "") + '">' + (a.atrasoDias >= 14 ? "aviso de 14 dias enviado" : "aviso de 14 dias em " + calc.fmtData(a.avisoCoordenacao)) + "</span></div></div>").join("") + "</div></div>").join("") : c.vazio("Nenhum atraso nas equipes do setor.")) + "</div>";
    return h;
  }

  /* ---------------- RH e CEO: painel geral (4.4, 4.6, 4.8) ---------------- */
  /** RH: o painel completo, calculado aqui. CEO: só o resumo de números, que no Bitrix vem do
      servidor (api/painel.js), porque a CEO não tem leitura nos processos (ponto de atenção 3). */
  function geral() {
    if (E().visao === "ceo") return E().resumoCEO || null;
    return dom.painelGeral(E().ctx);
  }
  function semResumoCEO() {
    const erro = E().resumoCEOErro;
    return '<div class="card">' + (erro ? '<div class="aviso-atencao">Os números do painel não puderam ser carregados: ' + esc(erro) + "</div>" : '<p class="muted">Carregando os números do painel…</p>') + "</div>";
  }
  function painelGeral(rh, aba0) {
    const ctx = E().ctx;
    const g = geral();
    if (!g) return faixa({ titulo: "Painel geral", sub: ctx.tri.rotulo }) + semResumoCEO();
    const aba = aba0 || (rh ? "hoje" : "indicadores");
    const lista = (rh ? [{ chave: "hoje", rotulo: "Hoje", rota: "#/painel/hoje" }] : [])
      .concat([{ chave: "indicadores", rotulo: "Indicadores", rota: "#/painel/indicadores" }, { chave: "setores", rotulo: "Setores e retenção", rota: "#/painel/setores" }])
      .concat(rh ? [{ chave: "processos", rotulo: "Processos e cadastros", rota: "#/painel/processos" }, { chave: "exportar", rotulo: "Exportar", rota: "#/painel/exportar" }] : []);
    let h = faixa({ titulo: rh ? "Painel do RH" : "Painel geral", sub: g.nMembros + " membros · " + ctx.tri.rotulo, links: atencaoHoje(g) }) + c.abas(lista, aba);
    if (aba === "hoje" && rh) h += abaHoje(g);
    else if (aba === "setores") h += abaSetores(g, rh);
    else if (aba === "processos" && rh) h += abaProcessos(g);
    else if (aba === "exportar" && rh) h += GP.telas.exportar.abaExportar();
    else h += abaIndicadores(g, rh);
    return h;
  }
  /** "O que pede atenção hoje": até 3 frases geradas pelos dados (4.6) */
  function atencaoHoje(g) {
    const frases = [];
    const apoio = g.areas.filter((a) => a.ind.situacao.chave === "apoio").sort((a, b) => b.ind.atrasadas - a.ind.atrasadas)[0];
    if (apoio) frases.push('<a href="#/painel/setores">' + esc(apoio.depto.nome) + " precisa de apoio: " + plural(apoio.ind.atrasadas, "item atrasado", "itens atrasados") + " →</a>");
    const sem1a1 = g.ind.um1a1.d - g.ind.um1a1.n;
    if (sem1a1 > 0) frases.push('<a href="#/painel/indicadores">' + plural(sem1a1, "membro ainda sem O2O agendado", "membros ainda sem O2O agendado") + " no " + E().ctx.tri.curto + " →</a>");
    const semMensal = g.ind.mensal && g.ind.mensal.ativo ? g.ind.mensal.d - g.ind.mensal.n : 0;
    if (semMensal > 0) frases.push('<a href="#/painel/indicadores">' + plural(semMensal, "membro ainda sem o 1:1 de ", "membros ainda sem o 1:1 de ") + esc(g.ind.mensal.mes.curto) + " →</a>");
    const prazoEvid = calc.prazoEvidencias(E().ctx.triAnterior);
    if (dom.DESEMPENHO_ATIVO && prazoEvid >= E().ctx.hoje) frases.push('<a href="#/painel/indicadores">Próximo prazo do ciclo: evidências do ' + E().ctx.triAnterior.curto + " até " + calc.fmtData(prazoEvid) + " →</a>");
    return frases.slice(0, 3).join("");
  }
  function cartaoIndicador(rotulo, valor, contexto, meta) {
    return '<div class="card"><div class="muted" style="font-size:12px;font-weight:600">' + esc(rotulo) + '</div><div class="num" style="font-size:28px;font-weight:700;color:var(--navy);line-height:1.2">' + esc(valor) +
      '</div><div class="muted" style="font-size:12px">' + contexto + "</div>" + (meta ? '<div class="suave" style="font-size:11.5px;margin-top:6px">Meta: ' + esc(meta) + "</div>" : "") +
      '<div class="suave" style="font-size:11px;margin-top:6px">Comparação com o trimestre anterior: sem histórico ainda.</div></div>';
  }
  function abaIndicadores(g, rh) {
    const i = g.ind;
    const cartoes = rh ? [
      i.mensal && i.mensal.ativo ? cartaoIndicador("1:1 de " + i.mensal.mes.curto + " registrados", i.mensal.curto, esc(i.mensal.texto) + " · até " + calc.fmtData(i.mensal.prazo)) : cartaoIndicador("Pendências atrasadas", String(i.atrasadas), "tarefas, não pessoas"),
      cartaoIndicador("O2O do trimestre agendados", i.um1a1.curto, esc(i.um1a1.texto), "100%"),
      cartaoIndicador("Feedback nos últimos 90 dias", i.feedback90.curto, esc(i.feedback90.texto), "90%"),
      cartaoIndicador("Áreas em dia", g.areasEmDia.curto, esc(g.areasEmDia.texto)),
    ] : [
      cartaoIndicador("O2O do trimestre agendados", i.um1a1.curto, esc(i.um1a1.texto), "100%"),
      cartaoIndicador("Áreas em dia", g.areasEmDia.curto, esc(g.areasEmDia.texto)),
      cartaoIndicador("Rotatividade (12 meses)", g.rotatividade.curto, g.saidas + " saídas · " + g.aPedido + " a pedido do membro, " + g.decisao + " por decisão da empresa"),
      cartaoIndicador("Tempo para preencher vaga", g.tempoVaga === null ? "sem dado" : Math.round(g.tempoVaga) + " dias", "mediana das vagas fechadas nos últimos 6 meses"),
    ];
    let h = '<div class="grade c4">' + cartoes.join("") + "</div>";
    h += '<div class="h3" style="margin:24px 0 10px">Fluxos hoje</div>' + c.kpis([
      { valor: i.atrasadas, rotulo: "Itens atrasados", tom: "vermelho" },
      { valor: g.vagasAbertas, rotulo: "Vagas abertas", tom: "azul" },
      { valor: g.emOnboarding, rotulo: "Pessoas em onboarding", tom: "roxo" },
      { valor: g.encerramentosAndamento, rotulo: "Encerramentos em andamento", tom: "ambar" },
    ]);
    return h;
  }
  function abaSetores(g, rh) {
    return '<div class="card"><h3>Setores e áreas<span class="extra muted">ordem alfabética</span></h3><div class="tabela-wrap"><table class="tabela"><thead><tr><th>Área</th><th>Liderança</th><th class="n">Membros</th><th>1:1 do tri</th><th>Feedback 90 dias</th><th class="n">Atrasadas</th><th>Situação</th></tr></thead><tbody>' +
      g.areas.map((a) => "<tr" + (rh ? ' class="clicavel" data-rota="#/equipe/lideranca/' + esc(a.lideranca.id) + '"' : "") + "><td><b>" + esc(a.depto.nome) + "</b></td><td>" + esc(a.lideranca.nome) + '</td><td class="n">' + a.nEquipe +
        '</td><td class="num">' + esc(a.ind.um1a1.texto) + '</td><td class="num">' + esc(a.ind.feedback90.texto) + '</td><td class="n">' + a.ind.atrasadas + "</td><td>" + c.tag(a.ind.situacao.rotulo, a.ind.situacao.cor) + "</td></tr>").join("") +
      "</tbody></table></div></div>" +
      '<div class="card"><h3>Membros por liderança<span class="extra muted">faixa de referência 3 a 7 (a definir pelo RH)</span></h3>' +
      g.areas.map((a) => { const n = a.nEquipe; const fora = n < 3 || n > 7; return '<div class="barra-bloco"><div class="barra-topo"><span class="rot">' + esc(a.lideranca.nome) + '</span><span class="val' + (fora ? " suave" : "") + '">' + n + "</span></div><div class=\"barra\"><div class=\"preench\" style=\"width:" + Math.min(100, n * 10) + '%"></div></div></div>'; }).join("") + "</div>";
  }
  function abaHoje(g) {
    const ctx = E().ctx;
    const fila = dom.filaRH(ctx);
    const esteira = dom.solicitacoesOffboarding(ctx).filter((s) => s.nova);
    const vagas = dom.vagasDe(ctx, null).filter((v) => v.nova);
    const promos = dom.promocoes(ctx).filter((x) => x.situacao === "rh");
    const ferias = GP.ferias ? GP.ferias.paraRH(ctx) : [];
    const total = fila.length + esteira.length + vagas.length + promos.length + ferias.length;
    let h = '<div class="card' + (esteira.length || vagas.length || promos.length || ferias.length ? " acao vermelho" : "") + '"><h3>Fila do RH<span class="extra muted">' + plural(total, "item", "itens") + "</span></h3>" + (total ? '<div class="lista">' +
      esteira.map((s) => '<div class="item clicavel" data-rota="#/offboarding"><div class="principal-item"><div class="t">Encerramento de contrato · ' + esc(s.membro || s.titulo) + '</div><div class="d">' + esc([s.setor, s.motivoTexto, s.solicitante ? "pedida por " + s.solicitante : ""].filter(Boolean).join(" · ")) + '</div></div><div class="lado">' + c.tag("Nova · esteira", "vermelho") + "</div></div>").join("") +
      vagas.map((v) => '<div class="item clicavel" data-rota="#/recrutamento"><div class="principal-item"><div class="t">Vaga · ' + esc(v.titulo) + '</div><div class="d">' + esc(v.solicitante ? "pedida por " + v.solicitante : "") + '</div></div><div class="lado">' + c.tag("Nova solicitação", "vermelho") + "</div></div>").join("") +
      ferias.map((p) => { const s = GP.ferias.situacao(ctx, p); return '<div class="item clicavel" data-rota="#/ferias/' + esc(p.id) + '"><div class="principal-item"><div class="t">' + esc(p.tipo) + " · " + esc(dom.pessoa(ctx, p.responsavel).nome) + '</div><div class="d">' + esc(GP.ferias.periodo(p)) + '</div></div><div class="lado">' + c.tag("Aguarda o RH", s.cor === "vermelho" ? "vermelho" : "azul") + '<span class="prazo">até ' + calc.fmtData(s.prazo) + "</span></div></div>"; }).join("") +
      promos.map((x) => '<div class="item clicavel" data-rota="#/recrutamento/promocao/' + esc(x.id) + '"><div class="principal-item"><div class="t">Promoção · ' + esc(x.nome) + '</div><div class="d">' + esc([x.nivelAtual && x.nivel ? x.nivelAtual + " → " + x.nivel : x.nivel, "pedida por " + dom.pessoa(ctx, x.solicitante).nome].filter(Boolean).join(" · ")) + '</div></div><div class="lado">' + c.tag("Aguarda o RH", "vermelho") + "</div></div>").join("") +
      fila.map((f) =>
      '<div class="item clicavel" data-rota="#/offboarding/encerramento/' + esc(f.item.id) + '">' + (f.membro ? c.avatar(f.membro, 30) : "") + '<div class="principal-item"><div class="t">Encerramento de contrato · ' + esc(f.membro ? f.membro.nome : "") + '</div><div class="d">' + esc(f.item.motivo || "") + "</div></div>" +
      '<div class="lado">' + c.tag(f.item.estagioNome, f.item.estagio === "BLOQUEADA" ? "vermelho" : "azul") + "</div></div>").join("") + "</div>" : c.vazio("Nada aguardando o RH.")) + "</div>";
    h += '<div class="card"><h3>Pendências atrasadas por liderança</h3>' + (g.areas.filter((a) => a.ind.atrasadas).length ? '<div class="lista">' + g.areas.filter((a) => a.ind.atrasadas).map((a) =>
      '<div class="item clicavel" data-rota="#/equipe/lideranca/' + esc(a.lideranca.id) + '">' + c.avatar(a.lideranca, 30) + '<div class="principal-item"><div class="t">' + esc(a.lideranca.nome) + '</div><div class="d">' + esc(a.ind.pendencias.filter((p) => p.atrasado).map((p) => p.titulo).slice(0, 3).join(" · ")) + '</div></div><div class="lado"><b style="color:var(--vermelho)">' + a.ind.atrasadas + "</b></div></div>").join("") + "</div>" : c.vazio("Nenhuma pendência atrasada.")) + "</div>";
    return h + dadosFaltando();
  }
  /** Lista de "dados faltando" (5.3), para correção semanal */
  function dadosFaltando() {
    const ctx = E().ctx;
    const falta = [];
    (ctx.registros.membros || []).filter((m) => ["SUCCESS", "FAIL"].indexOf(m.estagio) < 0).forEach((m0) => {
      const m = dom.infoMembro(ctx, m0);
      const f = [];
      if (!m.lideranca) f.push("liderança direta"); if (!m.coordenacao) f.push("coordenação");
      if (!m.ingresso) f.push("data de ingresso"); if (!m.senioridade) f.push("senioridade"); if (!m.nivel) f.push("nível");
      if (!m.foto) f.push("foto"); if (!dom.pessoa(ctx, m.responsavel).aniversario) f.push("data de nascimento");
      if (f.length) falta.push({ m, f });
    });
    const membrosIds = {};
    (ctx.registros.membros || []).forEach((m) => { membrosIds[m.responsavel] = true; });
    const papeis = (ctx.config && ctx.config.papeis) || {};
    const ceo = {};
    (papeis.ceo || []).forEach((p) => { ceo[p.id] = true; });
    (papeis.excecoes || []).forEach((p) => { ceo[p.id] = true; });
    const semItem = (ctx.usuarios || []).filter((u) => !membrosIds[u.id] && !ceo[u.id] && (u.departamentos || []).length);
    return '<div class="card"><h3>Dados faltando<span class="extra muted">para corrigir toda semana</span></h3>' +
      (semItem.length ? '<div class="aviso-atencao" style="margin-bottom:10px">' + plural(semItem.length, "usuário ativo sem item", "usuários ativos sem item") + " no processo Membros: " + esc(semItem.slice(0, 8).map((u) => u.nome).join(", ")) + (semItem.length > 8 ? "…" : "") + "</div>" : "") +
      (falta.length ? '<div class="lista">' + falta.map((x) => '<div class="item clicavel" data-rota="#/membro/' + esc(x.m.id) + '">' + c.avatar(x.m, 28) + '<div class="principal-item"><div class="t">' + esc(x.m.nome) + '</div><div class="d">Falta: ' + esc(x.f.join(", ")) + "</div></div></div>").join("") + "</div>" : c.vazio("Nenhum dado faltando nos itens Membros.")) + "</div>";
  }
  function abaProcessos(g) {
    const ctx = E().ctx;
    const enc = ctx.registros.encerramentos || [];
    const porEstagio = GP.schema.processo("encerramentos").estagios.map((e) => ({ e, n: enc.filter((x) => x.estagio === e.codigo).length }));
    const passaram = enc.filter((x) => x.primeiraVerificacao === "Bloqueada na 1ª verificação").length;
    const aceitas = enc.filter((x) => x.primeiraVerificacao === "Aceita na 1ª verificação" && x.motivo !== dom.MOTIVO_GRAVE).length;
    const total1 = enc.filter((x) => x.primeiraVerificacao && x.motivo !== dom.MOTIVO_GRAVE).length;
    const semCiclo = dom.membrosAtivos(ctx.registros.membros || []).filter((m) => m.estagio === "ATIVO" && !dom.cicloDo(ctx, m.id, ctx.tri.chave));
    return '<div class="card acao"><h3>Ciclo trimestral do ' + esc(ctx.tri.rotulo) + '</h3><p class="muted" style="margin-top:0">No primeiro dia útil de cada trimestre, o RH cria um item do Ciclo para cada membro no estágio Ativo (3.3): é nele que a liderança agenda e registra o O2O. A criação do item é o aviso de início do trimestre. Membros em onboarding entram no trimestre seguinte ao Dia 90.</p>' +
      (semCiclo.length ? '<p><b>' + plural(semCiclo.length, "membro ativo ainda sem item", "membros ativos ainda sem item") + "</b>: " + esc(semCiclo.map((m) => dom.infoMembro(ctx, m).nome).join(", ")) + '.</p><button class="btn" data-acao="abrir-trimestre">Abrir o ' + esc(ctx.tri.curto) + " para " + plural(semCiclo.length, "membro", "membros") + "</button>"
        : '<p class="muted">✓ Todos os membros ativos já têm o item do ' + esc(ctx.tri.curto) + ".</p>") + "</div>" +
      '<div class="card"><h3>Encerramentos de contrato por etapa</h3><div class="grade c4">' + porEstagio.map((p) =>
      '<div><div class="num" style="font-size:20px;font-weight:800;color:var(--navy)">' + p.n + '</div><div class="muted" style="font-size:12px">' + esc(p.e.nome) + "</div></div>").join("") + "</div>" +
      '<p class="muted" style="margin-top:14px">Completos na 1ª verificação: <b>' + esc(calc.percentual(aceitas, total1).texto) + "</b> · passaram por \"Bloqueada\": <b>" + passaram + "</b></p></div>" +
      '<div class="card"><h3>Cadastros que o RH mantém</h3><div class="lista">' +
      '<div class="item"><div class="principal-item"><div class="t">Itens do processo Membros</div><div class="d">' + (ctx.registros.membros || []).length + " itens · criados pelo RH no ingresso</div></div></div>" +
      '<div class="item"><div class="principal-item"><div class="t">Planejamento da função</div><div class="d">' + (ctx.registros.planejamento || []).length + " funções com planejamento</div></div></div>" +
      '<div class="item"><div class="principal-item"><div class="t">Feriados de SP e Salvador, níveis, links e papéis</div><div class="d">Em <a href="#/config">Configuração</a> (administrador do Bitrix)</div></div></div></div></div>';
  }

  /** Importação em lote do Ciclo trimestral (3.3 e 6.2), pelo app em vez da planilha */
  ui.acoes["abrir-trimestre"] = function (el) {
    const ctx = E().ctx;
    const t = ctx.tri;
    const lista = dom.membrosAtivos(ctx.registros.membros || []).filter((m) => m.estagio === "ATIVO" && !dom.cicloDo(ctx, m.id, t.chave));
    if (!lista.length || !window.confirm("Criar o item do Ciclo do " + t.rotulo + " para " + plural(lista.length, "membro", "membros") + "? As lideranças são avisadas pela criação do item.")) return;
    ui.salvar(el, async () => {
      for (const m0 of lista) {
        const m = dom.infoMembro(ctx, m0);
        await ui.criar("ciclo", {
          titulo: m.nome + " · " + t.chave, membroId: m.id, responsavel: m.responsavel, trimestre: t.chave,
          fimTrimestre: t.fim, prazoEvidencias: calc.prazoEvidencias(t), estagio: "NEW",
        });
      }
    }, { mensagem: plural(lista.length, "item criado", "itens criados") + " no Ciclo do " + t.curto + ".", fechar: false, rotuloOcupado: "Criando…" });
  };

  /* ================================================================ PERFIL */
  /** Os feedbacks e o alinhamento semanal da própria pessoa (pedido do usuário, 18/11/2026). Vêm do servidor
      (api/membro.js, o: "perfil"), porque a função "Membros" do CRM não lê essas tabelas; o servidor devolve só os itens
      em que a pessoa da sessão é a responsável. Em "Ver como", vêm do que o login do RH ou do administrador já leu. */
  function dadosDoPerfil() {
    const st = E(), ctx = st.ctx, uid = String(st.eu.id);
    if (st.verComo) {
      const meu = (x) => String(x.responsavel) === uid && x.estagio !== "FAIL";
      const desc = (k) => (a, b) => (String(a[k] || "") < String(b[k] || "") ? 1 : -1);
      const tem = (chave) => !(ctx.recursos && ctx.recursos[chave] === false);
      return { uid, carregando: false, erro: "", dados: { existe: { feedbacks: tem("feedbacks"), semanal: tem("semanal") },
        feedbacks: (ctx.registros.feedbacks || []).filter(meu).sort(desc("data")), semanal: (ctx.registros.semanal || []).filter(meu).sort(desc("semana")) } };
    }
    if (!st.meuPerfil || st.meuPerfil.uid !== uid) {
      const p = st.meuPerfil = { uid, carregando: true, erro: "", dados: null };
      if (!st.repo || !st.repo.meuPerfil) { p.carregando = false; p.erro = "indisponível nesta versão"; return p; }
      st.repo.meuPerfil().then((d) => { p.dados = d; p.carregando = false; if (st.meuPerfil === p) ui.render(); },
        (e) => { p.carregando = false; p.erro = (st.repo.mensagemErro ? st.repo.mensagemErro(e) : "") || (e && (e.message || e.descricao)) || String(e); if (st.meuPerfil === p) ui.render(); });
    }
    return st.meuPerfil;
  }
  function meusRegistrosHtml(p) {
    const ctx = E().ctx, S = GP.semanal;
    if (p.carregando) return '<div class="card"><h3>Meus feedbacks</h3><p class="muted" style="margin:0">Carregando…</p></div>';
    if (p.erro) return '<div class="card"><h3>Meus feedbacks e alinhamento semanal</h3><div class="aviso-atencao">Não deu para carregar: ' + esc(p.erro) + "</div>" +
      '<button class="btn sec peq" style="margin-top:10px" data-acao="perfil-recarregar">Tentar de novo</button></div>';
    const d = p.dados || {}, existe = d.existe || {};
    let h = "";
    if (existe.feedbacks !== false) {
      const lista = d.feedbacks || [];
      const item = (f) => '<div class="perfil-feedback"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="color:var(--navy)">Feedback de ' + esc(String(f.tipo || "").toLowerCase()) + "</b>" +
        '<span class="muted">' + esc(calc.fmtDataAno(f.data)) + (f.autor ? " · por " + esc(dom.pessoa(ctx, f.autor).nome) : "") + "</span>" + (f.retroativo ? c.tag("Registro retroativo", "cinza") : "") + "</div>" +
        '<div class="sci">' + c.textoRegistro("Situação", f.situacao) + c.textoRegistro("Comportamento", f.comportamento) + c.textoRegistro("Impacto", f.impacto) + c.textoRegistro("Combinados", f.combinados) +
        (f.adendos ? '<div><div class="k">Adendos</div><div class="adendo">' + esc(f.adendos) + "</div></div>" : "") + "</div></div>";
      h += '<div class="card"><h3>Meus feedbacks<span class="extra muted">' + esc(lista.length ? plural(lista.length, "registrado", "registrados") + " pela liderança" : "registrados pela liderança") + "</span></h3>" +
        (lista.length ? lista.map(item).join("") : c.vazio("Nenhum feedback registrado para você ainda.")) + "</div>";
    }
    if (existe.semanal !== false && S) {
      const lista = d.semanal || [];
      const semana = (s, i) => {
        const qs = S.lerRespostas(s.respostas);
        return '<details class="semanal-equipe"' + (i === 0 ? " open" : "") + '><summary><div class="principal-item"><div class="t">Semana de ' + esc(S.rotuloSemana(s.semana)) + '</div><div class="d">' +
          esc(plural(qs.length, "pergunta respondida", "perguntas respondidas")) + (s.papel === "Liderança" ? " · respondeu como liderança" : "") + "</div></div>" +
          '<span class="abre"><span class="fechado">Ver respostas</span><span class="aberto">Fechar</span></span></summary><div class="respostas">' +
          qs.map((q) => '<div class="resposta-semanal"><div class="k">' + esc(q.titulo || q.pergunta) + "</div>" + (q.titulo ? '<div class="muted pergunta">' + esc(q.pergunta) + "</div>" : "") +
            '<div class="texto-registro">' + esc(q.resposta) + "</div></div>").join("") + "</div></details>";
      };
      h += '<div class="card"><h3>Meu alinhamento semanal pelo WhatsApp<span class="extra muted">as suas respostas, semana a semana</span></h3>' +
        (lista.length ? lista.map(semana).join("") : c.vazio("Nenhuma resposta guardada ainda. As respostas do WhatsApp aparecem aqui no dia seguinte.")) + "</div>";
    }
    return h;
  }
  ui.acoes["perfil-recarregar"] = function () { E().meuPerfil = null; ui.render(); };
  ui.rotas.perfil = function () {
    const ctx = E().ctx, eu = E().eu;
    const p = dom.papeis(ctx, eu.id);
    const papeisTxt = [p.ceo && "CEO", p.rh && "RH", p.coordenacao && "Coordenação", p.lideranca && "Liderança"].filter(Boolean).join(", ") || "sem papel no app";
    const deptos = p.chefia.map((d) => (ctx.idx.depto[d] || {}).nome).filter(Boolean);
    const aniv = (dom.pessoa(ctx, eu.id) || {}).aniversario;
    const membro = E().visao === "membro";
    return c.cabecalho("perfil", "Perfil", "") +
      '<div class="card"><div class="ficha-topo">' + c.avatar(eu, 64) + '<div class="info"><div class="nome-grande">' + esc(eu.nome) + '</div><div class="muted">' + esc(eu.email) + "</div></div></div>" +
      c.dados([["Papel no app", papeisTxt === "sem papel no app" ? "membro (Ausências Programadas)" : papeisTxt]].concat(membro ? [] : [["Departamentos que chefia", deptos.join(", ") || "nenhum"], ["Membros na equipe direta", String(dom.equipeDe(ctx, eu.id).length)]])) + "</div>" +
      // o aniversário fica no perfil do Bitrix; a agenda e o day off de aniversário usam o dia e o mês
      '<div class="card"><h3>Meu aniversário</h3><div>' + (aniv ? "<b>" + calc.fmtData("2000-" + aniv) + "</b> · aparece só o dia e o mês" : '<span class="muted">Não cadastrado no seu perfil do Bitrix.</span>') + "</div>" +
      (E().verComo ? "" : '<button class="btn sec peq" style="margin-top:10px" data-acao="meu-aniversario">' + (aniv ? "Atualizar" : "Cadastrar") + "</button>") + "</div>" +
      meusRegistrosHtml(dadosDoPerfil()) +
      (membro ? "" : '<div class="card"><h3>' + icone("amora", 16) + " Perfil da liderança para a Amora</h3>" +
      '<p class="muted">O formulário de cerca de 3 minutos (trajetória, contexto da equipe, desafios e preferências) entra quando o RH liberar o assistente de IA (especificação 4.7). Só você e o RH verão o perfil, e ele nunca serve para avaliar.</p>' +
      "<p class=\"muted\">Hoje, as dicas da semana do Painel são as dicas-modelo da primeira fase: usam só datas, tipos e situações da sua equipe.</p></div>");
  };

  /* ================================================================ TOUR (3 passos, uma vez por pessoa) */
  const PASSOS = [
    { t: "O Início mostra o seu dia", d: "Os números do dia, a faixa dos próximos 14 dias e um caminho para cada módulo.", ic: "inicio" },
    { t: "O Painel mostra o que fazer", d: "O que depende de você, com os atrasados primeiro, e as rotinas do trimestre da equipe.", ic: "painel" },
    { t: "O card do membro guarda o histórico", d: "Feedbacks, 1:1 do mês, O2O, planos de melhoria e onboarding de cada pessoa, com data e autor.", ic: "equipe" },
  ];
  ui.renderTour = function () {
    const n = E().tourPasso;
    const el = document.getElementById("tour");
    if (n === null) { el.innerHTML = ""; return; }
    const p = PASSOS[n];
    el.innerHTML = '<div class="tour" role="dialog" aria-modal="true" aria-label="Tour"><div class="caixa"><div class="desenho">' + icone(p.ic, 64) + '</div><div class="passo">Passo ' + (n + 1) + " de 3</div><h2>" + esc(p.t) + '</h2><div class="muted">' + esc(p.d) + "</div>" +
      '<div class="botoes"><button class="btn link pular" data-acao="tour-pular">Pular</button>' + (n > 0 ? '<button class="btn sec" data-acao="tour-voltar">Voltar</button>' : "") +
      '<button class="btn" data-acao="tour-proximo">' + (n === 2 ? "Ir para o Painel" : "Próximo") + "</button></div></div></div>";
  };
  function fimTour(irPainel) {
    E().tourPasso = null;
    GP.app.marcarTourVisto();
    ui.renderTour();
    if (irPainel) ui.navegar("#/painel");
  }
  ui.acoes["abrir-tour"] = function () { E().tourPasso = 0; ui.renderTour(); };
  ui.acoes["tour-pular"] = function () { fimTour(false); };
  ui.acoes["tour-voltar"] = function () { E().tourPasso = Math.max(0, E().tourPasso - 1); ui.renderTour(); };
  ui.acoes["tour-proximo"] = function () { if (E().tourPasso >= 2) fimTour(true); else { E().tourPasso++; ui.renderTour(); } };

  GP.telas = GP.telas || {};
  GP.telas.inicio = { faixa, geral };
})(window);
