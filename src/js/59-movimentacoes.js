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
    funcao: "UF_CRM_1731590292328", // Função (texto): vazio em todos os cards em 22/12/2026; a planilha de salários passa a gravar
  };
  /** As listas do card, que o repositório troca pelo texto da opção */
  const LISTAS = ["tipoSaida", "motivoSaida", "vinculo"];
  const SELECT = ["ID", "TITLE", "STAGE_ID", "DATE_CREATE", "DATE_MODIFY", "ASSIGNED_BY_ID"].concat(Object.keys(CAMPOS).map((k) => CAMPOS[k]));
  /** As opções da Forma de Vínculo no portal (03/12/2026), para quando a leitura dos campos falhar */
  const VINCULOS = ["Estágio Profissional", "Estágio Voluntário", "Menor Aprendiz", "CLT", "Associado", "Sócio", "PJ"];
  const TIPOS = ["Promoção", "Alteração salarial", "Mudança de vínculo", "Mudança de função ou área", "Outra"];
  const SITUACAO = { ativo: "Ativo", contratacao: "Em contratação", encerramento: "Em encerramento", saiu: "Saiu" };
  /* O registro completo (pedido do usuário, 03/12/2026): um registro muda junto o que precisar. O tipo só classifica e
     decide o que vem marcado; o RH marca o resto. No formulário, cada grupo é a caixa "m_<grupo>". */
  const MUDANCAS = ["nivel", "funcao", "vinculo", "salario"];
  const ROTULO_MUDANCA = { nivel: "Nível e senioridade", funcao: "Função ou área", vinculo: "Vínculo", salario: "Salário" };
  const PADRAO_DO_TIPO = { "Promoção": ["nivel", "salario"], "Alteração salarial": ["salario"], "Mudança de vínculo": ["vinculo"], "Mudança de função ou área": ["funcao"], "Outra": [] };
  /** Os campos da tabela que o registro completo usa: sem eles no Bitrix, o registro não grava (falta "Criar ou completar") */
  const CAMPOS_REGISTRO = ["nivelDe", "nivelPara", "senioridadeDe", "funcaoDe", "vinculoDe", "vinculoPara"];
  /** O valor da lista de níveis que abre o campo de texto livre */
  const OUTRO_NIVEL = "__outro";

  /* ================================================================ textos e valores */
  const texto = (v) => (v === undefined || v === null || v === false ? "" : String(v).replace(/\s+/g, " ").trim());
  const dia = (v) => { const s = String(v || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
  const fmt = (iso) => { const d = dia(iso); return d ? d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : ""; };
  const normalizar = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const mesmoTexto = (a, b) => normalizar(a) === normalizar(b);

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
  const centavos = (n) => Math.round(n * 100) / 100;

  /* ---------------- reajuste em % ---------------- */
  /** "10,5" / "10.5%" / "-3" -> 10.5; sem número, null */
  function lerPct(v) {
    const m = /-?\d+(?:[.,]\d+)?/.exec(String(v === undefined || v === null ? "" : v).replace(/\s+/g, ""));
    return m ? Number(m[0].replace(",", ".")) : null;
  }
  /** 10.456 -> "+10,5%"; 10 -> "+10%" */
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return "";
    const s = Math.abs(n).toFixed(1).replace(".", ",").replace(/,0$/, "");
    return (n > 0.04 ? "+" : n < -0.04 ? "-" : "") + s + "%";
  }
  /** De um valor para outro: { dif, pct }; null quando falta um dos dois */
  function reajuste(de, para) {
    const a = typeof de === "number" ? de : valorDinheiro(de), b = typeof para === "number" ? para : valorDinheiro(para);
    if (!(a > 0) || !(b > 0)) return null;
    return { dif: centavos(b - a), pct: ((b - a) / a) * 100 };
  }
  /** O valor novo por um %: (3800, 10) -> 4180, arredondado no centavo */
  function aplicarPct(de, pct) {
    const a = typeof de === "number" ? de : valorDinheiro(de);
    if (!(a > 0) || pct === null || pct === undefined || !isFinite(pct)) return null;
    return centavos(a * (1 + pct / 100));
  }
  /** "+ R$ 380,00 (+10%)" */
  function textoReajuste(de, para) {
    const r = reajuste(de, para);
    return r ? (r.dif < 0 ? "- " : "+ ") + fmtReais(Math.abs(r.dif)) + " (" + fmtPct(r.pct) + ")" : "";
  }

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
      vinculo: texto(n[CAMPOS.vinculo]), salario: texto(n[CAMPOS.salario]), bolsa: texto(n[CAMPOS.bolsa]), funcao: texto(n[CAMPOS.funcao]), criadoEm: dia(n.DATE_CREATE),
    };
    if (tipoEtapa === "saida" || (x.saida && x.saida <= hoje)) x.situacao = "saiu";
    else if (!x.entrada || x.entrada > hoje) x.situacao = "contratacao";
    else x.situacao = "ativo";
    return x;
  }
  const ordemNegocio = (a, b) => ((a.entrada || a.criadoEm || "") < (b.entrada || b.criadoEm || "") ? -1 : (a.entrada || a.criadoEm || "") > (b.entrada || b.criadoEm || "") ? 1 : Number(a.id) - Number(b.id));

  /** A pessoa de um nome entre os membros (nome igual; todas as palavras; e, fora do modo estrito, o nome do Bitrix
      contido no do card, e primeiro e último nome). Achou mais de um: ninguém, para não ligar a pessoa errada. */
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
        // o card com o nome completo e o Bitrix com o curto ("Adrielle Chiesa Gaio" e "Adrielle Chiesa", 15/12/2026):
        // todas as palavras do nome do Bitrix estão no card
        (x) => { const w = x.n.split(" "); return w.length > 1 && w.every((p) => partes.indexOf(p) >= 0); },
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
    // no estágio vale a bolsa (o salário de um contrato anterior pode ter ficado no card); fora dele, o salário
    const ordem = n && ehEstagio(n.vinculo) ? ["bolsa", "salario"] : ["salario", "bolsa"];
    for (const campo of ordem) if (n && n[campo]) return { texto: n[campo], valor: valorDinheiro(n[campo]), campo, fonte: "card" };
    const ult = p.eventos.filter((e) => e.salarioPara).slice(-1)[0];
    return { texto: ult ? ult.salarioPara : "", valor: ult ? valorDinheiro(ult.salarioPara) : null, campo: ehEstagio(p.vinculo) ? "bolsa" : "salario", fonte: ult ? "app" : "" };
  }
  /** O que um item da tabela mudou: { nivel, senioridade, funcao, vinculo, salario, outro }, cada um { de, para }, só os
      que têm valor. Os itens de antes do registro completo guardavam a mudança em "de"/"para", conforme o tipo. */
  function mudancasDoItem(it) {
    const t = (k) => texto(it[k]);
    const m = {};
    const por = (k, de, para) => { if (de || para) m[k] = { de: de || "", para: para || "" }; };
    const legado = !CAMPOS_REGISTRO.some((k) => t(k)) && !!(t("de") || t("para"));
    if (!legado) {
      por("nivel", t("nivelDe"), t("nivelPara"));
      por("funcao", t("funcaoDe"), t("funcao"));
      por("vinculo", t("vinculoDe"), t("vinculoPara"));
    } else if (it.tipo === "Promoção") { por("nivel", t("de"), t("para")); por("funcao", "", t("funcao")); }
    else if (it.tipo === "Mudança de vínculo") por("vinculo", t("de"), t("para"));
    else if (it.tipo === "Mudança de função ou área") por("funcao", t("de"), t("para"));
    else por("outro", t("de"), t("para"));
    if (t("senioridade") && t("senioridade") !== t("senioridadeDe")) por("senioridade", t("senioridadeDe"), t("senioridade"));
    por("salario", t("salarioDe"), t("salarioPara"));
    return m;
  }
  const ROTULO_CURTO = { nivel: "nível", senioridade: "senioridade", funcao: "função", vinculo: "vínculo", salario: "salário", outro: "" };
  /** As mudanças de um evento em texto: ["nível: Analista I → Analista II", "salário: R$ 3.800,00 → R$ 4.200,00 (+10,5%, Mérito)"] */
  function descreverMudancas(e) {
    const m = (e && e.mud) || {};
    return ["nivel", "senioridade", "funcao", "vinculo", "outro", "salario"].filter((k) => m[k]).map((k) => {
      const x = m[k];
      const rot = ROTULO_CURTO[k] ? ROTULO_CURTO[k] + ": " : "";
      let s = rot + (x.de ? x.de + " → " : "") + (x.para || "—");
      if (k === "salario") {
        const r = reajuste(x.de, x.para);
        const extra = [r ? fmtPct(r.pct) : "", e.motivo || ""].filter(Boolean).join(", ");
        if (extra) s += " (" + extra + ")";
      }
      return s;
    });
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
        nivel: m ? m.nivel || "" : "", senioridade: m ? m.senioridade || "" : "", funcao: (m && m.funcao) || g.atual.funcao || "",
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
      const mud = {};
      if (x.nivel || x.nivelAtual) mud.nivel = { de: texto(x.nivelAtual), para: texto(x.nivel) };
      if (x.senioridade) mud.senioridade = { de: "", para: texto(x.senioridade) };
      if (x.cargo) mud.funcao = { de: "", para: texto(x.cargo) };
      add(p, { tipo: "Promoção", data: dia(x.vigencia) || dia(x.rhEm) || dia(x.data), mud,
        detalhe: x.reajuste ? "reajuste sugerido no pedido: " + x.reajuste : "", origem: "promocao", promocaoId: x.id });
    });
    (o.movimentacoes || []).forEach((it) => {
      const p = pessoaDoMembro(it.membroId);
      if (!p) return;
      const mud = mudancasDoItem(it);
      add(p, { tipo: it.tipo || "Outra", data: dia(it.vigencia) || dia(it.criadoEm), mud,
        salarioDe: mud.salario ? mud.salario.de : "", salarioPara: mud.salario ? mud.salario.para : "", motivo: texto(it.motivoSalario), detalhe: it.observacao || "",
        origem: "app", itemId: it.id, autor: String(it.autor || it.criadoPor || ""), negocioId: it.negocioId || "", cardAtualizado: !!it.cardAtualizado,
        anexos: Array.isArray(it.anexos) ? it.anexos.length : 0 });
    });
    pessoas.forEach((p) => {
      p.eventos.sort(ordemEvento);
      // o card guarda o vínculo de hoje: quem mudou de vínculo entrou com o "de" da primeira mudança depois da entrada
      let entrada = null;
      p.eventos.forEach((e) => {
        if (e.tipo === "Entrada" && e.origem === "contratos") entrada = e;
        else if (entrada && e.mud && e.mud.vinculo && e.mud.vinculo.de) {
          if (!mesmoTexto(entrada.para, e.mud.vinculo.de)) { entrada.para = e.mud.vinculo.de; entrada.detalhe = "como " + e.mud.vinculo.de; }
          entrada = null;
        }
      });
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
  const marcado = (v) => v === true || v === "true" || v === "on" || v === 1 || v === "1";
  /** Os grupos marcados no formulário ("m_nivel", "m_salario"...) */
  const marcadas = (d) => MUDANCAS.filter((k) => marcado(d && d["m_" + k]));
  /** O nível escolhido: o da lista ou, em "Outro", o digitado */
  const nivelEscolhido = (d) => String((d.nivelPara === OUTRO_NIVEL ? d.nivelParaOutro : d.nivelPara) || "").replace(/\s+/g, " ").trim();
  const mesmo = mesmoTexto;

  /** O que falta no formulário -> [mensagens] */
  function conferirRegistro(d, pessoa) {
    const erros = [];
    if (!pessoa) erros.push("Escolha a pessoa.");
    else if (!pessoa.membro) erros.push("Esta pessoa não tem item no Membros do app: ligue o card a um membro antes.");
    if (TIPOS.indexOf(d.tipo) < 0) erros.push("Escolha o tipo da movimentação.");
    if (!dia(d.vigencia)) erros.push("Informe a data em que vale.");
    const t = (k) => String(d[k] || "").trim();
    const ms = marcadas(d);
    const tem = (k) => ms.indexOf(k) >= 0;
    if (d.tipo === "Outra" && !ms.length && !t("observacao")) erros.push("Descreva o que mudou.");
    else if (TIPOS.indexOf(d.tipo) >= 0 && d.tipo !== "Outra" && !ms.length) erros.push("Marque o que muda.");
    if (d.tipo === "Promoção" && ms.length && !tem("nivel") && !tem("funcao")) erros.push("Uma promoção muda o nível ou a função: marque um dos dois.");
    if (d.tipo === "Alteração salarial" && ms.length && !tem("salario")) erros.push("Uma alteração salarial precisa do salário novo: marque o salário.");
    if (tem("nivel")) {
      const n = nivelEscolhido(d);
      if (!n && !t("senioridade")) erros.push("Informe o nível novo.");
      else if (mesmo(n || t("nivelDe"), t("nivelDe")) && mesmo(t("senioridade"), t("senioridadeDe"))) erros.push("O nível e a senioridade novos são iguais aos atuais.");
    }
    if (tem("funcao")) {
      if (!t("funcao")) erros.push("Informe a função ou a área nova.");
      else if (mesmo(t("funcao"), t("funcaoDe"))) erros.push("A função nova é igual à atual.");
    }
    if (tem("vinculo")) {
      if (!t("vinculoPara")) erros.push("Escolha o vínculo novo.");
      else if (mesmo(t("vinculoPara"), t("vinculoDe"))) erros.push("O vínculo novo é igual ao atual.");
    }
    if (tem("salario")) {
      if (!t("salarioPara")) erros.push("Informe o salário novo.");
      else if (!(valorDinheiro(d.salarioPara) > 0)) erros.push("O salário novo não é um valor em reais (ex.: R$ 3.500,00).");
      else if (valorDinheiro(d.salarioPara) === valorDinheiro(d.salarioDe)) erros.push("O salário novo é igual ao atual.");
      if (t("salarioDe") && valorDinheiro(d.salarioDe) === null) erros.push("O salário atual não é um valor em reais (ex.: R$ 3.000,00).");
    }
    return erros;
  }
  /** O salário como fica gravado na movimentação: "R$ 3.500,00" (texto que não é valor fica como veio) */
  const salarioTexto = (v) => { const n = valorDinheiro(v); return String(v || "").trim() ? (n === null ? String(v).trim() : fmtReais(n)) : ""; };

  /** A linha da aba Carreira: "2026-12-01 · de Analista II para Analista III, Sênior (Coordenação) · promoção registrada pelo RH" */
  function linhaCarreira(item) {
    const partes = [];
    if (item.nivelPara || item.senioridade) {
      partes.push((item.nivelPara ? (item.nivelDe ? "de " + item.nivelDe + " " : "") + "para " + item.nivelPara : "senioridade " + item.senioridade) +
        (item.nivelPara && item.senioridade && item.senioridade !== item.senioridadeDe ? ", " + item.senioridade : "") +
        (item.funcao ? " (" + item.funcao + ")" : ""));
    } else if (item.funcao) partes.push("função: " + (item.funcaoDe ? "de " + item.funcaoDe + " " : "") + "para " + item.funcao);
    if (item.vinculoPara) partes.push("vínculo: " + (item.vinculoDe ? "de " + item.vinculoDe + " " : "") + "para " + item.vinculoPara);
    if (!partes.length) return "";
    return item.vigencia + " · " + partes.join(" · ") + " · " + (item.tipo === "Promoção" ? "promoção" : String(item.tipo || "movimentação").toLowerCase()) + " registrada pelo RH";
  }

  /** O que o "Registrar movimentação" grava. o = { pessoa, dados (do formulário), autor: {id, nome}, hoje, edicao (o item, ao editar) }
      -> { item (para a tabela Movimentações), negocio: {id, campos, comentario} | null (o card no HR | CONTRATOS),
           membro: dados | null (o cadastro do membro: nunca o salário) }
      Só vai para o item o que está marcado: ao editar, o grupo desmarcado fica vazio. */
  function planoRegistro(o) {
    const p = o.pessoa, d = o.dados || {}, autor = o.autor || {}, edicao = o.edicao || null;
    const t = (k) => String(d[k] || "").replace(/\s+/g, " ").trim();
    const tipo = d.tipo;
    const ms = marcadas(d);
    const tem = (k) => ms.indexOf(k) >= 0;
    const salarioPara = tem("salario") ? valorDinheiro(d.salarioPara) : null;
    const deAtual = p.atual && p.atual.situacao !== "saiu" ? p.atual : null;
    const nivelPara = tem("nivel") ? nivelEscolhido(d) : "";
    const item = {
      titulo: tipo + " · " + p.nome, tipo, vigencia: dia(d.vigencia),
      nivelDe: tem("nivel") ? t("nivelDe") : "", nivelPara,
      senioridadeDe: tem("nivel") ? t("senioridadeDe") : "", senioridade: tem("nivel") ? t("senioridade") : "",
      funcaoDe: tem("funcao") ? t("funcaoDe") : "", funcao: tem("funcao") ? t("funcao") : "",
      vinculoDe: tem("vinculo") ? t("vinculoDe") : "", vinculoPara: tem("vinculo") ? t("vinculoPara") : "",
      salarioDe: tem("salario") ? salarioTexto(d.salarioDe) : "", salarioPara: salarioPara > 0 ? fmtReais(salarioPara) : "",
      motivoSalario: salarioPara > 0 ? t("motivoSalario") : "", observacao: String(d.observacao || "").trim(),
      // os itens de antes do registro completo guardavam a mudança aqui; o registro novo usa os campos de cada grupo
      de: "", para: "",
    };
    if (!edicao) Object.assign(item, { membroId: p.membroId, responsavel: autor.id, autor: autor.id, negocioId: deAtual ? deAtual.id : "", cardAtualizado: false });
    // a senioridade que não mudou não conta como mudança
    if (item.senioridade && item.senioridade === item.senioridadeDe && !item.nivelPara) item.senioridade = item.senioridadeDe = "";

    let negocio = null;
    const card = edicao ? (deAtual && (!edicao.negocioId || String(edicao.negocioId) === deAtual.id) ? deAtual : null) : deAtual;
    if (marcado(d.atualizarCard) && card) {
      const campos = {};
      if (salarioPara > 0) {
        // estágio guarda a bolsa auxílio: número e extenso no mesmo campo, como os cards do funil
        const campo = item.vinculoPara ? (ehEstagio(item.vinculoPara) ? "bolsa" : "salario") : p.salario && p.salario.campo === "bolsa" ? "bolsa" : "salario";
        if (campo === "bolsa") campos[CAMPOS.bolsa] = fmtReais(salarioPara, false) + " (" + maiuscula(porExtenso(salarioPara)) + ")";
        else { campos[CAMPOS.salario] = fmtReais(salarioPara, false); campos[CAMPOS.salarioExtenso] = porExtenso(salarioPara); }
      }
      if (item.vinculoPara) campos[CAMPOS.vinculo] = item.vinculoPara;
      if (Object.keys(campos).length) {
        const linhas = ["[B]Movimentação " + (edicao ? "corrigida" : "registrada") + " no app Gestão de Pessoas[/B]", tipo + ", a partir de " + fmt(item.vigencia) + "."];
        const de = (v, vazio) => v || vazio || "não registrado";
        if (item.nivelPara) linhas.push("Nível: " + de(item.nivelDe) + " → " + item.nivelPara + ".");
        if (item.senioridade && item.senioridade !== item.senioridadeDe) linhas.push("Senioridade: " + de(item.senioridadeDe, "não registrada") + " → " + item.senioridade + ".");
        if (item.funcao) linhas.push("Função: " + de(item.funcaoDe, "não registrada") + " → " + item.funcao + ".");
        if (item.vinculoPara) linhas.push("Vínculo: " + de(item.vinculoDe) + " → " + item.vinculoPara + ".");
        if (item.salarioPara) {
          const r = reajuste(item.salarioDe, item.salarioPara);
          linhas.push("Salário: " + de(item.salarioDe) + " → " + item.salarioPara + ([r ? fmtPct(r.pct) : "", item.motivoSalario].filter(Boolean).length ? " (" + [r ? fmtPct(r.pct) : "", item.motivoSalario].filter(Boolean).join(", ") + ")" : "") + ".");
        }
        if (item.observacao) linhas.push("Observações: " + item.observacao);
        linhas.push("Por " + (autor.nome || "RH") + " em " + fmt(o.hoje) + ".");
        negocio = { id: card.id, campos, comentario: linhas.join("\n") };
      }
    }

    let membro = null;
    if (marcado(d.atualizarMembro) && p.membro) {
      const m = p.membro, dados = {};
      if (item.nivelPara) dados.nivel = item.nivelPara;
      if (item.senioridade) dados.senioridade = item.senioridade;
      if (item.funcao) dados.funcao = item.funcao;
      if (item.vinculoPara && contratoDoMembro(item.vinculoPara)) dados.contrato = contratoDoMembro(item.vinculoPara);
      // a aba Carreira ganha a linha no registro; ao corrigir, fica como está
      const linha = edicao ? "" : linhaCarreira(item);
      if (linha) dados.carreira = (m.carreira ? String(m.carreira).replace(/\s+$/, "") + "\n" : "") + linha;
      if (Object.keys(dados).length) membro = dados;
    }
    return { item, negocio, membro };
  }

  /** O nível seguinte na lista da Configuração ("Analista I" -> "Analista II"); "" no último ou fora da lista */
  function proximoNivel(atual, niveis) {
    const lista = niveis || [];
    const i = lista.findIndex((n) => mesmo(n, atual));
    return i >= 0 && i < lista.length - 1 ? lista[i + 1] : "";
  }
  /** O que o formulário preenche sozinho quando a pessoa muda: o "atual" de cada grupo e, numa promoção, o nível seguinte */
  function valoresAtuais(p, tipo, niveis) {
    if (!p) return { nivelDe: "", senioridadeDe: "", funcaoDe: "", vinculoDe: "", salarioDe: "" };
    const s = p.salario || {};
    const v = {
      nivelDe: p.nivel || "", senioridadeDe: p.senioridade || "", senioridade: p.senioridade || "", funcaoDe: p.funcao || "", vinculoDe: p.vinculo || "",
      salarioDe: s.valor > 0 ? fmtReais(s.valor) : s.texto || "",
    };
    const prox = tipo === "Promoção" ? proximoNivel(p.nivel, niveis) : "";
    v.nivelPara = prox || "";
    return v;
  }
  /** As caixas marcadas de um tipo: { m_nivel: true, m_salario: true } */
  function marcadasDoTipo(tipo) {
    const v = {};
    MUDANCAS.forEach((k) => { v["m_" + k] = (PADRAO_DO_TIPO[tipo] || []).indexOf(k) >= 0; });
    return v;
  }
  /** Um item já gravado no formato do formulário, para editar (os itens de antes do registro completo também) */
  function itemParaForm(it, niveis) {
    const m = mudancasDoItem(it);
    const v = { tipo: it.tipo || "Outra", vigencia: dia(it.vigencia), motivoSalario: texto(it.motivoSalario), observacao: it.observacao || "" };
    MUDANCAS.forEach((k) => { v["m_" + k] = !!m[k] || (k === "nivel" && !!m.senioridade); });
    if (m.nivel || m.senioridade) {
      v.nivelDe = m.nivel ? m.nivel.de : "";
      const para = m.nivel ? m.nivel.para : "";
      const naLista = (niveis || []).some((n) => n === para);
      v.nivelPara = !para || naLista ? para : OUTRO_NIVEL;
      v.nivelParaOutro = naLista ? "" : para;
      v.senioridadeDe = texto(it.senioridadeDe) || (m.senioridade ? m.senioridade.de : "");
      v.senioridade = texto(it.senioridade);
    }
    if (m.funcao) { v.funcaoDe = m.funcao.de; v.funcao = m.funcao.para; }
    if (m.vinculo) { v.vinculoDe = m.vinculo.de; v.vinculoPara = m.vinculo.para; }
    if (m.salario) { v.salarioDe = m.salario.de; v.salarioPara = m.salario.para; }
    if (m.outro) v.observacao = [v.observacao, "Antes: " + (m.outro.de || "—") + ". Depois: " + (m.outro.para || "—") + "."].filter(Boolean).join("\n");
    return v;
  }

  /** As linhas do CSV (Excel) das movimentações filtradas */
  function linhasCsv(eventos) {
    return eventos.map((e) => {
      const m = e.mud || {};
      const ms = descreverMudancas(Object.assign({}, e, { mud: Object.assign({}, m, { salario: undefined }) }));
      const r = m.salario ? reajuste(m.salario.de, m.salario.para) : null;
      return {
        "Data": fmt(e.data), "Pessoa": e.nome, "Tipo": e.tipo + (e.prevista ? " (prevista)" : ""),
        "Mudanças": e.tipo === "Entrada" ? (e.para ? "como " + e.para : "") : ms.join("; "),
        "Salário anterior": m.salario ? m.salario.de : "", "Salário novo": m.salario ? m.salario.para : "", "Reajuste": r ? fmtPct(r.pct) : "",
        "Motivo": e.motivo || "", "Tipo de saída": e.tipoSaida || "", "Detalhe": e.tipo === "Entrada" ? "" : e.detalhe || "",
        "Origem": e.origem === "contratos" ? "HR | CONTRATOS" : e.origem === "promocao" ? "Promoção aprovada no app" : e.origem === "app" ? "Registrada pelo RH no app" : "Cadastro do app",
        "Card": e.negocioId || e.promocaoId || "",
      };
    });
  }

  /* ================================================================ salários atuais (15/12/2026) */
  /* Pedido do usuário: o financeiro pega o salário atual de todos sem pedir ao RH todo mês. O RH preenche numa planilha
     só, e o card do HR | CONTRATOS continua sendo a fonte (quem não tem card não grava: o RH cria ou liga o card). */
  /** Uma linha por pessoa que não saiu (ativa, em contratação ou em encerramento), por nome */
  function planilhaSalarios(r) {
    return (r.pessoas || []).filter((p) => p.situacao !== "saiu").map((p) => {
      const s = p.salario || {};
      const card = p.atual && p.atual.situacao !== "saiu" ? p.atual : null;
      return {
        chave: p.chave, nome: p.nome, membroId: p.membroId || "", situacao: p.situacao, vinculo: p.vinculo || "",
        funcao: p.funcao || "", nivel: p.nivel || "", senioridade: p.senioridade || "", entrada: p.entrada || "",
        valor: s.valor > 0 ? s.valor : null, texto: s.texto || "", campo: s.campo || (ehEstagio(p.vinculo) ? "bolsa" : "salario"), fonte: s.fonte || "",
        negocioId: card ? card.id : "", foraDoApp: !p.membro, membroEstagio: p.membro ? p.membro.estagio || "" : "",
      };
    });
  }
  /** As colunas do Excel do financeiro. O salário vai como número com vírgula ("3500,00"), que o Excel em português soma. */
  function linhasCsvSalarios(linhas) {
    const num = (n) => (n > 0 ? n.toFixed(2).replace(".", ",") : "");
    return linhas.map((l) => ({
      "Nome": l.nome, "Situação": SITUACAO[l.situacao] || l.situacao, "Vínculo": l.vinculo, "Função": l.funcao, "Nível": l.nivel, "Senioridade": l.senioridade,
      "Entrada": fmt(l.entrada), "Salário atual (R$)": num(l.valor), "Tipo": l.valor > 0 ? (l.campo === "bolsa" ? "Bolsa auxílio" : "Salário") : "",
      "Origem": !l.valor ? (l.texto ? "valor do card fora do formato: " + l.texto : "não informado") : l.fonte === "app" ? "última movimentação registrada no app" : "HR | CONTRATOS",
      "Card": l.negocioId || "",
    }));
  }
  /** O que gravar no card quando o RH informa o salário atual na planilha: { id, campos, comentario }, ou null quando não
      muda nada ou não há card. Estágio grava a bolsa (número e extenso no mesmo campo), como os cards do funil. */
  function planoSalarioAtual(linha, novo, autor, hoje) {
    const v = valorDinheiro(novo);
    if (!linha || !linha.negocioId || !(v > 0)) return null;
    if (linha.valor !== null && Math.abs(linha.valor - v) < 0.005 && linha.fonte === "card") return null;
    const campos = {};
    if (linha.campo === "bolsa") campos[CAMPOS.bolsa] = fmtReais(v, false) + " (" + maiuscula(porExtenso(v)) + ")";
    else { campos[CAMPOS.salario] = fmtReais(v, false); campos[CAMPOS.salarioExtenso] = porExtenso(v); }
    const antes = linha.valor > 0 ? fmtReais(linha.valor) : linha.texto || "não informado";
    const comentario = ["[B]Salário atual informado pelo RH no app Gestão de Pessoas[/B]",
      (linha.campo === "bolsa" ? "Bolsa auxílio" : "Salário") + ": " + antes + " → " + fmtReais(v) + ".",
      "Conferência da planilha de salários atuais, não é uma movimentação. Reajustes e promoções: \"Registrar movimentação\".",
      "Por " + ((autor && autor.nome) || "RH") + " em " + fmt(hoje) + "."].join("\n");
    return { id: linha.negocioId, campos, comentario, valor: v };
  }

  /* ---------------- a planilha inteira editável e tirar da lista (22/12/2026) ---------------- */
  /* Pedido do RH (Luciele): editar na planilha também o vínculo, a função, o nível e a entrada, e tirar dela quem não
     deveria estar. O que tem campo no card do HR | CONTRATOS vai para o card (vínculo, função, entrada, salário ou bolsa);
     a função e o nível vão também para o cadastro do membro, de onde as outras telas leem. O card não tem nível. */
  const soFuncao = (t) => { const p = String(t || "").split("·").map((x) => x.trim()).filter(Boolean); return p.length > 1 ? p.slice(1).join(" · ") : p.join(""); };
  /** A função nova no "Departamento e função" do Membros, sem perder o departamento: ("Comercial · SDR", "Closer") -> "Comercial · Closer" */
  function trocarFuncao(original, nova) {
    const n = texto(nova);
    const partes = String(original || "").split("·").map((x) => x.trim()).filter(Boolean);
    return partes.length > 1 && n ? partes[0] + " · " + n : n;
  }
  /** O que gravar quando o RH muda uma linha da planilha. novo = só o que mudou na tela: { vinculo, funcao, nivel,
      entrada, salario }. o = { autor, hoje, opcoesVinculo } -> { erros, mudou: ["vínculo", ...], negocio: { id, campos,
      comentario } | null, membro: { ...dados do Membros } | null }. Campo apagado não limpa nada. */
  function planoLinhaSalarios(linha, novo, o) {
    const erros = [], mudou = [], campos = {}, dados = {}, linhas = [];
    const n = novo || {}, op = o || {};
    const temCard = !!linha.negocioId, temMembro = !!linha.membroId;
    const de = (v, vazio) => v || vazio || "não informado";
    const semCard = (oque) => erros.push(linha.nome + ": sem card no HR | CONTRATOS, " + oque + " não tem onde ficar (ligue o card na aba Pessoas)");
    let vinculo = linha.vinculo;
    const vin = texto(n.vinculo);
    if (vin && !mesmoTexto(vin, linha.vinculo)) {
      const opcoes = op.opcoesVinculo && op.opcoesVinculo.length ? op.opcoesVinculo : VINCULOS;
      const certa = opcoes.find((x) => mesmoTexto(x, vin));
      if (!certa) erros.push(linha.nome + ": o vínculo \"" + vin + "\" não existe no HR | CONTRATOS");
      else if (!temCard) semCard("o vínculo");
      else {
        campos[CAMPOS.vinculo] = certa; vinculo = certa; mudou.push("vínculo");
        linhas.push("Vínculo: " + de(linha.vinculo) + " → " + certa + ".");
        if (temMembro && contratoDoMembro(certa)) dados.contrato = contratoDoMembro(certa);
      }
    }
    const fun = texto(n.funcao);
    if (fun && !mesmoTexto(fun, soFuncao(linha.funcao))) {
      if (!temCard && !temMembro) semCard("a função");
      else {
        if (temMembro) dados.funcao = trocarFuncao(linha.funcao, fun);
        if (temCard) campos[CAMPOS.funcao] = fun;
        mudou.push("função");
        linhas.push("Função: " + de(soFuncao(linha.funcao), "não registrada") + " → " + fun + ".");
      }
    }
    const niv = texto(n.nivel);
    if (niv && !mesmoTexto(niv, linha.nivel)) {
      if (!temMembro) erros.push(linha.nome + ": o nível fica no cadastro do app, e essa pessoa não está no app");
      else { dados.nivel = niv; mudou.push("nível"); linhas.push("Nível (cadastro do app): " + de(linha.nivel) + " → " + niv + "."); }
    }
    if (texto(n.entrada)) {
      const d = dia(n.entrada);
      if (!d) erros.push(linha.nome + ": \"" + texto(n.entrada) + "\" não é uma data");
      else if (d !== linha.entrada) {
        if (!temCard) semCard("a data de entrada");
        else { campos[CAMPOS.entrada] = d; mudou.push("entrada"); linhas.push("Data de entrada: " + de(fmt(linha.entrada)) + " → " + fmt(d) + "."); }
      }
    }
    if (texto(n.salario)) {
      const v = valorDinheiro(n.salario);
      // o vínculo novo decide o campo: estágio grava a bolsa
      const campo = mudou.indexOf("vínculo") >= 0 ? (ehEstagio(vinculo) ? "bolsa" : "salario") : linha.campo;
      if (!(v > 0)) erros.push(linha.nome + ": \"" + texto(n.salario) + "\" não é um valor");
      else if (!(linha.valor !== null && Math.abs(linha.valor - v) < 0.005 && linha.fonte === "card" && campo === linha.campo)) {
        if (!temCard) semCard("o salário");
        else {
          if (campo === "bolsa") campos[CAMPOS.bolsa] = fmtReais(v, false) + " (" + maiuscula(porExtenso(v)) + ")";
          else { campos[CAMPOS.salario] = fmtReais(v, false); campos[CAMPOS.salarioExtenso] = porExtenso(v); }
          mudou.push(campo === "bolsa" ? "bolsa" : "salário");
          linhas.push((campo === "bolsa" ? "Bolsa auxílio" : "Salário") + ": " + (linha.valor > 0 ? fmtReais(linha.valor) : linha.texto || "não informado") + " → " + fmtReais(v) + ".");
        }
      }
    }
    if (erros.length) return { erros, mudou: [], negocio: null, membro: null };
    const negocio = temCard && Object.keys(campos).length ? {
      id: linha.negocioId, campos,
      comentario: ["[B]Planilha de salários atuais: dados atualizados pelo RH no app Gestão de Pessoas[/B]"].concat(linhas,
        ["Conferência da planilha, não é uma movimentação. Reajustes e promoções: \"Registrar movimentação\".",
          "Por " + ((op.autor && op.autor.nome) || "RH") + " em " + fmt(op.hoje) + "."]).join("\n"),
    } : null;
    return { erros, mudou, negocio, membro: Object.keys(dados).length ? dados : null };
  }

  /** As colunas finais do funil para onde o RH pode tirar alguém (Desligamentos, Banido, Processo Cancelado) */
  const etapasParaTirar = (etapas) => (etapas || []).filter((e) => e.semantica === "F");
  /** A coluna de desligamento: a final de saída com "deslig" no nome; sem ela, a primeira de saída */
  function etapaDeSaida(etapas) {
    const saidas = etapasParaTirar(etapas).filter((e) => tipoDaEtapa(e) === "saida");
    return saidas.find((e) => /deslig/i.test(e.nome)) || saidas[0] || null;
  }
  const ROTULO_CADASTRO = { SUCCESS: "Encerrado", FAIL: "Arquivado" };
  /** Tirar alguém da planilha. d = { etapa, saida, tipoSaida, motivoSaida, cadastro: "SUCCESS" | "FAIL" | "", observacao }
      o = { etapas, autor, hoje } -> { erros, negocio: { id, estagio, campos, comentario } | null, membro: { estagio } | null,
      comentarioMembro }. O card vai para a coluna escolhida (Desligamentos pede a data de saída, como todos os 131 cards
      dela em 22/12/2026); o cadastro no app vai para Encerrado (saiu da empresa) ou Arquivado (não deveria estar no app). */
  function planoTirarDaLista(linha, d, o) {
    const erros = [], op = o || {}, x = d || {};
    const quem = (op.autor && op.autor.nome) || "RH";
    let negocio = null;
    if (linha.negocioId) {
      const e = etapasParaTirar(op.etapas).find((y) => y.id === x.etapa);
      const saida = dia(x.saida);
      if (!e) erros.push("Escolha a coluna do HR | CONTRATOS.");
      else if (tipoDaEtapa(e) === "saida" && !saida) erros.push("Informe a data de saída.");
      if (texto(x.saida) && !saida) erros.push("A data de saída não é uma data.");
      if (saida && linha.entrada && saida < linha.entrada) erros.push("A data de saída é antes da entrada (" + fmt(linha.entrada) + ").");
      if (e && !erros.length) {
        const campos = {};
        if (saida) campos[CAMPOS.saida] = saida;
        if (texto(x.tipoSaida)) campos[CAMPOS.tipoSaida] = texto(x.tipoSaida);
        if (texto(x.motivoSaida)) campos[CAMPOS.motivoSaida] = texto(x.motivoSaida);
        const linhas = ["[B]Tirado da planilha de salários atuais pelo RH no app Gestão de Pessoas[/B]", "Card movido para \"" + e.nome + "\"."];
        if (saida) linhas.push("Data de saída: " + fmt(saida) + ".");
        const tm = [texto(x.tipoSaida), texto(x.motivoSaida)].filter(Boolean).join(" · ");
        if (tm) linhas.push("Desligamento: " + tm + ".");
        if (texto(x.observacao)) linhas.push("Observação: " + String(x.observacao).trim());
        linhas.push("Por " + quem + " em " + fmt(op.hoje) + ".");
        negocio = { id: linha.negocioId, estagio: e.id, campos, comentario: linhas.join("\n") };
      }
    }
    const cadastro = ROTULO_CADASTRO[x.cadastro] ? x.cadastro : "";
    if (!linha.negocioId && !(linha.membroId && cadastro)) erros.push("Essa pessoa não tem card no HR | CONTRATOS: escolha o que fazer com o cadastro no app.");
    const membro = !erros.length && linha.membroId && cadastro && cadastro !== linha.membroEstagio ? { estagio: cadastro } : null;
    const comentarioMembro = membro ? "Tirado da planilha de salários atuais por " + quem + " em " + fmt(op.hoje) + ": cadastro em " + ROTULO_CADASTRO[cadastro] + "." +
      (texto(x.observacao) ? " Observação: " + String(x.observacao).trim() : "") : "";
    return { erros, negocio: erros.length ? null : negocio, membro, comentarioMembro };
  }

  return {
    planilhaSalarios, linhasCsvSalarios, planoSalarioAtual, planoLinhaSalarios, planoTirarDaLista, etapasParaTirar, etapaDeSaida, trocarFuncao, ROTULO_CADASTRO,
    CAMPOS, LISTAS, SELECT, VINCULOS, TIPOS, SITUACAO, MUDANCAS, ROTULO_MUDANCA, PADRAO_DO_TIPO, CAMPOS_REGISTRO, OUTRO_NIVEL,
    valorDinheiro, fmtReais, porExtenso, ehEstagio, contratoDoMembro, tipoDaEtapa, acharPorNome,
    lerPct, fmtPct, reajuste, aplicarPct, textoReajuste,
    montar, resumo, anos, tempoDeCasa, mudancasDoItem, descreverMudancas,
    conferirRegistro, planoRegistro, linhaCarreira, proximoNivel, valoresAtuais, marcadasDoTipo, itemParaForm, linhasCsv,
  };
});
