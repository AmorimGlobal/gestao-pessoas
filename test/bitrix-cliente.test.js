// Repositório do navegador (src/js/40-bitrix.js) com um BX24 falso por cima do Bitrix falso:
// descobre a estrutura pelo título, lê os campos e grava/lê um item com listas, pessoas e datas.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { provisionar } = require("../src/js/30-provision.js");
const { criarBitrixFalso } = require("./fake-bitrix.js");

/** BX24 mínimo: callMethod com paginação (more/next) e callBatch, respondendo pelo Bitrix falso */
function bx24Falso(chamar) {
  function resposta(metodo, params, cb) {
    chamar(metodo, params).then((r) => {
      cb({
        error: () => null, data: () => r.dados, answer: { next: r.proximo === null ? undefined : r.proximo },
        more: () => r.proximo !== null && r.proximo !== undefined,
        next: (cb2) => resposta(metodo, Object.assign({}, params, { start: r.proximo }), cb2),
      });
    }, (e) => {
      cb({ error: () => ({ ex: { error: "ERRO", error_description: e.message } }), data: () => null, more: () => false, answer: {} });
    });
  }
  return {
    init: (cb) => cb(), installFinish() {},
    appOption: { get: () => null, set: (k, v, cb) => cb && cb() },
    callMethod: (m, p, cb) => resposta(m, p, cb),
    callBatch(lote, cb) {
      const chaves = Object.keys(lote), saida = {};
      let faltam = chaves.length;
      chaves.forEach((k) => resposta(lote[k][0], lote[k][1], (r) => { saida[k] = r; if (--faltam === 0) cb(saida); }));
    },
  };
}

function carregarApp(chamar) {
  const janela = { console };
  janela.window = janela;
  janela.BX24 = bx24Falso(chamar);
  const ctx = vm.createContext(janela);
  for (const f of ["00-util.js", "10-calc.js", "20-schema.js", "30-provision.js", "35-registros.js", "40-bitrix.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", "js", f), "utf8"), ctx, { filename: f });
  }
  return janela.GP;
}

test("navegador: descobre os processos, grava e lê um item com lista, pessoa, data e vínculo ao membro", async () => {
  const bx = criarBitrixFalso({ tiposIniciais: [{ id: 13, entityTypeId: 1046, title: "Tickets - Amorim" }] });
  await provisionar({ chamar: bx.chamar });
  const GP = carregarApp(bx.chamar);
  const repo = GP.bitrix.criarRepositorio();
  const { origem, ausentes } = await repo.lerConfig();
  assert.equal(origem, "descoberta");
  assert.equal(ausentes.length, 0, ausentes.join(", ")); // (array de outro contexto do vm: deepEqual estrito compara o protótipo)

  const m = await repo.criar("membros", { titulo: "Ana Souza", responsavel: "100", estagio: "ATIVO", lideranca: "3", cidade: "Salvador (BA)", ingresso: "2026-01-12" });
  assert.equal(m.estagio, "ATIVO");
  assert.equal(m.cidade, "Salvador (BA)");
  assert.equal(m.lideranca, "3");
  assert.equal(m.ingresso, "2026-01-12");
  const f = await repo.criar("feedbacks", { titulo: "Reconhecimento", membroId: m.id, responsavel: "100", tipo: "Reconhecimento", data: "2026-10-01", retroativo: false });
  assert.equal(f.membroId, m.id);
  assert.equal(f.tipo, "Reconhecimento");
  assert.equal(f.retroativo, false);
  await repo.atualizar("membros", m.id, { cidade: "São Paulo (SP)" });
  assert.equal(m.aberto, false); // o app cria tudo fechado (opened = N)
  // "disponível para todos" (17/12/2026): quem acompanha um onboarding de outra área lê pelo item aberto
  bx.estado.chamadas.length = 0;
  const aberto = await repo.atualizar("membros", m.id, { aberto: true });
  assert.equal(aberto.aberto, true);
  const upd = bx.estado.chamadas.filter((x) => x.metodo === "crm.item.update").map((x) => x.params.fields);
  assert.equal(upd.length, 1);
  assert.equal(JSON.stringify(upd[0]), JSON.stringify({ opened: "Y" })); // só o opened, nada dos outros campos
  assert.equal((await repo.atualizar("membros", m.id, { aberto: false })).aberto, false);
  const lista = await repo.listar("membros");
  assert.equal(lista.length, 1);
  assert.equal(lista[0].cidade, "São Paulo (SP)");
  assert.equal(lista[0].estagioNome, "Ativo");
  // campos com número no nome: o Bitrix devolve ufCrm_<id>_DATA_1A1, e o app usa esse nome (upperName)
  const c = await repo.criar("ciclo", { titulo: "1:1", membroId: m.id, responsavel: "100", trimestre: "2026-T4", data1a1: "2026-10-22", comb1Texto: "Revisar o parecer", anterior1: "Cumprido" });
  assert.equal(c.data1a1, "2026-10-22");
  assert.equal(c.comb1Texto, "Revisar o parecer");
  assert.equal(c.anterior1, "Cumprido");
  assert.ok(repo.estrutura().ciclo.campos.data1a1.indexOf("ufCrm_") === 0, repo.estrutura().ciclo.campos.data1a1);
});

test("navegador: salvar a Configuração não faz as gravações seguintes perderem os campos (07/12/2026)", async () => {
  const bx = criarBitrixFalso({ tiposIniciais: [] });
  await provisionar({ chamar: bx.chamar });
  const GP = carregarApp(bx.chamar);
  const repo = GP.bitrix.criarRepositorio();
  const { config } = await repo.lerConfig();
  const lidas = () => bx.estado.chamadas.filter((c) => c.metodo === "crm.item.fields").length;
  const antes = lidas();
  // o "Salvar o envio" da Revisão: a mesma estrutura, mais uma chave
  await repo.salvarConfig(Object.assign({}, config, { revisaoEnvio: { formulario: "https://forms.exemplo/x" } }));
  assert.equal(lidas(), antes, "sem processo mudado, não relê nada");
  const m = await repo.criar("membros", { titulo: "Ana Souza", responsavel: "100", estagio: "ATIVO", cidade: "Salvador (BA)", ingresso: "2026-01-12" });
  assert.deepEqual([m.cidade, m.ingresso], ["Salvador (BA)", "2026-01-12"], "os campos personalizados foram gravados");
  // um processo com a configuração mudada é remontado e relê os campos dele
  const outra = JSON.parse(JSON.stringify(config));
  outra.processos.membros.atualizadoEm = "2026-12-07";
  await repo.salvarConfig(outra);
  assert.equal(lidas(), antes + 1);
  const m2 = await repo.criar("membros", { titulo: "Bruno Lima", responsavel: "101", estagio: "ATIVO", cidade: "São Paulo (SP)" });
  assert.equal(m2.cidade, "São Paulo (SP)");
});

test("navegador: o formulário cria o card de negócio com as listas pelo texto, os anexos e a origem", async () => {
  const bx = criarBitrixFalso({ camposNegocio: [
    { fieldName: "UF_CRM_OFF_MEMBRO", type: "string" },
    { fieldName: "UF_CRM_OFF_MOTIVO", type: "enumeration", items: [{ ID: "226203", VALUE: "Desempenho abaixo da média" }, { ID: "226183", VALUE: "Outro" }] },
    { fieldName: "UF_CRM_OFF_RISCOS", type: "enumeration", multiple: true, items: [{ ID: "226223", VALUE: "Clientes estratégicos" }, { ID: "226225", VALUE: "Projetos críticos" }] },
    { fieldName: "UF_CRM_OFF_ANEXOS", type: "file", multiple: true },
    { fieldName: "UF_CRM_OFF_DATA_DES", type: "date" },
  ] });
  const GP = carregarApp(bx.chamar);
  const repo = GP.bitrix.criarRepositorio();
  const n = await repo.criarNegocio({
    categoria: 79, titulo: "Encerramento · Igor Santos", responsavel: "4", restrito: true, origem: { sistema: "gestao-pessoas", id: "7" }, observadores: ["4"],
    campos: { UF_CRM_OFF_MEMBRO: "Igor Santos", UF_CRM_OFF_MOTIVO: "Desempenho abaixo da média", UF_CRM_OFF_RISCOS: ["Projetos críticos"], UF_CRM_OFF_ANEXOS: [["registro.pdf", "QUJD"]], UF_CRM_OFF_DATA_DES: "2026-10-30" },
  });
  assert.equal(n.estagio, "C79:NEW"); // sem estágio no pedido: a primeira etapa do funil
  const card = JSON.parse(JSON.stringify(bx.estado.negocios[0])); // (objeto de outro contexto do vm)
  assert.equal(card.title, "Encerramento · Igor Santos");
  assert.equal(card.categoryId, 79);
  assert.equal(card.assignedById, 4);
  assert.equal(card.opened, "N");
  assert.equal(card.originatorId, "gestao-pessoas");
  assert.equal(card.originId, "7");
  assert.deepEqual(card.observers, [4]); // quem pede segue vendo o card depois que ele passa ao RH
  assert.equal(card.ufCrmOffMembro, "Igor Santos");
  assert.equal(card.ufCrmOffMotivo, 226203); // o texto vira o ID da opção
  assert.deepEqual(card.ufCrmOffRiscos, [226225]);
  assert.deepEqual(card.ufCrmOffAnexos, [["registro.pdf", "QUJD"]]);
  assert.equal(card.ufCrmOffDataDes, "2026-10-30");
  // o histórico entra na timeline e depois o card passa para o RH
  await repo.comentarNegocio(n.id, "[B]Feedbacks SCI de Igor Santos[/B]");
  await repo.passarNegocio(n.id, "16117");
  assert.equal(bx.estado.negocios[0].assignedById, 16117);
  assert.equal(bx.estado.comentarios[0].ENTITY_TYPE, "deal");
  assert.equal(bx.estado.comentarios[0].ENTITY_ID, Number(n.id));
  // a leitura dos campos do negócio é uma só (é grande no portal: 800 campos)
  assert.equal(bx.estado.chamadas.filter((c) => c.metodo === "crm.item.fields").length, 1);
  // opção ou campo que o Bitrix não tem: nada é criado, e a mensagem diz o quê
  await assert.rejects(repo.criarNegocio({ categoria: 79, titulo: "x", responsavel: "4", campos: { UF_CRM_OFF_MOTIVO: "Motivo novo", UF_CRM_OFF_XYZ: "a" } }),
    (e) => /opção "Motivo novo" em UF_CRM_OFF_MOTIVO/.test(e.descricao) && /campo UF_CRM_OFF_XYZ/.test(e.descricao));
  assert.equal(bx.estado.negocios.length, 1);
});

test("navegador: a promoção nasce na etapa pedida, e a decisão grava campos, etapa e responsável numa chamada", async () => {
  const bx = criarBitrixFalso({ camposNegocio: [
    { fieldName: "UF_CRM_PR_MEMBRO", type: "employee" }, { fieldName: "UF_CRM_PR_NIVEL", type: "string" },
    { fieldName: "UF_CRM_PR_COORD_DEC", type: "string" }, { fieldName: "UF_CRM_PR_COORD_EM", type: "date" },
  ] });
  const GP = carregarApp(bx.chamar);
  const repo = GP.bitrix.criarRepositorio();
  // pedida pela coordenação: já nasce em "Em análise", restrita, com a coordenação e a liderança como observadoras
  const n = await repo.criarNegocio({ categoria: 77, titulo: "Promoção · Ana Ribeiro", responsavel: "2", estagio: "C77:PREPARATION", restrito: true,
    observadores: ["2", "3"], origem: { sistema: "gestao-pessoas", id: "1" }, campos: { UF_CRM_PR_MEMBRO: 100, UF_CRM_PR_NIVEL: "Analista III" } });
  assert.equal(n.estagio, "C77:PREPARATION");
  let card = JSON.parse(JSON.stringify(bx.estado.negocios[0]));
  assert.equal(card.opened, "N");
  assert.deepEqual(card.observers, [2, 3]);
  assert.equal(card.ufCrmPrMembro, 100);
  // a decisão: campos, etapa e o novo responsável no mesmo crm.item.update
  const antes = bx.estado.chamadas.length;
  await repo.atualizarNegocio(n.id, { campos: { UF_CRM_PR_COORD_DEC: "Aprovada", UF_CRM_PR_COORD_EM: "2026-10-08" }, estagio: "C77:WON", responsavel: "6" });
  const novas = bx.estado.chamadas.slice(antes).filter((c) => c.metodo === "crm.item.update");
  assert.equal(novas.length, 1);
  card = JSON.parse(JSON.stringify(bx.estado.negocios[0]));
  assert.equal(card.stageId, "C77:WON");
  assert.equal(card.assignedById, 6);
  assert.equal(card.ufCrmPrCoordDec, "Aprovada");
  assert.equal(card.ufCrmPrCoordEm, "2026-10-08");
  // sem responsável no pedido: o responsável não muda
  await repo.atualizarNegocio(n.id, { campos: {}, estagio: "C77:LOSE" });
  assert.equal(bx.estado.negocios[0].assignedById, 6);
  assert.equal(bx.estado.negocios[0].stageId, "C77:LOSE");
  // campo que o portal ainda não tem (estrutura não criada): nada é gravado, e a mensagem diz qual
  await assert.rejects(repo.atualizarNegocio(n.id, { campos: { UF_CRM_PR_RH_DEC: "Aprovada" }, estagio: "C77:WON" }), (e) => /campo UF_CRM_PR_RH_DEC/.test(e.descricao));
  assert.equal(bx.estado.negocios[0].stageId, "C77:LOSE");
});

test("departamento com o chefe tirado (UF_HEAD \"0\", 09/12/2026): fica sem chefe, no navegador e no servidor", async () => {
  // department.update com UF_HEAD 0 deixa o "0" no department.get; lido como pessoa, a sincronização gravou "0" como liderança direta
  const deps = [{ ID: "497", NAME: "EUA+", PARENT: "1", UF_HEAD: "7" }, { ID: "525", NAME: "Desenvolvimento", PARENT: "497", UF_HEAD: "0" }, { ID: "685", NAME: "Elaboração", PARENT: "525" }];
  const bx = criarBitrixFalso({ tiposIniciais: [], departamentos: deps });
  const GP = carregarApp(bx.chamar);
  const lidos = await GP.bitrix.criarRepositorio().departamentos();
  assert.deepEqual(Array.from(lidos, (d) => [d.id, d.chefe]), [["497", "7"], ["525", ""], ["685", ""]]);
  const { departamentoDoBitrix } = require("../lib/bitrix-servidor.js");
  assert.deepEqual(deps.map(departamentoDoBitrix).map((d) => d.chefe), ["7", "", ""]);
  // quem está em Elaboração (e em EUA+) sobe até a chefe de EUA+
  const dom = require("../src/js/50-dominio.js");
  const idx = {};
  deps.map(departamentoDoBitrix).forEach((d) => { idx[d.id] = d; });
  assert.equal(dom.liderancaNaEstrutura(idx, "50", ["497", "685"]).id, "7");
});
