// Políticas internas (27/11/2026): a lista da Configuração e como cada link abre no app
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../src/js/59-politicas.js");

// links de exemplo (não são os da base: o repositório é público)
const TEXTO = [
  "# Documentos disponíveis",
  "Gestão de Pessoas | Manual do Membro | https://drive.google.com/file/d/AAA111/view?usp=sharing",
  "Gestão de Pessoas | Políticas de Férias e Ausências Programadas | #/politicas/app/ferias",
  "Gestão de Pessoas | Manual do Membro | https://drive.google.com/file/d/BBB222/view",
  "linha sem link | qualquer coisa",
  "",
  "# Tickets e Solicitações",
  "Atendimento Interno | Soluções, Operações e Pós-venda | https://exemplo.bitrix24.site/ticket/",
  "Comunicação e Marketing | http://inseguro.com/form",
  "Site da empresa | https://exemplo.com/pagina",
].join("\n");

test("a lista da Configuração: grupos, categorias, linhas sem link válido de fora e ids únicos", () => {
  const l = P.lerLista(TEXTO);
  assert.deepEqual(l.map((x) => [x.grupo, x.categoria, x.titulo, x.id]), [
    ["Documentos disponíveis", "Gestão de Pessoas", "Manual do Membro", "manual-do-membro"],
    ["Documentos disponíveis", "Gestão de Pessoas", "Políticas de Férias e Ausências Programadas", "politicas-de-ferias-e-ausencias-programadas"],
    ["Documentos disponíveis", "Gestão de Pessoas", "Manual do Membro", "manual-do-membro-2"],
    ["Tickets e Solicitações", "Atendimento Interno", "Soluções, Operações e Pós-venda", "solucoes-operacoes-e-pos-venda"],
    ["Tickets e Solicitações", "", "Site da empresa", "site-da-empresa"],
  ]);
  // sem "# grupo" antes, vale o grupo padrão
  assert.equal(P.lerLista("Manual | https://drive.google.com/file/d/X/view")[0].grupo, P.GRUPO_PADRAO);
});

test("a lista volta ao texto e é lida igual (o que a Configuração mostra para editar)", () => {
  const l = P.lerLista(TEXTO);
  assert.deepEqual(P.lerLista(P.paraTexto(l)), l);
  assert.deepEqual(P.grupos(l).map((g) => [g.grupo, g.itens.length]), [["Documentos disponíveis", 3], ["Tickets e Solicitações", 2]]);
});

test("como cada link abre: Drive e Docs pela pré-visualização, bitrix24.site embutido, o resto em outra aba", () => {
  assert.deepEqual(P.comoAbre("https://drive.google.com/file/d/AAA111/view?usp=sharing"),
    { modo: "embutido", src: "https://drive.google.com/file/d/AAA111/preview", abrir: "https://drive.google.com/file/d/AAA111/view", onde: "no Google Drive" });
  assert.equal(P.comoAbre("https://drive.google.com/open?id=CCC333").src, "https://drive.google.com/file/d/CCC333/preview");
  assert.equal(P.comoAbre("https://docs.google.com/document/d/DDD444/edit").src, "https://docs.google.com/document/d/DDD444/preview");
  assert.equal(P.comoAbre("https://exemplo.bitrix24.site/ticket/").modo, "embutido");
  assert.deepEqual(P.comoAbre("https://exemplo.com/pagina"), { modo: "fora", abrir: "https://exemplo.com/pagina", onde: "em outra aba" });
  assert.deepEqual(P.comoAbre(P.ROTA_FERIAS), { modo: "app", rota: "#/politicas/app/ferias" });
});

test("a lista guardada na configuração: sem nada, vazia; item sem título ou com link inválido fica de fora", () => {
  assert.deepEqual(P.daConfig({}), []);
  assert.deepEqual(P.daConfig(null), []);
  const ok = { grupo: "Documentos", categoria: "", titulo: "Manual", link: "https://drive.google.com/file/d/X/view", id: "manual" };
  assert.deepEqual(P.daConfig({ politicas: [ok, { titulo: "", link: "https://x.com", id: "a" }, { titulo: "B", link: "javascript:alert(1)", id: "b" }] }), [ok]);
  assert.equal(P.porId([ok], "manual"), ok);
  assert.equal(P.porId([ok], "outro"), null);
});
