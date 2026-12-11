// Saldo de pausa remunerada e avisos de expiração (mensagem do RH de 01/12/2026): src/js/53-saldo.js,
// lib/avisos.js (os lembretes de 6 e 3 meses) e api/membro.js (o: "saldo")
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../src/js/53-saldo.js");
const calc = require("../src/js/10-calc.js");
const dom = require("../src/js/50-dominio.js");
const avisos = require("../lib/avisos.js");
const { provisionar } = require("../src/js/30-provision.js");
const { abrirPortal } = require("../lib/bitrix-servidor.js");
const handler = require("../api/membro.js");
const { criarBitrixFalso } = require("./fake-bitrix.js");

// Ariel: ingresso 15/03/2025; o RH informou 7 dias até 30/06/2027, conferidos em 01/12/2026 às 17h (BRT)
const ARIEL = { id: "39", responsavel: "20239", estagio: "ATIVO", ingresso: "2025-03-15", saldoDias: 7, saldoAte: "2027-06-30", saldoEm: "2026-12-01T20:00:00.000Z" };
const ferias = (id, inicio, fim, dias, extra) => Object.assign({ id, responsavel: "20239", estagio: "SUCCESS", tipo: "Férias", inicio, fim, dias, criadoEm: "2026-12-02T10:00:00+03:00" }, extra || {});

test("os saldos antes dos descontos: o do RH e um por ano de contrato que fecha a partir de 01/12/2026", () => {
  const cs = S.creditos(ARIEL, "2026-12-01");
  assert.deepEqual(cs.map((c) => [c.origem, c.dias, c.de, c.ate]), [
    ["rh", 7, "2026-12-01", "2027-06-30"],
    // 15/03/2026 fechou antes da regra: fica com o saldo do RH
    ["contrato", 30, "2027-03-15", "2028-03-14"],
    ["contrato", 30, "2028-03-15", "2029-03-14"],
  ]);
  assert.deepEqual(S.creditos({ ingresso: "2024-01-31" }, "2026-12-01")[0], { origem: "contrato", ano: 3, dias: 30, de: "2027-01-31", ate: "2028-01-30" }, "o 31 vira o último dia do mês quando falta");
  assert.deepEqual(S.creditos({ saldoDias: 9 }, "2026-12-01"), [], "sem prazo, o saldo do RH não vale");
});

test("as férias aprovadas descontam primeiro do que expira antes; do saldo do RH, só as registradas depois da conferência", () => {
  const lista = [
    // agendada antes da conferência do RH (o RH já descontou): não mexe no saldo dele
    ferias("13", "2026-12-07", "2026-12-14", 8, { criadoEm: "2026-12-01T17:05:00+03:00" }),
    // depois da conferência: 7 do saldo do RH e 3 do ano de contrato que começou em 15/03/2027
    ferias("20", "2027-05-03", "2027-05-12", 10),
    // não descontam: day off, bloqueio da liderança, recusada, de outra pessoa
    ferias("21", "2027-05-20", "2027-05-20", 1, { tipo: "Day off" }),
    ferias("22", "2027-06-01", "2027-06-07", 7, { bloqueio: true, tipo: "" }),
    ferias("23", "2027-08-02", "2027-08-08", 7, { estagio: "FAIL" }),
    ferias("24", "2027-08-02", "2027-08-08", 7, { responsavel: "999" }),
    // a semana coletiva desconta (é parte dos 30 dias)
    ferias("25", "2027-12-20", "2027-12-26", 7, { coletiva: true }),
  ];
  const s = S.saldos(ARIEL, lista, "2026-12-01");
  assert.deepEqual(s.map((c) => [c.origem, c.usados, c.restantes]), [["rh", 7, 0], ["contrato", 10, 20], ["contrato", 0, 30]]);
  const r = S.resumo(S.saldos(ARIEL, lista, "2027-04-01"), "2027-04-01");
  assert.equal(r.disponiveis, 20, "o do RH já foi todo agendado; o 1º ano de contrato tem 20");
  assert.deepEqual([r.proximaExpiracao.ate, r.proximoAno.de], ["2028-03-14", "2028-03-15"]);
});

test("o saldo do RH vale na hora, mesmo salvo à noite (a conferência fica em UTC, já no dia seguinte)", () => {
  const noite = Object.assign({}, ARIEL, { saldoEm: "2026-12-02T01:30:00.000Z" }); // 01/12 às 22h30 em Brasília
  assert.equal(S.resumo(S.saldos(noite, [], "2026-12-01"), "2026-12-01").disponiveis, 7);
});

test("o saldo que o RH confere é o do dia (08/12/2026): os anos de contrato que fecharam até a conferência já estão nele", () => {
  // ingresso 08/12/2025; o RH informou 23 dias em 01/12/2026, que já eram do 1º ano de contrato
  const sam = { responsavel: "7", ingresso: "2025-12-08", saldoDias: 23, saldoAte: "2027-06-30", saldoEm: "2026-12-01T15:00:00.000Z" };
  assert.equal(S.diaDaConferencia(sam), "2026-12-01");
  assert.equal(S.resumo(S.saldos(sam, [], "2026-12-08"), "2026-12-08").disponiveis, 53, "o aniversário depois da conferência ainda soma");
  // o RH confere de novo depois do aniversário: o número dele passa a ser o total, e só o ano seguinte soma
  const conferida = Object.assign({}, sam, { saldoEm: "2026-12-09T13:00:00.000Z" });
  const r = S.resumo(S.saldos(conferida, [], "2026-12-09"), "2026-12-09");
  assert.deepEqual([r.disponiveis, r.proximoAno.de], [23, "2027-12-08"]);
  // à noite em Brasília a conferência já é do dia seguinte em UTC, e continua contando como o dia dela
  const noite = Object.assign({}, sam, { saldoEm: "2026-12-08T02:00:00.000Z" }); // 07/12 às 23h
  assert.equal(S.diaDaConferencia(noite), "2026-12-07");
  assert.equal(S.resumo(S.saldos(noite, [], "2026-12-08"), "2026-12-08").disponiveis, 53, "o aniversário de 08/12 é depois da conferência de 07/12");
  // "sem dias em aberto" conferido pelo RH: zero, e os anos seguintes somam normalmente
  const zero = { responsavel: "8", ingresso: "2025-12-03", saldoDias: 0, saldoAte: "", saldoEm: "2026-12-09T13:00:00.000Z" };
  assert.equal(S.resumo(S.saldos(zero, [], "2026-12-09"), "2026-12-09").disponiveis, 0);
  assert.equal(S.resumo(S.saldos({ responsavel: "8", ingresso: "2025-12-03" }, [], "2026-12-09"), "2026-12-09").disponiveis, 30, "sem a conferência, o app somava o aniversário de 03/12");
  assert.equal(S.diaDaConferencia({ ingresso: "2025-12-03" }), "");
});

test("uma férias maior que o saldo do RH passa o resto para o ano de contrato que já vale; antes dele, não desconta", () => {
  const antes = S.saldos(ARIEL, [ferias("30", "2027-02-01", "2027-02-23", 23)], "2026-12-01");
  assert.deepEqual(antes.map((c) => c.usados), [7, 0, 0], "em fevereiro de 2027 o ano de contrato ainda não começou");
});

test("os lembretes: 6 e 3 meses antes do prazo, só com os dias não usados, no dia útil em que o marco cai", () => {
  // saldo do RH até 30/06/2027: marcos em 30/12/2026 e 30/03/2027
  assert.deepEqual(S.avisosDoDia(ARIEL, [], "2026-12-30", "2026-12-29"), [{ meses: 6, dias: 7, ate: "2027-06-30", origem: "rh" }]);
  assert.deepEqual(S.avisosDoDia(ARIEL, [], "2026-12-31", "2026-12-30"), [], "uma vez só");
  assert.deepEqual(S.avisosDoDia(ARIEL, [ferias("31", "2027-04-05", "2027-04-07", 3)], "2027-03-30", "2027-03-29"), [{ meses: 3, dias: 4, ate: "2027-06-30", origem: "rh" }]);
  assert.deepEqual(S.avisosDoDia(ARIEL, [ferias("32", "2027-04-05", "2027-04-11", 7)], "2027-03-30", "2027-03-29"), [], "tudo agendado: sem lembrete");
  // o marco de um sábado sai na segunda (o dia útil anterior é a sexta)
  const s4 = { responsavel: "1", saldoDias: 5, saldoAte: "2027-09-18", saldoEm: "2026-12-01T12:00:00Z" }; // 6 meses antes: 18/03/2027 (quinta)
  assert.equal(S.avisosDoDia(s4, [], "2027-03-22", "2027-03-19").length, 0, "o de 18/03 já saiu na quinta");
  const sabado = { responsavel: "1", saldoDias: 5, saldoAte: "2027-12-18", saldoEm: "2026-12-01T12:00:00Z" }; // 6 meses antes: 18/06/2027 (sexta); 3 meses: 18/09/2027 (sábado)
  assert.equal(calc.diaSemana("2027-09-18"), 6);
  assert.deepEqual(S.avisosDoDia(sabado, [], "2027-09-20", "2027-09-17").map((a) => a.meses), [3], "o de sábado sai na segunda");
});

test("o texto do lembrete diz os dias e o prazo, sem tom de cobrança", () => {
  assert.equal(S.textoAviso({ meses: 6, dias: 7, ate: "2027-06-30" }),
    "Pausa remunerada: você tem 7 dias que expiram em 30/06/2027 (faltam 6 meses). É um bom momento para se planejar e agendar esses dias com a sua liderança.");
  assert.match(S.textoAviso({ meses: 3, dias: 1, ate: "2027-06-30" }), /^Pausa remunerada: faltam 3 meses para o seu 1 dia expirar \(30\/06\/2027\)\./);
});

test("a lista do RH: lê \"Nome: N dias\" e acha cada pessoa mesmo com o nome escrito diferente", () => {
  const texto = "Maria Gabriela Gonzalez: 9 dias\nPedro Basille: 30 dias\nMaria Laura: 15 dias\nJoão Vitor Ribeiro: 16 dias\nLara de Souza: 24 dias\nqualquer coisa\nAna: 3";
  const lida = S.lerLista(texto);
  assert.deepEqual(lida.itens.map((i) => i.dias), [9, 30, 15, 16, 24, 3]);
  assert.deepEqual(lida.ignoradas, ["qualquer coisa"]);
  const membros = ["Maria Gabriela Gonzalez", "Pedro Basile", "Pedro Ansanelli", "Maria Laura Palma", "João  Ribeiro", "Lara Souza", "Ana Carolina Demarco", "Ana Carolina Pereira"].map((n, i) => ({ id: String(i), n }));
  const achar = (nome) => (S.acharMembro(nome, membros, (m) => m.n) || {}).n || null;
  assert.deepEqual(lida.itens.map((i) => achar(i.nome)), ["Maria Gabriela Gonzalez", "Pedro Basile", "Maria Laura Palma", "João  Ribeiro", "Lara Souza", null]);
});

test("a rotina das 8h manda o lembrete ao próprio membro (a CEO e quem está em encerramento, não)", () => {
  const usuarios = [{ id: "20239", nome: "Ariel Barreto", departamentos: [] }, { id: "13", nome: "CEO", departamentos: [] }, { id: "7", nome: "Saindo", departamentos: [] }];
  const membros = [ARIEL, Object.assign({}, ARIEL, { id: "1", responsavel: "13" }), Object.assign({}, ARIEL, { id: "2", responsavel: "7", estagio: "EM_ENCERRAMENTO" })];
  const ctx = dom.indexar({ hoje: "2026-12-30", eu: { id: "" }, config: {}, usuarios, departamentos: [], registros: { membros, ferias: [] }, feriados: { nacionais: calc.feriadosNacionais(2026) } });
  const plano = avisos.planejar({ ctx, rhIds: [], naoAvisar: ["13"], link: "" });
  const saldo = plano.mensagens.filter((m) => /^saldo/.test(m.tipo));
  assert.deepEqual(saldo.map((m) => [m.para, m.tipo]), [["20239", "saldo6"]]);
  assert.match(saldo[0].texto, /você tem 7 dias que expiram em 30\/06\/2027/);
});

test("api/membro.js, o: \"saldo\": o saldo de quem o token diz, com as férias aprovadas descontadas", async () => {
  // o relógio do portal falso depois da conferência do RH: a férias registrada agora desconta do saldo dele
  const bx = criarBitrixFalso({ autorPadrao: 77, agora: "2026-12-02T10:00:00-03:00", usuarios: [{ ID: "4", NAME: "Beatriz", LAST_NAME: "Nogueira", UF_DEPARTMENT: [10] }],
    departamentos: [{ ID: "1", NAME: "Amorim", PARENT: "", UF_HEAD: "1" }, { ID: "10", NAME: "Comercial", PARENT: "1", UF_HEAD: "2" }] });
  await provisionar({ chamar: bx.chamar });
  const portal = await abrirPortal(bx.chamar, ["membros", "ferias"]);
  await portal.criar("membros", { titulo: "Beatriz Nogueira", responsavel: "4", estagio: "ATIVO", ingresso: "2025-06-10", saldoDias: 10, saldoAte: "2027-06-30", saldoEm: "2026-12-01T12:00:00Z" });
  await portal.criar("ferias", { titulo: "Férias · Beatriz", responsavel: "4", estagio: "SUCCESS", tipo: "Férias", inicio: "2027-01-11", fim: "2027-01-14", dias: 4 });
  const res = () => ({ statusCode: 0, cab: {}, corpo: "", setHeader(k, v) { this.cab[k] = v; }, end(x) { this.corpo = x; } });
  const r = res();
  await handler({ method: "POST", body: { auth: "tk", o: "saldo" } }, r, { env: { BITRIX_WEBHOOK_URL: "https://portal.exemplo/rest/77/segredo/" }, chamar: bx.chamar, usuarioDoToken: async () => "4", hoje: "2026-12-02" });
  assert.equal(r.statusCode, 200, r.corpo);
  const j = JSON.parse(r.corpo);
  assert.equal(j.existe, true);
  assert.deepEqual(j.saldos.map((c) => [c.origem, c.restantes, c.ate]), [["rh", 6, "2027-06-30"], ["contrato", 30, "2028-06-09"], ["contrato", 30, "2029-06-09"]]);
  const r2 = res();
  await handler({ method: "POST", body: { auth: "tk", o: "saldo" } }, r2, { env: { BITRIX_WEBHOOK_URL: "https://portal.exemplo/rest/77/segredo/" }, chamar: bx.chamar, usuarioDoToken: async () => "99", hoje: "2026-12-02" });
  assert.deepEqual(JSON.parse(r2.corpo), { ok: true, existe: false, saldos: [] }, "sem cadastro em Membros");
});
test("a situação de cada pessoa (pedido do RH de 08/12/2026): agendou e não tirou não aparece como saldo zerado", () => {
  const hoje = "2026-12-08";
  const sit = (m, lista) => S.situacao(Object.assign({ responsavel: "20239", estagio: "ATIVO" }, m), lista || [], hoje);
  const SEM_RH = { ingresso: "2025-05-21" };
  // de férias agora, sem conferência do RH (entre 30/11 e 14/12)
  const agora = sit(SEM_RH, [ferias("5", "2026-11-30", "2026-12-14", 15, { criadoEm: "2026-11-20T10:00:00+03:00" })]);
  assert.equal(agora.codigo, "deFerias");
  assert.equal(agora.texto, "De férias");
  assert.equal(agora.agora.fim, "2026-12-14");
  // agendou e ainda não tirou: "Férias agendadas", mesmo que ainda sobrem dias
  const ag = sit(ARIEL, [ferias("30", "2027-01-04", "2027-01-08", 5), ferias("31", "2027-03-01", "2027-03-05", 2)]);
  assert.equal(ag.codigo, "agendadas");
  assert.equal(ag.texto, "Férias agendadas");
  assert.deepEqual(ag.proximas.map((p) => p.inicio), ["2027-01-04", "2027-03-01"]);
  assert.equal(S.resumo(S.saldos(Object.assign({ responsavel: "20239" }, ARIEL), [ferias("30", "2027-01-04", "2027-01-08", 5)], hoje), hoje).disponiveis, 2);
  // com saldo e nada agendado
  assert.equal(sit(ARIEL).codigo, "pendentes");
  assert.equal(sit(ARIEL).texto, "Férias pendentes");
  // sem conferência, mas com um ano de contrato fechado depois de 01/12/2026
  assert.equal(sit({ ingresso: "2025-12-05" }).codigo, "pendentes");
  // sem 12 meses de contrato
  const novo = sit({ ingresso: "2026-06-30" });
  assert.equal(novo.codigo, "indisponivel");
  assert.equal(novo.texto, "Saldo indisponível");
  assert.equal(novo.dozeMeses, "2027-06-30");
  // sem 12 meses, mas com férias aprovadas lá na frente: vale o agendado
  assert.equal(sit({ ingresso: "2026-06-30" }, [ferias("40", "2027-07-05", "2027-07-11", 7)]).codigo, "agendadas");
  // tirou tudo: o RH conferiu "sem dias em aberto"
  const tudo = sit({ ingresso: "2024-05-15", saldoDias: 0, saldoEm: "2026-12-08T13:00:00.000Z" });
  assert.equal(tudo.codigo, "concluidas");
  assert.equal(tudo.texto, "Férias concluídas");
  // sem dias e sem conferência: o app não sabe se a pessoa tirou tudo
  assert.equal(sit({ ingresso: "2024-05-15" }).codigo, "aConferir");
  // não contam: day off de hoje, férias que já acabaram, recusadas, bloqueio da liderança, de outra pessoa
  assert.equal(sit({ ingresso: "2024-05-15" }, [
    ferias("50", hoje, hoje, 1, { tipo: "Day off" }),
    ferias("51", "2026-11-16", "2026-11-30", 15),
    ferias("52", "2027-02-01", "2027-02-07", 7, { estagio: "FAIL" }),
    ferias("53", "2027-02-08", "2027-02-14", 7, { bloqueio: true, tipo: "" }),
    ferias("54", "2027-03-01", "2027-03-07", 7, { responsavel: "1" }),
  ]).codigo, "aConferir");
});

test("a semana coletiva (11/12/2026) não desconta do saldo do RH, que é o resto dos 23 dias, e sozinha não é \"Férias agendadas\"", () => {
  // a escala de fim de ano que o RH registra depois da conferência de 01/12/2026
  const coletiva = ferias("60", "2026-12-21", "2026-12-25", 5, { coletiva: true, criadoEm: "2026-12-11T10:00:00-03:00" });
  const s = S.saldos(ARIEL, [coletiva], "2026-12-11");
  assert.deepEqual(s.map((c) => [c.origem, c.usados, c.restantes]), [["rh", 0, 7], ["contrato", 0, 30], ["contrato", 0, 30]]);
  // as férias comuns registradas depois da conferência continuam descontando do saldo do RH
  const comum = ferias("61", "2027-01-11", "2027-01-15", 5, { criadoEm: "2026-12-11T10:00:00-03:00" });
  assert.deepEqual(S.saldos(ARIEL, [coletiva, comum], "2026-12-11").map((c) => c.usados), [5, 0, 0]);
  // a situação: só a semana coletiva pela frente, "Férias pendentes"; durante ela, "De férias"; com outras férias, "Férias agendadas"
  const sit = (lista, hoje) => S.situacao(ARIEL, lista, hoje);
  assert.equal(sit([coletiva], "2026-12-11").codigo, "pendentes");
  assert.equal(sit([coletiva], "2026-12-22").codigo, "deFerias");
  const ag = sit([coletiva, comum], "2026-12-11");
  assert.equal(ag.codigo, "agendadas");
  assert.deepEqual(ag.proximas.map((p) => p.inicio), ["2026-12-21", "2027-01-11"]);
});
