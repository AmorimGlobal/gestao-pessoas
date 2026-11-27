/* =====================================================================================
   TELA — Políticas internas (#/politicas), pedido de 27/11/2026
   -------------------------------------------------------------------------------------
   A base de conhecimento "Políticas Internas" do Bitrix como uma categoria do app, para
   todo mundo (membro, liderança, coordenação, RH e a CEO): a lista da base, por grupo, e
   cada documento aberto aqui dentro (59-politicas.js diz como cada link abre). A lista é
   cadastrada pelo administrador em Configuração → Políticas internas.
   ===================================================================================== */
(function (raiz) {
  "use strict";
  const GP = raiz.GP;
  const { esc, icone } = GP.util;
  const ui = GP.ui, c = GP.ui.c;
  const P = GP.politicas;
  const E = () => ui.estado;
  const lista = () => P.daConfig(E().config);

  function itemHtml(x) {
    const a = P.comoAbre(x.link);
    const corpo = '<div class="principal-item"><div class="t">' + esc(x.titulo) + "</div>" + (x.categoria ? '<div class="d">' + esc(x.categoria) + "</div>" : "") + "</div>";
    if (a.modo === "fora") return '<a class="item clicavel" href="' + esc(a.abrir) + '" target="_blank" rel="noopener">' + corpo + '<div class="lado muted">' + icone("externo", 15) + "</div></a>";
    return '<div class="item clicavel" data-rota="' + esc(a.modo === "app" ? a.rota : "#/politicas/" + encodeURIComponent(x.id)) + '">' + corpo + '<div class="lado muted">' + icone("seta", 16) + "</div></div>";
  }
  function duvidasHtml() {
    return '<div class="card"><h3>Dúvidas?</h3><p class="muted" style="margin:0">Entre em contato com a Gestão de Pessoas: <b>' + esc(GP.ferias.EMAIL_RH) + "</b>.</p></div>";
  }

  ui.rotas.politicas = function (partes) {
    if (partes[0] === "app" && partes[1] === "ferias") return telaFerias();
    if (partes[0]) return telaItem(partes[0]);
    const l = lista();
    let h = c.cabecalho("politicas", "Políticas internas", "<span>Central de normas e diretrizes</span>");
    if (!l.length) {
      h += '<div class="card">' + c.vazio(E().eu.admin
        ? 'A lista ainda não foi cadastrada no app. Cole a lista da base de conhecimento em <a href="#/config">Configuração</a> → Cadastros → Políticas internas.'
        : "A lista ainda não foi cadastrada no app. Enquanto isso, as políticas estão no Bitrix, em Base de conhecimento → Políticas Internas.") + "</div>";
      return h + duvidasHtml();
    }
    h += '<p class="muted" style="margin:0 0 16px">As normas e diretrizes da Amorim Global, as mesmas da base de conhecimento do Bitrix. Os documentos abrem aqui mesmo.</p>';
    P.grupos(l).forEach((g) => { h += '<div class="card"><h3>' + esc(g.grupo) + '</h3><div class="lista">' + g.itens.map(itemHtml).join("") + "</div></div>"; });
    return h + duvidasHtml();
  };

  /** Um documento aberto dentro do app, com o atalho para abrir no lugar de origem */
  function telaItem(id) {
    const x = P.porId(lista(), id);
    let h = c.voltar("#/politicas", "Políticas internas");
    if (!x) return h + '<div class="card">' + c.vazio("Documento não encontrado: a lista pode ter mudado na Configuração.") + "</div>";
    const a = P.comoAbre(x.link);
    if (a.modo === "app") return a.rota === P.ROTA_FERIAS ? telaFerias() : h + '<div class="card"><a href="' + esc(a.rota) + '">Abrir ' + esc(x.titulo) + "</a></div>";
    const abrir = '<a class="btn sec" href="' + esc(a.abrir) + '" target="_blank" rel="noopener">' + icone("externo", 14) + " Abrir " + esc(a.onde) + "</a>";
    h += c.cabecalho("politicas", x.titulo, x.categoria ? "<span>" + esc(x.categoria) + "</span>" : "", abrir);
    if (a.modo === "fora") return h + '<div class="card"><p style="margin:0">Este endereço abre fora do app: use "Abrir ' + esc(a.onde) + '".</p></div>';
    h += '<div class="card pol-visor"><iframe class="pol-doc" src="' + esc(a.src) + '" title="' + esc(x.titulo) + '" referrerpolicy="no-referrer"></iframe></div>';
    return h + '<p class="muted" style="font-size:12px">Se o documento não aparecer ou pedir acesso, use "Abrir ' + esc(a.onde) + '": quem compartilhou o arquivo decide quem pode ver.</p>';
  }

  /** A política de férias e ausências do app (o mesmo texto de Férias e ausências) */
  function telaFerias() {
    return c.voltar("#/politicas", "Políticas internas") + c.cabecalho("politicas", "Políticas de Férias e Ausências", "<span>Gestão de Pessoas</span>",
      E().visao === "ceo" ? "" : '<a class="btn sec" href="#/ferias">' + icone("ferias", 14) + " Pedir férias ou ausência</a>") +
      '<p class="muted" style="margin:0 0 16px">O texto da política como está no app, com o texto do RH de 25/11/2026 para as férias.</p>' + GP.telas.ferias.politicaHtml(true);
  }

  GP.telas = GP.telas || {};
  GP.telas.politicas = { itemHtml };
})(window);
