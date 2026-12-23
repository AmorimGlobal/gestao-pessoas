// Regras de negócio com os dados de demonstração (os 6 casos do protótipo, hoje = 08/10/2026).
// Os números esperados vêm da coluna "Exemplo" da 4.5 sempre que a especificação dá um.
const test = require("node:test");
const assert = require("node:assert/strict");
const calc = require("../src/js/10-calc.js");
const dom = require("../src/js/50-dominio.js");
const { dadosDemo } = require("../src/js/45-demo.js");

function contexto(euId, hoje) {
  const d = dadosDemo();
  const h = hoje || "2026-10-08";
  return dom.indexar({
    hoje: h, eu: { id: euId || "3", admin: false }, config: d.config, usuarios: d.usuarios, departamentos: d.departamentos,
    registros: d.registros, vagas: d.vagas,
    feriados: { nacionais: calc.feriadosNacionais(2026).concat(calc.feriadosNacionais(2027)) },
  });
}
const nomes = (ctx, membros) => membros.map((m) => dom.infoMembro(ctx, m).nome.split(" ")[0]).sort();

test("papéis e equipe pela estrutura da empresa", () => {
  const ctx = contexto("3");
  assert.deepEqual(nomes(ctx, dom.equipeDe(ctx, "3")), ["Ana", "Bruno", "Daniela", "Eduardo", "Fernanda", "Gustavo"]);
  const carla = dom.papeis(ctx, "3");
  assert.ok(carla.lideranca && !carla.coordenacao && !carla.rh && !carla.enviaFormal);
  const livia = dom.papeis(ctx, "2");
  assert.ok(livia.coordenacao && livia.enviaFormal);
  assert.deepEqual(dom.liderancasDoSetor(ctx, "2").map((l) => l.lideranca.nome), ["Carla Mendes", "Marcos Lima", "Rafael Souza"]);
  assert.equal(dom.membrosVisiveis(ctx, "2").length, 13);
  assert.ok(dom.papeis(ctx, "1").ceo && !dom.papeis(ctx, "1").lideranca);
  assert.equal(dom.membrosVisiveis(ctx, "6").length, 13); // RH vê todas as equipes
});

test("1:1 do trimestre em dia: 2 de 3 (Ana e Eduardo agendados, Bruno sem data)", () => {
  const ctx = contexto("3");
  const ind = dom.indicadoresEquipe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" });
  assert.equal(ind.um1a1.texto, "67% · 2 de 3");
  assert.deepEqual(nomes(ctx, ind.um1a1.faltam), ["Bruno"]);
});

test("Evidências registradas: 3 de 4 no 3º trimestre, falta Ana", () => {
  const ctx = contexto("3");
  const ind = dom.indicadoresEquipe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" });
  assert.equal(ind.evidencias.texto, "75% · 3 de 4");
  assert.deepEqual(nomes(ctx, ind.evidencias.faltam), ["Ana"]);
});

test("Feedbacks SCI no trimestre: 2 (Ana em 02/10 e Fernanda em 07/10)", () => {
  const ctx = contexto("3");
  assert.equal(dom.indicadoresEquipe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" }).feedbacksTrimestre, 2);
});

test("Pendências atrasadas: 2 (1:1 de Bruno e Ficha de Gustavo)", () => {
  const ctx = contexto("3");
  const ind = dom.indicadoresEquipe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" });
  assert.equal(ind.atrasadas, 2);
  const atrasadas = ind.pendencias.filter((p) => p.atrasado).map((p) => p.titulo);
  assert.deepEqual(atrasadas.sort(), ["Agendar o O2O de Bruno", "Completar a Ficha de Gustavo"]);
  // atrasadas vêm primeiro na lista
  assert.ok(ind.pendencias[0].atrasado && ind.pendencias[1].atrasado && !ind.pendencias[2].atrasado);
  assert.equal(ind.situacao.rotulo, "Atenção"); // 2 atrasadas
});

test("Membros com feedback nos últimos 90 dias: o mais antigo é Eduardo, 31/08", () => {
  const ctx = contexto("3");
  const fb = dom.indicadoresEquipe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" }).feedback90;
  assert.equal(fb.texto, "100% · 3 de 3");
  assert.equal(dom.infoMembro(ctx, fb.maisAntigo.membro).nome, "Eduardo Martins");
  assert.equal(fb.maisAntigo.data, "2026-08-31");
});

test("Conquistas recentes: 5 entre 08/09 e 08/10", () => {
  const ctx = contexto("3");
  const c = dom.indicadoresEquipe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" }).conquistas;
  assert.equal(c.length, 5);
});

test("onboarding acompanhado por liderança de outra área (config.onboardingAcompanham, 17/12/2026)", () => {
  const ctx = contexto("3");
  const ob = dom.onboardingDo(ctx, "3");
  assert.deepEqual(dom.acompanhantesDo(ctx, ob), []);
  assert.deepEqual(dom.onboardingsAcompanhados(ctx, "99"), []);
  // a lista aceita {id, nome} e o ID solto
  ctx.config = Object.assign({}, ctx.config, { onboardingAcompanham: { [ob.id]: [{ id: "99", nome: "Outra Área" }, "98"] } });
  assert.deepEqual(dom.acompanhantesDo(ctx, ob), ["99", "98"]);
  assert.deepEqual(dom.onboardingsAcompanhados(ctx, "99").map((o) => o.id), [ob.id]);
  assert.deepEqual(dom.onboardingsAcompanhados(ctx, "98").map((o) => o.id), [ob.id]);
  assert.deepEqual(dom.onboardingsAcompanhados(ctx, "3"), []);
  // acompanhar não põe ninguém na equipe nem muda quem vê o membro
  assert.equal(dom.equipeDe(ctx, "99").length, 0);
  assert.ok(!dom.papeis(ctx, "99").lideranca);
  assert.deepEqual(nomes(ctx, dom.equipeDe(ctx, "3")), ["Ana", "Bruno", "Daniela", "Eduardo", "Fernanda", "Gustavo"]);
});

test("Onboarding da Daniela: dia 43, Ancoragem 85 contra patamar 60, Alinhamento 2 em 26/10", () => {
  const ctx = contexto("3");
  const s = dom.statusOnboarding(ctx, dom.onboardingDo(ctx, "3"));
  assert.equal(s.dia, 43);
  assert.equal(s.alinhamentos[0].nota, 85);
  assert.equal(s.alinhamentos[0].patamar, 60);
  assert.equal(s.alinhamentos[0].resultado, "Dentro do esperado");
  assert.equal(s.alinhamentos[1].data, "2026-10-26"); // Dia 60 cai num domingo
  assert.equal(s.alinhamentos[1].pendentesLeitura, 1);
  const g = dom.statusOnboarding(ctx, dom.onboardingDo(ctx, "6"));
  assert.ok(g.fichaAtrasada);
  assert.equal(g.prazoFicha, "2026-10-05");
});

test("Onboarding: avaliação salva sem senioridade ganha o resultado quando a senioridade chega (22/12/2026)", () => {
  const ctx = contexto("3");
  const ob = dom.onboardingDo(ctx, "3");
  const m = ctx.idx.membro[ob.membroId];
  // salva sem resultado (o membro estava sem senioridade), como as de Pietra, Raquel e Stephanie no portal
  ob.al1Resultado = "";
  const sen = { ob: ob.senioridade, m: m.senioridade };
  ob.senioridade = ""; m.senioridade = "";
  let a = dom.statusOnboarding(ctx, ob).alinhamentos[0];
  assert.deepEqual([a.registrado, a.nota, a.patamar, a.resultado], [true, 85, undefined, null]);
  // a senioridade entra depois, só no cadastro do membro: o resultado aparece pela mesma regra
  m.senioridade = "Júnior";
  a = dom.statusOnboarding(ctx, ob).alinhamentos[0];
  assert.deepEqual([a.patamar, a.resultado, a.resultadoCalculado], [60, "Dentro do esperado", true]);
  // o que foi gravado vale
  ob.al1Resultado = "Atenção";
  a = dom.statusOnboarding(ctx, ob).alinhamentos[0];
  assert.deepEqual([a.resultado, a.resultadoCalculado], ["Atenção", false]);
  ob.senioridade = sen.ob; m.senioridade = sen.m;
});

test("Plano do Eduardo: dia 39 de 60, término 29/10", () => {
  const ctx = contexto("3");
  const s = dom.statusPlano(ctx, dom.planoAtivoDo(ctx, "4"));
  assert.equal(s.dia, 39);
  assert.equal(s.termino, "2026-10-29");
  assert.match(s.texto, /Dia 39 de 60/);
});

test("Verificação de registros do encerramento (bloqueios da 3.5.3)", () => {
  const ctx = contexto("3");
  const r1 = dom.verificarRegistros(ctx, "4", "Resultados abaixo do acordado", "");
  assert.equal(r1.ok, false);
  assert.deepEqual(r1.bloqueios, [dom.MSG_TRAVA]); // plano ainda em andamento
  const r2 = dom.verificarRegistros(ctx, "5", "Fim do prazo previsto no contrato", "  ");
  assert.deepEqual(r2.bloqueios, [dom.MSG_JUSTIFICATIVA]);
  assert.ok(dom.verificarRegistros(ctx, "5", "Fim do prazo previsto no contrato", "Contrato de estágio termina").ok);
  assert.ok(dom.verificarRegistros(ctx, "2", "Situação grave ou urgente", "").ok);

  // plano encerrado sem os resultados, com os 2 feedbacks: libera
  const plano = ctx.registros.planos.find((p) => p.membroId === "4");
  plano.estagio = "FAIL";
  ctx.registros.feedbacks.push({ id: "71", membroId: "4", data: "2026-10-29", tipo: "Encerramento de plano", estagio: "SUCCESS", retroativo: false, evidencia: [] });
  plano.feedbackEncerramentoId = "71";
  dom.indexar(ctx);
  const r3 = dom.verificarRegistros(ctx, "4", "Desalinhamento de perfil", "");
  assert.ok(r3.ok);
  assert.deepEqual(r3.feedbacks, ["70", "71"]);

  // retroativo sem anexo não conta (5.1)
  ctx.registros.feedbacks.find((f) => f.id === "71").retroativo = true;
  dom.indexar(ctx);
  assert.equal(dom.verificarRegistros(ctx, "4", "Resultados abaixo do acordado", "").ok, false);
});

test("Destino da solicitação: ninguém aprova o próprio pedido", () => {
  assert.equal(dom.destinoEncerramento({ bloqueado: true, motivo: "Resultados abaixo do acordado" }), "BLOQUEADA");
  assert.equal(dom.destinoEncerramento({ motivo: "Situação grave ou urgente", origem: "Plano encerrado sem os resultados" }), "ENVIADA_RH");
  assert.equal(dom.destinoEncerramento({ motivo: "Reestruturação da área", origem: "Formulário da coordenação" }), "ENVIADA_RH");
  assert.equal(dom.destinoEncerramento({ motivo: "Resultados abaixo do acordado", origem: "Plano encerrado sem os resultados" }), "AG_COORD");
  const ctx = contexto("3");
  assert.deepEqual(dom.aprovadorDe(ctx, { membroId: "4", coordenacao: "2", solicitante: "3" }), { rh: false, id: "2" });
  // coordenadora que é a liderança direta do membro: aprovação vai para o RH
  assert.deepEqual(dom.aprovadorDe(ctx, { membroId: "4", coordenacao: "2", solicitante: "2" }), { rh: true, id: "" });
});

test("Status do ciclo: Bruno sem agendamento desde 08/10 (Dia 7 = 07/10)", () => {
  const ctx = contexto("3");
  const s = dom.statusCiclo(ctx, dom.cicloDo(ctx, "2", "2026-T4"));
  assert.equal(s.chave, "sem-agenda");
  assert.equal(s.prazo, "2026-10-07");
  const ctx2 = contexto("3", "2026-10-07");
  assert.equal(dom.statusCiclo(ctx2, dom.cicloDo(ctx2, "2", "2026-T4")).chave, "agendar");
  // Ana: Q3 com o O2O realizado. As evidências do trimestre saíram com a avaliação de desempenho (29/10/2026)
  const ana = dom.statusCiclo(ctx, dom.cicloDo(ctx, "1", "2026-T3"));
  assert.equal(ana.chave, "realizado");
  assert.equal(ana.cor, "verde");
});

test("Agenda: Bruno volta em 19/10; 3 de 7 fora entre 26/12 e 02/01, com a liderança", () => {
  const ctx = contexto("3");
  const pessoas = dom.equipeDe(ctx, "3").map((m) => dom.infoMembro(ctx, m));
  pessoas.push(Object.assign({ userId: "3", cidadeSigla: "SP" }, dom.pessoa(ctx, "3")));
  const ag = dom.agendaEquipe(ctx, pessoas, { liderancaId: "3" });
  const bruno = ag.linhas.find((l) => l.pessoa.nome === "Bruno Teixeira");
  assert.equal(bruno.ausencias[0].volta, "2026-10-19");
  assert.equal(ag.pico.pessoas.length, 3);
  assert.equal(ag.aviso.pct.texto, "43% · 3 de 7");
  assert.ok(ag.aviso.comLideranca && ag.aviso.avisar);
  assert.equal(ag.proximos14.fora.length, 1);
  assert.equal(ag.aniversarios[0].pessoa.nome, "Daniela Rocha"); // 19/10
});

test("Coordenação: mapa das lideranças do setor, em ordem alfabética", () => {
  const ctx = contexto("2");
  const mapa = dom.mapaCoordenacao(ctx, "2");
  assert.deepEqual(mapa.map((l) => l.lideranca.nome), ["Carla Mendes", "Marcos Lima", "Rafael Souza"]);
  const marcos = mapa[1];
  assert.equal(marcos.ind.um1a1.texto, "33% · 1 de 3");
  assert.equal(marcos.ind.situacao.rotulo, "Precisa de apoio");
  assert.equal(marcos.ind.equilibrio.cor, "vermelho");
  const rafael = mapa[2];
  assert.equal(rafael.ind.situacao.rotulo, "Em dia");
});

test("Recrutamento: etapa, dias em aberto e tempo para fechar (28 dias)", () => {
  const ctx = contexto("3");
  const v = dom.vagasDe(ctx, "3");
  assert.deepEqual(v.map((x) => x.id).sort(), ["9001", "9002"]); // só as pedidas pela Carla
  const aberta = v.find((x) => x.id === "9001");
  assert.equal(aberta.posicao, 4);
  assert.equal(aberta.totalEtapas, 5);
  assert.equal(aberta.diasEmAberto, 24); // aprovada em 14/09
  assert.equal(v.find((x) => x.id === "9002").tempoParaFechar, 28);
  assert.equal(dom.vagasDe(ctx, "2").length, 3); // coordenação vê o setor
});

test("Dicas-modelo: reconhecer o progresso do Eduardo, Ficha do Gustavo e substituto (a ordem das leituras saiu com o desempenho)", () => {
  const ctx = contexto("3");
  const ids = dom.dicas(ctx, dom.equipeDe(ctx, "3"), { uid: "3" }).map((d) => d.id);
  assert.ok(ids.indexOf("rec-plano-80") >= 0);
  assert.ok(ids.indexOf("ficha-61") >= 0);
  assert.ok(ids.indexOf("ordem-leituras") < 0, "a ordem das leituras era do desempenho, que saiu do app");
  assert.ok(ids.some((i) => i.indexOf("substituto-") === 0));
});

test("Bloqueio de edição em 48 horas", () => {
  assert.ok(dom.editavel("2026-10-07T18:10:00-03:00", "2026-10-08T10:00:00-03:00"));
  assert.ok(!dom.editavel("2026-10-02T17:30:00-03:00", "2026-10-08T10:00:00-03:00"));
});

test("Desempenho anual: 4 trimestres e nota das leituras do 1º trimestre = 94", () => {
  const ctx = contexto("3");
  const a = dom.anoDoMembro(ctx, "1", 2026);
  assert.equal(a.ciclos.length, 4);
  assert.equal(a.ciclos[0].notaLeituras, 94);
  assert.equal(a.classificados, 2);
});

test("checagem antes de ligar o app (5.3)", () => {
  const { dadosDemo } = require("../src/js/45-demo.js");
  const montar = (mexer) => {
    const d = dadosDemo();
    if (mexer) mexer(d);
    const ctx = dom.indexar({ hoje: "2026-10-08", eu: { id: "6" }, config: d.config, usuarios: d.usuarios, departamentos: d.departamentos, registros: d.registros, feriados: { nacionais: calc.feriadosNacionais(2026) } });
    const r = {};
    dom.checagemImplantacao(ctx).forEach((x) => { r[x.chave] = x; });
    return r;
  };
  const r = montar();
  // as lideranças ainda não têm item (a sincronização cria); a CEO fica de fora
  assert.equal(r.membros.problemas.length, 5);
  assert.ok(!r.membros.problemas.some((p) => /Beatriz/.test(p)));
  assert.equal(r.estrutura.ok, true);
  assert.equal(r.email.ok, true);
  const r2 = montar((d) => {
    d.usuarios.find((u) => u.id === "100").email = "ana.pessoal@gmail.com";
    d.registros.membros.find((m) => m.responsavel === "101").lideranca = "4"; // Bruno está na Imigração, da Carla
    d.registros.membros.find((m) => m.responsavel === "102").cidade = "";
  });
  assert.deepEqual(r2.email.problemas, ["Ana Ribeiro: e-mail pessoal no cadastro"]);
  assert.match(r2.estrutura.problemas[0], /Bruno Teixeira: a liderança direta no Membros é Marcos Lima, e pela estrutura é Carla Mendes/);
  assert.ok(r2.feriados.problemas.some((p) => /sem cidade de referência/.test(p)));
});

/* ---------------- reunião de 29/10/2026 ---------------- */
function comFunil(ctx) {
  ctx.offboarding = dadosDemo().offboarding;
  return ctx;
}

test("1:1 mensal: quem falta no mês, prazo no último dia útil e pendência de cada membro ativo", () => {
  const ctx = contexto("3");
  const s = dom.situacaoMensal(ctx, dom.equipeDe(ctx, "3"), ctx.hoje);
  assert.equal(s.mes.chave, "2026-10");
  assert.equal(s.prazo, "2026-10-30"); // 31/10/2026 é sábado
  assert.deepEqual(nomes(ctx, s.faltam), ["Bruno", "Eduardo"]); // Ana já teve em 06/10; Fernanda está em encerramento
  const pend = dom.pendenciasDe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" }).filter((p) => p.tipo === "1:1").map((p) => p.titulo).sort();
  assert.deepEqual(pend, ["Registrar o 1:1 de outubro de Bruno", "Registrar o 1:1 de outubro de Eduardo"]);
  // sem o processo no portal, ninguém é cobrado
  ctx.recursos = { mensal: false };
  assert.equal(dom.pendenciasDe(ctx, dom.equipeDe(ctx, "3"), { uid: "3" }).filter((p) => p.tipo === "1:1").length, 0);
});

test("1:1 mensal nas rotinas: conta o mês que fechou, não o mês corrente", () => {
  const ctx = contexto("5");
  const ind = dom.indicadoresEquipe(ctx, dom.equipeDe(ctx, "5"), { uid: "5" });
  assert.equal(ind.mensalAnterior.texto, "100% · 4 de 4"); // setembro
  assert.equal(ind.mensal.texto, "50% · 2 de 4");          // outubro, ainda em andamento
  assert.equal(ind.situacao.rotulo, "Em dia");
});

test("excluir: RH sempre; quem registrou só nas 48 horas; o Membros nunca", () => {
  const ctx = contexto("3");
  const novo = ctx.registros.feedbacks.find((f) => f.estagio === "NEW"); // registrado em 07/10 às 18h10
  assert.ok(dom.podeExcluir(ctx, "feedbacks", novo, "3", "2026-10-08T10:00:00-03:00"));
  assert.ok(!dom.podeExcluir(ctx, "feedbacks", novo, "3", "2026-10-10T10:00:00-03:00"), "passou de 48 horas");
  assert.ok(!dom.podeExcluir(ctx, "feedbacks", novo, "4", "2026-10-08T10:00:00-03:00"), "outra liderança");
  assert.ok(dom.podeExcluir(ctx, "feedbacks", ctx.registros.feedbacks[0], "6", "2026-10-08T10:00:00-03:00"), "RH");
  assert.ok(!dom.podeExcluir(ctx, "membros", ctx.registros.membros[0], "6", "2026-10-08T10:00:00-03:00"), "Membros: o RH tira do app");
  assert.ok(!dom.podeExcluir(ctx, "onboarding", ctx.registros.onboarding[0], "3", "2026-08-21T10:00:00-03:00"), "onboarding: só o RH");
  const enc = ctx.registros.encerramentos[0];
  assert.ok(!dom.podeExcluir(ctx, "encerramentos", enc, "2", "2026-10-05T12:00:00-03:00"), "já enviada ao RH");
  assert.ok(dom.podeExcluir(ctx, "encerramentos", Object.assign({}, enc, { estagio: "NEW" }), "2", "2026-12-01T12:00:00-03:00"), "rascunho de quem pediu");
});

test("trava do encerramento: plano de melhoria encerrado sem os resultados e 2 feedbacks de desenvolvimento", () => {
  const ctx = contexto("3");
  const plano = ctx.registros.planos.find((p) => p.membroId === "4");
  plano.estagio = "FAIL";
  plano.feedbackAberturaId = ""; // plano novo: não nasce mais de um feedback de abertura
  dom.indexar(ctx);
  // só o feedback de 31/08 (o de 20/07 da Ana é de outra pessoa): falta um
  let r = dom.verificarRegistros(ctx, "4", "Resultados abaixo do acordado", "");
  assert.equal(r.ok, false);
  ctx.registros.feedbacks.push({ id: "72", membroId: "4", data: "2026-10-20", tipo: "Desenvolvimento", estagio: "SUCCESS", retroativo: false, evidencia: [] });
  dom.indexar(ctx);
  r = dom.verificarRegistros(ctx, "4", "Resultados abaixo do acordado", "");
  assert.ok(r.ok);
  assert.deepEqual(r.feedbacks.sort(), ["70", "72"]);
});

test("offboarding: solicitações da esteira, alerta do RH e histórico por período", () => {
  const ctx = comFunil(contexto("6"));
  const sol = dom.solicitacoesOffboarding(ctx);
  assert.equal(sol.length, 4);
  assert.deepEqual(sol.filter((s) => s.nova).map((s) => s.membro), ["Igor Santos"]);
  // formulário da Luciele: desempenho ou incompatibilidade pedem no mínimo 2 registros de feedback anexados
  const porNome = Object.fromEntries(sol.map((s) => [s.membro, s]));
  assert.equal(porNome["Igor Santos"].anexos, 1);
  assert.equal(porNome["Igor Santos"].faltamFeedbacks, true);
  assert.deepEqual(porNome["Igor Santos"].riscos, ["Clientes estratégicos"]);
  assert.equal(porNome["Clara Neves"].faltamFeedbacks, false); // 2 anexos
  assert.equal(porNome["Paulo Viana"].faltamFeedbacks, false); // otimização de custos não pede
  assert.equal(porNome["Otávio Ramos"].motivo, "Outro");
  assert.equal(porNome["Otávio Ramos"].motivoTexto, "Outro: Fim do projeto do cliente");
  const d = dom.demandasRH(ctx);
  assert.equal(d.offboarding, 2); // Igor (esteira, nova) + Fernanda (app, enviada ao RH)
  // nenhuma vaga em "Nova solicitação" na demonstração; a promoção da Júlia, já aprovada pela coordenação, aguarda o RH
  assert.equal(d.recrutamento, 1);
  const tri = dom.historicoDesligamentos(ctx, "trimestre");
  assert.deepEqual(tri.map((l) => l.periodo.chave), ["2026-T4", "2026-T3", "2026-T1", "2025-T4"]);
  const t3 = tri.find((l) => l.periodo.chave === "2026-T3");
  assert.deepEqual(t3.desligamentos.map((x) => x.nome), ["Paulo Viana"]);
  assert.deepEqual(t3.motivos, { "Otimização de Custos": 1 });
  const ano = dom.historicoDesligamentos(ctx, "ano");
  assert.deepEqual(ano.map((l) => [l.periodo.chave, l.desligamentos.length]), [["2026", 2], ["2025", 1]]);
  const sem = dom.historicoDesligamentos(ctx, "semestre");
  assert.equal(sem[0].periodo.rotulo, "2º semestre de 2026");
  // liderança: só a própria equipe, e sem a esteira (que só o RH lê)
  const carla = dom.historicoDesligamentos(ctx, "ano", (m) => m.lideranca === "3");
  assert.deepEqual(carla.map((l) => l.desligamentos.map((x) => x.nome)), [["Clara Neves"]]);
  assert.equal(carla[0].solicitacoes, 1); // a da Fernanda, feita pelo app; as da esteira só o RH vê
});

test("offboarding: card criado pelo formulário do app conta os feedbacks SCI do membro, que estão na timeline", () => {
  const ctx = comFunil(contexto("6"));
  const base = { STAGE_ID: "C79:NEW", DATE_CREATE: "2026-10-08T10:00:00-03:00", DATE_MODIFY: "2026-10-08T10:00:00-03:00", UF_CRM_OFF_MOTIVO: "Desempenho abaixo da média" };
  ctx.offboarding.negocios.push(Object.assign({ ID: "9200", TITLE: "Encerramento · Kátia Moraes", ORIGINATOR_ID: dom.ORIGEM_APP, ORIGIN_ID: "9", UF_CRM_OFF_MEMBRO: "Kátia Moraes" }, base));
  ctx.offboarding.negocios.push(Object.assign({ ID: "9201", TITLE: "Encerramento · Leonardo Dias", ORIGINATOR_ID: dom.ORIGEM_APP, ORIGIN_ID: "10", UF_CRM_OFF_MEMBRO: "Leonardo Dias", UF_CRM_OFF_ANEXOS: [{ id: 5 }] }, base));
  const sol = Object.fromEntries(dom.solicitacoesOffboarding(ctx).map((s) => [s.id, s]));
  assert.equal(sol["9200"].membroId, "9");
  assert.equal(sol["9200"].sci, 2); // 2 feedbacks de desenvolvimento no app
  assert.equal(sol["9200"].faltamFeedbacks, false);
  assert.equal(sol["9201"].sci, 0); // Leonardo só tem reconhecimento
  assert.equal(sol["9201"].faltamFeedbacks, true); // 1 anexo + 0 SCI
  // as do formulário CRM antigo (sem origem): só os anexos contam, como antes
  assert.equal(sol["9101"].doApp, false);
  assert.equal(sol["9101"].sci, 0);
  assert.equal(sol["9101"].faltamFeedbacks, true);
});

test("início das cobranças (pedido do RH, 07/12/2026): nada com prazo em 2026 cobra; o 1:1 do mês e o O2O começam em janeiro de 2027", () => {
  const d = dadosDemo();
  const ctxDe = (hoje, config) => dom.indexar({
    hoje, eu: { id: "3", admin: false }, config, usuarios: d.usuarios, departamentos: d.departamentos, registros: d.registros, vagas: d.vagas,
    feriados: { nacionais: calc.feriadosNacionais(2026).concat(calc.feriadosNacionais(2027)) },
  });
  // a demonstração desliga o corte (o hoje dela é 2026), e ali há atrasos
  const demo = ctxDe("2026-12-07", d.config);
  assert.equal(dom.obrigacoesDesde(demo), "");
  assert.ok(dom.pendenciasDe(demo, dom.equipeDe(demo, "3"), { uid: "3" }).some((p) => p.atrasado));
  // no portal (sem a marca de demonstração), dezembro de 2026 fica zerado
  const cfg = Object.assign({}, d.config, { demo: false });
  const ctx = ctxDe("2026-12-07", cfg);
  assert.equal(dom.obrigacoesDesde(ctx), "2027-01-01");
  const equipe = dom.equipeDe(ctx, "3");
  const pend = dom.pendenciasDe(ctx, equipe, { uid: "3" });
  assert.ok(pend.every((p) => !p.prazo || p.prazo >= "2027-01-01"), pend.map((p) => p.titulo + " " + p.prazo).join("; "));
  assert.ok(!pend.some((p) => p.atrasado));
  const ind = dom.indicadoresEquipe(ctx, equipe, { uid: "3" });
  assert.equal(ind.atrasadas, 0);
  assert.equal(ind.situacao.chave, "em-dia");
  assert.equal(ind.mensal.ativo, false, "o 1:1 de dezembro não é cobrado");
  assert.equal(ind.um1a1.d, 0, "o O2O do 4º trimestre não conta");
  assert.ok(!dom.dicas(ctx, equipe, { uid: "3" }).some((x) => /^ficha-|^1a1-aus-/.test(x.id)), "sem dica de prazo de 2026");
  (ctx.registros.onboarding || []).forEach((ob) => {
    const s = dom.statusOnboarding(ctx, ob);
    if (s.prazoFicha && s.prazoFicha < "2027-01-01") assert.ok(!s.fichaAtrasada);
  });
  // janeiro de 2027: o 1:1 do mês já vale, e dezembro não entra na nota
  const jan = ctxDe("2027-01-20", cfg);
  const eqJan = dom.equipeDe(jan, "3");
  assert.ok(dom.pendenciasDe(jan, eqJan, { uid: "3" }).some((p) => p.tipo === "1:1" && p.prazo.slice(0, 7) === "2027-01"));
  const indJan = dom.indicadoresEquipe(jan, eqJan, { uid: "3" });
  assert.equal(indJan.mensal.ativo, true);
  // "" desliga pela configuração
  assert.equal(dom.obrigacoesDesde(ctxDe("2026-12-07", Object.assign({}, cfg, { obrigacoesDesde: "" }))), "");
});

test("área da pessoa (pedido do RH, 11/12/2026): a Ficha mostra só a área do membro; a legenda mostra só a função", () => {
  const ctx = contexto("3");
  // Ana (Imigração, dentro de Soluções): a área é Soluções, a mesma dos "colegas da área" da Revisão
  assert.deepEqual(dom.areaDaPessoa(ctx, "100"), { id: "10", nome: "Soluções", raiz: false });
  const daArea = dom.pessoasDaArea(ctx, "100").map((u) => u.id).sort();
  assert.ok(!daArea.includes("100"), "a própria pessoa fica de fora");
  assert.ok(daArea.includes("2") && daArea.includes("3") && daArea.includes("110") && daArea.includes("123"), "a coordenação, a liderança e as outras equipes da área");
  assert.ok(!daArea.includes("6") && !daArea.includes("1"), "o RH (outra área) e a CEO (na empresa) ficam fora");
  assert.equal(daArea.length, 16);
  // na própria empresa, sozinha na área ou sem estrutura: não dá para recortar, a tela mostra todos
  assert.equal(dom.areaDaPessoa(ctx, "1").raiz, true);
  assert.equal(dom.pessoasDaArea(ctx, "1"), null);
  assert.equal(dom.pessoasDaArea(ctx, "6"), null);
  assert.equal(dom.pessoasDaArea(ctx, "999"), null);
  // a legenda: sai o setor (o primeiro pedaço); sem "·", fica como está
  assert.equal(dom.soFuncao("Vendas e Customer Success · SDR"), "SDR");
  assert.equal(dom.soFuncao("Imigração EURO · Supervisora Adjunta · LMD"), "Supervisora Adjunta · LMD");
  assert.equal(dom.soFuncao("Analista"), "Analista");
  assert.equal(dom.soFuncao(" Marketing ·  "), "Marketing");
  assert.equal(dom.soFuncao(""), "");
  assert.equal(dom.soFuncao(undefined), "");
});

test("abrir o onboarding fora do prazo: criar, reabrir ou nada", () => {
  const base = contexto("3");
  // quem já está em onboarding não ganha outro
  assert.equal(dom.onboardingParaAbrir(base, "3"), null);
  const d = require("../src/js/45-demo.js").dadosDemo();
  const semOb = d.registros.membros.find((m) => m.estagio === "ATIVO" && !d.registros.onboarding.some((o) => o.membroId === m.id));
  const montar = (onboarding) => dom.indexar({ hoje: "2026-12-15", eu: { id: "3", admin: false }, config: d.config, usuarios: d.usuarios, departamentos: d.departamentos,
    registros: Object.assign({}, d.registros, { onboarding }), vagas: d.vagas, feriados: { nacionais: calc.feriadosNacionais(2026) } });
  // passou dos 90 dias sem onboarding: criar
  assert.deepEqual(dom.onboardingParaAbrir(montar(d.registros.onboarding), semOb.id), { acao: "criar" });
  // encerrado depois do 1º mês: reabre na Imersão
  const enc = { id: "990", membroId: semOb.id, ingresso: "2026-07-01", estagio: "FAIL", fichaEm: "2026-07-02", al1Data: "2026-08-01" };
  const r = dom.onboardingParaAbrir(montar(d.registros.onboarding.concat([enc])), semOb.id);
  assert.equal(r.acao, "reabrir");
  assert.equal(r.item.id, "990");
  assert.equal(r.estagio, "IMERSAO");
  // concluído com as 3 avaliações: nada
  const fim = Object.assign({}, enc, { estagio: "SUCCESS", al2Data: "2026-09-01", al3Data: "2026-10-01" });
  assert.equal(dom.onboardingParaAbrir(montar(d.registros.onboarding.concat([fim])), semOb.id), null);
});
