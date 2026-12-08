/* =====================================================================================
   TELAS — Saldo de pausa remunerada (mensagem do RH de 01/12/2026). Regras: 53-saldo.js.
   -------------------------------------------------------------------------------------
   - Em Férias e ausências, cada pessoa vê "Sua pausa remunerada": o que tem para usar e até
     quando. Quem lê o próprio item em Membros (RH, liderança, "Ver como") calcula na hora; o
     membro pergunta ao servidor (api/membro.js, o: "saldo"), porque o login dele não lê Membros.
   - O RH vê os saldos de todos (#/ferias/saldos), do que expira primeiro, ajusta o saldo em aberto
     de cada um e cola a lista que mandou ("Nome: 9 dias"), com um prazo para todos.
   - "Ajustar saldo" também fica na ficha do membro e na tela de cada pedido de férias (pedido de 07/12/2026),
     e o painel mostra o saldo de hoje antes da mudança.
   - Os lembretes de 6 e 3 meses saem pela rotina das 8h (lib/avisos.js).
   - A liderança e a coordenação veem a pausa remunerada de cada pessoa da equipe em Ausências
     Programadas (sugestão de 08/12/2026), com a data em que o RH conferiu cada saldo.
   - Nas duas listas, cada pessoa tem a situação (pedido do RH de 08/12/2026: De férias, Férias agendadas,
     Férias pendentes, Saldo indisponível, Férias concluídas ou A conferir pelo RH), em vez de "0 dias".
   ===================================================================================== */
(function (raiz) {
  "use strict";
  const GP = raiz.GP;
  const { esc, plural } = GP.util;
  const calc = GP.calc, dom = GP.dominio, ui = GP.ui, c = GP.ui.c;
  const S = GP.saldo;
  const E = () => ui.estado;
  const ehRH = () => E().visao === "rh";
  const fmt = (iso) => calc.fmtDataAno(iso);
  const faltaCampo = () => (((E().estrutura && E().estrutura.ausentes) || []).indexOf("membros.saldoDias") >= 0);
  const diasTxt = (n) => plural(n, "dia", "dias");

  /** Verde: mais de 6 meses; âmbar: até 6; vermelho: até 3 (os marcos dos lembretes) */
  function tagDoPrazo(cred, hoje) {
    if (cred.restantes <= 0) return c.tag("Tudo agendado ou usado", "cinza");
    if (cred.ate <= S.addMeses(hoje, 3)) return c.tag("Expira em menos de 3 meses", "vermelho");
    if (cred.ate <= S.addMeses(hoje, 6)) return c.tag("Expira em menos de 6 meses", "ambar");
    return c.tag("Em dia", "verde");
  }
  const origemDe = (cred) => (cred.origem === "rh" ? "Saldo conferido pelo RH" : cred.ano + "º ano de contrato");

  /* A situação de cada pessoa nas listas do RH e da equipe (pedido do RH de 08/12/2026), em vez de "0 dias" */
  const COR_SITUACAO = { deFerias: "azul", agendadas: "azul", pendentes: "ambar", indisponivel: "cinza", concluidas: "verde", aConferir: "cinza" };
  const ORDEM_SITUACAO = ["deFerias", "agendadas", "pendentes", "aConferir", "indisponivel", "concluidas"];
  /** Uma linha das listas: o membro, os saldos, o resumo de hoje, a pessoa e a situação */
  function linhaDe(m) {
    const ctx = E().ctx, hoje = ctx.hoje, ferias = ctx.registros.ferias || [];
    const r = S.resumo(S.saldos(m, ferias, hoje), hoje);
    return { m, r, u: dom.pessoa(ctx, m.responsavel), conf: S.diaDaConferencia(m), s: S.situacao(m, ferias, hoje, r) };
  }
  /** Do que expira primeiro; depois pela situação e pelo nome */
  function ordenar(a, b) {
    const ea = a.r.proximaExpiracao ? a.r.proximaExpiracao.ate : "9999", eb = b.r.proximaExpiracao ? b.r.proximaExpiracao.ate : "9999";
    if (ea !== eb) return ea < eb ? -1 : 1;
    const sa = ORDEM_SITUACAO.indexOf(a.s.codigo), sb = ORDEM_SITUACAO.indexOf(b.s.codigo);
    if (sa !== sb) return sa - sb;
    return String(a.u.nome || a.m.titulo).localeCompare(String(b.u.nome || b.m.titulo), "pt-BR");
  }
  const periodoTxt = (p) => fmt(p.inicio) + (p.fim && p.fim !== p.inicio ? " a " + fmt(p.fim) : "");
  /** O lado direito da linha: o que explica a situação (as datas, os dias, os 12 meses), a situação e, com dias
      expirando em até 6 meses, o prazo */
  function ladoHtml(x, hoje) {
    const s = x.s, p = x.r.proximaExpiracao;
    const resta = x.r.disponiveis > 0 ? diasTxt(x.r.disponiveis) + " para usar" : "";
    const mais = s.proximas.length > 1 ? " e mais " + (s.proximas.length - 1) : "";
    const texto = {
      deFerias: s.agora ? ["até " + fmt(s.agora.fim), resta] : [],
      agendadas: s.proximas.length ? [periodoTxt(s.proximas[0]) + mais, resta] : [],
      pendentes: [diasTxt(x.r.disponiveis) + (p ? " · " + p.restantes + " até " + fmt(p.ate) : "")],
      indisponivel: [s.dozeMeses ? "12 meses em " + fmt(s.dozeMeses) : ""],
    }[s.codigo] || [];
    const prazo = p && p.ate <= S.addMeses(hoje, 6) ? tagDoPrazo(p, hoje) : "";
    return '<span class="muted" style="font-size:12.5px">' + esc(texto.filter(Boolean).join(" · ")) + "</span> " + c.tag(s.texto, COR_SITUACAO[s.codigo]) + prazo;
  }
  /** "Férias pendentes: 12 · Férias agendadas: 3 · …", só as situações que têm alguém */
  function contagemHtml(linhas) {
    const n = {};
    linhas.forEach((x) => { n[x.s.codigo] = (n[x.s.codigo] || 0) + 1; });
    const partes = ORDEM_SITUACAO.filter((k) => n[k]).map((k) => S.SITUACOES[k] + ": <b>" + n[k] + "</b>");
    return partes.length ? '<p class="muted" style="margin-top:0;font-size:12.5px">' + partes.join(" · ") + "</p>" : "";
  }
  /** "conferido pelo RH em 01/12/2026: 9 dias até 30/06/2027", "conferido pelo RH em 09/12/2026: sem dias em aberto" ou "sem conferência do RH" */
  function conferenciaTxt(m) {
    const dia = S.diaDaConferencia(m);
    if (!dia) return "sem conferência do RH";
    const dias = Number(m.saldoDias) || 0;
    return "conferido pelo RH em " + fmt(dia) + ": " + (dias > 0 && m.saldoAte ? diasTxt(dias) + " até " + fmt(m.saldoAte) : "sem dias em aberto");
  }

  /** O saldo de quem está usando o app: na hora, se o login lê o item dele em Membros; senão, pelo servidor */
  function meuSaldo() {
    const st = E(), uid = String(st.eu.id), ctx = st.ctx;
    const m = ctx.idx && ctx.idx.membroPorUsuario ? ctx.idx.membroPorUsuario[uid] : null;
    if (m) return { uid, dados: { existe: true, saldos: S.saldos(m, ctx.registros.ferias || [], ctx.hoje) } };
    if (!st.meuSaldo || st.meuSaldo.uid !== uid) {
      const p = st.meuSaldo = { uid, carregando: true, erro: "", dados: null };
      if (!st.repo || !st.repo.meuSaldo) { p.carregando = false; p.dados = { existe: false, saldos: [] }; return p; }
      st.repo.meuSaldo().then((d) => { p.dados = d; p.carregando = false; if (st.meuSaldo === p) ui.render(); },
        (e) => { p.carregando = false; p.erro = (st.repo.mensagemErro ? st.repo.mensagemErro(e) : "") || (e && (e.message || e.descricao)) || String(e); if (st.meuSaldo === p) ui.render(); });
    }
    return st.meuSaldo;
  }

  /** "Sua pausa remunerada", no topo de Ausências Programadas */
  function cardHtml() {
    const p = meuSaldo();
    const hoje = E().ctx.hoje;
    let corpo, extra = "";
    if (p.carregando) corpo = '<p class="muted" style="margin:0">Conferindo o seu saldo…</p>';
    else if (p.erro) corpo = '<p class="muted" style="margin:0">Não deu para conferir o seu saldo agora: ' + esc(p.erro) + ".</p>";
    else if (!p.dados || !p.dados.existe) return "";
    else {
      const r = S.resumo(p.dados.saldos, hoje);
      extra = '<span class="extra muted">' + diasTxt(r.disponiveis) + " para usar</span>";
      corpo = (r.ativos.length ? '<div class="lista">' + r.ativos.map((cr) => '<div class="item"><div class="principal-item"><div class="t">' +
        cr.restantes + " de " + diasTxt(cr.dias) + '</div><div class="d">' + esc(origemDe(cr)) + " · usar até " + fmt(cr.ate) +
        (cr.usados ? " · " + cr.usados + " já agendados ou usados" : "") + '</div></div><div class="lado">' + tagDoPrazo(cr, hoje) + "</div></div>").join("") + "</div>"
        : '<p class="muted" style="margin:0">Nenhum saldo de pausa remunerada valendo hoje.</p>') +
        // texto do RH de 07/12/2026 (a frase da expiração e dos lembretes saiu; os lembretes de 6 e 3 meses continuam)
        (r.proximoAno ? '<p class="muted" style="margin:10px 0 0;font-size:12.5px">Seu próximo período de contrato será completado em <b>' + fmt(r.proximoAno.de) +
          "</b>. A partir dessa data, você terá mais " + diasTxt(r.proximoAno.dias) + " disponíveis, que poderão ser utilizados até <b>" + fmt(r.proximoAno.ate) + "</b>.</p>" : "");
    }
    return '<div class="card"><h3>Sua pausa remunerada' + extra + "</h3>" + corpo + "</div>";
  }

  /* ================================================================ RH: os saldos de todos */
  function linhasRH() {
    return dom.membrosAtivos(E().ctx.registros.membros || []).map(linhaDe).sort(ordenar);
  }

  function tela() {
    if (!ehRH()) return c.vazio("Os saldos de todos ficam com o RH. O seu está em Ausências Programadas.");
    const hoje = E().ctx.hoje;
    const soPerto = !!(E().filtros && E().filtros.saldoPerto);
    const todas = linhasRH();
    const perto = (x) => x.r.proximaExpiracao && x.r.proximaExpiracao.ate <= S.addMeses(hoje, 6);
    const linhas = soPerto ? todas.filter(perto) : todas;
    let h = c.cabecalho("ferias", "Saldos de pausa remunerada",
      "<span><b>" + todas.filter(perto).length + "</b> com dias expirando em até 6 meses</span>",
      (faltaCampo() ? "" : '<button class="btn" data-acao="colar-saldos">Colar a lista do RH</button>') + '<a class="btn sec" href="#/ferias">Voltar</a>');
    if (faltaCampo()) {
      h += '<div class="aviso-atencao" style="margin-bottom:16px"><b>Os campos do saldo ainda não estão no Bitrix.</b> ' +
        (E().eu.admin ? 'Abra <a href="#/config">Configuração</a> e clique em "Criar ou completar a estrutura".' : "Um administrador cria em Configuração → \"Criar ou completar a estrutura\".") + "</div>";
    }
    const semConferencia = todas.filter((x) => !S.diaDaConferencia(x.m)).length;
    h += '<div class="aviso-info" style="margin-bottom:16px">Quando o contrato completa 12 meses, a pessoa tem mais 12 meses para usar os 30 dias; o que não for usado expira. ' +
      "O saldo que o RH informa aqui é o do dia da conferência, com os anos de contrato que já fecharam; o app soma 30 dias a cada ano de contrato que fecha depois (e, para quem o RH não conferiu, desde " + fmt(S.INICIO) + "). " +
      "As férias aprovadas descontam primeiro do saldo que expira antes; do saldo do RH, só as registradas depois da conferência. A pessoa recebe um lembrete no Bitrix quando faltam 6 e 3 meses.</div>";
    if (semConferencia) {
      h += '<div class="aviso-atencao" style="margin-bottom:16px"><b>' + plural(semConferencia, "pessoa ainda sem conferência do RH", "pessoas ainda sem conferência do RH") + ".</b> " +
        "As lideranças veem o saldo da equipe com essa marca. Para conferir, use \"Ajustar saldo\" (sem dias em aberto: salve em branco) ou cole a lista com \"Nome: 0 dias\".</div>";
    }
    h += '<div style="margin-bottom:8px"><button class="btn sec peq" data-acao="saldo-filtro">' + (soPerto ? "Mostrar todos" : "Mostrar só quem tem dias expirando em até 6 meses") + "</button></div>";
    h += '<div class="card"><h3>Membros<span class="extra muted">' + plural(linhas.length, "pessoa", "pessoas") + "</span></h3>" + contagemHtml(linhas) +
      (linhas.length ? '<div class="lista">' + linhas.map((x) => {
        const rh = conferenciaTxt(x.m);
        return '<div class="item">' + c.avatar(x.u, 30) + '<div class="principal-item"><div class="t">' + esc(x.u.nome || x.m.titulo || "") + '</div><div class="d">' +
          "ingresso " + (x.m.ingresso ? fmt(x.m.ingresso) : "não informado") + " · " + esc(rh) +
          (x.r.proximoAno ? " · próximo ano de contrato em " + fmt(x.r.proximoAno.de) : "") + '</div></div><div class="lado">' +
          ladoHtml(x, hoje) + botaoAjustar(x.m, "link peq") + "</div></div>";
      }).join("") + "</div>" : c.vazio(soPerto ? "Ninguém com dias expirando nos próximos 6 meses." : "Nenhum membro no app.")) + "</div>";
    return h;
  }

  ui.acoes["saldo-filtro"] = function () { E().filtros = E().filtros || {}; E().filtros.saldoPerto = !E().filtros.saldoPerto; E().manterRolagem = true; ui.render(); };

  const membroPorId = (id) => (E().ctx.registros.membros || []).find((m) => String(m.id) === String(id));

  /* ================================================================ liderança e coordenação: a equipe (08/12/2026) */
  /** A pausa remunerada de cada pessoa da equipe, para acompanhar (sugestão de 08/12/2026). O número é uma
      estimativa do app: cada linha diz se o RH conferiu e quando, e sem conferência o app não mostra "0 dias". */
  function equipeHtml() {
    const st = E(), ctx = st.ctx, uid = String(st.eu.id);
    if (st.visao === "membro" || ehRH()) return "";
    const hoje = ctx.hoje;
    const linhas = dom.membrosVisiveis(ctx, uid).filter((m) => String(m.responsavel) !== uid).map(linhaDe).sort(ordenar);
    if (!linhas.length) return "";
    const semConf = linhas.filter((x) => !x.conf).length;
    return '<div class="card"><h3>Pausa remunerada da equipe<span class="extra muted">' + plural(linhas.length, "pessoa", "pessoas") + "</span></h3>" +
      '<p class="muted" style="margin-top:0;font-size:12.5px">Estimativa do app: o saldo que o RH conferiu, mais 30 dias a cada ano de contrato completado depois da conferência, menos as férias aprovadas no app. ' +
      (semConf ? "Quem está \"sem conferência do RH\" tem só os anos de contrato completados desde " + fmt(S.INICIO) + ". " : "") + "Na dúvida, vale o que o RH confirmar.</p>" +
      contagemHtml(linhas) +
      '<div class="lista">' + linhas.map((x) => {
        const det = [x.conf ? "conferido pelo RH em " + fmt(x.conf) : "sem conferência do RH", x.r.proximoAno ? "+" + diasTxt(x.r.proximoAno.dias) + " em " + fmt(x.r.proximoAno.de) : ""].filter(Boolean).join(" · ");
        return '<div class="item">' + c.avatar(x.u, 30) + '<div class="principal-item"><div class="t">' + esc(x.u.nome || x.m.titulo || "") + '</div><div class="d">' + esc(det) + "</div></div>" +
          '<div class="lado">' + ladoHtml(x, hoje) + "</div></div>";
      }).join("") + "</div></div>";
  }

  /* ---------------- para as outras telas: a ficha do membro e o pedido de férias (07/12/2026) */
  /** O saldo de hoje de um item do Membros: o total e cada saldo valendo */
  function saldoDeHoje(m) {
    const ctx = E().ctx;
    const r = S.resumo(S.saldos(m, ctx.registros.ferias || [], ctx.hoje), ctx.hoje);
    const p = r.proximaExpiracao;
    return { r, texto: diasTxt(r.disponiveis) + " para usar" + (p ? " · " + p.restantes + " até " + fmt(p.ate) : "") };
  }
  /** "Pausa remunerada: 12 dias para usar · 12 até 31/03/2027" (só o RH) */
  function resumoDoMembro(id) {
    const m = membroPorId(id);
    return ehRH() && m ? saldoDeHoje(m).texto : "";
  }
  /** O botão do RH que abre o ajuste do saldo da pessoa */
  function botaoAjustar(m, cls) {
    if (!ehRH() || faltaCampo() || !m || !m.id) return "";
    return '<button class="btn ' + (cls || "sec") + '" data-acao="editar-saldo" data-id="' + esc(m.id) + '">Ajustar saldo</button>';
  }

  ui.acoes["editar-saldo"] = function (el) {
    const m = membroPorId(el.dataset.id);
    if (!m || !ehRH()) return;
    const nome = dom.pessoa(E().ctx, m.responsavel).nome || m.titulo;
    const hoje = saldoDeHoje(m);
    const contrato = hoje.r.ativos.filter((cr) => cr.origem === "contrato");
    ui.abrirPainel({
      titulo: "Ajustar o saldo de " + nome, sub: "Os dias que a pessoa tem hoje para usar, com os anos de contrato que já fecharam e já descontadas as férias registradas até agora, e até quando.",
      corpo: '<div id="form-saldo">' +
        '<div class="aviso-info" style="margin-bottom:14px"><b>Hoje: ' + esc(hoje.texto) + ".</b>" + (hoje.r.ativos.length ? '<ul style="margin:6px 0 0;padding-left:18px">' +
          hoje.r.ativos.map((cr) => "<li>" + esc(origemDe(cr)) + ": " + cr.restantes + " de " + diasTxt(cr.dias) + ", até " + fmt(cr.ate) + "</li>").join("") + "</ul>" : "") + "</div>" +
        '<div class="linha-campos">' + c.campo({ nome: "dias", rotulo: "Dias em aberto", tipo: "numero", valor: Number(m.saldoDias) || "", min: 0, max: 365 }) +
        c.campo({ nome: "ate", rotulo: "Usar até", tipo: "data", valor: m.saldoAte || "" }) + "</div>" +
        '<p class="muted" style="margin:0;font-size:12.5px">O que você informar é o saldo de hoje, conferido pelo RH: substitui o que estava' +
          (contrato.length ? ", inclusive os " + diasTxt(contrato.reduce((n, cr) => n + cr.restantes, 0)) + " do ano de contrato que o app contava" : "") +
          ". O app soma sozinho os anos de contrato que fecharem depois de hoje. Sem dias em aberto: deixe em branco, e fica registrado que o RH conferiu.</p></div>",
      rodape: '<button class="btn" data-acao="salvar-saldo" data-id="' + esc(m.id) + '">Salvar</button><button class="btn link" data-acao="fechar-painel">Cancelar</button>',
    });
  };
  ui.acoes["salvar-saldo"] = function (el) {
    const d = ui.lerForm(document.getElementById("form-saldo"));
    const dias = String(d.dias || "").trim() === "" ? 0 : Number(d.dias);
    if (!(dias >= 0) || Math.round(dias) !== dias) { ui.erroNoPainel("Os dias são um número inteiro."); return; }
    if (dias > 0 && !d.ate) { ui.erroNoPainel("Informe até quando o saldo vale."); return; }
    ui.salvar(el, () => ui.atualizar("membros", el.dataset.id, { saldoDias: dias, saldoAte: dias > 0 ? d.ate : "", saldoEm: new Date().toISOString() }),
      { mensagem: dias > 0 ? "Saldo salvo: " + diasTxt(dias) + " até " + fmt(d.ate) + "." : "Conferido: sem dias em aberto." });
  };

  /* ---------------- colar a lista do RH ("Nome: 9 dias", um prazo para todos) */
  function conferirLista(texto) {
    const ctx = E().ctx;
    const membros = dom.membrosAtivos(ctx.registros.membros || []);
    const nomeDe = (m) => dom.pessoa(ctx, m.responsavel).nome || m.titulo || "";
    const lida = S.lerLista(texto);
    return {
      ignoradas: lida.ignoradas,
      itens: lida.itens.map((i) => {
        const m = S.acharMembro(i.nome, membros, nomeDe);
        return { nome: i.nome, dias: i.dias, membro: m, nomeBitrix: m ? nomeDe(m) : "", jaTinha: m && (Number(m.saldoDias) || 0) > 0 ? Number(m.saldoDias) : 0 };
      }),
    };
  }
  function previaHtml(conf) {
    if (!conf.itens.length && !conf.ignoradas.length) return "";
    return '<div class="lista" style="margin-top:12px">' + conf.itens.map((i) => '<div class="item"><div class="principal-item"><div class="t">' + esc(i.nome) + " · " + diasTxt(i.dias) +
      '</div><div class="d">' + (i.membro ? "→ " + esc(i.nomeBitrix) + (i.jaTinha ? " (troca o saldo de " + diasTxt(i.jaTinha) + ")" : "") : "não achei no app: confira o nome") + '</div></div><div class="lado">' +
      c.tag(i.membro ? "Achado" : "Não achado", i.membro ? "verde" : "vermelho") + "</div></div>").join("") + "</div>" +
      (conf.ignoradas.length ? '<p class="muted" style="font-size:12.5px">Linhas que não deu para ler (use "Nome: 9 dias"): ' + conf.ignoradas.map(esc).join(" · ") + "</p>" : "");
  }
  ui.acoes["colar-saldos"] = function () {
    if (!ehRH()) return;
    ui.abrirPainel({
      titulo: "Colar a lista do RH", sub: "Uma pessoa por linha, como na mensagem: \"Nome: 9 dias\" (\"Nome: 0 dias\" confere quem não tem dias em aberto). É o saldo de hoje, com os anos de contrato que já fecharam. O prazo vale para todos da lista.",
      corpo: '<div id="form-colar-saldos">' + c.campo({ nome: "lista", rotulo: "Lista", tipo: "textoLongo", placeholder: "Maria Gabriela Gonzalez: 9 dias\nVitoria Sanches: 8 dias" }) +
        c.campo({ nome: "ate", rotulo: "Usar até", tipo: "data", valor: S.PRAZO_SALDO_2026, ajuda: "O saldo de 2026 vale até o fim do primeiro semestre de 2027 (mensagem do RH de 01/12/2026)." }) +
        '<div id="previa-saldos"></div></div>',
      rodape: '<button class="btn" data-acao="gravar-saldos">Gravar os saldos</button><button class="btn link" data-acao="fechar-painel">Cancelar</button>',
      aoAbrir: (painel) => {
        const f = painel.querySelector("#form-colar-saldos");
        const atualizar = () => { painel.querySelector("#previa-saldos").innerHTML = previaHtml(conferirLista(ui.lerForm(f).lista)); };
        f.addEventListener("input", atualizar);
        atualizar();
      },
    });
  };
  ui.acoes["gravar-saldos"] = function (el) {
    const d = ui.lerForm(document.getElementById("form-colar-saldos"));
    const conf = conferirLista(d.lista);
    const achados = conf.itens.filter((i) => i.membro);
    if (!achados.length) { ui.erroNoPainel("Nenhuma pessoa da lista foi achada no app."); return; }
    if (!d.ate) { ui.erroNoPainel("Informe até quando os saldos valem."); return; }
    const faltam = conf.itens.length - achados.length;
    if (faltam && !window.confirm(plural(faltam, "pessoa da lista não foi achada", "pessoas da lista não foram achadas") + ". Gravar só as " + achados.length + " achadas?")) return;
    const agora = new Date().toISOString();
    ui.salvar(el, async () => {
      for (const i of achados) await ui.atualizar("membros", i.membro.id, { saldoDias: i.dias, saldoAte: d.ate, saldoEm: agora });
    }, { mensagem: plural(achados.length, "saldo gravado", "saldos gravados") + " até " + fmt(d.ate) + "." });
  };

  GP.telas = GP.telas || {};
  GP.telas.saldo = { cardHtml, equipeHtml, tela, botaoAjustar, resumoDoMembro };
})(window);
