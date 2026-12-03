/* =====================================================================================
   MOVIMENTAÇÕES — a gestão unificada das pessoas, só para o RH (pedido do usuário, 03/12/2026)
   -------------------------------------------------------------------------------------
   Entradas, saídas, promoções, alterações salariais e mudanças de vínculo ou de função de
   cada pessoa, num lugar só. Só a visão RH vê, porque o salário fica aqui.

   De onde vem cada coisa:
   - Entradas e saídas: o funil de negócios "HR | CONTRATOS" (categoria 7), um card por
     contrato, com a data de entrada, a data de saída, o tipo e o motivo da saída, a forma de
     vínculo e o salário (ou a bolsa auxílio, no estágio). O app só lê: não cria nem encerra
     contratos.
   - Promoções aprovadas pelo app: os cards de promoção do funil 77 (dom.promocoes).
   - O que o RH registra no app: a tabela "Movimentações" (filha de Membros). Ao registrar, o
     app também atualiza o valor atual no card do HR | CONTRATOS (salário, bolsa, vínculo) e o
     cadastro do membro (nível, senioridade, função, modelo de contrato e a aba Carreira).
     O salário nunca vai para o Membros, que as lideranças leem.

   Quem é quem: os cards do funil são juntados pelo título (o nome da pessoa) e ligados ao
   item do Membros pelo campo "Card no HR | CONTRATOS" ou, com ele vazio, pelo nome.
   ===================================================================================== */
(function (raiz, fabrica) {
  const m = fabrica();
  if (typeof module === "object" && module.exports) module.exports = m;
  else { raiz.GP = raiz.GP || {}; raiz.GP.movimentacoes = m; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  /* Campos do card no HR | CONTRATOS, conferidos no portal em 03/12/2026. Os dados pessoais do card (CPF, RG,
     endereço, estado civil, dados da faculdade) nunca são lidos pelo app. */
  const CAMPOS = {
    entrada: "UF_CRM_1706447278", // Data de Entrada (data)
    saida: "UF_CRM_1706447307", // Data de Saída (data)
    tipoSaida: "UF_CRM_1706447192", // lista: Voluntário, Involuntário
    motivoSaida: "UF_CRM_1706447252", // lista: Baixo Desempenho, Outra Proposta Profissional...
    vinculo: "UF_CRM_1711544741268", // Forma de Vínculo (lista)
    salario: "UF_CRM_1709728905494", // Salário (Número): texto, com ou sem "R$" ("R$3.500,00", "3500")
    salarioExtenso: "UF_CRM_1709728919438", // Salário (por extenso)
    bolsa: "UF_CRM_1709732583313", // Bolsa auxílio (estágio): texto, "1300 (Hum mil e trezentos reais)"
    nomeCompleto: "UF_CRM_1709728501129", // Nome Completo
  };
  /** As listas do card, que o repositório troca pelo texto da opção */
  const LISTAS = ["tipoSaida", "motivoSaida", "vinculo"];
  const SELECT = ["ID", "TITLE", "STAGE_ID", "DATE_CREATE", "DATE_MODIFY", "ASSIGNED_BY_ID"].concat(Object.keys(CAMPOS).map((k) => CAMPOS[k]));
  /** As opções da Forma de Vínculo no portal (03/12/2026), para quando a leitura dos campos falhar */
  const VINCULOS = ["Estágio Profissional", "Estágio Voluntário", "Menor Aprendiz", "CLT", "Associado", "Sócio", "PJ"];
  const TIPOS = ["Promoção", "Alteração salarial", "Mudança de vínculo", "Mudança de função ou área", "Outra"];
  const SITUACAO = { ativo: "Ativo", contratacao: "Em contratação", encerramento: "Em encerramento", saiu: "Saiu" };

  /* ================================================================ textos e valores */
  const texto = (v) => (v === undefined || v === null || v === false ? "" : String(v).replace(/\s+/g, " ").trim());
  const dia = (v) => { const s = String(v || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
  const fmt = (iso) => { const d = dia(iso); return d ? d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : ""; };
  const normalizar = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

  /** O valor em reais de um texto do card: "R$3.500,00", "3500", "3.500", "1300 (Hum mil e trezentos reais)" -> número; sem número, null */
  function valorDinheiro(v) {
    const m = /\d[\d.]*(?:,\d{1,2})?/.exec(String(v === undefined || v === null ? "" : v).replace(/R\$\s*/gi, "").replace(/(\d)\s+(?=\d)/g, "$1"));
    if (!m) return null;
    let t = m[0];
    if (t.indexOf(",") >= 0) t = t.replace(/\./g, "").replace(",", ".");
    else {
      // sem vírgula: ponto de milhar ("1.300") ou decimal digitado com ponto ("3500.50")
      const g = t.split(".");
      t = g.length > 1 && g[g.length - 1].length !== 3 ? g.slice(0, -1).join("") + "." + g[g.length - 1] : g.join("");
    }
    const n = Number(t);
    return isFinite(n) ? n : null;
  }
  /** 3500 -> "R$ 3.500,00" (comEspaco false: "R$3.500,00", o formato da maioria dos cards do funil) */
  function fmtReais(n, comEspaco) {
    if (n === null || n === undefined || !isFinite(n)) return "";
    const [int, dec] = Math.abs(n).toFixed(2).split(".");
    return (n < 0 ? "-" : "") + "R$" + (comEspaco === false ? "" : " ") + int.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + dec;
  }
  const UNIDADES = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze",
    "dezesseis", "dezessete", "dezoito", "dezenove"];
  const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const CENTENAS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  function ate999(n) {
    if (n === 100) return "cem";
    const partes = [];
    if (n >= 100) partes.push(CENTENAS[Math.floor(n / 100)]);
    const r = n % 100;
    if (r) partes.push(r < 20 ? UNIDADES[r] : DEZENAS[Math.floor(r / 10)] + (r % 10 ? " e " + UNIDADES[r % 10] : ""));
    return partes.join(" e ");
  }
  /** 0 a 999.999.999 por extenso: "mil e quinhentos", "dois mil trezentos e cinquenta" (o "e" entre os grupos só antes
      do último, quando ele é menor que 100 ou uma centena redonda) */
  function inteiroPorExtenso(n) {
    if (!n) return "zero";
    const grupos = [];
    const milhoes = Math.floor(n / 1e6), milhares = Math.floor((n % 1e6) / 1000), resto = n % 1000;
    if (milhoes) grupos.push([milhoes, milhoes === 1 ? "um milhão" : ate999(milhoes) + " milhões"]);
    if (milhares) grupos.push([milhares, milhares === 1 ? "mil" : ate999(milhares) + " mil"]);
    if (resto) grupos.push([resto, ate999(resto)]);
    return grupos.map((g, i) => (i === 0 ? "" : i === grupos.length - 1 && (g[0] < 100 || g[0] % 100 === 0) ? " e " : " ") + g[1]).join("");
  }
  /** 3500 -> "três mil e quinhentos reais"; 1300.5 -> "mil e trezentos reais e cinquenta centavos" */
  function porExtenso(valor) {
    if (valor === null || valor === undefined || !isFinite(valor) || valor < 0) return "";
    const centavos = Math.round(valor * 100);
    const reais = Math.floor(centavos / 100), cent = centavos % 100;
    const partes = [];
    if (reais) partes.push(inteiroPorExtenso(reais) + (reais % 1e6 === 0 ? " de reais" : reais === 1 ? " real" : " reais"));
    if (cent) partes.push(inteiroPorExtenso(cent) + (cent === 1 ? " centavo" : " centavos"));
    return partes.length ? partes.join(" e ") : "zero reais";
  }
  const maiuscula = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  const ehEstagio = (vinculo) => /est[aá]gio|aprendiz/i.test(String(vinculo || ""));
  /** A Forma de Vínculo do card no "Modelo de contrato" do Membros (Associado, PJ, Estágio); "" quando não há par */
  function contratoDoMembro(vinculo) {
    const v = String(vinculo || "");
    if (/est[aá]gio/i.test(v)) return "Estágio";
    if (/^associad/i.test(v)) return "Associado";
    if (/^pj$/i.test(v.trim())) return "PJ";
    return "";
  }

  /* ================================================================ os cards do funil */
  /** O que a etapa quer dizer: "fora" (ACADEMY e processo cancelado: não é contrato da casa), "saida" (as perdidas:
      Desligamentos, Banido) ou "ativa" (Contratação, Onboarding, Funcionário em atuação, Contratado) */
  function tipoDaEtapa(e) {
    const nome = String((e && e.nome) || "");
    if (/academy|cancelad/i.test(nome)) return "fora";
    if (e && e.semantica === "F") return "saida";
    return "ativa";
  }
  function lerNegocio(n, etapaPorId, hoje) {
    const etapa = etapaPorId[n.STAGE_ID] || { id: n.STAGE_ID, nome: n.STAGE_ID || "", semantica: "" };
    const tipoEtapa = tipoDaEtapa(etapa);
    const x = {
      id: String(n.ID), titulo: texto(n.TITLE), nomeCompleto: texto(n[CAMPOS.nomeCompleto]), etapa: etapa.nome, etapaId: etapa.id, tipoEtapa,
      entrada: dia(n[CAMPOS.entrada]), saida: dia(n[CAMPOS.saida]), tipoSaida: texto(n[CAMPOS.tipoSaida]), motivoSaida: texto(n[CAMPOS.motivoSaida]),
      vinculo: texto(n[CAMPOS.vinculo]), salario: texto(n[CAMPOS.salario]), bolsa: texto(n[CAMPOS.bolsa]), criadoEm: dia(n.DATE_CREATE),
    };
    if (tipoEtapa === "saida" || (x.saida && x.saida <= hoje)) x.situacao = "saiu";
    else if (!x.entrada || x.entrada > hoje) x.situacao = "contratacao";
    else x.situacao = "ativo";
    return x;
  }
  const ordemNegocio = (a, b) => ((a.entrada || a.criadoEm || "") < (b.entrada || b.criadoEm || "") ? -1 : (a.entrada || a.criadoEm || "") > (b.entrada || b.criadoEm || "") ? 1 : Number(a.id) - Number(b.id));

  /** A pessoa de um nome entre os membros (nome igual; todas as palavras; e, fora do modo estrito, primeiro e último
      nome). Achou mais de um: ninguém, para não ligar a pessoa errada. */
  function acharPorNome(nomes, membros, nomeDe, estrito) {
    const lista = (membros || []).map((m) => ({ m, n: normalizar(nomeDe(m)) })).filter((x) => x.n);
    for (const nome of nomes) {
      const n = normalizar(nome);
      if (!n) continue;
      const partes = n.split(" ");
      const tentativas = [
        (x) => x.n === n,
        (x) => partes.length > 1 && partes.every((p) => x.n.split(" ").indexOf(p) >= 0),
      ].concat(estrito ? [] : [
        (x) => partes.length > 1 && x.n.split(" ")[0] === partes[0] && x.n.split(" ").slice(-1)[0] === partes[partes.length - 1],
      ]);
      for (const t of tentativas) {
        const achados = lista.filter(t);
        if (achados.length === 1) return achados[0].m;
        if (achados.length > 1) break;
      }
    }
    return null;
  }

  /* ================================================================ pessoas e linha do tempo */
  const SITUACAO_DO_MEMBRO = { NEW: "ativo", ATIVO: "ativo", EM_ENCERRAMENTO: "encerramento", SUCCESS: "saiu" };
  /** O salário atual de quem tem card: o do card; sem ele, o último registrado no app.
      campo: em que campo do card o valor fica ("salario" ou "bolsa", a do estágio) */
  function salarioDe(p) {
    const n = p.atual;
    if (n && n.salario) return { texto: n.salario, valor: valorDinheiro(n.salario), campo: "salario", fonte: "card" };
    if (n && n.bolsa) return { texto: n.bolsa, valor: valorDinheiro(n.bolsa), campo: "bolsa", fonte: "card" };
    const ult = p.eventos.filter((e) => e.salarioPara).slice(-1)[0];
    return { texto: ult ? ult.salarioPara : "", valor: ult ? valorDinheiro(ult.salarioPara) : null, campo: ehEstagio(p.vinculo) ? "bolsa" : "salario", fonte: ult ? "app" : "" };
  }
  // do mais antigo (linha do tempo da pessoa) ou do mais novo (lista geral); sem data, sempre no fim
  const ordemEvento = (a, b, novoPrimeiro) => (a.data === b.data ? 0 : !a.data ? 1 : !b.data ? -1 : (a.data < b.data) === !novoPrimeiro ? -1 : 1);

  /** Junta tudo. o = { negocios, etapas (do funil 7), membros, nomeDe(m), promocoes (só as aprovadas, de dom.promocoes),
      movimentacoes (itens da tabela), hoje }
      -> { pessoas: [...], eventos: [...] (do mais novo), porChave: {chave: pessoa}, avisos: {cardsSemPessoa, pessoasSemCard} } */
  function montar(o) {
    const hoje = o.hoje;
    const nomeDe = o.nomeDe || ((m) => m.titulo || "");
    const etapaPorId = {};
    (o.etapas || []).forEach((e) => { etapaPorId[e.id] = e; });
    const negocios = (o.negocios || []).map((n) => lerNegocio(n, etapaPorId, hoje)).filter((x) => x.tipoEtapa !== "fora");
    const membros = (o.membros || []).filter((m) => m.estagio !== "FAIL"); // "Arquivado": tirado do app (contas genéricas, repetidos)

    // os contratos da mesma pessoa: o título do card é o nome (o rehire tem dois cards com o mesmo título)
    const grupos = {}, ordem = [];
    negocios.forEach((x) => {
      const k = normalizar(x.titulo) || normalizar(x.nomeCompleto) || "card " + x.id;
      if (!grupos[k]) { grupos[k] = { chave: k, negocios: [] }; ordem.push(k); }
      grupos[k].negocios.push(x);
    });
    const listaGrupos = ordem.map((k) => grupos[k]);
    listaGrupos.forEach((g) => {
      g.negocios.sort(ordemNegocio);
      // o contrato atual: o que não terminou; senão o último
      g.atual = g.negocios.filter((x) => x.situacao !== "saiu").slice(-1)[0] || g.negocios[g.negocios.length - 1];
    });

    // 1º o campo "Card no HR | CONTRATOS" do Membros; 2º o nome (o grupo com contrato em andamento primeiro)
    const membroDoGrupo = {}, grupoDoMembro = {};
    const grupoPorNegocio = {};
    listaGrupos.forEach((g) => g.negocios.forEach((x) => { grupoPorNegocio[x.id] = g; }));
    membros.forEach((m) => {
      (String(m.negocioContrato || "").match(/\d+/g) || []).forEach((id) => {
        const g = grupoPorNegocio[id];
        if (g && !membroDoGrupo[g.chave] && !grupoDoMembro[m.id]) { membroDoGrupo[g.chave] = { m, por: "card" }; grupoDoMembro[m.id] = g; }
      });
    });
    const emAndamento = (g) => g.atual.situacao !== "saiu";
    listaGrupos.slice().sort((a, b) => emAndamento(b) - emAndamento(a)).forEach((g) => {
      if (membroDoGrupo[g.chave]) return;
      const livres = membros.filter((m) => !grupoDoMembro[m.id]);
      // contrato encerrado: só pelo nome igual (ou com todas as palavras), para não juntar duas pessoas
      const m = acharPorNome([g.atual.titulo, g.atual.nomeCompleto], livres, nomeDe, !emAndamento(g));
      if (m) { membroDoGrupo[g.chave] = { m, por: "nome" }; grupoDoMembro[m.id] = g; }
    });

    const pessoas = [];
    const porChave = {}, porMembro = {};
    const novaPessoa = (p) => { p.eventos = []; pessoas.push(p); porChave[p.chave] = p; if (p.membro) porMembro[p.membro.id] = p; return p; };
    listaGrupos.forEach((g) => {
      const lig = membroDoGrupo[g.chave];
      const m = lig ? lig.m : null;
      let situacao = g.atual.situacao;
      if (m && m.estagio === "EM_ENCERRAMENTO" && situacao !== "saiu") situacao = "encerramento";
      novaPessoa({
        chave: m ? "m" + m.id : "n" + g.negocios[0].id, nome: (m && nomeDe(m)) || g.atual.titulo || g.atual.nomeCompleto, membro: m, membroId: m ? m.id : "",
        uid: m ? String(m.responsavel || "") : "", ligadoPor: lig ? lig.por : "", negocios: g.negocios, atual: g.atual, situacao,
        entrada: g.atual.entrada || (m && m.ingresso) || "", primeiraEntrada: g.negocios.map((x) => x.entrada).filter(Boolean)[0] || "",
        saida: situacao === "saiu" ? g.atual.saida : "", vinculo: g.atual.vinculo || (m && m.contrato) || "",
        nivel: m ? m.nivel || "" : "", senioridade: m ? m.senioridade || "" : "", funcao: m ? m.funcao || "" : "",
      });
    });
    membros.forEach((m) => {
      if (porMembro[m.id]) return;
      novaPessoa({
        chave: "m" + m.id, nome: nomeDe(m) || m.titulo || "", membro: m, membroId: m.id, uid: String(m.responsavel || ""), ligadoPor: "", negocios: [], atual: null,
        situacao: SITUACAO_DO_MEMBRO[m.estagio] || "ativo", entrada: m.ingresso || "", primeiraEntrada: m.ingresso || "", saida: "", vinculo: m.contrato || "",
        nivel: m.nivel || "", senioridade: m.senioridade || "", funcao: m.funcao || "",
      });
    });

    // a linha do tempo
    const eventos = [];
    const add = (p, e) => { e.pessoaChave = p.chave; e.nome = p.nome; p.eventos.push(e); eventos.push(e); };
    pessoas.forEach((p) => {
      p.negocios.forEach((x) => {
        if (x.entrada) add(p, { tipo: "Entrada", data: x.entrada, para: x.vinculo, detalhe: x.vinculo ? "como " + x.vinculo : "", origem: "contratos", negocioId: x.id, prevista: x.entrada > hoje });
        if (x.situacao === "saiu" || x.saida) {
          const vol = /^volunt/i.test(x.tipoSaida) ? true : /^involunt/i.test(x.tipoSaida) ? false : null;
          add(p, { tipo: "Saída", data: x.saida, de: x.vinculo, tipoSaida: x.tipoSaida, motivo: x.motivoSaida, voluntaria: vol,
            detalhe: [x.tipoSaida, x.motivoSaida].filter(Boolean).join(" · ") || (x.saida ? "" : "sem data de saída no card (etapa " + x.etapa + ")"),
            origem: "contratos", negocioId: x.id, prevista: !!x.saida && x.saida > hoje });
        }
      });
      if (!p.negocios.length && p.membro && p.membro.ingresso) {
        add(p, { tipo: "Entrada", data: dia(p.membro.ingresso), para: p.vinculo, detalhe: "data de ingresso do cadastro do app", origem: "membros", prevista: dia(p.membro.ingresso) > hoje });
      }
    });
    const pessoaDoMembro = (membroId) => porMembro[String(membroId || "")] || null;
    (o.promocoes || []).forEach((x) => {
      const p = pessoaDoMembro(x.membroId);
      if (!p) return;
      add(p, { tipo: "Promoção", data: dia(x.vigencia) || dia(x.rhEm) || dia(x.data), de: x.nivelAtual, para: [x.nivel, x.senioridade].filter(Boolean).join(" · "), funcao: x.cargo || "",
        detalhe: x.reajuste ? "reajuste sugerido no pedido: " + x.reajuste : "", origem: "promocao", promocaoId: x.id });
    });
    (o.movimentacoes || []).forEach((it) => {
      const p = pessoaDoMembro(it.membroId);
      if (!p) return;
      add(p, { tipo: it.tipo || "Outra", data: dia(it.vigencia) || dia(it.criadoEm), de: it.de || "", para: it.para || "", senioridade: it.senioridade || "", funcao: it.funcao || "",
        salarioDe: it.salarioDe || "", salarioPara: it.salarioPara || "", motivo: it.motivoSalario || "", detalhe: it.observacao || "", origem: "app", itemId: it.id,
        autor: String(it.autor || it.criadoPor || ""), negocioId: it.negocioId || "", cardAtualizado: !!it.cardAtualizado });
    });
    pessoas.forEach((p) => {
      p.eventos.sort(ordemEvento);
      p.salario = salarioDe(p);
    });
    pessoas.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
    eventos.sort((a, b) => ordemEvento(a, b, true) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
    return {
      pessoas, eventos, porChave,
      avisos: {
        // contrato em andamento sem item no Membros (nome diferente no Bitrix, ou fora da sincronização)
        cardsSemPessoa: pessoas.filter((p) => !p.membro && p.atual && p.atual.situacao !== "saiu"),
        // membro ativo sem card no HR | CONTRATOS
        pessoasSemCard: pessoas.filter((p) => p.membro && !p.atual && p.situacao !== "saiu"),
      },
    };
  }

  /** Os números do ano (ano vazio: todos). Saídas sem data e datas futuras não entram nas contas do ano. */
  function resumo(r, ano) {
    const doAno = (e) => e.data && !e.prevista && (!ano || e.data.slice(0, 4) === String(ano));
    const ev = r.eventos.filter(doAno);
    const saidas = ev.filter((e) => e.tipo === "Saída");
    const motivos = {};
    saidas.forEach((e) => { const k = e.motivo || "Sem motivo no card"; motivos[k] = (motivos[k] || 0) + 1; });
    return {
      ativos: r.pessoas.filter((p) => p.situacao === "ativo" || p.situacao === "encerramento").length,
      entradas: ev.filter((e) => e.tipo === "Entrada").length,
      saidas: saidas.length,
      voluntarias: saidas.filter((e) => e.voluntaria === true).length,
      involuntarias: saidas.filter((e) => e.voluntaria === false).length,
      promocoes: ev.filter((e) => e.tipo === "Promoção").length,
      salariais: ev.filter((e) => e.tipo === "Alteração salarial" || !!e.salarioPara).length,
      saidasSemData: r.eventos.filter((e) => e.tipo === "Saída" && !e.data).length,
      motivos: Object.keys(motivos).map((k) => ({ motivo: k, n: motivos[k] })).sort((a, b) => b.n - a.n || a.motivo.localeCompare(b.motivo, "pt-BR")),
    };
  }
  /** Os anos que têm movimentação, do mais novo */
  function anos(r) {
    const vistos = {};
    r.eventos.forEach((e) => { if (e.data) vistos[e.data.slice(0, 4)] = true; });
    return Object.keys(vistos).sort().reverse();
  }
  /** Meses inteiros entre duas datas ISO */
  function mesesEntre(de, ate) {
    if (!dia(de) || !dia(ate) || ate < de) return 0;
    const [a1, m1, d1] = de.split("-").map(Number), [a2, m2, d2] = ate.split("-").map(Number);
    return (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  }
  /** "2 anos e 3 meses" */
  function tempoDeCasa(de, ate) {
    const meses = mesesEntre(de, ate);
    const a = Math.floor(meses / 12), m = meses % 12;
    if (!a && !m) return "menos de 1 mês";
    return [a ? a + (a === 1 ? " ano" : " anos") : "", m ? m + (m === 1 ? " mês" : " meses") : ""].filter(Boolean).join(" e ");
  }

  /* ================================================================ registrar uma movimentação */
  /** O que falta no formulário -> [mensagens] */
  function conferirRegistro(d, pessoa) {
    const erros = [];
    if (!pessoa) erros.push("Escolha a pessoa.");
    else if (!pessoa.membro) erros.push("Esta pessoa não tem item no Membros do app: ligue o card a um membro antes.");
    if (TIPOS.indexOf(d.tipo) < 0) erros.push("Escolha o tipo da movimentação.");
    if (!dia(d.vigencia)) erros.push("Informe a data em que vale.");
    const t = (k) => String(d[k] || "").trim();
    if (d.tipo === "Promoção" && !t("para")) erros.push("Informe o nível novo.");
    if (d.tipo === "Mudança de vínculo" && !t("para")) erros.push("Escolha o vínculo novo.");
    if (d.tipo === "Mudança de função ou área" && !t("para")) erros.push("Informe a função ou a área nova.");
    if (d.tipo === "Outra" && !t("observacao")) erros.push("Descreva o que mudou.");
    if (d.tipo === "Alteração salarial" && !t("salarioPara")) erros.push("Informe o salário novo.");
    if (t("salarioPara") && !(valorDinheiro(d.salarioPara) > 0)) erros.push("O salário novo não é um valor em reais (ex.: R$ 3.500,00).");
    if (t("salarioDe") && valorDinheiro(d.salarioDe) === null) erros.push("O salário atual não é um valor em reais (ex.: R$ 3.000,00).");
    return erros;
  }
  /** O salário como fica gravado na movimentação: "R$ 3.500,00" (texto que não é valor fica como veio) */
  const salarioTexto = (v) => { const n = valorDinheiro(v); return String(v || "").trim() ? (n === null ? String(v).trim() : fmtReais(n)) : ""; };

  /** O que o "Registrar movimentação" grava. o = { pessoa, dados (do formulário), autor: {id, nome}, hoje }
      -> { item (para a tabela Movimentações), negocio: {id, campos, comentario} | null (o card no HR | CONTRATOS),
           membro: dados | null (o cadastro do membro: nunca o salário) } */
  function planoRegistro(o) {
    const p = o.pessoa, d = o.dados || {}, autor = o.autor || {};
    const t = (k) => String(d[k] || "").replace(/\s+/g, " ").trim();
    const tipo = d.tipo;
    const salarioPara = valorDinheiro(d.salarioPara);
    const deAtual = p.atual && p.atual.situacao !== "saiu" ? p.atual : null;
    const item = {
      titulo: tipo + " · " + p.nome, membroId: p.membroId, responsavel: autor.id, autor: autor.id,
      tipo, vigencia: dia(d.vigencia), de: t("de"), para: tipo === "Outra" ? "" : t("para"),
      senioridade: tipo === "Promoção" ? t("senioridade") : "", funcao: tipo === "Promoção" ? t("funcao") : "",
      salarioDe: salarioTexto(d.salarioDe), salarioPara: salarioPara > 0 ? fmtReais(salarioPara) : "",
      motivoSalario: t("salarioPara") ? t("motivoSalario") : "", observacao: String(d.observacao || "").trim(),
      negocioId: deAtual ? deAtual.id : "", cardAtualizado: false,
    };

    let negocio = null;
    if (d.atualizarCard && deAtual) {
      const campos = {};
      if (salarioPara > 0) {
        // estágio guarda a bolsa auxílio: número e extenso no mesmo campo, como os cards do funil
        const vinculoNovo = tipo === "Mudança de vínculo" ? item.para : "";
        const campo = vinculoNovo ? (ehEstagio(vinculoNovo) ? "bolsa" : "salario") : p.salario && p.salario.campo === "bolsa" ? "bolsa" : "salario";
        if (campo === "bolsa") campos[CAMPOS.bolsa] = fmtReais(salarioPara, false) + " (" + maiuscula(porExtenso(salarioPara)) + ")";
        else { campos[CAMPOS.salario] = fmtReais(salarioPara, false); campos[CAMPOS.salarioExtenso] = porExtenso(salarioPara); }
      }
      if (tipo === "Mudança de vínculo" && item.para) campos[CAMPOS.vinculo] = item.para;
      if (Object.keys(campos).length) {
        const linhas = ["[B]Movimentação registrada no app Gestão de Pessoas[/B]", tipo + ", a partir de " + fmt(item.vigencia) + "."];
        if (item.de || item.para) linhas.push((tipo === "Mudança de vínculo" ? "Vínculo" : tipo === "Promoção" ? "Nível" : tipo === "Mudança de função ou área" ? "Função" : "Mudança") +
          ": " + (item.de || "não registrado") + " → " + (item.para || "—") + ".");
        if (item.salarioPara) linhas.push("Salário: " + (item.salarioDe || "não registrado") + " → " + item.salarioPara + (item.motivoSalario ? " (" + item.motivoSalario + ")" : "") + ".");
        if (item.observacao) linhas.push("Observações: " + item.observacao);
        linhas.push("Por " + (autor.nome || "RH") + " em " + fmt(o.hoje) + ".");
        negocio = { id: deAtual.id, campos, comentario: linhas.join("\n") };
      }
    }

    let membro = null;
    if (d.atualizarMembro && p.membro) {
      const m = p.membro, dados = {};
      const linha = (txt) => (m.carreira ? String(m.carreira).replace(/\s+$/, "") + "\n" : "") + item.vigencia + " · " + txt;
      if (tipo === "Promoção") {
        dados.nivel = item.para;
        if (item.senioridade) dados.senioridade = item.senioridade;
        if (item.funcao) dados.funcao = item.funcao;
        dados.carreira = linha("de " + (item.de || "nível não registrado") + " para " + item.para + (item.funcao ? " (" + item.funcao + ")" : "") + " · promoção registrada pelo RH");
      } else if (tipo === "Mudança de função ou área") {
        dados.funcao = item.para;
        dados.carreira = linha("função: de " + (item.de || "não registrada") + " para " + item.para + " · registrada pelo RH");
      } else if (tipo === "Mudança de vínculo" && contratoDoMembro(item.para)) {
        dados.contrato = contratoDoMembro(item.para);
      }
      if (Object.keys(dados).length) membro = dados;
    }
    return { item, negocio, membro };
  }

  /** O que o formulário preenche sozinho quando a pessoa ou o tipo muda: o valor atual de "de" e do salário */
  function valoresAtuais(p, tipo) {
    if (!p) return { de: "", salarioDe: "" };
    const de = tipo === "Promoção" ? p.nivel : tipo === "Mudança de vínculo" ? p.vinculo : tipo === "Mudança de função ou área" ? p.funcao : "";
    const s = p.salario || {};
    return { de: de || "", salarioDe: s.valor > 0 ? fmtReais(s.valor) : s.texto || "" };
  }

  /** As linhas do CSV (Excel) das movimentações filtradas */
  function linhasCsv(eventos) {
    return eventos.map((e) => ({
      "Data": fmt(e.data), "Pessoa": e.nome, "Tipo": e.tipo + (e.prevista ? " (prevista)" : ""), "De": e.de || "", "Para": [e.para, e.funcao].filter(Boolean).join(" · "),
      "Salário anterior": e.salarioDe || "", "Salário novo": e.salarioPara || "", "Motivo": e.motivo || "", "Tipo de saída": e.tipoSaida || "", "Detalhe": e.detalhe || "",
      "Origem": e.origem === "contratos" ? "HR | CONTRATOS" : e.origem === "promocao" ? "Promoção aprovada no app" : e.origem === "app" ? "Registrada pelo RH no app" : "Cadastro do app",
      "Card": e.negocioId || e.promocaoId || "",
    }));
  }

  return {
    CAMPOS, LISTAS, SELECT, VINCULOS, TIPOS, SITUACAO,
    valorDinheiro, fmtReais, porExtenso, ehEstagio, contratoDoMembro, tipoDaEtapa, acharPorNome,
    montar, resumo, anos, tempoDeCasa, conferirRegistro, planoRegistro, valoresAtuais, linhasCsv,
  };
});
