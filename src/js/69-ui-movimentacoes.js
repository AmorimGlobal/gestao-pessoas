/* =====================================================================================
   TELAS — Movimentações: a gestão unificada das pessoas, só do RH (pedido do usuário, 03/12/2026)
   -------------------------------------------------------------------------------------
   Regras e montagem: 59-movimentacoes.js. Rotas:
   - #/movimentacoes                  a lista de entradas, saídas, promoções e alterações, com os números do ano
   - #/movimentacoes/pessoas          todas as pessoas: situação, vínculo, tempo de casa e salário atual
   - #/movimentacoes/pessoa/<chave>   a linha do tempo de uma pessoa ("m<id do Membros>" ou "n<id do card>")
   Os cards do HR | CONTRATOS são lidos quando o RH abre a tela (repo.contratos), não na abertura do app.
   Registrar grava na tabela Movimentações, atualiza o card do contrato (salário, bolsa, vínculo) e o
   cadastro do membro (nível, senioridade, função, contrato, Carreira). O app não avisa ninguém.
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
  const temTabela = () => !(E().ctx.recursos && E().ctx.recursos.movimentacoes === false);
  const faltaCampoLigar = () => (((E().estrutura && E().estrutura.ausentes) || []).indexOf("membros.negocioContrato") >= 0);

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

  /** "de Analista I para Analista II · salário R$ 3.800,00 → R$ 4.200,00 (Reajuste anual)" */
  function textoDoEvento(e) {
    const partes = [];
    if (e.tipo === "Entrada") { if (e.para) partes.push("como " + e.para); }
    else if (e.tipo === "Saída") partes.push(e.detalhe || "sem tipo e motivo no card");
    else if (e.de || e.para) partes.push((e.de ? "de " + e.de + " " : "") + "para " + (e.para || "—") + (e.funcao ? " (" + e.funcao + ")" : ""));
    if (e.salarioPara) partes.push("salário " + (e.salarioDe ? e.salarioDe + " → " : "") + e.salarioPara + (e.motivo ? " (" + e.motivo + ")" : ""));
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

  /* ================================================================ a tela */
  ui.rotas.movimentacoes = function (partes) {
    if (!ehRH()) return '<div class="card">' + c.vazio("As movimentações ficam só com o RH, porque têm salário.") + "</div>";
    const st = carregar();
    const aba = partes[0] === "pessoas" || partes[0] === "pessoa" ? "pessoas" : "lista";
    const pronto = !st.carregando && !st.erro;
    const r = montado();
    const acoes = (temTabela() && pronto ? '<button class="btn" data-acao="mov-registrar"' + (partes[0] === "pessoa" && partes[1] ? ' data-pessoa="' + esc(partes[1]) + '"' : "") + ">" + icone("mais", 15) + " Registrar movimentação</button>" : "") +
      (pronto && aba === "lista" ? '<button class="btn sec" data-acao="mov-csv">' + icone("baixar", 14) + " Exportar CSV</button>" : "") +
      '<button class="btn link" data-acao="mov-recarregar">Ler de novo</button>';
    let h = c.cabecalho("movimentacoes", "Movimentações",
      pronto ? "<span><b>" + r.pessoas.filter((p) => p.situacao === "ativo" || p.situacao === "encerramento").length + "</b> pessoas ativas</span><span>entradas, saídas, promoções e salário num lugar só</span>" : "",
      acoes);
    h += avisos(st, r);
    if (st.carregando) return h + '<div class="card">' + c.vazio("Lendo o funil HR | CONTRATOS…") + "</div>";
    if (partes[0] === "pessoa") return h + telaPessoa(r, partes[1]);
    h += c.abas([{ chave: "lista", rotulo: "Movimentações", rota: "#/movimentacoes" }, { chave: "pessoas", rotulo: "Pessoas", rota: "#/movimentacoes/pessoas", qt: r.pessoas.length }], aba);
    return h + (aba === "pessoas" ? abaPessoas(r) : abaLista(r));
  };

  function avisos(st, r) {
    let h = "";
    if (st.erro) {
      h += '<div class="aviso-erro" style="margin-bottom:16px"><b>Não deu para ler o funil HR | CONTRATOS:</b> ' + esc(st.erro) +
        '. Sem ele, aparecem só o que o app registrou e as promoções. O seu usuário precisa de leitura e edição ("Todos") nesse funil no CRM.</div>';
    } else if (!st.cat) {
      h += '<div class="aviso-atencao" style="margin-bottom:16px">O funil de contratos não está configurado. Um administrador informa o número em Configuração → Cadastros → "Funil de contratos" (HR | CONTRATOS é o 7).</div>';
    }
    if (!temTabela()) {
      h += '<div class="aviso-atencao" style="margin-bottom:16px"><b>A tabela Movimentações ainda não existe no Bitrix.</b> Dá para consultar entradas, saídas e promoções, mas não registrar. ' +
        (E().eu.admin ? 'Abra <a href="#/config">Configuração</a> e clique em "Criar ou completar a estrutura". Depois, dê só ao RH o acesso a ela no CRM.' : "Um administrador cria em Configuração → \"Criar ou completar a estrutura\".") + "</div>";
    }
    return h;
  }

  /* ---------------- aba Movimentações ---------------- */
  function filtrosLista() {
    const f = E().filtros;
    return { ano: f.movAno === undefined ? E().ctx.hoje.slice(0, 4) : f.movAno, tipo: f.movTipo || "", busca: norm(f.movBusca) };
  }
  function eventosFiltrados(r) {
    const f = filtrosLista();
    return r.eventos.filter((e) => (!f.ano || (e.data && e.data.slice(0, 4) === f.ano)) && (!f.tipo || e.tipo === f.tipo) && (!f.busca || norm(e.nome).indexOf(f.busca) >= 0));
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
      '<select class="entrada" style="max-width:170px" data-mudar="mov-ano" aria-label="Ano"><option value="">Todos os anos</option>' + anos.map((a) => '<option value="' + a + '"' + (a === f.ano ? " selected" : "") + ">" + a + "</option>").join("") + "</select>" +
      '<select class="entrada" style="max-width:230px" data-mudar="mov-tipo" aria-label="Tipo"><option value="">Todos os tipos</option>' + ["Entrada", "Saída"].concat(M.TIPOS).map((t) => '<option value="' + esc(t) + '"' + (t === f.tipo ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>" +
      '<input class="entrada" style="max-width:260px" placeholder="Buscar pelo nome" data-filtro="movBusca" aria-label="Buscar pelo nome" value="' + esc(E().filtros.movBusca || "") + '"></div>';
    const lista = eventosFiltrados(r);
    h += '<div class="card"><h3>' + (f.ano ? "Movimentações de " + esc(f.ano) : "Todas as movimentações") + '<span class="extra muted">' + plural(lista.length, "movimentação", "movimentações") + "</span></h3>" +
      (lista.length ? '<div class="lista">' + lista.map((e) => '<div class="item clicavel" data-rota="#/movimentacoes/pessoa/' + esc(e.pessoaChave) + '">' +
        c.avatar({ nome: e.nome, foto: fotoDe(r.porChave[e.pessoaChave] || {}) }, 30) +
        '<div class="principal-item"><div class="t">' + esc(e.nome) + '</div><div class="d">' + esc([e.data ? fmt(e.data) : "sem data", textoDoEvento(e)].filter(Boolean).join(" · ")) + "</div></div>" +
        '<div class="lado">' + tagDoEvento(e) + '<span class="muted" style="font-size:12px">' + esc(ORIGEM[e.origem] || "") + "</span></div></div>").join("") + "</div>"
        : c.vazio("Nenhuma movimentação com esses filtros.")) +
      (f.ano && rs.saidasSemData ? '<p class="muted" style="font-size:12.5px;margin:12px 0 0">' + plural(rs.saidasSemData, "saída está", "saídas estão") + " sem data no HR | CONTRATOS e não entram na conta do ano. Elas aparecem em \"Todos os anos\".</p>" : "") +
      "</div>";
    if (rs.motivos.length) {
      h += '<div class="card"><h3>Saídas' + esc(doAno) + ' por motivo<span class="extra muted">pelo card no HR | CONTRATOS</span></h3><div class="lista">' +
        rs.motivos.map((x) => '<div class="item"><div class="principal-item"><div class="t">' + esc(x.motivo) + '</div></div><div class="lado"><b>' + x.n + "</b></div></div>").join("") + "</div></div>";
    }
    return h;
  }
  ui.acoes["mov-ano"] = function (el) { E().filtros.movAno = el.value; E().manterRolagem = true; ui.render(); };
  ui.acoes["mov-tipo"] = function (el) { E().filtros.movTipo = el.value; E().manterRolagem = true; ui.render(); };
  ui.acoes["mov-sit"] = function (el) { E().filtros.movSit = el.value; E().manterRolagem = true; ui.render(); };
  ui.acoes["mov-recarregar"] = function () { E().mov = null; ui.render(); };
  ui.acoes["mov-csv"] = function () {
    const linhas = M.linhasCsv(eventosFiltrados(montado()));
    if (!linhas.length) { ui.avisar("Nada para exportar com esses filtros."); return; }
    const f = filtrosLista();
    const arquivo = "gestao-pessoas_movimentacoes_" + (f.ano || "todos-os-anos") + ".csv";
    const X = GP.telas.exportar;
    if (X.baixar(arquivo, X.csv(linhas))) ui.avisar(plural(linhas.length, "linha exportada", "linhas exportadas") + ": " + arquivo + ". Tem salário: guarde com cuidado.");
    else ui.avisar("O navegador bloqueou o download. Tente pelo Bitrix no navegador do computador.", "erro");
  };

  /* ---------------- aba Pessoas ---------------- */
  function abaPessoas(r) {
    const f = E().filtros, sit = f.movSit || "ativos", busca = norm(f.movBuscaP);
    const lista = r.pessoas.filter((p) => (sit === "todos" || (sit === "ativos" ? p.situacao !== "saiu" : p.situacao === "saiu")) && (!busca || norm(p.nome).indexOf(busca) >= 0));
    let h = "";
    if (sit === "ativos" && (r.avisos.cardsSemPessoa.length || r.avisos.pessoasSemCard.length)) {
      h += '<div class="aviso-atencao" style="margin-bottom:14px"><b>Para conferir:</b><ul style="margin:6px 0 0">' +
        (r.avisos.cardsSemPessoa.length ? "<li>" + plural(r.avisos.cardsSemPessoa.length, "contrato em andamento", "contratos em andamento") + " no HR | CONTRATOS sem pessoa no app: " +
          r.avisos.cardsSemPessoa.map((p) => '<a href="#/movimentacoes/pessoa/' + esc(p.chave) + '">' + esc(p.nome) + "</a>").join(", ") + ". Em geral é o nome diferente no Bitrix: abra a pessoa do app e use \"Ligar card\".</li>" : "") +
        (r.avisos.pessoasSemCard.length ? "<li>" + plural(r.avisos.pessoasSemCard.length, "pessoa ativa", "pessoas ativas") + " no app sem card no HR | CONTRATOS: " +
          r.avisos.pessoasSemCard.map((p) => '<a href="#/movimentacoes/pessoa/' + esc(p.chave) + '">' + esc(p.nome) + "</a>").join(", ") + ".</li>" : "") + "</ul></div>";
    }
    h += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:4px 0 14px">' +
      '<select class="entrada" style="max-width:240px" data-mudar="mov-sit" aria-label="Situação">' + [["ativos", "Ativas e em contratação"], ["saiu", "Que saíram"], ["todos", "Todas"]].map((o) =>
        '<option value="' + o[0] + '"' + (o[0] === sit ? " selected" : "") + ">" + o[1] + "</option>").join("") + "</select>" +
      '<input class="entrada" style="max-width:260px" placeholder="Buscar pelo nome" data-filtro="movBuscaP" aria-label="Buscar pelo nome" value="' + esc(f.movBuscaP || "") + '"></div>';
    h += '<div class="card"><h3>Pessoas<span class="extra muted">' + plural(lista.length, "pessoa", "pessoas") + "</span></h3>" +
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
    const acoes = (p.membro && ativo && temTabela() ? '<button class="btn" data-acao="mov-registrar" data-pessoa="' + esc(p.chave) + '">' + icone("mais", 15) + " Registrar movimentação</button>" : "") +
      (p.membro ? '<a class="btn sec" href="#/membro/' + esc(p.membro.id) + '">Card do membro</a>' : "") +
      (p.membro && !faltaCampoLigar() ? '<button class="btn sec" data-acao="mov-ligar" data-chave="' + esc(p.chave) + '">Ligar card</button>' : "");
    const ate = p.situacao === "saiu" && p.saida ? p.saida : E().ctx.hoje;
    h += '<div class="card"><div class="ficha-topo">' + c.avatar({ nome: p.nome, foto: fotoDe(p) }, 64) + '<div class="info"><div class="nome-grande">' + esc(p.nome) + "</div>" +
      '<div class="muted">' + esc(p.funcao || "") + '</div><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' + c.tag(situacaoTexto(p), COR_SITUACAO[p.situacao]) +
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
          esc([textoDoEvento(e), ORIGEM[e.origem] + (quem ? " por " + quem : ""), e.origem === "app" && e.salarioPara && !e.cardAtualizado ? "o card do contrato não foi atualizado pelo app" : ""].filter(Boolean).join(" · ")) + "</div></div>" +
          '<div class="lado">' + tagDoEvento(e) +
          (e.negocioId && e.origem === "contratos" ? '<button class="btn link peq" data-acao="mov-abrir-card" data-id="' + esc(e.negocioId) + '">Abrir card</button>' : "") +
          (e.promocaoId ? '<button class="btn link peq" data-acao="mov-abrir-card" data-id="' + esc(e.promocaoId) + '">Abrir pedido</button>' : "") +
          (it ? c.botaoExcluir("movimentacoes", it, { descricao: "a movimentação \"" + e.tipo + "\" de " + (e.data ? fmt(e.data) : "sem data") }) : "") + "</div></div>";
      }).join("") + "</div>" : c.vazio("Nenhuma movimentação ainda.")) +
      '<p class="muted" style="font-size:12.5px;margin:12px 0 0">Excluir uma movimentação registrada no app não desfaz o que foi gravado no card do HR | CONTRATOS nem no cadastro do membro.</p></div>';
    if (p.negocios.length) {
      h += '<div class="card"><h3>Contratos no HR | CONTRATOS<span class="extra muted">' + plural(p.negocios.length, "card", "cards") + "</span></h3><div class=\"lista\">" +
        p.negocios.slice().reverse().map((x) => '<div class="item"><div class="principal-item"><div class="t">#' + esc(x.id) + " · " + esc(x.titulo) + '</div><div class="d">' +
          esc([x.etapa, x.vinculo, x.entrada ? "entrada " + fmt(x.entrada) : "sem data de entrada", x.saida ? "saída " + fmt(x.saida) : ""].filter(Boolean).join(" · ")) + "</div></div>" +
          '<div class="lado"><button class="btn link peq" data-acao="mov-abrir-card" data-id="' + esc(x.id) + '">Abrir card</button></div></div>').join("") + "</div></div>";
    }
    return h;
  }
  ui.acoes["mov-abrir-card"] = function (el) { if (E().repo.abrirNegocio) E().repo.abrirNegocio(el.dataset.id); };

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

  /* ---------------- registrar uma movimentação ---------------- */
  const linha = (a, b) => '<div class="linha-campos">' + a + b + "</div>";
  function formRegistroHtml(r, v) {
    const p = r.porChave[v.pessoa];
    const opcoes = r.pessoas.filter((x) => x.membro && x.situacao !== "saiu").map((x) => ({ valor: x.chave, rotulo: x.nome }));
    let h = c.campo({ nome: "pessoa", rotulo: "Pessoa", tipo: "lista", opcoes, valor: v.pessoa }) +
      linha(c.campo({ nome: "tipo", rotulo: "Tipo", tipo: "lista", opcoes: M.TIPOS, valor: v.tipo }), c.campo({ nome: "vigencia", rotulo: "Vale a partir de", tipo: "data", valor: v.vigencia }));
    const t = v.tipo;
    if (!t || !p) return h;
    if (t === "Promoção") {
      h += linha(c.campo({ nome: "de", rotulo: "Nível atual", tipo: "texto", valor: v.de, opcional: true }), c.campo({ nome: "para", rotulo: "Nível novo", tipo: "texto", valor: v.para }));
      h += linha(c.campo({ nome: "senioridade", rotulo: "Senioridade nova", tipo: "lista", opcoes: GP.schema.OPCOES.senioridade, valor: v.senioridade, opcional: true }),
        c.campo({ nome: "funcao", rotulo: "Função ou cargo novo", tipo: "texto", valor: v.funcao, opcional: true }));
    } else if (t === "Mudança de vínculo") {
      const vinc = ((E().mov && E().mov.dados && E().mov.dados.opcoesVinculo) || []).length ? E().mov.dados.opcoesVinculo : M.VINCULOS;
      h += linha(c.campo({ nome: "de", rotulo: "Vínculo atual", tipo: "texto", valor: v.de, opcional: true }), c.campo({ nome: "para", rotulo: "Vínculo novo", tipo: "lista", opcoes: vinc, valor: v.para }));
    } else if (t === "Mudança de função ou área") {
      h += linha(c.campo({ nome: "de", rotulo: "Função ou área atual", tipo: "texto", valor: v.de, opcional: true }), c.campo({ nome: "para", rotulo: "Função ou área nova", tipo: "texto", valor: v.para }));
    }
    if (t !== "Outra") {
      const bolsa = t === "Mudança de vínculo" && v.para ? M.ehEstagio(v.para) : p.salario && p.salario.campo === "bolsa";
      const obrig = t === "Alteração salarial";
      h += linha(c.campo({ nome: "salarioDe", rotulo: bolsa ? "Bolsa auxílio atual" : "Salário atual", tipo: "texto", valor: v.salarioDe, opcional: true, placeholder: "R$ 3.000,00" }),
        c.campo({ nome: "salarioPara", rotulo: bolsa ? "Bolsa auxílio nova" : "Salário novo", tipo: "texto", valor: v.salarioPara, opcional: !obrig, placeholder: "R$ 3.500,00",
          ajuda: obrig ? "" : "Só se vier com mudança de salário." }));
      h += c.campo({ nome: "motivoSalario", rotulo: "Motivo da alteração salarial", tipo: "lista", opcoes: GP.schema.OPCOES.motivoSalario, valor: v.motivoSalario || (t === "Promoção" ? "Promoção" : ""), opcional: true });
    }
    h += c.campo({ nome: "observacao", rotulo: t === "Outra" ? "O que mudou" : "Observações", tipo: "textoLongo", valor: v.observacao, opcional: t !== "Outra" });
    const card = p.atual && p.atual.situacao !== "saiu" ? p.atual : null;
    if (card) {
      h += c.campo({ nome: "atualizarCard", rotulo: "Card do contrato", tipo: "simNao", valor: v.atualizarCard !== false,
        textoCheck: "Gravar " + (t === "Mudança de vínculo" ? "o vínculo novo e o salário novo, se houver," : "o salário novo, se houver,") + " no card #" + card.id + " do HR | CONTRATOS (com o valor por extenso)" });
    } else {
      h += '<div class="aviso-atencao" style="margin-bottom:12px">' + esc(p.nome) + " não tem contrato em andamento ligado no HR | CONTRATOS: só a movimentação fica registrada. Para ligar, use \"Ligar card\" na página da pessoa.</div>";
    }
    if (["Promoção", "Mudança de função ou área", "Mudança de vínculo"].indexOf(t) >= 0) {
      h += c.campo({ nome: "atualizarMembro", rotulo: "Cadastro do membro", tipo: "simNao", valor: v.atualizarMembro !== false,
        textoCheck: t === "Promoção" ? "Atualizar o nível, a senioridade, a função e a aba Carreira no app (sem o salário)" : t === "Mudança de vínculo" ? "Atualizar o modelo de contrato no app" : "Atualizar a função e a aba Carreira no app" });
    }
    return h + '<p class="muted" style="font-size:12.5px;margin:4px 0 0">O app não avisa ninguém. A movimentação fica na tabela Movimentações, que só o RH lê.</p>';
  }
  ui.acoes["mov-registrar"] = function (el) {
    if (!ehRH() || !temTabela()) return;
    const r = montado();
    const v = { pessoa: el.dataset.pessoa && r.porChave[el.dataset.pessoa] ? el.dataset.pessoa : "", tipo: "", vigencia: E().ctx.hoje };
    ui.abrirPainel({
      titulo: "Registrar movimentação", sub: "Promoção, alteração salarial, mudança de vínculo ou de função. Entradas e saídas vêm do HR | CONTRATOS.", largo: true,
      corpo: '<div id="form-mov">' + formRegistroHtml(r, v) + "</div>",
      rodape: '<button class="btn" data-acao="mov-salvar">Registrar</button><button class="btn link" data-acao="fechar-painel">Cancelar</button>',
      aoAbrir: (painel) => {
        const f = painel.querySelector("#form-mov");
        f.addEventListener("change", (ev) => {
          const nome = ev.target && ev.target.name;
          if (["pessoa", "tipo", "para"].indexOf(nome) < 0) return;
          if (nome === "para" && ui.lerForm(f).tipo !== "Mudança de vínculo") return;
          const novo = ui.lerForm(f);
          // pessoa ou tipo novos: o "de" e o salário atual voltam ao que a pessoa tem hoje
          if (nome !== "para") Object.assign(novo, M.valoresAtuais(r.porChave[novo.pessoa], novo.tipo));
          f.innerHTML = formRegistroHtml(r, novo);
        });
      },
    });
  };
  ui.acoes["mov-salvar"] = function (el) {
    const st = E(), ctx = st.ctx;
    const f = document.getElementById("form-mov");
    const d = ui.lerForm(f);
    const r = montado();
    const p = r.porChave[d.pessoa];
    const erros = M.conferirRegistro(d, p);
    if (erros.length) { ui.erroNoPainel(erros.join(" ")); return; }
    const autor = { id: st.eu.id, nome: st.eu.nome + (st.verComo && st.euReal ? " (registrado por " + st.euReal.nome + ")" : "") };
    const plano = M.planoRegistro({ pessoa: p, dados: d, autor, hoje: ctx.hoje });
    const avisos = [];
    ui.salvar(el, async () => {
      const item = await ui.criar("movimentacoes", plano.item);
      if (plano.negocio) {
        try {
          await st.repo.atualizarNegocio(plano.negocio.id, { campos: plano.negocio.campos });
          // a tela mostra o valor novo sem ler o funil de novo
          const n = ((st.mov && st.mov.dados && st.mov.dados.negocios) || []).find((x) => String(x.ID) === String(plano.negocio.id));
          if (n) Object.assign(n, plano.negocio.campos);
          await ui.atualizar("movimentacoes", item.id, { cardAtualizado: true });
          try { await st.repo.comentarNegocio(plano.negocio.id, plano.negocio.comentario); } catch (e) { console.warn("Comentário no card do contrato:", e); }
        } catch (e) { avisos.push("o card #" + plano.negocio.id + " do HR | CONTRATOS não foi atualizado (" + st.repo.mensagemErro(e) + "): ajuste o valor no card"); }
      }
      if (plano.membro) {
        try { await ui.atualizar("membros", p.membro.id, plano.membro); } catch (e) { avisos.push("o cadastro do membro não foi atualizado (" + st.repo.mensagemErro(e) + "): ajuste em Editar cadastro"); }
      }
    }, { rotuloOcupado: "Registrando...", mensagem: "Movimentação registrada para " + p.nome + "." })
      .then((ok) => { if (ok && avisos.length) setTimeout(() => ui.avisar("A movimentação foi registrada, mas " + avisos.join("; ") + ".", "erro"), 60); });
  };

  GP.telas = GP.telas || {};
  GP.telas.movimentacoes = { montado, textoDoEvento };
})(window);
