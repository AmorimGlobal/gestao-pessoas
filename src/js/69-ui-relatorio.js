/* =====================================================================================
   TELA — Relatório do trimestre (#/relatorio), só no 4º trimestre de 2026 (pedido de 30/11/2026)
   -------------------------------------------------------------------------------------
   Cada membro anexa o documento do RH preenchido, e o arquivo vai para o RH pelo servidor
   (api/membro.js, o: "relatorio"). A liderança não recebe. O RH vê, na mesma tela, quem já
   enviou e quem falta, e abre o card do Bitrix, onde fica o arquivo. Regras: 59-relatorio.js.
   ===================================================================================== */
(function (raiz) {
  "use strict";
  const GP = raiz.GP;
  const { esc, icone, plural } = GP.util;
  const calc = GP.calc, dom = GP.dominio, ui = GP.ui, c = GP.ui.c;
  const RT = GP.relatorio;
  const E = () => ui.estado;
  const ehRH = () => E().visao === "rh";

  /** "30/11/2026 às 14:32", no horário de Brasília */
  function quando(iso) {
    const t = Date.parse(String(iso || ""));
    if (isNaN(t)) return iso ? calc.fmtDataAno(String(iso).slice(0, 10)) : "";
    const d = new Date(t), tz = { timeZone: "America/Sao_Paulo" };
    return d.toLocaleDateString("pt-BR", Object.assign({ day: "2-digit", month: "2-digit", year: "numeric" }, tz)) + " às " +
      d.toLocaleTimeString("pt-BR", Object.assign({ hour: "2-digit", minute: "2-digit" }, tz));
  }

  /** Os envios da pessoa: vêm do servidor, porque o item fica com o RH e o login do membro não o lê */
  function meusEnvios() {
    const st = E(), uid = String(st.eu.id);
    if (st.verComo) return { uid, verComo: true };
    if (!st.meuRelatorio || st.meuRelatorio.uid !== uid) {
      const p = st.meuRelatorio = { uid, carregando: true, erro: "", dados: null };
      if (!st.repo || !st.repo.relatorioTrimestre) { p.carregando = false; p.erro = "indisponível nesta versão"; return p; }
      st.repo.relatorioTrimestre().then((d) => { p.dados = d; p.carregando = false; if (st.meuRelatorio === p) ui.render(); },
        (e) => { p.carregando = false; p.erro = (st.repo.mensagemErro ? st.repo.mensagemErro(e) : "") || (e && (e.message || e.descricao)) || String(e); if (st.meuRelatorio === p) ui.render(); });
    }
    return st.meuRelatorio;
  }

  function seuRelatorioHtml() {
    const p = meusEnvios();
    const modelo = ((E().config || {}).links || {}).modeloRelatorio;
    let h = '<p style="margin-top:0">Preencha o documento do RH com o seu relatório do trimestre e anexe aqui. O arquivo vai direto para o RH; a sua liderança não recebe.</p>' +
      (modelo ? '<p><a class="btn sec peq" href="' + esc(modelo) + '" target="_blank" rel="noopener">' + icone("baixar", 14) + " Baixar o documento do RH</a></p>" : "");
    if (p.verComo) h += '<p class="muted" style="margin:0">Em "Ver como", o envio fica fechado: só a própria pessoa envia, com o login dela.</p>';
    else if (p.carregando) h += '<p class="muted" style="margin:0">Conferindo o seu envio…</p>';
    else if (p.erro) h += '<div class="aviso-atencao">Não deu para conferir o seu envio: ' + esc(p.erro) + '.</div><button class="btn sec peq" style="margin-top:10px" data-acao="relatorio-recarregar">Tentar de novo</button>';
    else {
      const d = p.dados, envios = d.envios || [];
      h += envios.length ? '<div class="lista">' + envios.map((x, i) => '<div class="item"><div class="principal-item"><div class="t">' + (i === 0 ? "Relatório enviado" : "Versão anterior") + '</div><div class="d">em ' +
        esc(quando(x.enviadoEm)) + (x.arquivos ? " · " + plural(x.arquivos, "arquivo", "arquivos") : "") + '</div></div><div class="lado">' + c.tag(i === 0 ? "Enviado ao RH" : "Enviada", i === 0 ? "verde" : "cinza") + "</div></div>").join("") + "</div>"
        : '<p class="muted" style="margin:0">Você ainda não enviou o relatório.</p>';
      if (d.aberto) h += '<div style="margin-top:14px"><button class="btn" data-acao="relatorio-anexar">' + icone("clipe", 14) + (envios.length ? " Enviar uma versão nova" : " Anexar o relatório") + "</button></div>";
      else h += '<p class="muted" style="margin:10px 0 0">O envio foi até ' + esc(calc.fmtDataAno(d.ate || RT.RELATORIO.ate)) + ".</p>";
    }
    return '<div class="card"><h3>Seu relatório</h3>' + h + "</div>";
  }

  /** O RH: quem enviou (com o card do Bitrix, onde fica o arquivo) e quem ainda não enviou */
  function recebidosHtml() {
    const ctx = E().ctx;
    if (ctx.recursos && ctx.recursos.revisao === false) return '<div class="card"><h3>Relatórios recebidos</h3><p class="muted" style="margin:0">As tabelas da Revisão de Progresso ainda não existem no Bitrix.</p></div>';
    const itens = (ctx.registros && ctx.registros.revAutoavaliacoes) || [];
    const nomeDe = (uid) => dom.pessoa(ctx, uid).nome || "";
    const membros = dom.membrosAtivos((ctx.registros && ctx.registros.membros) || []);
    // separado como na Revisão de Progresso (30/11/2026): as lideranças, e os liderados por equipe
    const g = RT.porEquipe(membros, (m) => dom.papeis(ctx, m.responsavel).lideranca, (m) => dom.liderancaEfetiva(ctx, m), nomeDe);
    const envios = (m) => RT.enviosDe(itens, m.id);
    const conta = (lista) => lista.filter((m) => envios(m).length).length + " de " + lista.length;
    const soFaltam = !!(E().filtros && E().filtros.relPendentes);
    const pessoa = (m) => {
      const e = envios(m), u = dom.pessoa(ctx, m.responsavel), ult = e[0];
      return '<div class="item">' + c.avatar(u, 30) + '<div class="principal-item"><div class="t">' + esc(u.nome || m.titulo || "") + '</div><div class="d">' +
        (ult ? "enviado em " + esc(quando(ult.enviadaEm)) + (e.length > 1 ? " · " + e.length + " versões" : "") : esc(u.cargo || "")) + '</div></div><div class="lado">' +
        (ult ? c.tag("Enviado", "verde") + '<button class="btn link peq" data-acao="rev-abrir-card" data-chave="revAutoavaliacoes" data-id="' + esc(ult.id) + '">Abrir no Bitrix</button>' : c.tag("Pendente", "ambar")) + "</div></div>";
    };
    const lista = (ms, vazio) => { const v = soFaltam ? ms.filter((m) => !envios(m).length) : ms; return v.length ? '<div class="lista">' + v.map(pessoa).join("") + "</div>" : c.vazio(soFaltam && ms.length ? "Todos enviaram." : vazio); };
    let h = '<p class="muted" style="margin-top:0">Cada envio chega também como aviso no Bitrix. O arquivo fica no card do Bitrix: "Abrir no Bitrix" e baixe por lá.</p>' +
      '<div style="margin-bottom:6px"><button class="btn sec peq" data-acao="relatorio-filtro">' + (soFaltam ? "Mostrar todos" : "Mostrar só quem falta") + "</button></div>";
    h += '<div class="rl-grupo"><div class="rl-grupo-t">Lideranças<span>' + conta(g.lideres) + " enviados</span></div>" + lista(g.lideres, "Nenhuma liderança no app.") + "</div>";
    h += '<div class="rl-grupo"><div class="rl-grupo-t">Liderados<span>' + conta([].concat.apply([], g.equipes.map((x) => x.membros))) + " enviados</span></div>" +
      (g.equipes.length ? g.equipes.map((x) => '<div class="rl-equipe"><div class="rl-equipe-t">' + (x.lider ? "Equipe de " + esc(nomeDe(x.lider)) : "Sem liderança direta") +
        "<span>" + conta(x.membros) + "</span></div>" + lista(x.membros, "") + "</div>").join("") : c.vazio("Nenhum liderado no app.")) + "</div>";
    return '<div class="card"><h3>Relatórios recebidos<span class="extra muted">' + conta(membros) + " enviados</span></h3>" + h + "</div>";
  }
  ui.acoes["relatorio-filtro"] = function () { E().filtros = E().filtros || {}; E().filtros.relPendentes = !E().filtros.relPendentes; E().manterRolagem = true; ui.render(); };

  ui.rotas.relatorio = function () {
    const hoje = E().ctx.hoje, A = RT.RELATORIO;
    let h = c.cabecalho("relatorio", "Relatório do trimestre", "<span>" + esc(A.rotulo) + "</span><span>" + (RT.aberto(hoje) ? "envio aberto até " : "envio encerrado em ") + calc.fmtDataAno(A.ate) + "</span>");
    // o RH sem item em Membros não tem relatório a enviar: fica só a lista dos recebidos
    const semCadastro = ehRH() && /Membros/.test(meusEnvios().erro || "");
    if ((RT.aberto(hoje) || !ehRH()) && !semCadastro) h += seuRelatorioHtml();
    if (ehRH()) h += recebidosHtml();
    return h;
  };

  ui.acoes["relatorio-recarregar"] = function () { E().meuRelatorio = null; ui.render(); };
  ui.acoes["relatorio-anexar"] = function () {
    if (E().verComo) { ui.avisar("Em \"Ver como\", o relatório sairia no seu nome. Só a própria pessoa envia.", "erro"); return; }
    ui.abrirPainel({
      titulo: "Enviar o relatório do trimestre", sub: esc(RT.RELATORIO.rotulo) + " · vai direto para o RH",
      corpo: '<div id="form-relatorio"><p class="muted" style="margin-top:0">Confira o arquivo antes de enviar. Se precisar corrigir depois, envie uma versão nova: o RH recebe as duas.</p>' +
        c.campo({ nome: "arquivo", rotulo: "Arquivo", tipo: "arquivo", multiplo: true, ajuda: "PDF, Word, Excel, PowerPoint ou imagem · até 3 MB por envio, somando os arquivos." }) + "</div>",
      rodape: '<button class="btn" data-acao="relatorio-enviar">Enviar ao RH</button><button class="btn link" data-acao="fechar-painel">Cancelar</button>',
    });
  };
  ui.acoes["relatorio-enviar"] = function (el) {
    const arquivos = ui.lerForm(document.getElementById("form-relatorio")).arquivo || [];
    if (!arquivos.length) { ui.erroNoPainel("Escolha o arquivo do relatório."); return; }
    const ca = GP.revisao.conferirAnexos(arquivos);
    if (!ca.ok) { ui.erroNoPainel(ca.erros.join("; ") + "."); return; }
    ui.salvar(el, async () => {
      const lista = [];
      for (const a of arquivos) lista.push([a.name, await GP.telas.rotinas.lerBase64(a)]);
      const d = await E().repo.relatorioTrimestre(lista);
      E().meuRelatorio = { uid: String(E().eu.id), carregando: false, erro: "", dados: d };
    }, { mensagem: "Relatório enviado ao RH." });
  };
})(window);
