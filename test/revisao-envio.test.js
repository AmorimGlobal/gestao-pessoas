// Revisão de Progresso: envio dos anexos por formulário externo (pedido do RH, 07/12/2026)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const dom = require("../src/js/50-dominio.js");
const N = require("../src/js/54-notificacoes.js");
const RV = require("../src/js/58-revisao.js");
const { dadosDemo } = require("../src/js/45-demo.js");

const BRT = (s) => Date.parse(s + "-03:00");
const ENVIO = { formulario: "https://forms.exemplo/abc", guia: "https://drive.exemplo/guia.pdf", prazo: "2026-12-09", hora: "18:00", atualizadoEm: "2026-12-07T12:00:00.000Z" };
function contexto(uid, envio) {
  const ctx = dom.indexar(Object.assign({}, dadosDemo(), { hoje: "2026-12-07", eu: { id: uid } }));
  ctx.config = Object.assign({}, ctx.config, envio ? { revisaoEnvio: envio } : {});
  return ctx;
}

test("envio por formulário: só liga com um link de verdade, e o prazo vale no horário de Brasília", () => {
  assert.equal(RV.envioExterno(contexto("100")), null, "sem configuração");
  assert.equal(RV.envioExterno(contexto("100", { formulario: "" })), null);
  assert.equal(RV.envioExterno(contexto("100", { formulario: "forms.gle/abc" })), null, "sem https, não liga");
  const e = RV.envioExterno(contexto("100", ENVIO));
  assert.equal(e.limite, "2026-12-09T18:00:00-03:00");
  assert.equal(e.guia, "https://drive.exemplo/guia.pdf");
  assert.equal(e.mensagem, RV.MENSAGEM_ENVIO, "sem mensagem gravada, vale a do RH");
  const semHora = RV.envioExterno(contexto("100", { formulario: ENVIO.formulario, guia: "guia.pdf", prazo: "2026-12-09" }));
  assert.deepEqual([semHora.hora, semHora.guia], ["18:00", ""], "18h por padrão; guia sem link fica de fora");
  assert.equal(RV.envioExterno(contexto("100", { formulario: ENVIO.formulario })).limite, "", "sem prazo, sem contagem");
  assert.equal(RV.textoPrazo(e), "quarta-feira, 09/12, até as 18h");
  assert.equal(RV.textoPrazo(Object.assign({}, e, { hora: "17:30" })), "quarta-feira, 09/12, até as 17h30");
  assert.equal(RV.textoPrazo(Object.assign({}, e, { prazo: "2026-12-12" })), "sábado, 12/12, até as 18h");
});

test("o tempo que falta: dias e horas, depois horas e minutos, e a cor sobe perto do prazo", () => {
  const limite = "2026-12-09T18:00:00-03:00";
  const falta = (agora) => RV.faltaParaOPrazo(limite, BRT(agora));
  assert.deepEqual([falta("2026-12-05T18:00:00").texto, falta("2026-12-05T18:00:00").nivel], ["Faltam 4 dias", "longe"]);
  assert.deepEqual([falta("2026-12-07T10:00:00").texto, falta("2026-12-07T10:00:00").nivel], ["Faltam 2 dias e 8 horas", "perto"]);
  assert.equal(falta("2026-12-08T17:00:00").texto, "Falta 1 dia e 1 hora");
  assert.deepEqual([falta("2026-12-08T19:00:00").texto, falta("2026-12-08T19:00:00").nivel], ["Faltam 23 horas", "urgente"]);
  assert.equal(falta("2026-12-09T16:15:00").texto, "Falta 1 hora e 45 minutos");
  assert.equal(falta("2026-12-09T17:20:00").texto, "Faltam 40 minutos");
  assert.equal(falta("2026-12-09T17:59:30").texto, "Falta 1 minuto", "arredonda para cima");
  assert.deepEqual([falta("2026-12-09T18:00:00").encerrado, falta("2026-12-09T18:00:00").nivel], [true, "encerrado"]);
  assert.equal(RV.faltaParaOPrazo("", Date.now()), null);
});

test("com o envio ligado, a aba é de todos e o sino avisa quem não é do RH (só do formulário, até o prazo)", () => {
  const antes = { visto: "", agora: BRT("2026-12-07T10:00:00") }, depois = { visto: "", agora: BRT("2026-12-09T18:01:00") };
  const daRevisao = (uid, envio, op) => N.notificacoesDe(contexto(uid, envio), uid, op).filter((n) => n.area === "Revisão de Progresso");
  // sem o envio: a Revisão segue só com o RH e as lideranças
  assert.equal(RV.paraOMembro(contexto("101"), "101"), false);
  assert.equal(daRevisao("101", null, antes).length, 0);
  // com o envio: o membro vê a aba e recebe um aviso, com o prazo
  assert.equal(RV.paraOMembro(contexto("101", ENVIO), "101"), true);
  const aviso = daRevisao("101", ENVIO, antes);
  assert.equal(aviso.length, 1);
  assert.deepEqual([aviso[0].titulo, aviso[0].texto, aviso[0].rota], ["Revisão de Progresso 360º: envie os seus anexos", "Prazo: quarta-feira, 09/12, até as 18h.", "#/revisao"]);
  // a liderança recebe o mesmo aviso, e não os do ciclo do app
  const daCarla = daRevisao("3", ENVIO, antes);
  assert.ok(daCarla.length === 1 && daCarla[0].id.indexOf("rev-envio-") === 0);
  assert.ok(daRevisao("3", null, antes).every((n) => n.id.indexOf("rev-envio-") < 0));
  // o RH continua com os avisos do ciclo do app, sem o do formulário
  assert.ok(daRevisao("6", ENVIO, antes).every((n) => n.id.indexOf("rev-envio-") < 0));
  // depois do prazo, o aviso sai do sino
  assert.equal(daRevisao("101", ENVIO, depois).length, 0);
});
