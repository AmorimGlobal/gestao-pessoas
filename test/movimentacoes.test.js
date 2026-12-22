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
  assert.deepEqual(ot[3].mud.nivel, { de: "Analista I", para: "Analista II" });
  assert.deepEqual(M.descreverMudancas(ot[3]), ["nível: Analista I → Analista II", "senioridade: Pleno"]);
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
  const sal = { tipo: "Alteração salarial", vigencia: "2026-12-01", m_salario: true, salarioDe: "R$ 4.200,00" };
  assert.deepEqual(M.conferirRegistro(sal, ana), ["Informe o salário novo."]);
  assert.deepEqual(M.conferirRegistro(Object.assign({}, sal, { salarioPara: "muito" }), ana), ["O salário novo não é um valor em reais (ex.: R$ 3.500,00)."]);
  assert.deepEqual(M.conferirRegistro(Object.assign({}, sal, { salarioPara: "4200" }), ana), ["O salário novo é igual ao atual."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Alteração salarial", vigencia: "2026-12-01" }, ana), ["Marque o que muda."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Alteração salarial", vigencia: "2026-12-01", m_vinculo: true, vinculoDe: "Associado", vinculoPara: "PJ" }, ana),
    ["Uma alteração salarial precisa do salário novo: marque o salário."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Promoção", vigencia: "", m_nivel: true }, ana), ["Informe a data em que vale.", "Informe o nível novo."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Promoção", vigencia: "2026-12-01", m_salario: true, salarioPara: "5000" }, ana), ["Uma promoção muda o nível ou a função: marque um dos dois."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Promoção", vigencia: "2026-12-01", m_nivel: true, nivelDe: "Analista II", nivelPara: "Analista II", senioridadeDe: "Pleno", senioridade: "Pleno" }, ana),
    ["O nível e a senioridade novos são iguais aos atuais."]);
  // só a senioridade muda: vale
  assert.deepEqual(M.conferirRegistro({ tipo: "Promoção", vigencia: "2026-12-01", m_nivel: true, nivelDe: "Analista II", nivelPara: "Analista II", senioridadeDe: "Pleno", senioridade: "Sênior" }, ana), []);
  // "Outro" na lista de níveis: vale o digitado
  assert.deepEqual(M.conferirRegistro({ tipo: "Promoção", vigencia: "2026-12-01", m_nivel: true, nivelPara: M.OUTRO_NIVEL, nivelParaOutro: "" }, ana), ["Informe o nível novo."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Mudança de vínculo", vigencia: "2026-12-01", m_vinculo: true, vinculoDe: "PJ", vinculoPara: "PJ" }, ana), ["O vínculo novo é igual ao atual."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Mudança de função ou área", vigencia: "2026-12-01", m_funcao: true }, ana), ["Informe a função ou a área nova."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Outra", vigencia: "2026-12-01" }, ana), ["Descreva o que mudou."]);
  assert.deepEqual(M.conferirRegistro({ tipo: "Outra", vigencia: "2026-12-01", observacao: "Mudou de cidade" }, ana), []);
  assert.ok(M.conferirRegistro({ tipo: "Promoção", vigencia: "2026-12-01", m_nivel: true, nivelPara: "X" }, r.pessoas.find((x) => x.nome === "Rodrigo Nunes"))[0].indexOf("Membros") > 0);
});

test("reajuste: o valor pelo % e o % pelo valor", () => {
  assert.equal(M.lerPct("10"), 10);
  assert.equal(M.lerPct("7,5%"), 7.5);
  assert.equal(M.lerPct(" -3 "), -3);
  assert.equal(M.lerPct("muito"), null);
  assert.equal(M.aplicarPct("R$ 3.800,00", 10), 4180);
  assert.equal(M.aplicarPct(3333.33, 7.5), 3583.33);
  assert.equal(M.aplicarPct("", 10), null);
  assert.equal(M.fmtPct(10), "+10%");
  assert.equal(M.fmtPct(10.456), "+10,5%");
  assert.equal(M.fmtPct(-5), "-5%");
  assert.equal(M.textoReajuste("R$ 3.800,00", "4.180"), "+ R$ 380,00 (+10%)");
  assert.equal(M.textoReajuste(4000, 3800), "- R$ 200,00 (-5%)");
  assert.equal(M.textoReajuste("", 3800), "");
});

test("registrar: o reajuste vai para o card (número e extenso) e nunca para o Membros", () => {
  const r = cenario();
  const ana = r.porChave.m1;
  const v = M.valoresAtuais(ana, "Alteração salarial");
  assert.equal(v.salarioDe, "R$ 4.200,00");
  const pl = M.planoRegistro({ pessoa: ana, autor: { id: "6", nome: "Helena Costa" }, hoje: HOJE,
    dados: { tipo: "Alteração salarial", vigencia: "2026-12-01", m_salario: true, salarioDe: v.salarioDe, salarioPara: "4.500", motivoSalario: "Mérito", atualizarCard: true, atualizarMembro: true } });
  assert.equal(pl.item.titulo, "Alteração salarial · Ana Souza");
  assert.equal(pl.item.membroId, "1");
  assert.equal(pl.item.responsavel, "6");
  assert.equal(pl.item.salarioPara, "R$ 4.500,00");
  assert.equal(pl.item.negocioId, "1");
  assert.deepEqual(pl.negocio.campos, { [C.salario]: "R$4.500,00", [C.salarioExtenso]: "quatro mil e quinhentos reais" });
  assert.match(pl.negocio.comentario, /Salário: R\$ 4\.200,00 → R\$ 4\.500,00 \(\+7,1%, Mérito\)/);
  assert.match(pl.negocio.comentario, /Por Helena Costa em 03\/12\/2026\./);
  assert.equal(pl.membro, null);
  // sem marcar "atualizar o card": só a movimentação
  assert.equal(M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Alteração salarial", vigencia: "2026-12-01", m_salario: true, salarioPara: "4500" } }).negocio, null);
  // o grupo desmarcado não grava (o salário digitado e depois desmarcado fica de fora)
  const semSal = M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Outra", vigencia: "2026-12-01", salarioPara: "4500", observacao: "x", atualizarCard: true } });
  assert.equal(semSal.item.salarioPara, "");
  assert.equal(semSal.negocio, null);
});

test("registrar: estágio grava a bolsa; mudar para PJ grava o vínculo, o salário e o contrato do membro", () => {
  const r = cenario();
  const katia = r.porChave.m3;
  const bolsa = M.planoRegistro({ pessoa: katia, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Alteração salarial", vigencia: "2026-12-01", m_salario: true, salarioPara: "1500", atualizarCard: true } });
  assert.deepEqual(bolsa.negocio.campos, { [C.bolsa]: "R$1.500,00 (Mil e quinhentos reais)" });
  const pj = M.planoRegistro({ pessoa: katia, autor: { id: "6" }, hoje: HOJE,
    dados: { tipo: "Mudança de vínculo", vigencia: "2026-12-01", m_vinculo: true, m_salario: true, vinculoDe: "Estágio Profissional", vinculoPara: "PJ", salarioPara: "R$ 3.000,00", atualizarCard: true, atualizarMembro: true } });
  assert.deepEqual(pj.negocio.campos, { [C.salario]: "R$3.000,00", [C.salarioExtenso]: "três mil reais", [C.vinculo]: "PJ" });
  assert.deepEqual(pj.membro, { contrato: "PJ", carreira: "2026-12-01 · vínculo: de Estágio Profissional para PJ · mudança de vínculo registrada pelo RH" });
  assert.match(pj.negocio.comentario, /Vínculo: Estágio Profissional → PJ\./);
});

test("registrar: a promoção atualiza nível, senioridade, função e a aba Carreira do membro", () => {
  const r = cenario();
  const ana = r.porChave.m1;
  const NIVEIS = ["Analista I", "Analista II", "Analista III", "Especialista"];
  assert.equal(M.valoresAtuais(ana, "Promoção", NIVEIS).nivelDe, "Analista II");
  assert.equal(M.valoresAtuais(ana, "Promoção", NIVEIS).nivelPara, "Analista III"); // o seguinte na lista
  assert.equal(M.valoresAtuais(ana, "Alteração salarial", NIVEIS).nivelPara, "");
  assert.equal(M.proximoNivel("especialista", NIVEIS), "");
  assert.equal(M.proximoNivel("Diretor", NIVEIS), "");
  const pl = M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE,
    dados: { tipo: "Promoção", vigencia: "2026-12-01", m_nivel: true, m_funcao: true, nivelDe: "Analista II", nivelPara: "Analista III", senioridadeDe: "Pleno", senioridade: "Sênior",
      funcaoDe: "Imigração · Analista", funcao: "Coordenação de vistos", atualizarCard: true, atualizarMembro: true } });
  assert.equal(pl.negocio, null); // sem salário nem vínculo, nada muda no card
  assert.deepEqual(pl.membro, {
    nivel: "Analista III", senioridade: "Sênior", funcao: "Coordenação de vistos",
    carreira: "2025-12-15 · de Analista I para Analista II\n2026-12-01 · de Analista II para Analista III, Sênior (Coordenação de vistos) · promoção registrada pelo RH",
  });
  const funcao = M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Mudança de função ou área", vigencia: "2026-12-01", m_funcao: true, funcaoDe: "Imigração · Analista", funcao: "Negócios · Analista", atualizarMembro: true } });
  assert.equal(funcao.membro.funcao, "Negócios · Analista");
  assert.match(funcao.membro.carreira, /função: de Imigração · Analista para Negócios · Analista · mudança de função ou área registrada pelo RH$/);
  // "Outro" na lista: grava o nível digitado
  const outro = M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE, dados: { tipo: "Promoção", vigencia: "2026-12-01", m_nivel: true, nivelPara: M.OUTRO_NIVEL, nivelParaOutro: " Consultor  Sênior " } });
  assert.equal(outro.item.nivelPara, "Consultor Sênior");
});

test("registro completo: promoção com salário e vínculo novos de uma vez", () => {
  const r = cenario();
  const ana = r.porChave.m1;
  const pl = M.planoRegistro({ pessoa: ana, autor: { id: "6", nome: "Helena Costa" }, hoje: HOJE,
    dados: { tipo: "Promoção", vigencia: "2027-01-01", m_nivel: true, m_salario: true, m_vinculo: true, nivelDe: "Analista II", nivelPara: "Especialista", senioridadeDe: "Pleno", senioridade: "Pleno",
      vinculoDe: "Associado", vinculoPara: "PJ", salarioDe: "R$ 4.200,00", salarioPct: "20", salarioPara: "R$ 5.040,00", motivoSalario: "Promoção", observacao: "Carta assinada",
      atualizarCard: true, atualizarMembro: true } });
  assert.deepEqual([pl.item.nivelDe, pl.item.nivelPara, pl.item.vinculoDe, pl.item.vinculoPara, pl.item.salarioDe, pl.item.salarioPara],
    ["Analista II", "Especialista", "Associado", "PJ", "R$ 4.200,00", "R$ 5.040,00"]);
  assert.equal(pl.item.funcao, ""); // a função não foi marcada
  assert.equal(pl.item.de, "");
  assert.deepEqual(pl.negocio.campos, { [C.salario]: "R$5.040,00", [C.salarioExtenso]: "cinco mil e quarenta reais", [C.vinculo]: "PJ" });
  assert.equal(pl.negocio.comentario, [
    "[B]Movimentação registrada no app Gestão de Pessoas[/B]", "Promoção, a partir de 01/01/2027.", "Nível: Analista II → Especialista.", "Vínculo: Associado → PJ.",
    "Salário: R$ 4.200,00 → R$ 5.040,00 (+20%, Promoção).", "Observações: Carta assinada", "Por Helena Costa em 03/12/2026.",
  ].join("\n"));
  // a senioridade igual não vai como mudança; o salário nunca vai para o Membros
  assert.deepEqual(Object.keys(pl.membro).sort(), ["carreira", "contrato", "nivel", "senioridade"]);
  assert.match(pl.membro.carreira, /\n2027-01-01 · de Analista II para Especialista · vínculo: de Associado para PJ · promoção registrada pelo RH$/);
  // na linha do tempo: as três mudanças
  const ev = M.montar({ negocios: [], etapas: [], membros: [ana.membro], nomeDe: (m) => m.titulo, movimentacoes: [Object.assign({ id: "77", membroId: "1" }, pl.item)], hoje: HOJE }).porChave.m1.eventos.find((e) => e.origem === "app");
  assert.deepEqual(M.descreverMudancas(ev), ["nível: Analista II → Especialista", "vínculo: Associado → PJ", "salário: R$ 4.200,00 → R$ 5.040,00 (+20%, Promoção)"]);
  // o card já diz PJ, mas a entrada foi como Associado (o "de" da mudança de vínculo)
  const comCard = M.montar({ negocios: [card("1", "Ana Souza", "C7:3", { [C.entrada]: "2024-03-11", [C.vinculo]: "PJ", [C.salario]: "R$5.040,00" })], etapas: ETAPAS,
    membros: [ana.membro], nomeDe: (m) => m.titulo, movimentacoes: [Object.assign({ id: "77", membroId: "1" }, pl.item)], hoje: "2027-02-01" }).porChave.m1;
  assert.deepEqual([comCard.eventos[0].tipo, comCard.eventos[0].para, comCard.eventos[0].detalhe], ["Entrada", "Associado", "como Associado"]);
  assert.equal(comCard.vinculo, "PJ");
});

test("editar: o item volta ao formulário (os antigos também) e a correção não repete a Carreira", () => {
  const r = cenario();
  const ana = r.porChave.m1;
  // item antigo, com a mudança em "de"/"para"
  const antigo = { id: "40", membroId: "1", tipo: "Promoção", vigencia: "2025-12-15", de: "Analista I", para: "Analista II", senioridade: "Pleno", observacao: "" };
  assert.deepEqual(M.mudancasDoItem(antigo), { nivel: { de: "Analista I", para: "Analista II" }, senioridade: { de: "", para: "Pleno" } });
  const v = M.itemParaForm(antigo, ["Analista I", "Analista II"]);
  assert.deepEqual([v.m_nivel, v.m_salario, v.m_funcao, v.m_vinculo], [true, false, false, false]);
  assert.deepEqual([v.nivelDe, v.nivelPara, v.nivelParaOutro, v.senioridade], ["Analista I", "Analista II", "", "Pleno"]);
  // nível fora da lista: "Outro" com o texto
  assert.deepEqual([M.itemParaForm(antigo, ["Júnior"]).nivelPara, M.itemParaForm(antigo, ["Júnior"]).nivelParaOutro], [M.OUTRO_NIVEL, "Analista II"]);
  // a correção: sem responsável nem autor novos, "de"/"para" limpos, comentário de correção e sem linha nova na Carreira
  const pl = M.planoRegistro({ pessoa: ana, autor: { id: "9", nome: "Outra pessoa" }, hoje: HOJE, edicao: Object.assign({ negocioId: "1" }, antigo),
    dados: Object.assign({}, v, { m_salario: true, salarioDe: "R$ 3.400,00", salarioPara: "R$ 3.800,00", atualizarCard: true, atualizarMembro: true }) });
  assert.equal(pl.item.responsavel, undefined);
  assert.equal(pl.item.autor, undefined);
  assert.equal(pl.item.para, "");
  assert.equal(pl.item.nivelPara, "Analista II");
  assert.match(pl.negocio.comentario, /^\[B\]Movimentação corrigida no app/);
  assert.equal(pl.membro.carreira, undefined);
  assert.equal(pl.membro.nivel, "Analista II");
  // o item de outro contrato não mexe no card atual
  const outroCard = M.planoRegistro({ pessoa: ana, autor: { id: "6" }, hoje: HOJE, edicao: Object.assign({ negocioId: "11" }, antigo),
    dados: Object.assign({}, v, { m_salario: true, salarioPara: "R$ 3.800,00", atualizarCard: true }) });
  assert.equal(outroCard.negocio, null);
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

test("salários atuais: a planilha, o que vai para o card e o Excel do financeiro", () => {
  const r = cenario();
  const linhas = M.planilhaSalarios(r);
  const por = (nome) => linhas.find((l) => l.nome === nome);
  // quem saiu fica de fora; quem está em contratação entra
  assert.ok(!por("Paulo Viana") && !por("Bianca Reis"));
  assert.ok(por("Gustavo Pereira"));
  assert.equal(por("Ana Souza").valor, 4200);
  assert.equal(por("Ana Souza").negocioId, "1");
  assert.equal(por("Kátia Moraes").campo, "bolsa");
  assert.equal(por("Kátia Moraes").valor, 1300);
  assert.equal(por("Nina Barbosa").negocioId, ""); // sem card: não grava
  assert.equal(M.planoSalarioAtual(por("Nina Barbosa"), "5000", { nome: "Helena" }, HOJE), null);
  // o mesmo valor não regrava
  assert.equal(M.planoSalarioAtual(por("Ana Souza"), "4.200,00", { nome: "Helena" }, HOJE), null);
  const pl = M.planoSalarioAtual(por("Ana Souza"), "4.350,50", { nome: "Helena Costa" }, HOJE);
  assert.deepEqual(pl.campos, { [C.salario]: "R$4.350,50", [C.salarioExtenso]: M.porExtenso(4350.5) });
  assert.match(pl.comentario, /Salário: R\$ 4\.200,00 → R\$ 4\.350,50\./);
  assert.match(pl.comentario, /não é uma movimentação/);
  // estágio grava a bolsa, com o extenso no mesmo campo
  const kat = M.planoSalarioAtual(por("Kátia Moraes"), "1500", { nome: "Helena" }, HOJE);
  assert.deepEqual(Object.keys(kat.campos), [C.bolsa]);
  assert.match(kat.campos[C.bolsa], /^R\$1\.500,00 \(Mil e quinhentos reais\)$/);
  // o Excel: número com vírgula e a origem
  const csv = M.linhasCsvSalarios(linhas);
  const ana = csv.find((l) => l.Nome === "Ana Souza");
  assert.equal(ana["Salário atual (R$)"], "4200,00");
  assert.equal(ana.Tipo, "Salário");
  assert.equal(ana.Origem, "HR | CONTRATOS");
  assert.equal(csv.find((l) => l.Nome === "Nina Barbosa").Origem, "não informado");
  assert.ok(!Object.keys(ana).some((k) => /cpf|rg|endere/i.test(k)));
});

test("planilha editável (22/12/2026): cada coluna vai para o card e para o cadastro do app", () => {
  const r = cenario();
  const por = (nome) => M.planilhaSalarios(r).find((l) => l.nome === nome);
  const autor = { nome: "Luciele" };
  // a função guarda o departamento no Membros e vai sem ele para o card; o nível só vai ao cadastro
  assert.equal(M.trocarFuncao("Imigração · Analista", "Coordenadora"), "Imigração · Coordenadora");
  assert.equal(M.trocarFuncao("", "Closer"), "Closer");
  const ana = M.planoLinhaSalarios(por("Ana Souza"), { funcao: "Coordenadora", nivel: "Analista III", vinculo: "PJ", entrada: "2024-03-04", salario: "5.000" }, { autor, hoje: HOJE });
  assert.deepEqual(ana.erros, []);
  assert.deepEqual(ana.mudou, ["vínculo", "função", "nível", "entrada", "salário"]);
  assert.deepEqual(ana.negocio.campos, { [C.vinculo]: "PJ", [C.funcao]: "Coordenadora", [C.entrada]: "2024-03-04", [C.salario]: "R$5.000,00", [C.salarioExtenso]: "cinco mil reais" });
  assert.deepEqual(ana.membro, { contrato: "PJ", funcao: "Imigração · Coordenadora", nivel: "Analista III" });
  assert.match(ana.negocio.comentario, /Vínculo: Associado → PJ\./);
  assert.match(ana.negocio.comentario, /Data de entrada: 11\/03\/2024 → 04\/03\/2024\./);
  assert.match(ana.negocio.comentario, /Por Luciele em 03\/12\/2026\./);
  // o que não mudou não grava nada
  const igual = M.planoLinhaSalarios(por("Ana Souza"), { vinculo: "associado", funcao: "Analista", nivel: "Analista II", entrada: "2024-03-11", salario: "4.200,00" }, { autor, hoje: HOJE });
  assert.deepEqual([igual.mudou, igual.negocio, igual.membro], [[], null, null]);
  // virou estágio: o salário digitado vai para a bolsa
  const est = M.planoLinhaSalarios(por("Otávio Ramos"), { vinculo: "Estágio Profissional", salario: "1500" }, { autor, hoje: HOJE });
  assert.deepEqual(Object.keys(est.negocio.campos), [C.vinculo, C.bolsa]);
  assert.equal(est.membro.contrato, "Estágio");
  // vínculo fora das opções, data e valor errados: nada é gravado
  const ruim = M.planoLinhaSalarios(por("Ana Souza"), { vinculo: "Freelancer", entrada: "ontem", salario: "abc" }, { autor, hoje: HOJE, opcoesVinculo: ["PJ", "Associado"] });
  assert.equal(ruim.erros.length, 3);
  assert.equal(ruim.negocio, null);
  // sem card: só função e nível (no cadastro); vínculo, entrada e salário não têm onde ficar
  const nina = M.planoLinhaSalarios(por("Nina Barbosa"), { funcao: "Analista", nivel: "Analista I" }, { autor, hoje: HOJE });
  assert.deepEqual([nina.negocio, nina.membro], [null, { funcao: "Analista", nivel: "Analista I" }]);
  assert.equal(M.planoLinhaSalarios(por("Nina Barbosa"), { salario: "3000" }, { autor, hoje: HOJE }).erros.length, 1);
  // fora do app (só o card): a função vai ao card, o nível não tem onde ficar
  const rod = M.planoLinhaSalarios(por("Rodrigo Nunes"), { funcao: "SDR" }, { autor, hoje: HOJE });
  assert.deepEqual([rod.negocio.campos, rod.membro], [{ [C.funcao]: "SDR" }, null]);
  assert.equal(M.planoLinhaSalarios(por("Rodrigo Nunes"), { nivel: "Analista I" }, { autor, hoje: HOJE }).erros.length, 1);
  // a função do card aparece para quem não tem função no cadastro
  const r2 = M.montar({ negocios: [card("1", "Ana Souza", "C7:3", { [C.funcao]: "Closer" })], etapas: ETAPAS, membros: [membro("1", "100", "Ana Souza")], nomeDe: (m) => m.titulo, hoje: HOJE });
  assert.equal(r2.pessoas[0].funcao, "Closer");
});

test("tirar da planilha (22/12/2026): o card vai para Desligamentos com a data de saída", () => {
  const r = cenario();
  const por = (nome) => M.planilhaSalarios(r).find((l) => l.nome === nome);
  const o = { etapas: ETAPAS, autor: { nome: "Luciele" }, hoje: HOJE };
  assert.equal(M.etapaDeSaida(ETAPAS).id, "C7:LOSE");
  assert.deepEqual(M.etapasParaTirar(ETAPAS).map((e) => e.id), ["C7:LOSE", "C7:15", "C7:UC_OPWR3I"]);
  const p = M.planoTirarDaLista(por("Ana Souza"), { etapa: "C7:LOSE", saida: "2026-12-02", tipoSaida: "Voluntário", motivoSaida: "Outra Proposta Profissional", cadastro: "SUCCESS", observacao: "Pediu para sair." }, o);
  assert.deepEqual(p.erros, []);
  assert.deepEqual(p.negocio, { id: "1", estagio: "C7:LOSE", campos: { [C.saida]: "2026-12-02", [C.tipoSaida]: "Voluntário", [C.motivoSaida]: "Outra Proposta Profissional" }, comentario: p.negocio.comentario });
  assert.match(p.negocio.comentario, /Card movido para "Desligamentos"\.\nData de saída: 02\/12\/2026\.\nDesligamento: Voluntário · Outra Proposta Profissional\.\nObservação: Pediu para sair\./);
  assert.deepEqual(p.membro, { estagio: "SUCCESS" });
  assert.match(p.comentarioMembro, /cadastro em Encerrado/);
  // Desligamentos pede a data; a saída não vem antes da entrada; a coluna precisa ser final
  assert.deepEqual(M.planoTirarDaLista(por("Ana Souza"), { etapa: "C7:LOSE", saida: "" }, o).erros, ["Informe a data de saída."]);
  assert.equal(M.planoTirarDaLista(por("Ana Souza"), { etapa: "C7:LOSE", saida: "2020-01-01" }, o).erros.length, 1);
  assert.equal(M.planoTirarDaLista(por("Ana Souza"), { etapa: "C7:3", saida: HOJE }, o).erros.length, 1);
  // Processo Cancelado não pede a data; "Deixar como está" não mexe no cadastro
  const canc = M.planoTirarDaLista(por("Gustavo Pereira"), { etapa: "C7:UC_OPWR3I", saida: "", cadastro: "" }, o);
  assert.deepEqual([canc.erros, canc.negocio.estagio, canc.negocio.campos, canc.membro], [[], "C7:UC_OPWR3I", {}, null]);
  // sem card: só o cadastro, e é preciso escolher
  assert.equal(M.planoTirarDaLista(por("Nina Barbosa"), { cadastro: "" }, o).erros.length, 1);
  const nina = M.planoTirarDaLista(por("Nina Barbosa"), { cadastro: "FAIL" }, o);
  assert.deepEqual([nina.erros, nina.negocio, nina.membro], [[], null, { estagio: "FAIL" }]);
  // depois de mover o card, a pessoa sai da planilha e aparece como saída
  const negocios = [card("1", "Ana Souza", "C7:LOSE", { [C.entrada]: "2024-03-11", [C.saida]: "2026-12-02" })];
  const r2 = M.montar({ negocios, etapas: ETAPAS, membros: [membro("1", "100", "Ana Souza")], nomeDe: (m) => m.titulo, hoje: HOJE });
  assert.equal(M.planilhaSalarios(r2).length, 0);
  assert.equal(r2.pessoas[0].situacao, "saiu");
});

test("salários atuais no servidor: só financeiro e RH, e só as colunas da planilha", async () => {
  const { provisionar } = require("../src/js/30-provision.js");
  const { criarBitrixFalso } = require("./fake-bitrix.js");
  const { abrirPortal } = require("../lib/bitrix-servidor.js");
  const { salariosAtuais } = require("../lib/salarios-servidor.js");
  const bx = criarBitrixFalso({ autorPadrao: 77, usuarios: [{ ID: "100", NAME: "Ana", LAST_NAME: "Souza", UF_DEPARTMENT: [1] }, { ID: "9", NAME: "Fábio", LAST_NAME: "Financeiro", UF_DEPARTMENT: [1] }],
    departamentos: [{ ID: "1", NAME: "Amorim", PARENT: "", UF_HEAD: "" }] });
  await provisionar({ chamar: bx.chamar });
  const portal = await abrirPortal(bx.chamar, ["membros"]);
  await portal.criar("membros", { titulo: "Ana Souza", responsavel: "100", estagio: "ATIVO", funcao: "Imigração · Analista" });
  const deals = [card("1", "Ana Souza", "C7:3", { [C.entrada]: "2024-03-11", [C.vinculo]: "45", [C.salario]: "R$4.200,00", UF_CRM_CPF: "000.000.000-00" })];
  const chamar = async (metodo, params) => {
    if (metodo === "crm.dealcategory.stage.list") return { dados: ETAPAS.map((e) => ({ STATUS_ID: e.id, NAME: e.nome, SEMANTICS: e.semantica })), proximo: null };
    if (metodo === "crm.deal.list") { assert.ok(params.select.indexOf("UF_CRM_CPF") < 0); return { dados: deals, proximo: null }; }
    if (metodo === "crm.deal.fields") return { dados: { [C.vinculo]: { items: [{ ID: "45", VALUE: "Associado" }] } }, proximo: null };
    return bx.chamar(metodo, params);
  };
  const config = { papeis: { financeiro: [{ id: "9" }], rh: [{ id: "6" }] }, contratos: { categoria: 7 } };
  const negado = await salariosAtuais({ chamar, uid: "100", config, hoje: HOJE });
  assert.equal(negado.status, 403);
  const semFunil = await salariosAtuais({ chamar, uid: "9", config: { papeis: config.papeis }, hoje: HOJE });
  assert.equal(semFunil.status, 409);
  const ok = await salariosAtuais({ chamar, uid: "9", config, hoje: HOJE });
  assert.equal(ok.status, 200);
  assert.equal(ok.linhas.length, 1);
  assert.equal(ok.linhas[0].nome, "Ana Souza");
  assert.equal(ok.linhas[0].valor, 4200);
  assert.equal(ok.linhas[0].vinculo, "Associado");
  assert.deepEqual(Object.keys(ok.linhas[0]).sort(), ["campo", "entrada", "fonte", "funcao", "negocioId", "nivel", "nome", "senioridade", "situacao", "texto", "valor", "vinculo"]);
});

test("ligar pelo nome: o card com o nome completo acha o membro com o nome curto do Bitrix", () => {
  const membros = [membro("1", "100", "Adrielle Chiesa"), membro("2", "101", "Beatriz Belo"), membro("3", "102", "Ana Carolina"), membro("4", "103", "Ana Carolina Pereira")];
  const nome = (m) => m.titulo;
  assert.equal(M.acharPorNome(["Adrielle Chiesa Gaio"], membros, nome).id, "1");
  assert.equal(M.acharPorNome(["Beatriz Belo Andrade da Silva"], membros, nome).id, "2");
  // dois membros cabem no nome do card: ninguém, para não ligar a pessoa errada
  assert.equal(M.acharPorNome(["Ana Carolina Pereira Demarco"], membros, nome), null);
  // contrato encerrado continua estrito
  assert.equal(M.acharPorNome(["Adrielle Chiesa Gaio"], membros, nome, true), null);
  // na planilha, uma linha só
  const r = M.montar({ negocios: [card("1", "Adrielle Chiesa Gaio", "C7:3", { [C.entrada]: "2026-05-22", [C.vinculo]: "PJ", [C.salario]: "3000" })],
    etapas: ETAPAS, membros: [membro("1", "100", "Adrielle Chiesa", { funcao: "Genealogista" })], nomeDe: nome, promocoes: [], movimentacoes: [], hoje: HOJE });
  const linhas = M.planilhaSalarios(r);
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0].nome, "Adrielle Chiesa");
  assert.equal(linhas[0].vinculo, "PJ");
  assert.equal(linhas[0].valor, 3000);
});
