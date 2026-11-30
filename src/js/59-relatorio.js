/* =====================================================================================
   RELATÓRIO DO TRIMESTRE — só no 4º trimestre de 2026 (pedido de 30/11/2026)
   -------------------------------------------------------------------------------------
   O RH adiou a Revisão de Progresso pelo app: neste trimestre, cada membro preenche um
   documento do RH e anexa aqui, e o arquivo vai para o RH (a Luciele, GP_AVISAR_IDS) pelo
   próprio app. A liderança não recebe.
   - O envio passa pelo servidor (api/membro.js, o: "relatorio"; lib/relatorio-trimestre.js),
     que grava pelo webhook: o membro não precisa de permissão nova no CRM.
   - O arquivo fica na tabela "Revisão · Autoavaliações", filho do item do membro em Membros,
     com o ciclo "relatorio-2026-t4" (nunca é o ID de um ciclo da Revisão) e o RH como responsável.
   - Cada envio é um item: uma versão nova não apaga a anterior, e o RH recebe um aviso no Bitrix.
   - Fica no menu até 31/12/2026; o RH vê os recebidos até 31/01/2027.
   Funções puras (Node + navegador): test/relatorio.test.js.
   ===================================================================================== */
(function (raiz, fabrica) {
  const m = fabrica();
  if (typeof module === "object" && module.exports) module.exports = m;
  else { raiz.GP = raiz.GP || {}; raiz.GP.relatorio = m; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const RELATORIO = { id: "relatorio-2026-t4", rotulo: "4º trimestre de 2026", ate: "2026-12-31", rhAte: "2027-01-31" };

  /** O envio está aberto (hoje em AAAA-MM-DD) */
  const aberto = (hoje) => !!hoje && hoje <= RELATORIO.ate;
  /** A opção aparece no menu: para todos até o fim do envio; para o RH, um mês a mais, para conferir o que chegou */
  const visivel = (hoje, rh) => !!hoje && hoje <= (rh ? RELATORIO.rhAte : RELATORIO.ate);
  /** Item da tabela de autoavaliações que é um relatório do trimestre (e não foi descartado) */
  const ehRelatorio = (x) => !!x && String(x.cicloId || "") === RELATORIO.id && x.estagio !== "FAIL";
  /** Os relatórios de um membro (pelo item dele em Membros), do mais novo para o mais antigo */
  function enviosDe(itens, membroId) {
    return (itens || []).filter((x) => ehRelatorio(x) && String(x.membroId) === String(membroId))
      .sort((a, b) => (String(a.enviadaEm || a.criadoEm || "") < String(b.enviadaEm || b.criadoEm || "") ? 1 : -1));
  }
  const titulo = (nome) => "Relatório do trimestre · " + String(nome || "").trim() + " · " + RELATORIO.rotulo;
  /** O que o membro vê do envio: a data e quantos arquivos (nunca o endereço do arquivo, que leva o token do webhook) */
  const resumo = (x) => ({ id: String(x.id), enviadoEm: x.enviadaEm || x.criadoEm || "", arquivos: Array.isArray(x.anexos) ? x.anexos.length : 0 });

  /** A lista do RH separada como na Revisão de Progresso (pedido de 30/11/2026): as lideranças numa parte, e os liderados
      por equipe, cada equipe com a sua liderança direta. ehLider(m) e liderDe(m) vêm do domínio (dom.papeis e
      dom.liderancaEfetiva), e nome(uid) dá a ordem. -> {lideres: [m], equipes: [{lider (uid ou ""), membros: [m]}]} */
  function porEquipe(membros, ehLider, liderDe, nome) {
    const n = (uid) => String((uid && nome(uid)) || "");
    const ordem = (a, b) => n(a.responsavel).localeCompare(n(b.responsavel), "pt-BR");
    const lideres = [], grupos = {};
    (membros || []).forEach((m) => {
      if (ehLider(m)) lideres.push(m);
      else { const l = String(liderDe(m) || ""); (grupos[l] = grupos[l] || []).push(m); }
    });
    // as equipes pelo nome da liderança; quem não tem liderança direta fica por último
    const equipes = Object.keys(grupos).sort((a, b) => (!a ? 1 : !b ? -1 : n(a).localeCompare(n(b), "pt-BR")))
      .map((l) => ({ lider: l, membros: grupos[l].sort(ordem) }));
    return { lideres: lideres.sort(ordem), equipes };
  }

  return { RELATORIO, aberto, visivel, ehRelatorio, enviosDe, titulo, resumo, porEquipe };
});
