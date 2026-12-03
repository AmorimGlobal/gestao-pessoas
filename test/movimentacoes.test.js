// Movimentações (gestão unificada do RH, 03/12/2026): src/js/59-movimentacoes.js e a leitura do funil HR | CONTRATOS
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const M = require("../src/js/59-movimentacoes.js");
const { criarRepositorioDemo } = require("../src/js/45-demo.js");

const C = M.CAMPOS;
const HOJE = "2026-12-03";
const ETAPAS = [
  { id: "C7:NEW", nome: "Contratação do Funcionário", semantica: "" }, { id: "C7:UC_2FKXV9", nome: "Onboarding", semantica: "" },
  { id: "C7:3", nome: "Funcionário em atuação", semantica: "" }, { id: "C7:UC_1CQK32", nome: "ACADEMY - Ativos", semantica: "" },
  { id: "C7:WON", nome: "Contratado", semantica: "S" }, { id: "C7:LOSE", nome: "Desligamentos", semantica: "F" },
  { id: "C7:15", nome: "Banido", semantica: "F" }, { id: "C7:UC_OPWR3I", nome: "Processo Cancelado", semantica: "F" },
];
const card = (id, titulo, etapa, extra) => Object.assign({ ID: id, TITLE: titulo, STAGE_ID: etapa, DATE_CREATE: "2025-01-01T10:00:00+03:00" }, extra || {});
const membro = (id, uid, nome, extra) => Object.assign({ id, titulo: nome, responsavel: uid, estagio: "ATIVO", nivel: "", senioridade: "", funcao: "", contrato: "", ingresso: "", carreira: "", negocioContrato: "" }, extra || {});

test("dinheiro: lê os formatos do funil e escreve por extenso", () => {
  assert.equal(M.valorDinheiro("R$9.999,99"), 9999.99);
  assert.equal(M.valorDinheiro("R$ 3.500,00"), 3500);
  assert.equal(M.valorDinheiro("3500"), 3500);
  assert.equal(M.valorDinheiro("2.500"), 2500);
  assert.equal(M.valorDinheiro("3500.50"), 3500.5);
  assert.equal(M.valorDinheiro("1300 (Hum mil e trezentos reais)"), 1300);
  assert.equal(M.valorDinheiro("R$ 1 300,00"), 1300);
  assert.equal(M.valorDinheiro("a combinar"), null);
  assert.equal(M.fmtReais(3500), "R$ 3.500,00");
  assert.equal(M.fmtReais(1234567.8, false), "R$1.234.567,80");
  assert.equal(M.porExtenso(3500), "três mil e quinhentos reais");
  assert.equal(M.porExtenso(1350), "mil trezentos e cinquenta reais");
  assert.equal(M.porExtenso(1300.5), "mil e trezentos reais e cinquenta centavos");
  assert.equal(M.porExtenso(2001), "dois mil e um reais");
  assert.equal(M.porExtenso(100), "cem reais");
  assert.equal(M.porExtenso(1), "um real");
  assert.equal(M.porExtenso(0.01), "um centavo");
  assert.equal(M.porExtenso(15999.99), "quinze mil novecentos e noventa e nove reais e noventa e nove centavos");
  assert.equal(M.porExtenso(1200000), "um milhão e duzentos mil reais");
  assert.equal(M.porExtenso(2000000), "dois milhões de reais");
});

test("etapas do HR | CONTRATOS: ACADEMY e cancelado ficam de fora; as perdidas são saídas", () => {
  assert.equal(M.tipoDaEtapa(ETAPAS[3]), "fora");
  assert.equal(M.tipoDaEtapa(ETAPAS[7]), "fora");
  assert.equal(M.tipoDaEtapa(ETAPAS[5]), "saida");
  assert.equal(M.tipoDaEtapa(ETAPAS[6]), "saida");
  assert.equal(M.tipoDaEtapa(ETAPAS[2]), "ativa");
  assert.equal(M.contratoDoMembro("Estágio Profissional"), "Estágio");
  assert.equal(M.contratoDoMembro("PJ"), "PJ");
  assert.equal(M.contratoDoMembro("CLT"), "");
});

function cenario() {
  const negocios = [
    card("1", "Ana  Souza", "C7:3", { [C.entrada]: "2024-03-11T03:00:00+03:00", [C.vinculo]: "Associado", [C.salario]: "R$4.200,00" }),
    // foi estagiário e voltou como PJ: dois cards com o mesmo título
    card("2", "Otávio Ramos", "C7:LOSE", { [C.entrada]: "2023-02-01", [C.saida]: "2024-12-20", [C.vinculo]: "Estágio Profissional", [C.tipoSaida]: "Voluntário", [C.motivoSaida]: "Jornada Acadêmica", [C.bolsa]: "1100 (Hum mil e cem reais)" }),
    card("3", "Otávio Ramos", "C7:3", { [C.entrada]: "2025-01-13", [C.vinculo]: "PJ", [C.salario]: "3900" }),
    card("4", "Kátia Freire Moraes", "C7:3", { [C.entrada]: "2023-09-11", [C.vinculo]: "Estágio Profissional", [C.bolsa]: "R$ 1.300,00 (Mil e trezentos reais)" }),
    card("5", "Paulo Viana", "C7:LOSE", { [C.entrada]: "2022-05-02", [C.saida]: "2026-08-29", [C.tipoSaida]: "Involuntário", [C.motivoSaida]: "Corte de Custos" }),
    card("6", "Bianca Reis", "C7:15", { [C.entrada]: "2024-04-01" }), // saiu sem data no card
    card("7", "Aluno", "C7:UC_1CQK32"), // ACADEMY: fora
    card("8", "Rodrigo Nunes", "C7:3", { [C.entrada]: "2026-09-01", [C.vinculo]: "PJ" }), // não está no app
    card("9", "Carlos Lima", "C7:3", { [C.entrada]: "2025-06-02" }), // o RH ligou à mão ao membro "Carlos Eduardo"
    card("10", "Gustavo Pereira", "C7:NEW", { [C.entrada]: "2026-12-14" }), // entra daqui a pouco
    card("11", "Ana Souza", "C7:LOSE", { [C.entrada]: "2020-01-06", [C.saida]: "2021-02-01" }), // a mesma pessoa, antes
  ];
  const membros = [
    membro("1", "100", "Ana Souza", { nivel: "Analista II", senioridade: "Pleno", funcao: "Imigração · Analista", carreira: "2025-12-15 · de Analista I para Analista II" }),
    membro("2", "101", "Otávio Ramos"),
    membro("3", "102", "Kátia Moraes"),
    membro("4", "103", "Nina Barbosa", { ingresso: "2020-11-16" }), // sem card
    membro("5", "104", "Carlos Eduardo", { negocioContrato: "9" }),
    membro("6", "105", "Gustavo Pereira", { estagio: "NEW" }),
    membro("7", "106", "Conta Genérica", { estagio: "FAIL" }),
    membro("8", "107", "Paulo Viana", { estagio: "SUCCESS" }),
  ];
  const promocoes = [{ id: "9011", membroId: "2", nivelAtual: "Analista I", nivel: "Analista II", senioridade: "Pleno", cargo: "", vigencia: "2026-11-01", reajuste: "Faixa do Analista II" }];
  const movimentacoes = [{ id: "50", membroId: "1", tipo: "Alteração salarial", vigencia: "2026-04-01", salarioDe: "R$ 3.800,00", salarioPara: "R$ 4.200,00", motivoSalario: "Reajuste anual", autor: "6", cardAtualizado: true, negocioId: "1" }];
  return M.montar({ negocios, etapas: ETAPAS, membros, nomeDe: (m) => m.titulo, promocoes, movimentacoes, hoje: HOJE });
}

test("montar: junta os cards por pessoa e liga ao Membros pelo campo e pelo nome", () => {
  const r = cenario();
  const p = (chave) => r.porChave[chave];
  // Ana: dois cards (um antigo), ligada pelo nome; o contrato atual é o em andamento
  assert.equal(p("m1").negocios.length, 2);
  assert.equal(p("m1").atual.id, "1");
  assert.equal(p("m1").ligadoPor, "nome");
  assert.equal(p("m1").entrada, "2024-03-11");
  assert.equal(p("m1").primeiraEntrada, "2020-01-06");
  assert.equal(p("m1").salario.valor, 4200);
  // Otávio: estágio encerrado + PJ em andamento
  assert.equal(p("m2").atual.id, "3");
  assert.equal(p("m2").vinculo, "PJ");
  assert.equal(p("m2").situacao, "ativo");
  // Kátia: outro sobrenome no card, achada pelo primeiro e último nome; estágio guarda a bolsa
  assert.equal(p("m3").atual.id, "4");
  assert.equal(p("m3").salario.campo, "bolsa");
  assert.equal(p("m3").salario.valor, 1300);
  // Carlos: o RH ligou à mão
  assert.equal(p("m5").atual.id, "9");
  assert.equal(p("m5").ligadoPor, "card");
  // Nina: sem card, entra pelo cadastro do app
  assert.equal(p("m4").atual, null);
  assert.equal(p("m4").eventos[0].origem, "membros");
  // Gustavo: entrada futura = em contratação
  assert.equal(p("m6").situacao, "contratacao");
  // Paulo saiu (item Encerrado no app, ligado pelo nome exato)
  assert.equal(p("m8").situacao, "saiu");
  assert.equal(p("m8").saida, "2026-08-29");
  // fora: ACADEMY e o item arquivado
  assert.ok(!r.pessoas.some((x) => x.nome === "Aluno" || x.nome === "Conta Genérica"));
  // avisos para o RH conferir
  assert.deepEqual(r.avisos.cardsSemPessoa.map((x) => x.nome), ["Rodrigo Nunes"]);
  assert.deepEqual(r.avisos.pessoasSemCard.map((x) => x.nome), ["Nina Barbosa"]);
});

test("montar: a linha do tempo tem entradas, saídas, a promoção aprovada e o que o RH registrou", () => {
  const r = cenario();
  const ana = r.porChave.m1.eventos.map((e) => e.tipo + " " + e.data);
  assert.deepEqual(ana, ["Entrada 2020-01-06", "Saída 2021-02-01", "Entrada 2024-03-11", "Alteração salarial 2026-04-01"]);
  const ot = r.porChave.m2.eventos;
  assert.deepEqual(ot.map((e) => e.tipo), ["Entrada", "Saída", "Entrada", "Promoção"]);
  assert.equal(ot[1].voluntaria, true);
  assert.equal(ot[3].origem, "promocao");
  assert.equal(ot[3].para, "Analista II · Pleno");
  const bianca = r.pessoas.find((x) => x.nome === "Bianca Reis");
  assert.equal(bianca.situacao, "saiu");
  assert.equal(bianca.eventos[1].tipo, "Saída");
  assert.equal(bianca.eventos[1].data, "");
  // a lista geral vem do mais novo, e as sem data no fim
  assert.equal(r.eventos[0].data, "2026-12-14");
  assert.equal(r.eventos[0].prevista, true);
  assert.equal(r.eventos[r.eventos.length - 1].data, "");
});

test("resumo do ano: sem datas futuras nem saídas sem data", () => {
  const r = cenario();
  const a = M.resumo(r, "2026");
  assert.equal(a.entradas, 1); // Rodrigo (o Gustavo ainda não entrou)
  assert.equal(a.saidas, 1);
  assert.equal(a.involuntarias, 1);
  assert.equal(a.promocoes, 1);
  assert.equal(a.salariais, 1);
  assert.equal(a.saidasSemData, 1);
  assert.deepEqual(a.motivos, [{ motivo: "Corte de Custos", n: 1 }]);
  // ativos: Ana, Otávio, Kátia, Nina, Carlos e Rodrigo (Gustavo em contratação; Paulo e Bianca saíram)
  assert.equal(a.ativos, 6);
  assert.deepEqual(M.anos(r).slice(0, 3), ["2026", "2025", "2024"]);
  assert.equal(M.resumo(r, "").saidas, 3);
  assert.equal(M.tempoDeCasa("2024-03-11", HOJE), "2 anos e 8 meses");
});

test("registrar: confere o formulário", () => {
  const r = cenario();
  const ana = r.porChave.m1;
  assert.deepEqual(M.conferirRegistro({ tipo: "Alteração salarial", vigencia: "2026-12-01" }, ana), ["Informe o salário novo."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Alteração salarial", vigencia: "2026-12-01", salarioPara: "muito" }, ana), ["O salário novo não é um valor em reais (ex.: R$ 3.500,00)."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Promoção", vigencia: "" }, ana), ["Informe a data em que vale.", "Informe o nível novo."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Outra", vigencia: "2026-12-01", observacao: "Mudou de cidade" }, ana), []);
  assert.ok(M.conferirRegistro({ tipo: "Promoção", vigencia: "2026-12-01", para: "X" }, r.pessoas.find((x) => x.nome === "Rodrigo Nunes"))[0].indexOf("Membros") > 0);
});

test("registrar: o reajuste vai para o card (número e extenso) e nunca para o Membros", () => {
  const r = cenario();
  const ana = r.porChave.m1;
  const v = M.valoresAtuais(ana, "Alteração salarial");
  assert.equal(v.salarioDe, "R$ 4.200,00");
  const pl = M.planoRegistro({ pessoa: ana, autor: { id: "6", nome: "Helena Costa" }, hoje: HOJE,
    dados: { tipo: "Alteração salarial", vigencia: "2026-12-01", salarioDe: v.salarioDe, salarioPara: "4.500", motivoSalario: "Mérito", atualizarCard: true, atualizarMembro: true } });
  assert.equal(pl.item.titulo, "Alteração salarial · Ana Souza");
  assert.equal(pl.item.membroId, "1");
  assert.equal(pl.item.responsavel, "6");
  assert.equal(pl.item.salarioPara, "R$ 4.500,00");
  assert.equal(pl.item.negocioId, "1");
  assert.deepEqual(pl.negocio.campos, { [C.salario]: "R$4.500,00", [C.salarioExtenso]: "quatro mil e quinhentos reais" });
  assert.match(pl.negocio.comentario, /Salário: R\$ 4\.200,00 → R\$ 4\.500,00 \(Mérito\)/);
  assert.match(pl.negocio.comentario, /Por Helena Costa em 03\/12\/2026\./);
  assert.equal(pl.membro, null);
  // sem marcar "atualizar o card": só a movimentação
  assert.equal(M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Alteração salarial", vigencia: "2026-12-01", salarioPara: "4500" } }).negocio, null);
});

test("registrar: estágio grava a bolsa; mudar para PJ grava o vínculo, o salário e o contrato do membro", () => {
  const r = cenario();
  const katia = r.porChave.m3;
  const bolsa = M.planoRegistro({ pessoa: katia, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Alteração salarial", vigencia: "2026-12-01", salarioPara: "1500", atualizarCard: true } });
  assert.deepEqual(bolsa.negocio.campos, { [C.bolsa]: "R$1.500,00 (Mil e quinhentos reais)" });
  const pj = M.planoRegistro({ pessoa: katia, autor: { id: "6" }, hoje: HOJE,
    dados: { tipo: "Mudança de vínculo", vigencia: "2026-12-01", de: "Estágio Profissional", para: "PJ", salarioPara: "R$ 3.000,00", atualizarCard: true, atualizarMembro: true } });
  assert.deepEqual(pj.negocio.campos, { [C.salario]: "R$3.000,00", [C.salarioExtenso]: "três mil reais", [C.vinculo]: "PJ" });
  assert.deepEqual(pj.membro, { contrato: "PJ" });
  assert.match(pj.negocio.comentario, /Vínculo: Estágio Profissional → PJ\./);
});

test("registrar: a promoção atualiza nível, senioridade, função e a aba Carreira do membro", () => {
  const r = cenario();
  const ana = r.porChave.m1;
  assert.equal(M.valoresAtuais(ana, "Promoção").de, "Analista II");
  const pl = M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE,
    dados: { tipo: "Promoção", vigencia: "2026-12-01", de: "Analista II", para: "Analista III", senioridade: "Sênior", funcao: "Coordenação de vistos", atualizarCard: true, atualizarMembro: true } });
  assert.equal(pl.negocio, null); // sem salário novo, nada muda no card
  assert.deepEqual(pl.membro, {
    nivel: "Analista III", senioridade: "Sênior", funcao: "Coordenação de vistos",
    carreira: "2025-12-15 · de Analista I para Analista II\n2026-12-01 · de Analista II para Analista III (Coordenação de vistos) · promoção registrada pelo RH",
  });
  const funcao = M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Mudança de função ou área", vigencia: "2026-12-01", de: "Imigração · Analista", para: "Negócios · Analista", atualizarMembro: true } });
  assert.equal(funcao.membro.funcao, "Negócios · Analista");
  assert.match(funcao.membro.carreira, /função: de Imigração · Analista para Negócios · Analista · registrada pelo RH$/);
});

test("CSV: uma linha por movimentação, com o salário e a origem", () => {
  const r = cenario();
  const l = M.linhasCsv(r.porChave.m1.eventos);
  assert.equal(l.length, 4);
  assert.equal(l[3]["Salário novo"], "R$ 4.200,00");
  assert.equal(l[3]["Origem"], "Registrada pelo RH no app");
  assert.equal(l[0]["Origem"], "HR | CONTRATOS");
});

test("demonstração: o funil de contratos casa com os membros da demonstração", async () => {
  const repo = criarRepositorioDemo({ papel: "rh", atrasoMs: 0 });
  const d = await repo.contratos(7);
  const registros = await repo.listarTodos();
  const r = M.montar({ negocios: d.negocios, etapas: d.etapas, membros: registros.membros, nomeDe: (m) => m.titulo, promocoes: [], movimentacoes: registros.movimentacoes, hoje: repo.hoje });
  assert.deepEqual(r.avisos.cardsSemPessoa.map((x) => x.nome), ["Rodrigo Nunes"]);
  assert.deepEqual(r.avisos.pessoasSemCard.map((x) => x.nome), ["Nina Barbosa"]);
  const kat = r.pessoas.find((x) => x.nome === "Kátia Moraes");
  assert.equal(kat.atual.id, "7009");
  assert.equal(r.pessoas.find((x) => x.nome === "Ana Ribeiro").eventos.filter((e) => e.origem === "app").length, 2);
  // o RH registra: o card da demonstração recebe o salário
  await repo.atualizarNegocio("7001", { campos: { [C.salario]: "R$4.500,00" } });
  assert.equal((await repo.contratos(7)).negocios.find((n) => n.ID === "7001")[C.salario], "R$4.500,00");
});

test("navegador: lê o HR | CONTRATOS sem os dados pessoais e com as listas pelo texto", async () => {
  const pedidos = [];
  const respostas = {
    "crm.dealcategory.stage.list": [{ STATUS_ID: "C7:3", NAME: "Funcionário em atuação", SORT: 30 }, { STATUS_ID: "C7:WON", NAME: "Contratado", SORT: 60, SEMANTICS: "S" },
      { STATUS_ID: "C7:LOSE", NAME: "Desligamentos", SORT: 70, SEMANTICS: "F" }],
    "crm.deal.list": [{ ID: "1", TITLE: "Ana", STAGE_ID: "C7:LOSE", [C.vinculo]: "45", [C.tipoSaida]: "12", [C.motivoSaida]: "99" }],
    "crm.deal.fields": { [C.vinculo]: { items: [{ ID: "44", VALUE: "Estágio Profissional" }, { ID: "45", VALUE: "PJ" }] }, [C.tipoSaida]: { items: [{ ID: "12", VALUE: "Voluntário" }] } },
  };
  const janela = { console };
  janela.window = janela;
  janela.BX24 = {
    callMethod(m, p, cb) {
      pedidos.push({ m, p });
      cb({ error: () => null, data: () => respostas[m], more: () => false, answer: {} });
    },
  };
  const ctx = vm.createContext(janela);
  for (const f of ["00-util.js", "10-calc.js", "20-schema.js", "30-provision.js", "35-registros.js", "40-bitrix.js", "59-movimentacoes.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", "js", f), "utf8"), ctx, { filename: f });
  }
  const repo = janela.GP.bitrix.criarRepositorio();
  const d = await repo.contratos(7);
  const lista = pedidos.find((x) => x.m === "crm.deal.list").p;
  assert.equal(lista.filter.CATEGORY_ID, 7);
  // CPF, RG, endereço e nascimento nunca são pedidos
  ["UF_CRM_1709728855977", "UF_CRM_1709728534198", "UF_CRM_1709728874888", "UF_CRM_1709732254134", "*", "UF_*"].forEach((k) => assert.ok(lista.select.indexOf(k) < 0, k));
  assert.equal(d.negocios[0][C.vinculo], "PJ");
  assert.equal(d.negocios[0][C.tipoSaida], "Voluntário");
  assert.equal(d.negocios[0][C.motivoSaida], "99"); // opção que o Bitrix não devolveu fica como veio
  assert.deepEqual(Array.from(d.opcoesVinculo), ["Estágio Profissional", "PJ"]);
  assert.equal(d.etapas.find((e) => e.id === "C7:LOSE").semantica, "F");
});
