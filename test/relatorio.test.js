// Relatório do trimestre (30/11/2026, só no 4º trimestre de 2026): o membro anexa e o arquivo vai para o RH pelo servidor
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const RT = require("../src/js/59-relatorio.js");
const { provisionar } = require("../src/js/30-provision.js");
const { abrirPortal } = require("../lib/bitrix-servidor.js");
const { relatorioDoMembro } = require("../lib/relatorio-trimestre.js");
const handler = require("../api/membro.js");
const { criarBitrixFalso } = require("./fake-bitrix.js");

const b64 = (n) => Buffer.alloc(Math.round(n), 65).toString("base64");
const ENV = { BITRIX_WEBHOOK_URL: "https://portal.exemplo/rest/77/segredo/", GP_AVISAR_IDS: "8" };
const NOV = new Date("2026-11-30T15:00:00Z"), JAN = new Date("2027-01-02T15:00:00Z");

test("o relatório fica aberto até 31/12/2026; o RH vê os recebidos até 31/01/2027", () => {
  assert.equal(RT.aberto("2026-12-31"), true);
  assert.equal(RT.aberto("2027-01-01"), false);
  assert.equal(RT.visivel("2027-01-01", false), false);
  assert.equal(RT.visivel("2027-01-31", true), true);
  assert.equal(RT.visivel("2027-02-01", true), false);
});

test("os envios de um membro: só os itens do relatório (não as autoavaliações da Revisão), do mais novo ao mais antigo", () => {
  const itens = [
    { id: "1", cicloId: "3", membroId: "9", estagio: "SUCCESS", enviadaEm: "2026-11-20T10:00:00Z" },
    { id: "2", cicloId: RT.RELATORIO.id, membroId: "9", estagio: "SUCCESS", enviadaEm: "2026-11-30T10:00:00Z", anexos: [{ id: 1, urlMachine: "https://x/rest/1/tk/" }] },
    { id: "3", cicloId: RT.RELATORIO.id, membroId: "9", estagio: "SUCCESS", enviadaEm: "2026-12-02T10:00:00Z", anexos: [] },
    { id: "4", cicloId: RT.RELATORIO.id, membroId: "9", estagio: "FAIL", enviadaEm: "2026-12-03T10:00:00Z" },
    { id: "5", cicloId: RT.RELATORIO.id, membroId: "10", estagio: "SUCCESS", enviadaEm: "2026-12-01T10:00:00Z" },
  ];
  assert.deepEqual(RT.enviosDe(itens, "9").map((x) => x.id), ["3", "2"]);
  assert.deepEqual(RT.resumo(itens[1]), { id: "2", enviadoEm: "2026-11-30T10:00:00Z", arquivos: 1 }, "ao membro vai só a data e a quantidade, nunca o endereço do arquivo");
});

test("a lista do RH: as lideranças numa parte e os liderados por equipe, quem não tem liderança por último", () => {
  const nomes = { 1: "Zeca", 2: "Ana", 3: "Bia", 4: "Caio", 5: "Duda", 6: "Edu" };
  const m = (id, lider) => ({ id: "m" + id, responsavel: String(id), lider });
  const membros = [m(1, ""), m(2, ""), m(3, "2"), m(4, "1"), m(5, "2"), m(6, "")];
  const lideres = { 1: true, 2: true };
  const g = RT.porEquipe(membros, (x) => !!lideres[x.responsavel], (x) => x.lider, (uid) => nomes[uid]);
  assert.deepEqual(g.lideres.map((x) => nomes[x.responsavel]), ["Ana", "Zeca"]);
  assert.deepEqual(g.equipes.map((e) => [e.lider ? nomes[e.lider] : "(sem)", e.membros.map((x) => nomes[x.responsavel])]),
    [["Ana", ["Bia", "Duda"]], ["Zeca", ["Caio"]], ["(sem)", ["Edu"]]]);
});

async function portalComMembro() {
  const bx = criarBitrixFalso({
    autorPadrao: 77,
    usuarios: [{ ID: "4", NAME: "Beatriz", LAST_NAME: "Nogueira", UF_DEPARTMENT: [10] }, { ID: "5", NAME: "Caio", LAST_NAME: "Martins", UF_DEPARTMENT: [10] },
      { ID: "8", NAME: "Rita", LAST_NAME: "RH", UF_DEPARTMENT: [30] }],
    departamentos: [{ ID: "1", NAME: "Amorim", PARENT: "", UF_HEAD: "1" }, { ID: "10", NAME: "Comercial", PARENT: "1", UF_HEAD: "2" }, { ID: "30", NAME: "RH", PARENT: "1", UF_HEAD: "8" }],
  });
  await provisionar({ chamar: bx.chamar });
  const portal = await abrirPortal(bx.chamar, ["membros", "revAutoavaliacoes"]);
  const membro = await portal.criar("membros", { titulo: "Beatriz Nogueira", responsavel: "4", estagio: "ATIVO" });
  await portal.criar("membros", { titulo: "Caio Martins", responsavel: "5", estagio: "SUCCESS" }); // encerrado: não envia
  return { bx, portal, membro };
}

test("servidor: o arquivo vai para o RH pelo webhook, como filho do membro, e o RH recebe o aviso com o link do card", async () => {
  const { bx, portal, membro } = await portalComMembro();
  const antes = await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "4", agora: NOV });
  assert.deepEqual([antes.ok, antes.envios, antes.aberto, antes.ate], [true, [], true, "2026-12-31"]);
  const r = await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "4", anexos: [["relatorio.docx", b64(5000)]], agora: NOV });
  assert.equal(r.ok, true, r.erro);
  assert.equal(r.envios.length, 1);
  assert.deepEqual(Object.keys(r.envios[0]).sort(), ["arquivos", "enviadoEm", "id"]);
  const [item] = await portal.listar("revAutoavaliacoes");
  assert.equal(item.cicloId, RT.RELATORIO.id);
  assert.equal(item.membroId, membro.id, "filho do item do membro em Membros");
  assert.equal(item.responsavel, "8", "fica com o RH, não com o membro");
  assert.equal(item.estagio, "SUCCESS");
  assert.equal(item.titulo, "Relatório do trimestre · Beatriz Nogueira · 4º trimestre de 2026");
  assert.equal(item.anexos.length, 1);
  const aviso = bx.estado.avisos.find((a) => String(a.USER_ID) === "8");
  assert.ok(aviso && /Beatriz Nogueira enviou o relatório \(1 arquivo\)/.test(aviso.MESSAGE), JSON.stringify(bx.estado.avisos));
  assert.ok(aviso.MESSAGE.indexOf("https://portal.exemplo/crm/type/" + portal.eti("revAutoavaliacoes") + "/details/" + item.id + "/") >= 0, aviso.MESSAGE);
  assert.ok(aviso.MESSAGE.indexOf("segredo") < 0, "o aviso não leva o token do webhook");
  // uma versão nova não apaga a anterior
  const r2 = await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "4", anexos: [["relatorio-v2.pdf", b64(4000)]], agora: NOV });
  assert.equal(r2.envios.length, 2);
  assert.equal((await portal.listar("revAutoavaliacoes")).length, 2);
});

test("servidor: recusa arquivo que não é documento, envio depois de 31/12 e quem não está ativo em Membros", async () => {
  const { bx, portal } = await portalComMembro();
  assert.equal((await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "4", anexos: [["x.exe", b64(10)]], agora: NOV })).status, 400);
  assert.equal((await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "4", anexos: [["x.pdf", b64(3.5 * 1024 * 1024)]], agora: NOV })).status, 400);
  const tarde = await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "4", anexos: [["x.pdf", b64(10)]], agora: JAN });
  assert.deepEqual([tarde.status, tarde.erro], [409, "o envio do relatório do trimestre foi até 31/12/2026"]);
  assert.equal((await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "5", anexos: [["x.pdf", b64(10)]], agora: NOV })).status, 404, "encerrado em Membros");
  assert.equal((await relatorioDoMembro({ chamar: bx.chamar, env: ENV, uid: "99", agora: NOV })).status, 404, "sem item em Membros");
  assert.equal((await portal.listar("revAutoavaliacoes")).length, 0);
  assert.equal(bx.estado.avisos.length, 0);
});

test("api/membro.js, o: \"relatorio\": quem envia é quem o token diz, e a resposta não leva endereço de arquivo", async () => {
  const { bx } = await portalComMembro();
  const res = () => ({ statusCode: 0, cab: {}, corpo: "", setHeader(k, v) { this.cab[k] = v; }, end(x) { this.corpo = x; } });
  const r1 = res();
  await handler({ method: "POST", body: { auth: "tk", o: "relatorio", anexos: [["relatorio.pdf", b64(2000)]] } }, r1, { env: ENV, chamar: bx.chamar, usuarioDoToken: async () => "4", agora: NOV });
  assert.equal(r1.statusCode, 200, r1.corpo);
  const j = JSON.parse(r1.corpo);
  assert.equal(j.envios.length, 1);
  assert.ok(!/url|rest\//i.test(r1.corpo), r1.corpo);
  const r2 = res();
  await handler({ method: "POST", body: { o: "relatorio" } }, r2, { env: ENV, chamar: bx.chamar });
  assert.equal(r2.statusCode, 401, "sem o token do Bitrix");
});
