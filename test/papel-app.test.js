// Acesso no app definido pelo RH (30/11/2026) e a Revisão de Progresso só com o RH e as lideranças
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const dom = require("../src/js/50-dominio.js");
const N = require("../src/js/54-notificacoes.js");
const RV = require("../src/js/58-revisao.js");
const { dadosDemo } = require("../src/js/45-demo.js");
const { provisionar } = require("../src/js/30-provision.js");
const { abrirPortal } = require("../lib/bitrix-servidor.js");
const { papelNoAppDoMembro } = require("../lib/perfil-membro.js");
const handler = require("../api/membro.js");
const { criarBitrixFalso } = require("./fake-bitrix.js");

const contexto = (d, uid) => dom.indexar(Object.assign({}, d, { hoje: "2026-11-25", eu: { id: uid } }));
const membroDe = (d, uid) => d.registros.membros.find((m) => String(m.responsavel) === uid);

test("o RH marca a pessoa como membro ou liderança; sem marcação, vale a estrutura do Bitrix", () => {
  const d = dadosDemo();
  assert.equal(dom.papeis(contexto(d, "3"), "3").lideranca, true, "a Carla chefia o setor no Bitrix");
  assert.equal(dom.papeis(contexto(d, "100"), "100").lideranca, false, "a Ana não chefia nem tem equipe");
  // a Carla marcada como membro: vê o app como membro, mesmo chefiando o setor
  const carla = membroDe(d, "3");
  if (carla) {
    carla.papelApp = "Membro";
    const p = dom.papeis(contexto(d, "3"), "3");
    assert.deepEqual([p.lideranca, p.papelApp], [false, "Membro"]);
    carla.papelApp = "";
  }
  // a Ana marcada como liderança
  membroDe(d, "100").papelApp = "Liderança";
  assert.deepEqual([dom.papeis(contexto(d, "100"), "100").lideranca, dom.papeis(contexto(d, "100"), "100").papelApp], [true, "Liderança"]);
  // quem não lê o próprio item em Membros recebe o valor do servidor (ctx.papeisApp)
  const d2 = dadosDemo();
  d2.registros.membros = d2.registros.membros.filter((m) => String(m.responsavel) !== "100");
  const ctx = contexto(d2, "100");
  assert.equal(dom.papeis(ctx, "100").lideranca, false);
  ctx.papeisApp = { 100: "Liderança" };
  assert.equal(dom.papeis(ctx, "100").lideranca, true);
  // a CEO nunca vira liderança
  const d3 = dadosDemo();
  const ctxCeo = contexto(d3, "1");
  ctxCeo.papeisApp = { 1: "Liderança" };
  const pc = dom.papeis(ctxCeo, "1");
  if (pc.ceo) assert.equal(pc.lideranca, false);
});

test("Revisão de Progresso só com o RH e as lideranças: quem é só membro não recebe os avisos dela no sino", () => {
  assert.equal(RV.PARA_MEMBROS, false);
  const d = dadosDemo();
  const c = d.registros.revCiclos[0];
  c.criadoEm = "2026-11-20T10:00:00-03:00"; c.dataAbertura = "2026-11-20";
  const r = JSON.parse(c.regras || "{}"); r.silencioso = false; c.regras = JSON.stringify(r);
  const daRevisao = (uid) => N.notificacoesDe(contexto(d, uid), uid).filter((n) => n.area === "Revisão de Progresso");
  assert.ok(RV.notificacoes(contexto(d, "100"), "100").length > 0, "a Revisão teria aviso para a Ana");
  assert.equal(daRevisao("100").length, 0, "mas a Ana, membro, não recebe");
  assert.ok(daRevisao("3").length > 0, "a liderança continua recebendo");
});

test("servidor (api/membro.js, o: \"papel\"): devolve o acesso que o RH marcou no cadastro da pessoa da sessão", async () => {
  const bx = criarBitrixFalso({ usuarios: [{ ID: "4", NAME: "Beatriz", LAST_NAME: "Nogueira", UF_DEPARTMENT: [10] }], departamentos: [{ ID: "10", NAME: "Comercial", PARENT: "", UF_HEAD: "2" }] });
  await provisionar({ chamar: bx.chamar });
  const portal = await abrirPortal(bx.chamar, ["membros"]);
  const m = await portal.criar("membros", { titulo: "Beatriz Nogueira", responsavel: "4", estagio: "ATIVO" });
  assert.deepEqual(await papelNoAppDoMembro({ chamar: bx.chamar, uid: "4" }), { ok: true, status: 200, papel: "", membroId: String(m.id) });
  await portal.atualizar("membros", m.id, { papelApp: "Liderança" });
  assert.equal((await papelNoAppDoMembro({ chamar: bx.chamar, uid: "4" })).papel, "Liderança");
  assert.equal((await papelNoAppDoMembro({ chamar: bx.chamar, uid: "9" })).papel, "", "sem item em Membros");
  const res = { statusCode: 0, cab: {}, corpo: "", setHeader(k, v) { this.cab[k] = v; }, end(x) { this.corpo = x; } };
  await handler({ method: "POST", body: { auth: "tk", o: "papel" } }, res, { env: { BITRIX_WEBHOOK_URL: "https://portal.exemplo/rest/1/x/" }, chamar: bx.chamar, usuarioDoToken: async () => "4" });
  assert.deepEqual([res.statusCode, JSON.parse(res.corpo)], [200, { ok: true, papel: "Liderança", membroId: String(m.id) }]);
});

test("ciclo de teste (02/12/2026): quem é só membro e está no teste vê a Revisão e os avisos; quem está fora, não", () => {
  const d = dadosDemo();
  const c = d.registros.revCiclos[0];
  c.criadoEm = "2026-11-20T10:00:00-03:00"; c.dataAbertura = "2026-11-20";
  const ana = membroDe(d, "100"), bruno = membroDe(d, "101");
  c.regras = JSON.stringify({ publico: "pessoas", teste: true, pessoas: [ana.id], silencioso: false });
  assert.equal(RV.paraOMembro(contexto(d, "100"), "100"), true, "a Ana está no teste");
  assert.equal(RV.paraOMembro(contexto(d, "101"), "101"), false, "o Bruno, não");
  const daRevisao = (uid) => N.notificacoesDe(contexto(d, uid), uid).filter((n) => n.area === "Revisão de Progresso");
  assert.ok(daRevisao("100").length > 0, "a Ana recebe o aviso de abertura");
  assert.equal(daRevisao("101").length, 0);
  // o login do membro não lê o Membros no CRM: o ID do próprio item vem do servidor (ctx.meuMembro)
  const semMembros = Object.assign({}, d, { registros: Object.assign({}, d.registros, { membros: [] }) });
  assert.equal(RV.paraOMembro(contexto(semMembros, "100"), "100"), false, "sem o ID do próprio item, não dá para saber");
  const ctx = contexto(semMembros, "100");
  ctx.meuMembro = { uid: "100", id: String(ana.id) };
  assert.equal(RV.paraOMembro(ctx, "100"), true);
  assert.deepEqual(Object.keys(RV.usuariosDoTeste(ctx, RV.cicloAberto(ctx))), ["100"]);
  // ciclo normal: continua só com o RH e as lideranças
  c.regras = JSON.stringify({ publico: "todos", silencioso: false });
  assert.equal(RV.paraOMembro(contexto(d, "100"), "100"), false);
  assert.equal(bruno.responsavel, "101");
});
