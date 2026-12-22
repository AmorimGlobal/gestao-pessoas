/* =====================================================================================
   TELAS — Movimentações: a gestão unificada das pessoas, só do RH (pedido do usuário, 03/12/2026)
   -------------------------------------------------------------------------------------
   Regras e montagem: 59-movimentacoes.js. Rotas:
   - #/movimentacoes                  a lista de entradas, saídas, promoções e alterações, com os números do ano
   - #/movimentacoes/pessoas          todas as pessoas: situação, vínculo, tempo de casa e salário atual
   - #/movimentacoes/pessoa/<chave>   a linha do tempo de uma pessoa ("m<id do Membros>" ou "n<id do card>")
   - #/movimentacoes/salarios         salários atuais (15/12/2026): o RH preenche o de todos numa planilha só e exporta
   - #/salarios                       a mesma planilha, só leitura, para o papel Financeiro (lida pelo servidor)
   Os cards do HR | CONTRATOS são lidos quando o RH abre a tela (repo.contratos), não na abertura do app.
   Registrar (o registro completo, 03/12/2026) muda junto nível e senioridade, função, vínculo e salário (pelo valor ou
   pelo %), com documentos anexos. Grava na tabela Movimentações, atualiza o card do contrato (salário, bolsa, vínculo)
   e o cadastro do membro (nível, senioridade, função, contrato, Carreira). Um registro feito pode ser editado.
   O app não avisa ninguém.
   ===================================================================================== */
(function (raiz) {
  "use strict";
  const GP = raiz.GP;
  const { esc, icone, plural } = GP.util;
  const calc = GP.calc, dom = GP.dominio, ui = GP.ui, c = GP.ui.c;
  const M = GP.movimentacoes;
  const E = () => ui.estado;
  const ehRH = () => E().visao === "rh";
  const fmt = (iso) => calc.fmtDataAno(iso);
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const COR_TIPO = { "Entrada": "azul", "Saída": "cinza", "Promoção": "roxo", "Alteração salarial": "roxo", "Mudança de vínculo": "azul", "Mudança de função ou área": "azul" };
  const COR_SITUACAO = { ativo: "verde", contratacao: "azul", encerramento: "ambar", saiu: "cinza" };
  const ORIGEM = { contratos: "HR | CONTRATOS", promocao: "promoção aprovada no app", app: "registrada no app", membros: "cadastro do app" };
  const ausentes = () => (E().estrutura && E().estrutura.ausentes) || [];
  const temTabela = () => !(E().ctx.recursos && E().ctx.recursos.movimentacoes === false);
  /** Os campos do registro completo que o Bitrix ainda não tem (falta "Criar ou completar a estrutura") */
  const faltamCampos = () => M.CAMPOS_REGISTRO.filter((k) => ausentes().indexOf("movimentacoes." + k) >= 0);
  const semCampoAnexo = () => ausentes().indexOf("movimentacoes.anexos") >= 0;
  const podeRegistrar = () => temTabela() && !faltamCampos().length;
  const faltaCampoLigar = () => ausentes().indexOf("membros.negocioContrato") >= 0;
  const niveis = () => ((E().config || {}).niveis || []).slice();
  /** A situação da pessoa nos filtros: "ativos" (ativo, em contratação, em encerramento) ou "saiu" */
  const naSituacao = (p, sit) => !sit || sit === "todos" || (sit === "saiu" ? p.situacao === "saiu" : p.situacao !== "saiu");

  /* ---------------- os cards do HR | CONTRATOS, lidos uma vez por abertura da tela ---------------- */
  function carregar() {
    const st = E();
    const cat = Number(((st.config || {}).contratos || {}).categoria) || 0;
    if (!st.mov || st.mov.cat !== cat) {
      const p = st.mov = { cat, carregando: true, erro: "", dados: null };
      if (!cat || !st.repo.contratos) { p.carregando = false; p.dados = { etapas: [], negocios: [], opcoesVinculo: [] }; return p; }
      st.repo.contratos(cat).then((d) => { p.dados = d; p.carregando = false; if (st.mov === p) ui.render(); },
        (e) => { p.carregando = false; p.erro = (st.repo.mensagemErro ? st.repo.mensagemErro(e) : "") || (e && (e.message || e.descricao)) || String(e); if (st.mov === p) ui.render(); });
    }
    return st.mov;
  }
  /** Tudo junto: pessoas, linha do tempo e avisos (59-movimentacoes.js) */
  function montado() {
    const st = E(), ctx = st.ctx;
    const d = (st.mov && st.mov.dados) || { etapas: [], negocios: [] };
    return M.montar({
      negocios: d.negocios, etapas: d.etapas, membros: ctx.registros.membros || [], hoje: ctx.hoje,
      // nome do perfil do Bitrix; quem foi desativado (não vem em user.get) fica com o título do item
      nomeDe: (m) => { const u = ctx.idx.usuario[String(m.responsavel || "")]; return (u && u.nome) || m.titulo || ""; },
      promocoes: dom.promocoes(ctx).filter((x) => x.situacao === "aprovada"),
      movimentacoes: ctx.registros.movimentacoes || [],
    });
  }
  const fotoDe = (p) => (p.uid ? dom.pessoa(E().ctx, p.uid).foto : "");

  /** "nível: Analista I → Analista II · salário: R$ 3.800,00 → R$ 4.200,00 (+10,5%, Mérito)" */
  function textoDoEvento(e) {
    const partes = [];
    if (e.tipo === "Entrada") { if (e.para) partes.push("como " + e.para); }
    else if (e.tipo === "Saída") partes.push(e.detalhe || "sem tipo e motivo no card");
    else partes.push.apply(partes, M.descreverMudancas(e));
    if (e.tipo !== "Saída" && e.tipo !== "Entrada" && e.detalhe) partes.push(e.detalhe);
    return partes.join(" · ");
  }
  function tagDoEvento(e) { return c.tag(e.tipo + (e.prevista ? " prevista" : ""), COR_TIPO[e.tipo] || "cinza"); }
  function situacaoTexto(p) { return M.SITUACAO[p.situacao] + (p.situacao === "saiu" && p.saida ? " em " + fmt(p.saida) : ""); }
  function salarioTexto(p) {
    const s = p.salario || {};
    if (!s.texto) return "";
    return (s.valor > 0 ? M.fmtReais(s.valor) : s.texto) + (s.campo === "bolsa" ? " (bolsa auxílio)" : "") + (s.fonte === "app" ? " (registrado no app)" : "");
  }
  /** As pílulas Ativos / Saíram / Todos, com quantas pessoas (ou movimentações) cada uma tem */
  function chipsSituacao(acao, ativo, conta) {
    return c.chips([
      { valor: "ativos", rotulo: "Ativos", qt: conta("ativos") },
      { valor: "saiu", rotulo: "Saíram", qt: conta("saiu") },
      { valor: "todos", rotulo: "Todos", qt: conta("todos") },
    ], ativo, acao, "Situação");
  }

  /* ================================================================ a tela */
  ui.rotas.movimentacoes = function (partes) {
    if (!ehRH()) return '<div class="card">' + c.vazio("As movimentações ficam só com o RH, porque têm salário.") + "</div>";
    const st = carregar();
    const aba = partes[0] === "pessoas" || partes[0] === "pessoa" ? "pessoas" : partes[0] === "salarios" ? "salarios" : "lista";
    const pronto = !st.carregando && !st.erro;
    const r = montado();
    const acoes = (podeRegistrar() && pronto ? '<button class="btn" data-acao="mov-registrar"' + (partes[0] === "pessoa" && partes[1] ? ' data-pessoa="' + esc(partes[1]) + '"' : "") + ">" + icone("mais", 15) + " Registrar movimentação</button>" : "") +
      (pronto && aba === "lista" ? '<button class="btn sec" data-acao="mov-csv">' + icone("baixar", 14) + " Exportar CSV</button>" : "") +
      '<button class="btn link" data-acao="mov-recarregar">Ler de novo</button>';
    let h = c.cabecalho("movimentacoes", "Movimentações",
      pronto ? "<span><b>" + r.pessoas.filter((p) => p.situacao === "ativo" || p.situacao === "encerramento").length + "</b> pessoas ativas</span><span>entradas, saídas, promoções e salário num lugar só</span>" : "",
      acoes);
    h += avisos(st, r);
    if (st.carregando) return h + '<div class="card">' + c.vazio("Lendo o funil HR | CONTRATOS…") + "</div>";
    if (partes[0] === "pessoa") return h + telaPessoa(r, partes[1]);
    h += c.abas([{ chave: "lista", rotulo: "Movimentações", rota: "#/movimentacoes" }, { chave: "pessoas", rotulo: "Pessoas", rota: "#/movimentacoes/pessoas", qt: r.pessoas.length },
      { chave: "salarios", rotulo: "Salários atuais", rota: "#/movimentacoes/salarios" }], aba);
    return h + (aba === "pessoas" ? abaPessoas(r) : aba === "salarios" ? abaSalarios(r) : abaLista(r));
  };

  function avisos(st, r) {
    let h = "";
    if (st.erro) {
      h += '<div class="aviso-erro" style="margin-bottom:16px"><b>Não deu para ler o funil HR | CONTRATOS:</b> ' + esc(st.erro) +
        '. Sem ele, aparecem só o que o app registrou e as promoções. O seu usuário precisa de leitura e edição ("Todos") nesse funil no CRM.</div>';
    } else if (!st.cat) {
      h += '<div class="aviso-atencao" style="margin-bottom:16px">O funil de contratos não está configurado. Um administrador informa o número em Configuração → Cadastros → "Funil de contratos" (HR | CONTRATOS é o 7).</div>';
    }
    const comoCriar = E().eu.admin ? 'Abra <a href="#/config">Configuração</a> e clique em "Criar ou completar a estrutura".' : "Um administrador roda Configuração → \"Criar ou completar a estrutura\".";
    if (!temTabela()) {
      h += '<div class="aviso-atencao" style="margin-bottom:16px"><b>A tabela Movimentações ainda não existe no Bitrix.</b> Dá para consultar entradas, saídas e promoções, mas não registrar. ' +
        comoCriar + (E().eu.admin ? " Depois, dê só ao RH o acesso a ela no CRM." : "") + "</div>";
    } else if (faltamCampos().length) {
      h += '<div class="aviso-atencao" style="margin-bottom:16px"><b>A tabela Movimentações precisa dos campos novos do registro</b> (nível, senioridade, função e vínculo de antes e de depois). Até lá, dá para consultar, mas não registrar. ' + comoCriar + "</div>";
    }
    return h;
  }

  /* ---------------- aba Movimentações ---------------- */
  function filtrosLista() {
    const f = E().filtros;
    return { ano: f.movAno === undefined ? E().ctx.hoje.slice(0, 4) : f.movAno, tipo: f.movTipo || "", busca: norm(f.movBusca), sit: f.movSitL || "todos" };
  }
  /** As movimentações dos filtros; sit = a situação da pessoa (sem ela, a do filtro) */
  function eventosFiltrados(r, sit) {
    const f = filtrosLista();
    const s = sit === undefined ? f.sit : sit;
    return r.eventos.filter((e) => (!f.ano || (e.data && e.data.slice(0, 4) === f.ano)) && (!f.tipo || e.tipo === f.tipo) && (!f.busca || norm(e.nome).indexOf(f.busca) >= 0) &&
      naSituacao(r.porChave[e.pessoaChave] || {}, s));
  }
  function abaLista(r) {
    const f = filtrosLista();
    const rs = M.resumo(r, f.ano);
    const doAno = f.ano ? " em " + f.ano : "";
    let h = c.kpis([
      { valor: rs.ativos, rotulo: "pessoas ativas hoje", tom: "azul", rota: "#/movimentacoes/pessoas" },
      { valor: rs.entradas, rotulo: "entradas" + doAno, tom: "verde" },
      { valor: rs.saidas, rotulo: "saídas" + doAno, tom: "vermelho", nota: rs.saidas ? esc(rs.voluntarias + " voluntárias · " + rs.involuntarias + " involuntárias") : "" },
      { valor: rs.promocoes, rotulo: "promoções" + doAno, tom: "roxo" },
      { valor: rs.salariais, rotulo: "alterações salariais" + doAno, tom: "ambar" },
    ]);
    const anos = M.anos(r);
    if (f.ano && anos.indexOf(f.ano) < 0) anos.unshift(f.ano);
    h += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:4px 0 14px">' +
      chipsSituacao("mov-sit-lista", f.sit, (s) => eventosFiltrados(r, s).length) +
      '<select class="entrada" style="max-width:170px" data-mudar="mov-ano" aria-label="Ano"><option value="">Todos os anos</option>' + anos.map((a) => '<option value="' + a + '"' + (a === f.ano ? " selected" : "") + ">" + a + "</option>").join("") + "</select>" +
      '<select class="entrada" style="max-width:230px" data-mudar="mov-tipo" aria-label="Tipo"><option value="">Todos os tipos</option>' + ["Entrada", "Saída"].concat(M.TIPOS).map((t) => '<option value="' + esc(t) + '"' + (t === f.tipo ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>" +
      '<input class="entrada" style="max-width:240px" placeholder="Buscar pelo nome" data-filtro="movBusca" aria-label="Buscar pelo nome" value="' + esc(E().filtros.movBusca || "") + '"></div>';
    const lista = eventosFiltrados(r);
    const deQuem = f.sit === "ativos" ? " de quem está ativo" : f.sit === "saiu" ? " de quem saiu" : "";
    h += '<div class="card"><h3>' + (f.ano ? "Movimentações de " + esc(f.ano) : "Todas as movimentações") + esc(deQuem) + '<span class="extra muted">' + plural(lista.length, "movimentação", "movimentações") + "</span></h3>" +
      (lista.length ? '<div class="lista">' + lista.map((e) => '<div class="item clicavel" data-rota="#/movimentacoes/pessoa/' + esc(e.pessoaChave) + '">' +
        c.avatar({ nome: e.nome, foto: fotoDe(r.porChave[e.pessoaChave] || {}) }, 30) +
        '<div class="principal-item"><div class="t">' + esc(e.nome) + '</div><div class="d">' + esc([e.data ? fmt(e.data) : "sem data", textoDoEvento(e)].filter(Boolean).join(" · ")) + "</div></div>" +
        '<div class="lado">' + tagDoEvento(e) + '<span class="muted" style="font-size:12px">' + esc(ORIGEM[e.origem] || "") + "</span></div></div>").join("") + "</div>"
        : c.vazio("Nenhuma movimentação com esses filtros.")) +
      (f.ano && rs.saidasSemData ? '<p class="muted" style="font-size:12.5px;margin:12px 0 0">' + (rs.saidasSemData === 1 ? "1 saída está sem data no HR | CONTRATOS e não entra na conta do ano. Ela aparece" : rs.saidasSemData + " saídas estão sem data no HR | CONTRATOS e não entram na conta do ano. Elas aparecem") + " em \"Todos os anos\".</p>" : "") +
      "</div>";
    if (rs.motivos.length) {
      h += '<div class="card"><h3>Saídas' + esc(doAno) + ' por motivo<span class="extra muted">pelo card no HR | CONTRATOS</span></h3><div class="lista">' +
        rs.motivos.map((x) => '<div class="item"><div class="principal-item"><div class="t">' + esc(x.motivo) + '</div></div><div class="lado"><b>' + x.n + "</b></div></div>").join("") + "</div></div>";
    }
    return h;
  }
  ui.acoes["mov-ano"] = function (el) { E().filtros.movAno = el.value; E().manterRolagem = true; ui.render(); };
  ui.acoes["mov-tipo"] = function (el) { E().filtros.movTipo = el.value; E().manterRolagem = true; ui.render(); };
  ui.acoes["mov-sit-lista"] = function (el) { E().filtros.movSitL = el.dataset.valor; E().manterRolagem = true; ui.render(); };
  ui.acoes["mov-sit"] = function (el) { E().filtros.movSit = el.dataset.valor || el.value; E().manterRolagem = true; ui.render(); };
  ui.acoes["mov-recarregar"] = function () { E().mov = null; ui.render(); };
  ui.acoes["mov-csv"] = function () {
    const linhas = M.linhasCsv(eventosFiltrados(montado()));
    if (!linhas.length) { ui.avisar("Nada para exportar com esses filtros."); return; }
    const f = filtrosLista();
    const arquivo = "gestao-pessoas_movimentacoes_" + (f.ano || "todos-os-anos") + (f.sit !== "todos" ? "_" + (f.sit === "saiu" ? "sairam" : "ativos") : "") + ".csv";
    const X = GP.telas.exportar;
    if (X.baixar(arquivo, X.csv(linhas))) ui.avisar(plural(linhas.length, "linha exportada", "linhas exportadas") + ": " + arquivo + ". Tem salário: guarde com cuidado.");
    else ui.avisar("O navegador bloqueou o download. Tente pelo Bitrix no navegador do computador.", "erro");
  };

  /* ---------------- aba Pessoas ---------------- */
  function abaPessoas(r) {
    const f = E().filtros, sit = f.movSit || "ativos", busca = norm(f.movBuscaP);
    const porNome = (p) => !busca || norm(p.nome).indexOf(busca) >= 0;
    const lista = r.pessoas.filter((p) => naSituacao(p, sit) && porNome(p));
    let h = "";
    if (sit === "ativos" && (r.avisos.cardsSemPessoa.length || r.avisos.pessoasSemCard.length)) {
      h += '<div class="aviso-atencao" style="margin-bottom:14px"><b>Para conferir:</b><ul style="margin:6px 0 0">' +
        (r.avisos.cardsSemPessoa.length ? "<li>" + plural(r.avisos.cardsSemPessoa.length, "contrato em andamento", "contratos em andamento") + " no HR | CONTRATOS sem pessoa no app: " +
          r.avisos.cardsSemPessoa.map((p) => '<a href="#/movimentacoes/pessoa/' + esc(p.chave) + '">' + esc(p.nome) + "</a>").join(", ") + ". Em geral é o nome diferente no Bitrix: abra a pessoa do app e use \"Ligar card\".</li>" : "") +
        (r.avisos.pessoasSemCard.length ? "<li>" + plural(r.avisos.pessoasSemCard.length, "pessoa ativa", "pessoas ativas") + " no app sem card no HR | CONTRATOS: " +
          r.avisos.pessoasSemCard.map((p) => '<a href="#/movimentacoes/pessoa/' + esc(p.chave) + '">' + esc(p.nome) + "</a>").join(", ") + ".</li>" : "") + "</ul></div>";
    }
    h += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:4px 0 14px">' +
      chipsSituacao("mov-sit", sit, (s) => r.pessoas.filter((p) => naSituacao(p, s) && porNome(p)).length) +
      '<input class="entrada" style="max-width:260px" placeholder="Buscar pelo nome" data-filtro="movBuscaP" aria-label="Buscar pelo nome" value="' + esc(f.movBuscaP || "") + '"></div>';
    const titulo = sit === "saiu" ? "Pessoas que saíram" : sit === "ativos" ? "Pessoas ativas e em contratação" : "Todas as pessoas";
    h += '<div class="card"><h3>' + titulo + '<span class="extra muted">' + plural(lista.length, "pessoa", "pessoas") + "</span></h3>" +
      (lista.length ? '<div class="lista">' + lista.map((p) => {
        const ate = p.situacao === "saiu" && p.saida ? p.saida : E().ctx.hoje;
        const desde = p.entrada ? "desde " + fmt(p.entrada) + (p.entrada <= ate ? " (" + M.tempoDeCasa(p.entrada, ate) + ")" : "") : "entrada não informada";
        return '<div class="item clicavel" data-rota="#/movimentacoes/pessoa/' + esc(p.chave) + '">' + c.avatar({ nome: p.nome, foto: fotoDe(p) }, 30) +
          '<div class="principal-item"><div class="t">' + esc(p.nome) + '</div><div class="d">' + esc([p.vinculo || "vínculo não informado", desde, salarioTexto(p)].filter(Boolean).join(" · ")) + "</div></div>" +
          '<div class="lado">' + c.tag(situacaoTexto(p), COR_SITUACAO[p.situacao]) + (!p.membro ? c.tag("Fora do app", "cinza") : !p.atual ? c.tag("Sem card no HR | CONTRATOS", "ambar") : "") + "</div></div>";
      }).join("") + "</div>" : c.vazio("Ninguém com esses filtros.")) + "</div>";
    return h;
  }

  /* ---------------- a pessoa ---------------- */
  function telaPessoa(r, chave) {
    const p = r.porChave[String(chave || "")];
    let h = c.voltar("#/movimentacoes/pessoas", "Pessoas");
    if (!p) return h + '<div class="card">' + c.vazio("Pessoa não encontrada. Ela pode ter saído do app ou o card pode ter mudado de nome: volte à lista.") + "</div>";
    const ativo = p.situacao !== "saiu";
    const acoes = (p.membro && ativo && podeRegistrar() ? '<button class="btn" data-acao="mov-registrar" data-pessoa="' + esc(p.chave) + '">' + icone("mais", 15) + " Registrar movimentação</button>" : "") +
      (p.membro ? '<a class="btn sec" href="#/membro/' + esc(p.membro.id) + '">Card do membro</a>' : "") +
      (p.membro && !faltaCampoLigar() ? '<button class="btn sec" data-acao="mov-ligar" data-chave="' + esc(p.chave) + '">Ligar card</button>' : "");
    const ate = p.situacao === "saiu" && p.saida ? p.saida : E().ctx.hoje;
    h += '<div class="card"><div class="ficha-topo">' + c.avatar({ nome: p.nome, foto: fotoDe(p) }, 64) + '<div class="info"><div class="nome-grande">' + esc(p.nome) + "</div>" +
      '<div class="muted">' + esc(dom.soFuncao(p.funcao)) + '</div><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' + c.tag(situacaoTexto(p), COR_SITUACAO[p.situacao]) +
      (p.vinculo ? c.tag(p.vinculo, "cinza") : "") + (!p.membro ? c.tag("Fora do app", "cinza") : "") + "</div></div>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap" class="nao-imprimir">' + acoes + "</div></div>" +
      c.dados([
        ["Entrada", p.entrada ? fmt(p.entrada) + (p.entrada <= ate ? " (" + M.tempoDeCasa(p.entrada, ate) + (p.situacao === "saiu" ? "" : " de casa") + ")" : " (prevista)") : ""],
        p.primeiraEntrada && p.primeiraEntrada !== p.entrada ? ["Primeira entrada", fmt(p.primeiraEntrada)] : null,
        p.situacao === "saiu" ? ["Saída", p.saida ? fmt(p.saida) : "sem data no card"] : null,
        ["Vínculo", p.vinculo], [p.salario && p.salario.campo === "bolsa" ? "Bolsa auxílio" : "Salário", salarioTexto(p) || "não informado no card"],
        ["Nível", p.nivel], ["Senioridade", p.senioridade],
        ["Card no HR | CONTRATOS", p.atual ? "#" + p.atual.id + " · " + p.atual.etapa + (p.ligadoPor === "nome" ? " (achado pelo nome)" : "") : "nenhum ligado"],
      ]) + "</div>";
    if (!p.membro) {
      h += '<div class="aviso-info" style="margin-bottom:16px">Esta pessoa tem card no HR | CONTRATOS, mas nenhum item no Membros do app foi ligado a ela' + (ativo ? ": se ela está no app com outro nome, abra a pessoa do app e use \"Ligar card\"." : ".") + "</div>";
    }
    const evs = p.eventos;
    h += '<div class="card"><h3>Linha do tempo<span class="extra muted">' + plural(evs.length, "movimentação", "movimentações") + "</span></h3>" +
      (evs.length ? '<div class="lista">' + evs.map((e) => {
        const it = e.itemId ? (E().ctx.idx.porId.movimentacoes || {})[e.itemId] : null;
        const quem = e.autor ? dom.pessoa(E().ctx, e.autor).nome : "";
        return '<div class="item"><div class="principal-item"><div class="t">' + esc((e.data ? fmt(e.data) : "sem data") + " · " + e.tipo) + '</div><div class="d">' +
          esc([textoDoEvento(e), ORIGEM[e.origem] + (quem ? " por " + quem : ""), e.anexos ? plural(e.anexos, "documento", "documentos") : "",
            e.origem === "app" && e.salarioPara && !e.cardAtualizado ? "o card do contrato não foi atualizado pelo app" : ""].filter(Boolean).join(" · ")) + "</div></div>" +
          '<div class="lado">' + tagDoEvento(e) +
          (e.negocioId && e.origem === "contratos" ? '<button class="btn link peq" data-acao="mov-abrir-card" data-id="' + esc(e.negocioId) + '">Abrir card</button>' : "") +
          (e.promocaoId ? '<button class="btn link peq" data-acao="mov-abrir-card" data-id="' + esc(e.promocaoId) + '">Abrir pedido</button>' : "") +
          (it && e.anexos ? '<button class="btn link peq" data-acao="mov-documentos" data-id="' + esc(it.id) + '">Documentos</button>' : "") +
          (it && podeRegistrar() && p.membro ? '<button class="btn link peq" data-acao="mov-editar" data-id="' + esc(it.id) + '" data-pessoa="' + esc(p.chave) + '">Editar</button>' : "") +
          (it ? c.botaoExcluir("movimentacoes", it, { descricao: "a movimentação \"" + e.tipo + "\" de " + (e.data ? fmt(e.data) : "sem data") }) : "") + "</div></div>";
      }).join("") + "</div>" : c.vazio("Nenhuma movimentação ainda.")) +
      '<p class="muted" style="font-size:12.5px;margin:12px 0 0">Editar ou excluir uma movimentação registrada no app não muda o card do HR | CONTRATOS nem o cadastro do membro, a não ser que você marque isso ao editar.</p></div>';
    if (p.negocios.length) {
      h += '<div class="card"><h3>Contratos no HR | CONTRATOS<span class="extra muted">' + plural(p.negocios.length, "card", "cards") + "</span></h3><div class=\"lista\">" +
        p.negocios.slice().reverse().map((x) => '<div class="item"><div class="principal-item"><div class="t">#' + esc(x.id) + " · " + esc(x.titulo) + '</div><div class="d">' +
          esc([x.etapa, x.vinculo, x.entrada ? "entrada " + fmt(x.entrada) : "sem data de entrada", x.saida ? "saída " + fmt(x.saida) : ""].filter(Boolean).join(" · ")) + "</div></div>" +
          '<div class="lado"><button class="btn link peq" data-acao="mov-abrir-card" data-id="' + esc(x.id) + '">Abrir card</button></div></div>').join("") + "</div></div>";
    }
    return h;
  }
  ui.acoes["mov-abrir-card"] = function (el) { if (E().repo.abrirNegocio) E().repo.abrirNegocio(el.dataset.id); };
  // os arquivos ficam no card nativo do item, onde o Bitrix os abre e baixa
  ui.acoes["mov-documentos"] = function (el) {
    if (E().repo.abrirCard) E().repo.abrirCard("movimentacoes", el.dataset.id);
    if (E().repo.modo === "demo") ui.avisar("No Bitrix, abre o item da tabela Movimentações, onde ficam os documentos.");
  };

  /* ---------------- ligar o card do contrato ao membro ---------------- */
  ui.acoes["mov-ligar"] = function (el) {
    const r = montado();
    const p = r.porChave[el.dataset.chave];
    if (!p || !p.membro || !ehRH()) return;
    const cards = [];
    r.pessoas.forEach((x) => x.negocios.forEach((n) => cards.push(n)));
    cards.sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR") || Number(b.id) - Number(a.id));
    const atual = String(p.membro.negocioContrato || "").trim();
    ui.abrirPainel({
      titulo: "Ligar o card de " + p.nome, sub: "O card do contrato no HR | CONTRATOS. É dele que vêm a entrada, a saída, o vínculo e o salário, e é nele que o app grava o salário novo.",
      corpo: '<div id="form-mov-ligar">' + c.campo({ nome: "negocio", rotulo: "Card", tipo: "lista", valor: atual,
        opcoes: cards.map((n) => ({ valor: n.id, rotulo: n.titulo + " · " + n.etapa + (n.entrada ? " · entrada " + fmt(n.entrada) : "") + " (#" + n.id + ")" })),
        ajuda: "Vazio: o app acha pelo nome." + (p.atual ? " Hoje: #" + p.atual.id + (p.ligadoPor === "nome" ? ", achado pelo nome." : ".") : " Hoje nenhum card está ligado.") }) + "</div>",
      rodape: '<button class="btn" data-acao="mov-ligar-salvar" data-membro="' + esc(p.membro.id) + '">Salvar</button><button class="btn link" data-acao="fechar-painel">Cancelar</button>',
    });
  };
  ui.acoes["mov-ligar-salvar"] = function (el) {
    const d = ui.lerForm(document.getElementById("form-mov-ligar"));
    ui.salvar(el, () => ui.atualizar("membros", el.dataset.membro, { negocioContrato: String(d.negocio || "") }), { mensagem: d.negocio ? "Card ligado." : "Card desligado: o app volta a achar pelo nome." });
  };

  /* ---------------- registrar (e editar) uma movimentação: o registro completo ---------------- */
  const linha = (a, b) => '<div class="linha-campos">' + a + b + "</div>";
  const marcou = (v, k) => !!v["m_" + k];
  const GRUPOS = ["nivelDe", "nivelPara", "nivelParaOutro", "senioridadeDe", "senioridade", "funcaoDe", "funcao", "vinculoDe", "vinculoPara", "salarioDe", "salarioPara", "salarioPct", "motivoSalario"];
  const comBolsa = (p, v) => (marcou(v, "vinculo") && v.vinculoPara ? M.ehEstagio(v.vinculoPara) : !!(p.salario && p.salario.campo === "bolsa"));
  /** O "1 de 3" da conta do reajuste: a diferença, o % e o valor por extenso que vai para o card */
  function contaHtml(p, v) {
    const para = M.valorDinheiro(v.salarioPara);
    if (!(para > 0)) return "Informe o valor novo ou o % de reajuste: o app calcula o outro.";
    const dif = M.textoReajuste(v.salarioDe, para);
    return (dif ? "Diferença: <b>" + esc(dif) + "</b> por mês · " : "") + "por extenso: " + esc(M.porExtenso(para));
  }
  const pctDoForm = (v) => { const r = M.reajuste(v.salarioDe, v.salarioPara); return r ? String(Math.round(r.pct * 10) / 10).replace(".", ",") : ""; };

  /** Os campos que mudam com a pessoa, o tipo e o que está marcado. v = os valores; edicao = o item, ao editar */
  function camposHtml(r, v, edicao) {
    const p = r.porChave[v.pessoa];
    const opcoes = r.pessoas.filter((x) => x.membro && (x.situacao !== "saiu" || x.chave === v.pessoa)).map((x) => ({ valor: x.chave, rotulo: x.nome }));
    let h = edicao
      ? '<input type="hidden" name="pessoa" value="' + esc(v.pessoa) + '">' + c.campo({ nome: "pessoaFixa", rotulo: "Pessoa", tipo: "texto", valor: p ? p.nome : "", desabilitado: true })
      : c.campo({ nome: "pessoa", rotulo: "Pessoa", tipo: "lista", opcoes, valor: v.pessoa });
    h += linha(c.campo({ nome: "tipo", rotulo: "Tipo", tipo: "lista", opcoes: M.TIPOS, valor: v.tipo, ajuda: edicao ? "" : "Marca sozinho o que costuma mudar; você marca o resto." }),
      c.campo({ nome: "vigencia", rotulo: "Vale a partir de", tipo: "data", valor: v.vigencia }));
    if (!v.tipo || !p) return h;
    h += '<div class="campo"><label>O que muda</label><div class="mov-marcar">' + M.MUDANCAS.map((k) =>
      '<label class="escolha"><input type="checkbox" name="m_' + k + '"' + (marcou(v, k) ? " checked" : "") + "><span>" + esc(M.ROTULO_MUDANCA[k]) + "</span></label>").join("") + "</div></div>";
    if (marcou(v, "nivel")) {
      const lista = niveis();
      const sugerido = !edicao && v.tipo === "Promoção" ? M.proximoNivel(v.nivelDe, lista) : "";
      let campoNovo;
      if (lista.length) {
        const ops = lista.slice();
        if (v.nivelPara && v.nivelPara !== M.OUTRO_NIVEL && ops.indexOf(v.nivelPara) < 0) ops.push(v.nivelPara);
        campoNovo = c.campo({ nome: "nivelPara", rotulo: "Nível novo", tipo: "lista", valor: v.nivelPara,
          opcoes: ops.map((n) => ({ valor: n, rotulo: n + (n === sugerido ? " (o seguinte)" : "") })).concat([{ valor: M.OUTRO_NIVEL, rotulo: "Outro (digitar)" }]),
          ajuda: sugerido ? "Sugerido: o nível seguinte da Arquitetura de Cargos." : "A lista vem de Configuração → Cadastros → Níveis." });
      } else {
        campoNovo = c.campo({ nome: "nivelPara", rotulo: "Nível novo", tipo: "texto", valor: v.nivelPara === M.OUTRO_NIVEL ? v.nivelParaOutro : v.nivelPara,
          ajuda: "Para escolher de uma lista, cadastre os níveis em Configuração → Cadastros → Níveis." });
      }
      h += '<div class="mov-grupo"><div class="t">Nível e senioridade</div>' +
        linha(c.campo({ nome: "nivelDe", rotulo: "Nível atual", tipo: "texto", valor: v.nivelDe, opcional: true }), campoNovo) +
        (v.nivelPara === M.OUTRO_NIVEL && lista.length ? c.campo({ nome: "nivelParaOutro", rotulo: "Qual nível", tipo: "texto", valor: v.nivelParaOutro }) : "") +
        linha(c.campo({ nome: "senioridadeDe", rotulo: "Senioridade atual", tipo: "lista", opcoes: GP.schema.OPCOES.senioridade, valor: v.senioridadeDe, opcional: true }),
          c.campo({ nome: "senioridade", rotulo: "Senioridade nova", tipo: "lista", opcoes: GP.schema.OPCOES.senioridade, valor: v.senioridade, opcional: true })) + "</div>";
    }
    if (marcou(v, "funcao")) {
      h += '<div class="mov-grupo"><div class="t">Função ou área</div>' +
        linha(c.campo({ nome: "funcaoDe", rotulo: "Função ou área atual", tipo: "texto", valor: v.funcaoDe, opcional: true }),
          c.campo({ nome: "funcao", rotulo: "Função ou área nova", tipo: "texto", valor: v.funcao, placeholder: "Ex.: Negócios · Analista" })) + "</div>";
    }
    if (marcou(v, "vinculo")) {
      const vinc = ((E().mov && E().mov.dados && E().mov.dados.opcoesVinculo) || []).length ? E().mov.dados.opcoesVinculo.slice() : M.VINCULOS.slice();
      if (v.vinculoPara && vinc.indexOf(v.vinculoPara) < 0) vinc.push(v.vinculoPara);
      h += '<div class="mov-grupo"><div class="t">Vínculo</div>' +
        linha(c.campo({ nome: "vinculoDe", rotulo: "Vínculo atual", tipo: "texto", valor: v.vinculoDe, opcional: true }),
          c.campo({ nome: "vinculoPara", rotulo: "Vínculo novo", tipo: "lista", opcoes: vinc, valor: v.vinculoPara })) + "</div>";
    }
    if (marcou(v, "salario")) {
      const bolsa = comBolsa(p, v);
      const nome = bolsa ? "Bolsa auxílio" : "Salário";
      h += '<div class="mov-grupo"><div class="t">' + nome + " (mensal)</div>" +
        linha(c.campo({ nome: "salarioDe", rotulo: nome + " atual", tipo: "texto", valor: v.salarioDe, opcional: true, placeholder: "R$ 3.000,00" }),
          c.campo({ nome: "salarioPara", rotulo: nome + " novo" + (bolsa ? "a" : ""), tipo: "texto", valor: v.salarioPara, placeholder: "Valor novo, ou digite o %" })) +
        linha(c.campo({ nome: "salarioPct", rotulo: "Reajuste (%)", tipo: "texto", valor: v.salarioPct !== undefined ? v.salarioPct : pctDoForm(v), opcional: true, placeholder: "Ex.: 10 ou 7,5",
            ajuda: "Digite o % e o app calcula o valor novo, ou o valor novo e o app mostra o %." }),
          c.campo({ nome: "motivoSalario", rotulo: "Motivo", tipo: "lista", opcoes: GP.schema.OPCOES.motivoSalario, valor: v.motivoSalario, opcional: true })) +
        '<div class="mov-conta" id="mov-conta">' + contaHtml(p, v) + "</div></div>";
    }
    h += c.campo({ nome: "observacao", rotulo: v.tipo === "Outra" ? "O que mudou" : "Observações", tipo: "textoLongo", valor: v.observacao, opcional: v.tipo !== "Outra" || ["nivel", "funcao", "vinculo", "salario"].some((k) => marcou(v, k)) });
    return h;
  }
  /** O anexo fica fora da parte redesenhada: escolher a pessoa ou marcar um grupo não perde o arquivo escolhido */
  function anexoHtml(edicao) {
    if (semCampoAnexo()) return '<p class="muted" style="font-size:12.5px">Para anexar documentos, falta o campo no Bitrix: um administrador roda Configuração → "Criar ou completar a estrutura".</p>';
    const ja = edicao && Array.isArray(edicao.anexos) ? edicao.anexos.length : 0;
    return c.campo({ nome: "anexos", rotulo: "Documentos", tipo: "arquivo", multiplo: true, opcional: true,
      ajuda: "O aditivo, a carta de promoção ou o que formalizou a mudança. PDF, Word, Excel ou imagem, até 10 MB cada." + (ja ? " Já " + (ja === 1 ? "tem 1 documento; os novos entram junto." : "tem " + ja + " documentos; os novos entram junto.") : "") });
  }
  /** Gravar no card e no cadastro do membro (redesenhado com o resto) */
  function opcoesHtml(r, v, edicao) {
    const p = r.porChave[v.pessoa];
    if (!v.tipo || !p) return "";
    let h = "";
    const card = p.atual && p.atual.situacao !== "saiu" ? p.atual : null;
    const vaiAoCard = marcou(v, "salario") || marcou(v, "vinculo");
    if (vaiAoCard && card) {
      const oque = [marcou(v, "vinculo") ? "o vínculo novo" : "", marcou(v, "salario") ? (comBolsa(p, v) ? "a bolsa nova" : "o salário novo") + " (com o valor por extenso)" : ""].filter(Boolean).join(" e ");
      h += c.campo({ nome: "atualizarCard", rotulo: "Card do contrato", tipo: "simNao", valor: v.atualizarCard,
        textoCheck: (edicao ? "Gravar de novo " : "Gravar ") + oque + " no card #" + card.id + " do HR | CONTRATOS",
        ajuda: edicao ? "Marque se o card também precisa da correção." : "" });
    } else if (vaiAoCard) {
      h += '<div class="aviso-atencao" style="margin-bottom:12px">' + esc(p.nome) + " não tem contrato em andamento ligado no HR | CONTRATOS: só a movimentação fica registrada. Para ligar, use \"Ligar card\" na página da pessoa.</div>";
    }
    if (marcou(v, "nivel") || marcou(v, "funcao") || marcou(v, "vinculo")) {
      const oque = [marcou(v, "nivel") ? "nível e senioridade" : "", marcou(v, "funcao") ? "função" : "", marcou(v, "vinculo") ? "modelo de contrato" : "", edicao ? "" : "aba Carreira"].filter(Boolean);
      h += c.campo({ nome: "atualizarMembro", rotulo: "Cadastro do membro", tipo: "simNao", valor: v.atualizarMembro,
        textoCheck: "Atualizar no app: " + oque.join(", ") + " (sem o salário)",
        ajuda: edicao ? "Marque se o cadastro também precisa da correção. A aba Carreira fica como está." : "" });
    }
    return h + '<p class="muted" style="font-size:12.5px;margin:4px 0 0">O app não avisa ninguém. A movimentação fica na tabela Movimentações, que só o RH lê.</p>';
  }
  function redesenhar(f, r, v, edicao) {
    f.querySelector("#form-mov-campos").innerHTML = camposHtml(r, v, edicao);
    f.querySelector("#form-mov-opcoes").innerHTML = opcoesHtml(r, v, edicao);
  }
  /** Abre o formulário. v = os valores iniciais; edicao = o item, ao editar */
  function abrirFormulario(r, v, edicao) {
    ui.abrirPainel({
      titulo: edicao ? "Editar movimentação" : "Registrar movimentação", largo: true,
      sub: edicao ? "Corrige o registro. O card do contrato e o cadastro do membro só mudam se você marcar." : "Promoção, alteração salarial, mudança de vínculo ou de função, uma ou várias de uma vez. Entradas e saídas vêm do HR | CONTRATOS.",
      corpo: '<div id="form-mov"><div id="form-mov-campos">' + camposHtml(r, v, edicao) + '</div><div id="form-mov-anexo">' + anexoHtml(edicao) +
        '</div><div id="form-mov-opcoes">' + opcoesHtml(r, v, edicao) + "</div></div>",
      rodape: '<button class="btn" data-acao="mov-salvar"' + (edicao ? ' data-item="' + esc(edicao.id) + '"' : "") + ">" + (edicao ? "Salvar" : "Registrar") + '</button><button class="btn link" data-acao="fechar-painel">Cancelar</button>',
      aoAbrir: (painel) => {
        const f = painel.querySelector("#form-mov");
        f.addEventListener("change", (ev) => {
          const nome = (ev.target && ev.target.name) || "";
          if (["pessoa", "tipo", "vinculoPara", "nivelPara"].indexOf(nome) < 0 && nome.indexOf("m_") !== 0) return;
          const novo = ui.lerForm(f);
          delete novo.anexos;
          const p = r.porChave[novo.pessoa];
          // pessoa nova: os grupos voltam ao que ela tem hoje
          if (nome === "pessoa") GRUPOS.forEach((k) => { delete novo[k]; });
          // tipo novo: marca o que costuma mudar nele
          if (nome === "tipo" && !edicao) {
            Object.assign(novo, M.marcadasDoTipo(novo.tipo));
            if (novo.tipo === "Promoção" && !novo.motivoSalario) novo.motivoSalario = "Promoção";
          }
          // o grupo que acabou de aparecer vem com o "atual" da pessoa (e, numa promoção, o nível seguinte)
          const base = M.valoresAtuais(p, novo.tipo, niveis());
          Object.keys(base).forEach((k) => { if (novo[k] === undefined) novo[k] = base[k]; });
          if (!edicao) { novo.atualizarCard = novo.atualizarCard !== false; novo.atualizarMembro = novo.atualizarMembro !== false; }
          redesenhar(f, r, novo, edicao);
        });
        // a conta do reajuste: o valor pelo % e o % pelo valor, sem redesenhar (o cursor fica onde está)
        f.addEventListener("input", (ev) => {
          const nome = (ev.target && ev.target.name) || "";
          if (["salarioDe", "salarioPara", "salarioPct"].indexOf(nome) < 0) return;
          const campo = (n) => f.querySelector('[name="' + n + '"]');
          if (nome === "salarioPct") {
            const novo = M.aplicarPct(campo("salarioDe").value, M.lerPct(campo("salarioPct").value));
            if (novo !== null) campo("salarioPara").value = M.fmtReais(novo);
          } else {
            const r2 = M.reajuste(campo("salarioDe").value, campo("salarioPara").value);
            campo("salarioPct").value = r2 ? String(Math.round(r2.pct * 10) / 10).replace(".", ",") : "";
          }
          const v = ui.lerForm(f);
          const conta = f.querySelector("#mov-conta");
          if (conta) conta.innerHTML = contaHtml(r.porChave[v.pessoa] || {}, v);
        });
      },
    });
  }
  ui.acoes["mov-registrar"] = function (el) {
    if (!ehRH() || !podeRegistrar()) return;
    const r = montado();
    const pessoa = el.dataset.pessoa && r.porChave[el.dataset.pessoa] ? el.dataset.pessoa : "";
    const v = Object.assign({ pessoa, tipo: "", vigencia: E().ctx.hoje, atualizarCard: true, atualizarMembro: true }, pessoa ? M.valoresAtuais(r.porChave[pessoa], "", niveis()) : {});
    abrirFormulario(r, v, null);
  };
  ui.acoes["mov-editar"] = function (el) {
    if (!ehRH() || !podeRegistrar()) return;
    const r = montado();
    const it = (E().ctx.idx.porId.movimentacoes || {})[el.dataset.id];
    if (!it || !r.porChave[el.dataset.pessoa]) return;
    abrirFormulario(r, Object.assign(M.itemParaForm(it, niveis()), { pessoa: el.dataset.pessoa, atualizarCard: false, atualizarMembro: false }), it);
  };

  /** Os arquivos escolhidos no formato do Bitrix ([[nome, base64], ...]); confere tipo, tamanho e quantidade */
  function conferirArquivos(arquivos) {
    const ext = (GP.revisao && GP.revisao.EXTENSOES_ANEXO) || ["pdf", "doc", "docx", "xls", "xlsx", "png", "jpg", "jpeg"];
    const erros = [];
    if (arquivos.length > 5) erros.push("Até 5 documentos por vez.");
    arquivos.forEach((a) => {
      const e = String(a.name || "").split(".").pop().toLowerCase();
      if (ext.indexOf(e) < 0) erros.push(a.name + ": envie PDF, Word, Excel, PowerPoint ou imagem.");
      else if (a.size > 10 * 1024 * 1024) erros.push(a.name + " passa de 10 MB.");
    });
    return erros;
  }
  ui.acoes["mov-salvar"] = function (el) {
    const st = E(), ctx = st.ctx;
    const f = document.getElementById("form-mov");
    const d = ui.lerForm(f);
    const r = montado();
    const p = r.porChave[d.pessoa];
    const edicao = el.dataset.item ? (ctx.idx.porId.movimentacoes || {})[el.dataset.item] : null;
    const arquivos = Array.isArray(d.anexos) ? d.anexos : [];
    const erros = M.conferirRegistro(d, p).concat(conferirArquivos(arquivos));
    if (erros.length) { ui.erroNoPainel(erros.join(" ")); return; }
    const autor = { id: st.eu.id, nome: st.eu.nome + (st.verComo && st.euReal ? " (registrado por " + st.euReal.nome + ")" : "") };
    const plano = M.planoRegistro({ pessoa: p, dados: d, autor, hoje: ctx.hoje, edicao });
    const avisos = [];
    ui.salvar(el, async () => {
      if (arquivos.length) {
        // ao editar, os documentos que já estavam continuam (o Bitrix troca a lista inteira)
        const ja = edicao && Array.isArray(edicao.anexos) ? edicao.anexos.filter((a) => a && a.id).map((a) => ({ id: a.id })) : [];
        plano.item.anexos = ja.concat(await GP.telas.rotinas.arquivosParaBitrix(arquivos));
      }
      const item = edicao ? await ui.atualizar("movimentacoes", edicao.id, plano.item) : await ui.criar("movimentacoes", plano.item);
      const itemId = edicao ? edicao.id : item.id;
      if (plano.negocio) {
        try {
          await st.repo.atualizarNegocio(plano.negocio.id, { campos: plano.negocio.campos });
          // a tela mostra o valor novo sem ler o funil de novo
          const n = ((st.mov && st.mov.dados && st.mov.dados.negocios) || []).find((x) => String(x.ID) === String(plano.negocio.id));
          if (n) Object.assign(n, plano.negocio.campos);
          await ui.atualizar("movimentacoes", itemId, edicao && !edicao.negocioId ? { cardAtualizado: true, negocioId: plano.negocio.id } : { cardAtualizado: true });
          try { await st.repo.comentarNegocio(plano.negocio.id, plano.negocio.comentario); } catch (e) { console.warn("Comentário no card do contrato:", e); }
        } catch (e) { avisos.push("o card #" + plano.negocio.id + " do HR | CONTRATOS não foi atualizado (" + st.repo.mensagemErro(e) + "): ajuste o valor no card"); }
      }
      if (plano.membro) {
        try { await ui.atualizar("membros", p.membro.id, plano.membro); } catch (e) { avisos.push("o cadastro do membro não foi atualizado (" + st.repo.mensagemErro(e) + "): ajuste em Editar cadastro"); }
      }
    }, { rotuloOcupado: edicao ? "Salvando..." : "Registrando...", mensagem: edicao ? "Movimentação de " + p.nome + " corrigida." : "Movimentação registrada para " + p.nome + "." })
      .then((ok) => { if (ok && avisos.length) setTimeout(() => ui.avisar("A movimentação foi " + (edicao ? "corrigida" : "registrada") + ", mas " + avisos.join("; ") + ".", "erro"), 60); });
  };

  /* ================================================================ SALÁRIOS ATUAIS (15/12/2026) */
  /* Pedido do usuário: o financeiro pega o salário atual de todos sem pedir ao RH todo mês. O RH preenche aqui (o valor
     vai para o card do HR | CONTRATOS, que continua sendo a fonte) e o financeiro vê a mesma planilha em #/salarios. */
  const valorCampo = (n) => (n > 0 ? M.fmtReais(n).replace(/^R\$\s*/, "") : "");
  function origemSalario(l) {
    if (!l.valor) return l.texto ? c.tag("Fora do formato: " + l.texto, "ambar") : c.tag("Não informado", "ambar");
    return l.fonte === "app" ? c.tag("Da última movimentação", "azul") : '<span class="muted" style="font-size:12px">HR | CONTRATOS</span>';
  }
  /** O que a linha mostra hoje em cada coluna editável (a referência para saber o que o RH mudou) */
  const inicialDaLinha = (l) => ({ vinculo: l.vinculo || "", funcao: dom.soFuncao(l.funcao), nivel: l.nivel || "", entrada: l.entrada || "", salario: valorCampo(l.valor) });
  const opcoesCom = (lista, atual) => (atual && !lista.some((x) => norm(x) === norm(atual)) ? [atual].concat(lista) : lista);
  /** A planilha. editavel (só o RH, 22/12/2026): vínculo, entrada e salário de quem tem card; função e nível de quem está
      no app (a função também vai ao card); "Tirar" em cada linha. Sem card, o atalho para ligar ou criar. */
  function tabelaSalarios(linhas, editavel) {
    const dig = E().salDigitado || {};
    const dados = (E().mov && E().mov.dados) || {};
    const vinculos = dados.opcoesVinculo && dados.opcoesVinculo.length ? dados.opcoesVinculo : M.VINCULOS;
    const listaNiveis = niveis();
    const attrs = (l, col, rot) => ' data-sal="' + esc(l.chave) + '" data-col="' + col + '" data-mudar="sal-digitar" aria-label="' + esc(rot + " de " + l.nome) + '"';
    const valor = (l, col) => { const d = dig[l.chave] || {}; return d[col] !== undefined ? d[col] : inicialDaLinha(l)[col]; };
    const select = (l, col, rot, opcoes, estilo) => { const v = valor(l, col);
      return '<select class="entrada" style="' + estilo + '"' + attrs(l, col, rot) + '><option value="">—</option>' +
        opcoesCom(opcoes, v).map((x) => '<option value="' + esc(x) + '"' + (norm(x) === norm(v) ? " selected" : "") + ">" + esc(x) + "</option>").join("") + "</select>"; };
    const entrada = (l, col, rot, estilo, extra) => '<input class="entrada' + (col === "salario" ? " num" : "") + '" style="' + estilo + '"' + attrs(l, col, rot) + (extra || "") + ' value="' + esc(valor(l, col)) + '">';
    return '<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Pessoa</th><th>Vínculo</th><th>Função · nível</th><th>Entrada</th><th class="n">' + (editavel ? "Salário atual (R$)" : "Salário atual") + "</th><th>Origem</th>" + (editavel ? "<th></th>" : "") + "</tr></thead><tbody>" +
      linhas.map((l) => {
        const bolsa = l.campo === "bolsa" ? ' <span class="muted" style="font-size:11.5px">bolsa</span>' : "";
        const card = !!l.negocioId, noApp = !!l.membroId;
        const pessoa = esc(l.nome) + (l.situacao !== "ativo" ? " " + c.tag(M.SITUACAO[l.situacao], COR_SITUACAO[l.situacao]) : "");
        if (!editavel) {
          const sal = l.valor ? '<b class="num">' + esc(M.fmtReais(l.valor)) + "</b>" + bolsa : "—";
          return "<tr><td>" + pessoa + "</td><td>" + esc(l.vinculo || "—") + "</td><td>" + esc([dom.soFuncao(l.funcao), l.nivel].filter(Boolean).join(" · ") || "—") + "</td><td>" +
            esc(l.entrada ? fmt(l.entrada) : "—") + '</td><td class="n">' + sal + "</td><td>" + origemSalario(l) + "</td></tr>";
        }
        const semCard = '<a href="#/movimentacoes/pessoa/' + esc(l.chave) + '">' + c.tag("Sem card: ligar", "ambar") + "</a>";
        const vin = card ? select(l, "vinculo", "Vínculo", vinculos, "min-width:140px") : esc(l.vinculo || "—");
        const fun = '<div style="display:grid;gap:6px;padding:6px 0">' + (card || noApp ? entrada(l, "funcao", "Função", "min-width:150px", ' placeholder="Função"') : esc(dom.soFuncao(l.funcao) || "—")) +
          (noApp ? (listaNiveis.length ? select(l, "nivel", "Nível", listaNiveis, "min-width:150px") : entrada(l, "nivel", "Nível", "min-width:150px", ' placeholder="Nível"')) : "") + "</div>";
        const ent = card ? entrada(l, "entrada", "Data de entrada", "max-width:150px", ' type="date"') : esc(l.entrada ? fmt(l.entrada) : "—");
        const sal = card ? entrada(l, "salario", "Salário atual", "max-width:130px;text-align:right", ' inputmode="decimal" placeholder="0,00"') + bolsa : semCard;
        return "<tr><td>" + pessoa + "</td><td>" + vin + "</td><td>" + fun + "</td><td>" + ent + '</td><td class="n">' + sal + "</td><td>" + origemSalario(l) +
          '</td><td><button class="btn link peq" data-acao="sal-tirar" data-chave="' + esc(l.chave) + '" title="Tirar ' + esc(l.nome) + ' da planilha">' + icone("lixeira", 14) + " Tirar</button></td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  function numerosSalarios(linhas) {
    const com = linhas.filter((l) => l.valor > 0).length;
    return c.kpis([{ valor: linhas.length, rotulo: "pessoas ativas", tom: "azul" }, { valor: com, rotulo: "com salário informado", tom: "verde" },
      { valor: linhas.length - com, rotulo: "sem salário", tom: "ambar" }, { valor: linhas.filter((l) => !l.negocioId).length, rotulo: "sem card no HR | CONTRATOS", tom: "vermelho" }]);
  }
  function exportarSalarios(linhas) {
    const X = GP.telas.exportar;
    const arquivo = "salarios-atuais_" + E().ctx.hoje + ".csv";
    if (X.baixar(arquivo, X.csv(M.linhasCsvSalarios(linhas)))) ui.avisar(plural(linhas.length, "pessoa exportada", "pessoas exportadas") + ": " + arquivo + ". Tem salário: guarde com cuidado.");
    else ui.avisar("O navegador bloqueou o download. Tente pelo Bitrix no navegador do computador.", "erro");
  }
  function abaSalarios(r) {
    const linhas = M.planilhaSalarios(r);
    return '<div class="aviso-info" style="margin:4px 0 14px">Mude o que precisar e clique em <b>Salvar alterações</b>. Vínculo, função, data de entrada e salário vão para o card do HR | CONTRATOS (no estágio, a bolsa auxílio); ' +
      "função e nível vão também para o cadastro do membro (o card não tem nível). <b>Tirar</b> move o card para Desligamentos (ou outra coluna final) e a pessoa sai da planilha. " +
      "O papel Financeiro da Configuração vê esta planilha em \"Salários atuais\", só para ler e exportar. Reajuste e promoção continuam em \"Registrar movimentação\", que guarda o histórico.</div>" +
      numerosSalarios(linhas) +
      '<div class="card" style="margin-top:16px"><h3>Salários atuais<span class="extra"><button class="btn peq" data-acao="sal-salvar">Salvar alterações</button> <button class="btn peq sec" data-acao="sal-exportar">' + icone("baixar", 13) + " Exportar para o Excel</button></span></h3>" +
      (linhas.length ? tabelaSalarios(linhas, true) : c.vazio("Ninguém ativo.")) + "</div>";
  }
  ui.acoes["sal-digitar"] = function (el) {
    const st = E();
    st.salDigitado = st.salDigitado || {};
    st.salDigitado[el.dataset.sal] = Object.assign({}, st.salDigitado[el.dataset.sal], { [el.dataset.col]: el.value });
  };
  ui.acoes["sal-exportar"] = function () {
    const linhas = E().visao === "rh" ? M.planilhaSalarios(montado()) : ((E().salarios && E().salarios.linhas) || []);
    if (!linhas.length) { ui.avisar("Nada para exportar."); return; }
    exportarSalarios(linhas);
  };
  const autorDaTela = () => { const st = E(); return { id: st.eu.id, nome: st.eu.nome + (st.verComo && st.euReal ? " (registrado por " + st.euReal.nome + ")" : "") }; };
  /** O card no funil já lido, para a tela mostrar o valor novo sem ler o funil de novo */
  const negocioLido = (id) => (((E().mov && E().mov.dados && E().mov.dados.negocios) || []).find((x) => String(x.ID) === String(id)) || null);
  ui.acoes["sal-salvar"] = function (el) {
    const st = E(), ctx = st.ctx;
    const linhas = M.planilhaSalarios(montado());
    const porChave = {};
    linhas.forEach((l) => { porChave[l.chave] = l; });
    // o que está na tela agora (o change só dispara ao sair do campo)
    document.querySelectorAll("[data-sal][data-col]").forEach((i) => {
      st.salDigitado = st.salDigitado || {};
      st.salDigitado[i.dataset.sal] = Object.assign({}, st.salDigitado[i.dataset.sal], { [i.dataset.col]: i.value });
    });
    const dig = st.salDigitado || {};
    const erros = [], planos = [];
    const autor = autorDaTela();
    const opcoesVinculo = (st.mov && st.mov.dados && st.mov.dados.opcoesVinculo) || [];
    Object.keys(dig).forEach((k) => {
      const l = porChave[k];
      if (!l) return;
      const ini = inicialDaLinha(l), novo = {};
      // só o que mudou; apagar não limpa o card nem o cadastro
      Object.keys(dig[k]).forEach((col) => { const v = String(dig[k][col] || "").trim(); if (v && v !== String(ini[col] || "").trim()) novo[col] = v; });
      if (!Object.keys(novo).length) return;
      const p = M.planoLinhaSalarios(l, novo, { autor, hoje: ctx.hoje, opcoesVinculo });
      if (p.erros.length) erros.push.apply(erros, p.erros);
      else if (p.negocio || p.membro) planos.push(Object.assign(p, { nome: l.nome, chave: k, membroId: l.membroId }));
    });
    if (erros.length) { ui.avisar("Nada foi salvo. Corrija: " + erros.join("; ") + ".", "erro"); return; }
    if (!planos.length) { ui.avisar("Nada mudou na planilha."); return; }
    const falhas = [];
    ui.salvar(el, async () => {
      for (const p of planos) {
        const feito = [];
        try {
          if (p.negocio) {
            await st.repo.atualizarNegocio(p.negocio.id, { campos: p.negocio.campos });
            const n = negocioLido(p.negocio.id);
            if (n) Object.assign(n, p.negocio.campos);
            feito.push("card");
            try { await st.repo.comentarNegocio(p.negocio.id, p.negocio.comentario); } catch (e) { console.warn("Comentário no card do contrato:", e); }
          }
          if (p.membro) await ui.atualizar("membros", p.membroId, p.membro);
          delete st.salDigitado[p.chave];
        } catch (e) {
          falhas.push(p.nome + (feito.length ? " (o card foi salvo, o cadastro do app não: " : " (") + st.repo.mensagemErro(e) + ")");
        }
      }
      if (falhas.length === planos.length) throw new Error("nada foi salvo: " + falhas.join("; "));
    }, { rotuloOcupado: "Salvando...", fechar: false, mensagem: plural(planos.length, "linha salva", "linhas salvas") + "." })
      .then((ok) => { if (ok && falhas.length) setTimeout(() => ui.avisar("Não foram salvos: " + falhas.join("; ") + ". O resto foi.", "erro"), 60); });
  };

  /* ---------------- tirar da planilha (22/12/2026): o card vai para Desligamentos ---------------- */
  function linhaDaPlanilha(chave) { return M.planilhaSalarios(montado()).find((l) => l.chave === chave) || null; }
  ui.acoes["sal-tirar"] = function (el) {
    if (!ehRH()) return;
    const st = E(), l = linhaDaPlanilha(el.dataset.chave);
    if (!l) return;
    const dados = (st.mov && st.mov.dados) || {};
    const etapas = M.etapasParaTirar(dados.etapas), padrao = M.etapaDeSaida(dados.etapas);
    let corpo = '<div id="form-sal-tirar">';
    if (l.negocioId) {
      corpo += '<p style="margin:0 0 12px">O card #' + esc(l.negocioId) + " do HR | CONTRATOS muda de coluna e <b>" + esc(l.nome) + "</b> sai da planilha de salários (continua em Movimentações, como saída). O card ganha um comentário com o que mudou.</p>" +
        c.campo({ nome: "etapa", rotulo: "Coluna no HR | CONTRATOS", tipo: "escolha", opcoes: etapas.map((e) => ({ valor: e.id, rotulo: e.nome })), valor: padrao ? padrao.id : "",
          ajuda: "Desligamentos: saiu da empresa. Processo Cancelado: não chegou a entrar." }) +
        c.campo({ nome: "saida", rotulo: "Data de saída", tipo: "data", valor: st.ctx.hoje, ajuda: "Obrigatória em Desligamentos." }) +
        c.campo({ nome: "tipoSaida", rotulo: "Tipo de desligamento", tipo: "lista", opcoes: dados.opcoesTipoSaida || [], opcional: true }) +
        c.campo({ nome: "motivoSaida", rotulo: "Motivo do desligamento", tipo: "lista", opcoes: dados.opcoesMotivoSaida || [], opcional: true });
    } else {
      corpo += '<div class="aviso-atencao" style="margin:0 0 12px">' + esc(l.nome) + " não tem card no HR | CONTRATOS: só o cadastro no app muda.</div>";
    }
    if (l.membroId) {
      corpo += c.campo({ nome: "cadastro", rotulo: "Cadastro no app", tipo: "escolha", valor: l.negocioId ? "SUCCESS" : "FAIL", opcoes: [
        { valor: "SUCCESS", rotulo: "Encerrado: saiu da empresa" },
        { valor: "FAIL", rotulo: "Arquivado: não deveria estar no app (conta genérica, repetido, prestador pontual)" },
      ].concat(l.negocioId ? [{ valor: "", rotulo: "Deixar como está" }] : []),
        ajuda: "Encerrado: se o usuário continuar ativo no Bitrix, a sincronização avisa o RH para conferir. Arquivado: a pessoa sai das equipes, pendências e avisos, e a sincronização não a traz de volta. Para desfazer: Minha equipe → Editar cadastro." });
    }
    corpo += c.campo({ nome: "observacao", rotulo: "Observação", tipo: "textoLongo", opcional: true, linhas: 2, ajuda: "Vai no comentário do card e do cadastro." }) + "</div>";
    ui.abrirPainel({
      titulo: "Tirar da planilha", sub: esc(l.nome) + (l.vinculo ? " · " + esc(l.vinculo) : ""), corpo,
      rodape: '<button class="btn" data-acao="sal-tirar-confirmar" data-chave="' + esc(l.chave) + '">Tirar da planilha</button><button class="btn link" data-acao="fechar-painel">Cancelar</button>',
    });
  };
  ui.acoes["sal-tirar-confirmar"] = function (el) {
    if (!ehRH()) return;
    const st = E(), l = linhaDaPlanilha(el.dataset.chave);
    if (!l) { ui.erroNoPainel("Essa pessoa já não está na planilha."); return; }
    const d = ui.lerForm(document.getElementById("form-sal-tirar"));
    const plano = M.planoTirarDaLista(l, d, { etapas: ((st.mov && st.mov.dados) || {}).etapas, autor: autorDaTela(), hoje: st.ctx.hoje });
    if (plano.erros.length) { ui.erroNoPainel(plano.erros.join(" ")); return; }
    const avisos = [];
    ui.salvar(el, async () => {
      if (plano.negocio) {
        await st.repo.atualizarNegocio(plano.negocio.id, { campos: plano.negocio.campos, estagio: plano.negocio.estagio });
        const n = negocioLido(plano.negocio.id);
        if (n) Object.assign(n, plano.negocio.campos, { STAGE_ID: plano.negocio.estagio });
        try { await st.repo.comentarNegocio(plano.negocio.id, plano.negocio.comentario); } catch (e) { console.warn("Comentário no card do contrato:", e); }
      }
      if (plano.membro) {
        try {
          await ui.atualizar("membros", l.membroId, plano.membro);
          try { await st.repo.comentar("membros", l.membroId, plano.comentarioMembro); } catch (e) { /* o comentário não impede */ }
        } catch (e) {
          // sem card, o cadastro era a única mudança: o erro vai para o painel
          if (!plano.negocio) throw e;
          avisos.push("o cadastro no app não mudou (" + st.repo.mensagemErro(e) + "): ajuste em Minha equipe → Editar cadastro");
        }
      }
      if (st.salDigitado) delete st.salDigitado[l.chave];
    }, { rotuloOcupado: "Tirando...", mensagem: l.nome + " saiu da planilha." + (plano.negocio ? " O card foi para a coluna nova no HR | CONTRATOS." : "") })
      .then((ok) => { if (ok && avisos.length) setTimeout(() => ui.avisar("O card mudou, mas " + avisos.join("; ") + ".", "erro"), 60); });
  };

  /** #/salarios: a planilha do financeiro, só leitura, pelo servidor (o login do financeiro não lê o HR | CONTRATOS) */
  ui.rotas.salarios = function () {
    const st = E();
    if (!dom.papeis(st.ctx, st.eu.id).financeiro && !ehRH()) return '<div class="card">' + c.vazio("A planilha de salários é só do financeiro e do RH.") + "</div>";
    if (!st.salarios) {
      const p = st.salarios = { carregando: true, erro: "", linhas: [] };
      (st.repo.salariosAtuais ? st.repo.salariosAtuais() : Promise.reject(new Error("este ambiente não lê a planilha de salários")))
        .then((l) => { p.linhas = l || []; p.carregando = false; p.lidoEm = new Date(); if (st.salarios === p) ui.render(); },
          (e) => { p.carregando = false; p.erro = (st.repo.mensagemErro ? st.repo.mensagemErro(e) : "") || (e && e.message) || String(e); if (st.salarios === p) ui.render(); });
    }
    const s = st.salarios;
    const acoes = (!s.carregando && !s.erro && s.linhas.length ? '<button class="btn" data-acao="sal-exportar">' + icone("baixar", 15) + " Exportar para o Excel</button>" : "") +
      '<button class="btn link" data-acao="sal-recarregar">Ler de novo</button>';
    let h = c.cabecalho("movimentacoes", "Salários atuais", "<span>o salário de hoje de cada pessoa ativa, como o RH mantém no HR | CONTRATOS</span>", acoes);
    if (s.carregando) return h + '<div class="card">' + c.vazio("Lendo os salários…") + "</div>";
    if (s.erro) return h + '<div class="aviso-erro">Não deu para ler os salários: ' + esc(s.erro) + "</div>";
    return h + numerosSalarios(s.linhas) + '<div class="card" style="margin-top:16px"><h3>Salários atuais<span class="extra muted">lido às ' +
      esc(String(s.lidoEm ? s.lidoEm.toTimeString().slice(0, 5) : "")) + "</span></h3>" + (s.linhas.length ? tabelaSalarios(s.linhas, false) : c.vazio("Ninguém ativo.")) +
      '<p class="muted" style="font-size:12px;margin:12px 0 0">"Não informado": o RH ainda não preencheu o salário dessa pessoa. Quem tem dúvida sobre um valor fala com o RH.</p></div>';
  };
  ui.acoes["sal-recarregar"] = function () { E().salarios = null; ui.render(); };

  GP.telas = GP.telas || {};
  GP.telas.movimentacoes = { montado, textoDoEvento };
})(window);
