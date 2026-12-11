/* =====================================================================================
   SALDO DE PAUSA REMUNERADA E AVISOS DE EXPIRAÇÃO — mensagem do RH de 01/12/2026
   -------------------------------------------------------------------------------------
   A regra do RH: "a partir do momento em que o contrato completa 12 meses, o membro passa
   a ter mais 12 meses para usufruir dos 30 dias de pausa remunerada. Caso os dias não sejam
   utilizados dentro desse prazo, eles expiram". Avisos ao próprio membro quando faltarem 6
   e 3 meses para expirar, só com os dias ainda não usados.

   O app não tem as férias de antes dele existir. Por isso (escolha do usuário em 01/12/2026):
   - o RH informa o SALDO EM ABERTO de cada pessoa no cadastro (Membros: dias e "usar até").
     Os 16 da mensagem do RH ("não tiraram tudo em 2026") vão com prazo de 30/06/2027;
   - a cada aniversário de contrato DAQUI EM DIANTE (a partir de INICIO), o app soma 30 dias,
     que valem até a véspera do aniversário seguinte;
   - as férias aprovadas descontam, primeiro do saldo que expira antes. Do saldo do RH, só as
     registradas depois que o RH conferiu o saldo (saldoEm): as anteriores ele já descontou.
     De um ano de contrato, só as que começam dentro do período dele.
   - o saldo que o RH confere é o daquele dia (08/12/2026): os anos de contrato que fecharam até a
     conferência já estão nele, e o app só soma os que fecham depois. Assim o "Ajustar saldo" corrige
     qualquer número, e o RH pode conferir "sem dias em aberto" (saldoDias 0 com saldoEm).
   Day off não desconta. A semana de férias coletivas desconta dos anos de contrato (é parte dos 30 dias), mas não do
   saldo do RH: ele é o que resta dos 23 dias (a lista de 01/12/2026 traz 7, 8, 15 e 16, as partes de 7 + 16 e 8 + 15),
   sem a semana coletiva, que o RH registra à parte (Semanas coletivas, 11/12/2026). Pela mesma razão, a semana coletiva
   sozinha pela frente não faz a situação virar "Férias agendadas".
   A situação de cada pessoa (De férias, Férias agendadas, pendentes, concluídas, Saldo indisponível) é do pedido do RH de 08/12/2026.
   Funções puras (Node + navegador): test/saldo.test.js.
   ===================================================================================== */
(function (raiz, fabrica) {
  const m = fabrica(raiz.GP && raiz.GP.calc ? raiz.GP.calc : require("./10-calc.js"));
  if (typeof module === "object" && module.exports) module.exports = m;
  else { raiz.GP = raiz.GP || {}; raiz.GP.saldo = m; }
})(typeof window !== "undefined" ? window : globalThis, function (calc) {
  "use strict";

  const INICIO = "2026-12-01";   // a regra vale desde a mensagem do RH: os anos de contrato que fecham a partir daqui
  const DIAS_POR_ANO = 30;
  const AVISOS_MESES = [6, 3];   // meses antes de expirar
  const PRAZO_SALDO_2026 = "2027-06-30"; // "devem tirar no primeiro semestre de 2027"

  /** Soma meses a uma data (o dia 31 vira o último dia do mês, quando falta) */
  function addMeses(iso, n) {
    const a = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)) - 1 + n, d = Number(iso.slice(8, 10));
    const ano = a + Math.floor(m / 12), mes = ((m % 12) + 12) % 12;
    const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    return ano + "-" + String(mes + 1).padStart(2, "0") + "-" + String(Math.min(d, ultimo)).padStart(2, "0");
  }
  const dia = (x) => String(x || "").slice(0, 10);
  const instante = (x) => { const t = Date.parse(String(x || "")); return isNaN(t) ? null : t; };
  /** O dia, em Brasília, em que o RH conferiu o saldo da pessoa ("" se nunca conferiu) */
  function diaDaConferencia(membro) {
    const t = instante(membro && membro.saldoEm);
    return t === null ? "" : new Date(t - 3 * 3600 * 1000).toISOString().slice(0, 10);
  }

  /** Os saldos da pessoa antes dos descontos: o do RH e um por aniversário de contrato a partir de INICIO.
      membro = item do Membros ({ingresso, saldoDias, saldoAte, saldoEm}). Gera até 2 anos depois de hoje
      (para descontar férias já aprovadas lá na frente). */
  function creditos(membro, hoje) {
    const m = membro || {};
    const lista = [];
    const diasRH = Number(m.saldoDias) || 0;
    if (diasRH > 0 && calc.dataValida(dia(m.saldoAte))) {
      lista.push({ origem: "rh", dias: diasRH, de: dia(m.saldoEm) || INICIO, ate: dia(m.saldoAte), desde: m.saldoEm || "" });
    }
    const ingresso = dia(m.ingresso);
    const conferido = diaDaConferencia(m);
    if (calc.dataValida(ingresso)) {
      const limite = addMeses(hoje, 24);
      for (let k = 1; k < 80; k++) {
        const de = addMeses(ingresso, 12 * k);
        if (de > limite) break;
        // antes da regra, ou já dentro do saldo que o RH conferiu
        if (de < INICIO || (conferido && de <= conferido)) continue;
        lista.push({ origem: "contrato", ano: k, dias: DIAS_POR_ANO, de, ate: calc.addDias(addMeses(ingresso, 12 * (k + 1)), -1) });
      }
    }
    return lista;
  }

  /** As férias aprovadas da pessoa, que descontam do saldo (day off e bloqueio da liderança não) */
  function usos(ferias, uid) {
    return (ferias || []).filter((p) => String(p.responsavel) === String(uid) && p.estagio === "SUCCESS" && !p.bloqueio &&
      p.tipo === "Férias" && calc.dataValida(dia(p.inicio)))
      .map((p) => ({ id: p.id, inicio: dia(p.inicio), dias: Number(p.dias) || (calc.diffDias(dia(p.inicio), dia(p.fim || p.inicio)) + 1), criadoEm: p.criadoEm || "", coletiva: !!p.coletiva }))
      .sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0));
  }

  /** O que uma ausência pode usar: do saldo do RH, se foi registrada depois da conferência, começa até o prazo e não é
      a semana coletiva (o saldo do RH é o dos 23 dias); de um ano de contrato, se começa dentro do período dele */
  function cabe(c, u) {
    if (u.inicio > c.ate) return false;
    if (c.origem === "rh") {
      if (u.coletiva) return false;
      const desde = instante(c.desde), criado = instante(u.criadoEm);
      return desde === null || criado === null || criado > desde;
    }
    return u.inicio >= c.de;
  }

  /** Cada saldo com o que já foi usado e o que resta, do que expira primeiro ao último.
      -> [{origem, ano?, dias, usados, restantes, de, ate, adquirido, expirado}] */
  function saldos(membro, ferias, hoje) {
    const cs = creditos(membro, hoje).map((c) => Object.assign({ usados: 0 }, c))
      .sort((a, b) => (a.ate < b.ate ? -1 : a.ate > b.ate ? 1 : a.de < b.de ? -1 : 1));
    usos(ferias, (membro || {}).responsavel).forEach((u) => {
      let resta = u.dias;
      cs.forEach((c) => {
        if (resta <= 0 || !cabe(c, u)) return;
        const usar = Math.min(resta, c.dias - c.usados);
        c.usados += usar;
        resta -= usar;
      });
    });
    // o saldo do RH vale desde que o RH informou (a data da conferência é gravada em UTC: à noite já é o dia seguinte)
    return cs.map((c) => Object.assign(c, { restantes: c.dias - c.usados, adquirido: c.origem === "rh" || c.de <= hoje, expirado: c.ate < hoje }));
  }

  /** Para a tela: o que vale hoje (adquirido e não expirado), a próxima expiração com dias e o próximo ano de contrato */
  function resumo(lista, hoje) {
    const ativos = (lista || []).filter((c) => c.adquirido && !c.expirado);
    const comDias = ativos.filter((c) => c.restantes > 0);
    return {
      disponiveis: ativos.reduce((n, c) => n + c.restantes, 0),
      ativos,
      proximaExpiracao: comDias[0] || null,
      proximoAno: (lista || []).filter((c) => c.origem === "contrato" && !c.adquirido).sort((a, b) => (a.de < b.de ? -1 : 1))[0] || null,
    };
  }

  /** As férias aprovadas da pessoa que ainda não acabaram, da mais próxima à última -> [{id, inicio, fim, coletiva}] */
  function feriasPelaFrente(ferias, uid, hoje) {
    return (ferias || []).filter((p) => String(p.responsavel) === String(uid) && p.estagio === "SUCCESS" && !p.bloqueio &&
      p.tipo === "Férias" && calc.dataValida(dia(p.inicio)))
      .map((p) => ({ id: p.id, inicio: dia(p.inicio), fim: calc.dataValida(dia(p.fim)) ? dia(p.fim) : dia(p.inicio), coletiva: !!p.coletiva }))
      .filter((p) => p.fim >= hoje)
      .sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0));
  }

  /** A situação das férias da pessoa, para o RH e a liderança (pedido do RH de 08/12/2026): "0 dias" não dizia se a
      pessoa já tirou tudo, se agendou e ainda não tirou ou se ainda não completou 12 meses. Na ordem:
      - de férias agora (a semana coletiva também); senão, com férias aprovadas pela frente: "Férias agendadas" (mesmo
        que ainda sobrem dias), sem contar a semana coletiva, que é de todos;
      - com dias para usar: "Férias pendentes";
      - sem dias e sem 12 meses de contrato: "Saldo indisponível";
      - sem dias e com o saldo conferido pelo RH: "Férias concluídas";
      - sem dias e sem conferência: o app não sabe se a pessoa tirou tudo, então "A conferir pelo RH".
      -> {codigo, texto, agora, proximas, dozeMeses} */
  const SITUACOES = {
    deFerias: "De férias", agendadas: "Férias agendadas", pendentes: "Férias pendentes",
    indisponivel: "Saldo indisponível", concluidas: "Férias concluídas", aConferir: "A conferir pelo RH",
  };
  function situacao(membro, ferias, hoje, jaResumido) {
    const m = membro || {};
    const r = jaResumido || resumo(saldos(m, ferias, hoje), hoje);
    const frente = feriasPelaFrente(ferias, m.responsavel, hoje);
    const agora = frente.find((p) => p.inicio <= hoje) || null;
    const ingresso = dia(m.ingresso);
    const dozeMeses = calc.dataValida(ingresso) ? addMeses(ingresso, 12) : "";
    let codigo;
    if (agora) codigo = "deFerias";
    else if (frente.some((p) => !p.coletiva)) codigo = "agendadas";
    else if (r.disponiveis > 0) codigo = "pendentes";
    else if (dozeMeses && dozeMeses > hoje) codigo = "indisponivel";
    else if (diaDaConferencia(m)) codigo = "concluidas";
    else codigo = "aConferir";
    return { codigo, texto: SITUACOES[codigo], agora, proximas: frente.filter((p) => p !== agora), dozeMeses };
  }

  /** Os avisos de expiração que caem entre o dia útil anterior (exclusive) e hoje (inclusive), como os da 4.4:
      a rotina das 8h não guarda estado, e o marco de um fim de semana sai no dia útil seguinte.
      -> [{meses, dias, ate, origem}] */
  function avisosDoDia(membro, ferias, hoje, antes) {
    const out = [];
    saldos(membro, ferias, hoje).filter((c) => c.adquirido && !c.expirado && c.restantes > 0).forEach((c) => {
      AVISOS_MESES.forEach((meses) => {
        const marco = addMeses(c.ate, -meses);
        if (marco > antes && marco <= hoje && marco >= c.de) out.push({ meses, dias: c.restantes, ate: c.ate, origem: c.origem });
      });
    });
    return out;
  }

  const diasTxt = (n) => n + (n === 1 ? " dia" : " dias");
  /** O texto do aviso ao membro. Sem tom de cobrança: é um lembrete para se planejar (glossário do RH). */
  function textoAviso(a) {
    const prazo = calc.fmtDataAno(a.ate);
    if (a.meses >= 6) {
      return "Pausa remunerada: você tem " + diasTxt(a.dias) + " que expiram em " + prazo + " (faltam 6 meses). " +
        "É um bom momento para se planejar e agendar esses dias com a sua liderança.";
    }
    return "Pausa remunerada: faltam " + a.meses + " meses para " + (a.dias === 1 ? "o seu 1 dia expirar" : "os seus " + a.dias + " dias expirarem") +
      " (" + prazo + "). Agende os dias pendentes antes do prazo: depois dele, eles deixam de valer.";
  }

  /** "Nome: 9 dias" por linha (a lista que o RH mandou) -> [{nome, dias}] e as linhas que não deu para ler */
  function lerLista(texto) {
    const itens = [], ignoradas = [];
    String(texto || "").split(/\r?\n/).forEach((linha) => {
      const l = linha.trim();
      if (!l) return;
      const m = l.match(/^(.+?)\s*[:\-–—|]\s*(\d{1,3})\s*(dias?)?\s*$/i);
      if (m) itens.push({ nome: m[1].trim(), dias: Number(m[2]) });
      else ignoradas.push(l);
    });
    return { itens, ignoradas };
  }
  const normalizar = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  /** Acha a pessoa da lista entre os membros (nome igual; senão todas as palavras; senão primeiro nome + último).
      nomeDe(m) -> nome no Bitrix. -> o membro, ou null quando não achou ou achou mais de um */
  function acharMembro(nome, membros, nomeDe) {
    const n = normalizar(nome), partes = n.split(" ");
    const nomes = (membros || []).map((m) => ({ m, n: normalizar(nomeDe(m)) }));
    const tentativas = [
      (x) => x.n === n,
      (x) => partes.every((p) => x.n.split(" ").indexOf(p) >= 0),
      (x) => x.n.split(" ")[0] === partes[0] && x.n.split(" ").slice(-1)[0] === partes[partes.length - 1],
      (x) => x.n.split(" ")[0] === partes[0] && partes.length > 1 && x.n.indexOf(partes[partes.length - 1].slice(0, 5)) >= 0,
    ];
    for (const t of tentativas) {
      const achados = nomes.filter(t);
      if (achados.length === 1) return achados[0].m;
      if (achados.length > 1) return null;
    }
    return null;
  }

  return { INICIO, DIAS_POR_ANO, AVISOS_MESES, PRAZO_SALDO_2026, SITUACOES, addMeses, diaDaConferencia, creditos, usos, saldos, resumo, feriasPelaFrente, situacao,
    avisosDoDia, textoAviso, lerLista, acharMembro };
});
