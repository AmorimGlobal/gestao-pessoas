/* =====================================================================================
   POLÍTICAS INTERNAS — a base de conhecimento "Políticas Internas" do Bitrix dentro do app
   -------------------------------------------------------------------------------------
   Pedido de 27/11/2026: "adicionar aquele canal de políticas internas dentro desse app, como
   uma categoria, assim fica tudo em um lugar". A base (/knowledge/politicasinternas/ do portal)
   pede o login do Bitrix e não abre dentro de outro site (x-frame-options SAMEORIGIN). Então o
   app mostra a lista da base e abre cada documento aqui dentro, pela pré-visualização do Google
   Drive (os documentos da base são PDFs no Drive).
   A lista fica na configuração do app (gp_config, Configuração → Políticas internas), e não no
   código: o repositório é público, e um link do Drive abre para quem tiver o endereço.
   Formato, uma linha por item: "Categoria | Título | link". Uma linha "# Nome" abre um grupo.
   O link "#/politicas/app/ferias" abre a política de férias e ausências do próprio app.
   Funções puras (Node + navegador): test/politicas.test.js.
   ===================================================================================== */
(function (raiz, fabrica) {
  const m = fabrica();
  if (typeof module === "object" && module.exports) module.exports = m;
  else { raiz.GP = raiz.GP || {}; raiz.GP.politicas = m; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const GRUPO_PADRAO = "Documentos";
  /** A política de férias e ausências do app (o texto do RH que o app mostra em Férias e ausências) */
  const ROTA_FERIAS = "#/politicas/app/ferias";

  /** "Política de Inovação sem Fronteiras" -> "politica-de-inovacao-sem-fronteiras" */
  function slug(t) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";
  }
  const linkValido = (l) => /^https:\/\//i.test(l) || /^#\//.test(l);

  /** O texto da Configuração -> [{grupo, categoria, titulo, link, id}], na ordem do texto. Linha sem link válido fica de fora. */
  function lerLista(texto) {
    let grupo = GRUPO_PADRAO;
    const vistos = {};
    const lista = [];
    String(texto || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((l) => {
      if (l.charAt(0) === "#" && l.charAt(1) !== "/") { grupo = l.replace(/^#+/, "").trim() || GRUPO_PADRAO; return; }
      const p = l.split("|").map((x) => x.trim());
      const link = p[p.length - 1];
      if (p.length < 2 || !linkValido(link)) return;
      const titulo = p.length >= 3 ? p[1] : p[0];
      const categoria = p.length >= 3 ? p[0] : "";
      if (!titulo) return;
      let id = slug(titulo);
      if (vistos[id]) { let n = 2; while (vistos[id + "-" + n]) n++; id = id + "-" + n; }
      vistos[id] = true;
      lista.push({ grupo, categoria, titulo, link, id });
    });
    return lista;
  }
  /** A lista de volta ao texto da Configuração */
  function paraTexto(lista) {
    let grupo = null;
    const linhas = [];
    (lista || []).forEach((x) => {
      if (x.grupo !== grupo) { if (linhas.length) linhas.push(""); linhas.push("# " + x.grupo); grupo = x.grupo; }
      linhas.push((x.categoria ? x.categoria + " | " : "") + x.titulo + " | " + x.link);
    });
    return linhas.join("\n");
  }
  /** A lista guardada na configuração (o que não tem título e link válido fica de fora) */
  function daConfig(cfg) {
    const l = cfg && Array.isArray(cfg.politicas) ? cfg.politicas : [];
    return l.filter((x) => x && x.titulo && x.id && linkValido(String(x.link || "")));
  }
  /** Os grupos na ordem em que aparecem: [{grupo, itens}] */
  function grupos(lista) {
    const ordem = [];
    const por = {};
    (lista || []).forEach((x) => { if (!por[x.grupo]) { por[x.grupo] = []; ordem.push(x.grupo); } por[x.grupo].push(x); });
    return ordem.map((g) => ({ grupo: g, itens: por[g] }));
  }

  /** Como o item abre: "app" (uma tela do app), "embutido" (dentro do app, num quadro) ou "fora" (outra aba).
      O Google Drive e o Google Docs abrem pela pré-visualização; as páginas públicas do Bitrix24 (bitrix24.site),
      como o formulário de tickets, abrem como estão. O resto abre em outra aba (muitos sites não deixam embutir). */
  function comoAbre(link) {
    const l = String(link || "");
    if (/^#\//.test(l)) return { modo: "app", rota: l };
    let m = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/i.exec(l) || /^https:\/\/drive\.google\.com\/open\?(?:.*&)?id=([\w-]+)/i.exec(l);
    if (m) return { modo: "embutido", src: "https://drive.google.com/file/d/" + m[1] + "/preview", abrir: "https://drive.google.com/file/d/" + m[1] + "/view", onde: "no Google Drive" };
    m = /^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([\w-]+)/i.exec(l);
    if (m) return { modo: "embutido", src: "https://docs.google.com/" + m[1] + "/d/" + m[2] + "/preview", abrir: l, onde: "no Google" };
    if (/^https:\/\/[\w-]+\.bitrix24\.site\//i.test(l)) return { modo: "embutido", src: l, abrir: l, onde: "em outra aba" };
    return { modo: "fora", abrir: l, onde: "em outra aba" };
  }
  function porId(lista, id) { return (lista || []).find((x) => x.id === String(id)) || null; }

  return { GRUPO_PADRAO, ROTA_FERIAS, slug, lerLista, paraTexto, daConfig, grupos, comoAbre, porId };
});
