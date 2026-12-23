/* =====================================================================================
   DOMÍNIO — regras de negócio sobre os registros carregados
   -------------------------------------------------------------------------------------
   Funções puras: recebem o contexto (ctx) e devolvem dados prontos para a tela. Não
   tocam no DOM nem no Bitrix, por isso são testadas no Node (test/dominio.test.js).

   ctx = { hoje, eu, config, usuarios, departamentos, registros: {membros, feedbacks, ciclo,
           planos, encerramentos, onboarding, leituras, planejamento, finalistas},
           vagas, offboarding }
   Os feriados vêm da lei e do calendário do RH (processo Feriados); as ausências, das que o RH registra em
   Férias e ausências. O calendário do Bitrix não é usado: a empresa não usa (04/11/2026).
   indexar(ctx) monta os mapas usados por todas as outras funções.
   ===================================================================================== */
(function (raiz, fabrica) {
  const m = fabrica(raiz.GP && raiz.GP.calc ? raiz.GP.calc : require("./10-calc.js"));
  if (typeof module === "object" && module.exports) module.exports = m;
  else { raiz.GP = raiz.GP || {}; raiz.GP.dominio = m; }
})(typeof window !== "undefined" ? window : globalThis, function (calc) {
  "use strict";

  const ESTAGIOS_FORA = ["SUCCESS", "FAIL"]; // Membros: Encerrado e Arquivado
  const MOTIVOS_COM_TRAVA = ["Resultados abaixo do acordado", "Desalinhamento de perfil"];
  const MOTIVOS_ABREVIADOS = ["Reestruturação da área", "Fim do prazo previsto no contrato"];
  const MOTIVO_GRAVE = "Situação grave ou urgente";
  const MSG_TRAVA = "Este motivo exige 2 feedbacks SCI de desenvolvimento e um plano de melhoria de 60 dias encerrado sem os resultados.";
  const MSG_JUSTIFICATIVA = "Registre a justificativa do fluxo abreviado.";
  // Reunião de 29/10/2026: a avaliação de desempenho (evidências do trimestre, leituras marcadas como
  // relevantes e o ano) sai do app e volta em 2027. Com false, nada disso gera pendência nem indicador.
  const DESEMPENHO_ATIVO = false;
  // Tipos que a liderança registra: abertura e encerramento de plano saíram do formulário (29/10/2026)
  const TIPOS_FEEDBACK_REGISTRO = ["Reconhecimento", "Desenvolvimento"];

  /* Início das cobranças (pedido do RH, 07/12/2026: "zerar todas as obrigatoriedades com datas deste ano, para que as
     lideranças se sintam menos bombardeadas", e o calendário das rotinas de 1:1 a partir de janeiro de 2027).
     Uma obrigação com prazo antes desta data não vira pendência nem atraso, não entra nos avisos e não conta nos
     indicadores; o 1:1 do mês e o O2O contam a partir do mês e do trimestre que começam nela. A Revisão de Progresso
     tem as próprias datas (58-revisao.js) e não passa por aqui. Pedidos e aprovações (encerramento, férias, promoção)
     também não: são decisões que alguém espera.
     config.obrigacoesDesde troca a data ("" desliga). A demonstração desliga, porque o hoje dela é 08/10/2026. */
  const OBRIGACOES_DESDE = "2027-01-01";
  function obrigacoesDesde(ctx) {
    const c = (ctx && ctx.config) || {};
    if (typeof c.obrigacoesDesde === "string") return c.obrigacoesDesde;
    return c.demo ? "" : OBRIGACOES_DESDE;
  }
  /** O prazo é cobrado? (sem prazo, sim: não é uma obrigação com data) */
  function cobra(ctx, prazo) { const d = obrigacoesDesde(ctx); return !d || !prazo || String(prazo).slice(0, 10) >= d; }
  /** Atrasado, só se o prazo é cobrado */
  function atrasou(ctx, prazo) { return !!prazo && cobra(ctx, prazo) && calc.atrasado(prazo, ctx.hoje); }

  /* ================================================================ índices */
  function indexar(ctx) {
    const r = ctx.registros || {};
    const idx = {
      usuario: {}, depto: {}, membro: {}, membroPorUsuario: {}, porMembro: {}, porId: {},
    };
    (ctx.usuarios || []).forEach((u) => { idx.usuario[u.id] = u; });
    (ctx.departamentos || []).forEach((d) => { idx.depto[d.id] = d; });
    (r.membros || []).forEach((m) => { idx.membro[m.id] = m; if (m.responsavel) idx.membroPorUsuario[m.responsavel] = m; });
    Object.keys(r).forEach((chave) => {
      idx.porMembro[chave] = {};
      idx.porId[chave] = {};
      (r[chave] || []).forEach((it) => {
        idx.porId[chave][it.id] = it;
        if (it.membroId) (idx.porMembro[chave][it.membroId] = idx.porMembro[chave][it.membroId] || []).push(it);
      });
    });
    ctx.idx = idx;
    ctx.tri = calc.trimestreDe(ctx.hoje);
    ctx.triAnterior = calc.trimestreAnterior(ctx.tri);
    ctx._feriadosDe = null; // os feriados do RH podem ter mudado
    return ctx;
  }
  const doMembro = (ctx, chave, membroId) => (ctx.idx.porMembro[chave] && ctx.idx.porMembro[chave][membroId]) || [];

  /* ================================================================ pessoas */
  function pessoa(ctx, userId) {
    const u = ctx.idx.usuario[String(userId || "")];
    return u || { id: String(userId || ""), nome: userId ? "Usuário " + userId : "—", foto: "", email: "", departamentos: [], aniversario: "" };
  }
  /** Dados do membro para a tela: nome e foto sempre do perfil do Bitrix (2.5) */
  function infoMembro(ctx, m) {
    const u = pessoa(ctx, m.responsavel);
    const cidade = /BA/.test(m.cidade || "") ? "BA" : "SP";
    return Object.assign({}, m, {
      nome: u.nome || m.titulo, foto: u.foto, email: u.email, aniversario: m.ocultarAniversario ? "" : u.aniversario,
      cidadeSigla: cidade, userId: m.responsavel, cargo: u.cargo,
    });
  }
  function membrosAtivos(lista) { return lista.filter((m) => ESTAGIOS_FORA.indexOf(m.estagio) < 0); }

  /* ================================================================ estrutura e papéis (1.1, 1.2, 2.4) */
  function deptosChefiados(ctx, uid) { return (ctx.departamentos || []).filter((d) => d.chefe === String(uid)).map((d) => d.id); }
  function descendentes(ctx, deptoId) {
    const filhos = (ctx.departamentos || []).filter((d) => d.pai === deptoId).map((d) => d.id);
    return filhos.reduce((acc, f) => acc.concat([f], descendentes(ctx, f)), []);
  }
  const naLista = (lista, uid) => (lista || []).some((p) => String(p.id) === String(uid));

  /** O acesso no app que o RH definiu no cadastro da pessoa em Membros (30/11/2026): "Membro", "Liderança" ou "" (pela
      estrutura). Quem não lê o próprio item em Membros (o membro não tem leitura no CRM) recebe o valor do servidor na
      abertura do app, em ctx.papeisApp. */
  function papelNoApp(ctx, uid) {
    const id = String(uid || "");
    const m = ctx.idx && ctx.idx.membroPorUsuario ? ctx.idx.membroPorUsuario[id] : null;
    if (m && m.papelApp) return m.papelApp;
    return (ctx.papeisApp && ctx.papeisApp[id]) || "";
  }
  function papeis(ctx, uid) {
    const id = String(uid || (ctx.eu && ctx.eu.id) || "");
    const cfg = (ctx.config && ctx.config.papeis) || {};
    const chefia = deptosChefiados(ctx, id);
    const rh = naLista(cfg.rh, id);
    const ceo = naLista(cfg.ceo, id);
    const coordenacao = naLista(cfg.coordenacao, id);
    // financeiro (15/12/2026): a planilha de salários atuais, só leitura, em qualquer visão
    const financeiro = naLista(cfg.financeiro, id);
    const temEquipe = equipeDe(ctx, id).length > 0;
    // o RH pode marcar a pessoa como membro ou como liderança; sem marcação, vale a estrutura do Bitrix
    const papelApp = papelNoApp(ctx, id);
    return {
      id, rh, ceo, coordenacao, financeiro, papelApp,
      lideranca: !ceo && (papelApp === "Liderança" || (papelApp !== "Membro" && (chefia.length > 0 || temEquipe))),
      admin: !!(ctx.eu && ctx.eu.id === id && ctx.eu.admin),
      chefia,
      // Coordenação e acima enviam as solicitações formais direto ao RH (1.2)
      enviaFormal: coordenacao || rh,
    };
  }

  /** Departamento principal de quem está em mais de um (25 pessoas no portal em 21/10/2026): o mais
      específico, isto é, o mais fundo na árvore. Empate: o primeiro da lista do Bitrix. */
  function deptoPrincipal(deptoPorId, deptosDoUsuario) {
    const prof = (id) => { let n = 0, d = deptoPorId[id]; const vistos = {}; while (d && d.pai && !vistos[d.id]) { vistos[d.id] = true; n++; d = deptoPorId[d.pai]; } return n; };
    let melhor = null, pMelhor = -1;
    (deptosDoUsuario || []).map(String).forEach((id) => { if (!deptoPorId[id]) return; const p = prof(id); if (p > pMelhor) { melhor = id; pMelhor = p; } });
    return melhor;
  }
  function cadeiaAteRaiz(deptoPorId, inicio) {
    const cadeia = [], vistos = {};
    let d = deptoPorId[inicio];
    while (d && !vistos[d.id]) { vistos[d.id] = true; cadeia.push(d); d = d.pai ? deptoPorId[d.pai] : null; }
    return cadeia;
  }
  /** Liderança direta pela estrutura (1.1): o chefe do departamento da pessoa. Departamento sem chefe
      (Relacionamento, SDR...) ou a própria pessoa como chefe: sobe até o primeiro chefe acima. Assim a
      liderança de uma área entra na equipe de quem está acima dela.
      "certa" = false só quando não há chefe nenhum no caminho: aí vale o item do Membros. */
  function liderancaNaEstrutura(deptoPorId, userId, deptosDoUsuario, inicio) {
    const cadeia = cadeiaAteRaiz(deptoPorId, inicio || deptoPrincipal(deptoPorId, deptosDoUsuario));
    const semChefe = cadeia.find((d) => !d.chefe) || null;
    const achou = cadeia.find((d) => d.chefe && d.chefe !== String(userId));
    return achou ? { id: achou.chefe, certa: true, semChefe } : { id: "", certa: false, semChefe };
  }
  function liderancaPelaEstrutura(deptoPorId, userId, deptosDoUsuario) { return liderancaNaEstrutura(deptoPorId, userId, deptosDoUsuario).id; }
  /** Coordenação responsável: o primeiro chefe de cima para baixo no caminho da pessoa, abaixo da raiz.
      Com o setor chefiado (Customer Services, Marketing), é a chefe do setor. Com o setor sem chefe
      (Solutions, Gestão), é a chefe da área (Immigration, International Law, Administrativo...).
      Quando a pessoa é essa chefe: a liderança acima dela. Só a raiz no caminho: a chefe da raiz. */
  function coordenacaoNaEstrutura(deptoPorId, userId, deptosDoUsuario) {
    const cadeia = cadeiaAteRaiz(deptoPorId, deptoPrincipal(deptoPorId, deptosDoUsuario));
    if (!cadeia.length) return { id: "", certa: false, setor: null, semChefe: null };
    const raiz = cadeia[cadeia.length - 1];
    const abaixo = cadeia.slice(0, -1).reverse(); // do setor para baixo
    const setor = abaixo[0] || raiz;
    const topo = abaixo.find((d) => d.chefe);
    if (topo && topo.chefe !== String(userId)) return { id: topo.chefe, certa: true, setor, semChefe: null };
    if (topo) return Object.assign({ setor }, liderancaNaEstrutura(deptoPorId, userId, deptosDoUsuario, topo.id));
    if (raiz.chefe && raiz.chefe !== String(userId)) return { id: raiz.chefe, certa: true, setor, semChefe: null };
    return { id: "", certa: false, setor, semChefe: setor };
  }
  function coordenacaoPelaEstrutura(deptoPorId, userId, deptosDoUsuario) { return coordenacaoNaEstrutura(deptoPorId, userId, deptosDoUsuario).id; }

  /** Liderança direta de um item do Membros: a estrutura quando ela é clara; senão, o campo
      "Liderança direta" do item (gravado pelo RH ou em Configuração → Setores sem chefe). */
  function liderancaEfetiva(ctx, m) {
    const u = ctx.idx.usuario[m.responsavel];
    if (!(ctx.departamentos || []).length || !u || !(u.departamentos || []).length) return String(m.lideranca || "");
    const e = liderancaNaEstrutura(ctx.idx.depto, u.id, u.departamentos);
    return e.certa ? e.id : (String(m.lideranca || "") || e.id);
  }
  function coordenacaoEfetiva(ctx, m) {
    const u = ctx.idx.usuario[m.responsavel];
    if (!(ctx.departamentos || []).length || !u || !(u.departamentos || []).length) return String(m.coordenacao || "");
    const e = coordenacaoNaEstrutura(ctx.idx.depto, u.id, u.departamentos);
    return e.certa ? e.id : String(m.coordenacao || "");
  }

  /** A área de uma pessoa: o primeiro nível abaixo da empresa no caminho do departamento principal (Customer Services,
      Gestão, Marketing, Solutions em 11/12/2026). É a mesma área dos "colegas da área" da Revisão de Progresso.
      raiz = true quando a pessoa está lotada na própria empresa, sem área. */
  function areaDaPessoa(ctx, uid) {
    const u = pessoa(ctx, uid);
    const principal = deptoPrincipal((ctx.idx && ctx.idx.depto) || {}, u.departamentos || []);
    const cadeia = principal ? cadeiaAteRaiz(ctx.idx.depto, principal).reverse() : [];
    const area = cadeia[1] || cadeia[0] || null;
    return { id: area ? String(area.id) : "", nome: area ? area.nome : "", raiz: cadeia.length === 1 };
  }
  /** As pessoas da mesma área (pedido do RH, 11/12/2026: na Ficha do onboarding, a Supervisão e o Colega de trabalho
      mostravam a empresa toda). null quando não dá para recortar: sem estrutura, pessoa sem departamento, lotada na
      própria empresa ou sozinha na área; aí a tela mostra todos. A própria pessoa fica de fora. */
  function pessoasDaArea(ctx, uid) {
    const area = areaDaPessoa(ctx, uid);
    if (!area.id || area.raiz) return null;
    const id = String(uid || "");
    const lista = (ctx.usuarios || []).filter((u) => String(u.id) !== id && (u.departamentos || []).length && areaDaPessoa(ctx, u.id).id === area.id);
    return lista.length ? lista : null;
  }
  /** Só a função, sem o setor (pedido do RH, 11/12/2026: "Vendas e Customer Success · SDR" vira "SDR"). O campo
      "Departamento e função" do Membros guarda "Setor · Função" e às vezes um terceiro pedaço ("Setor · Cargo · Sigla"):
      sai só o primeiro. Sem "·", o texto fica como está. */
  function soFuncao(texto) {
    const partes = String(texto || "").split("·").map((s) => s.trim()).filter(Boolean);
    return partes.length > 1 ? partes.slice(1).join(" · ") : partes.join("");
  }

  /** Membros da equipe direta: quem tem a pessoa como liderança direta pela estrutura.
      Sem estrutura no Bitrix (ou membro sem departamento), cai para o campo "Liderança direta". */
  function equipeDe(ctx, uid) {
    const id = String(uid);
    return membrosAtivos((ctx.registros.membros || []).filter((m) => m.responsavel !== id && liderancaEfetiva(ctx, m) === id));
  }
  /** Coordenação: lideranças dos subdepartamentos que ela chefia, cada uma com a sua equipe. Quem
      coordena um setor sem chefe no Bitrix (supervisora adjunta) chega ao setor pelos membros que
      têm ela como coordenação responsável. */
  function liderancasDoSetor(ctx, uid) {
    const id = String(uid);
    const subs = deptosChefiados(ctx, id).reduce((acc, d) => acc.concat(descendentes(ctx, d)), []);
    const chefes = [];
    const incluir = (c) => { if (c && c !== id && chefes.indexOf(c) < 0) chefes.push(c); };
    subs.forEach((d) => { const dep = ctx.idx.depto[d]; if (dep) incluir(dep.chefe); });
    membrosAtivos(ctx.registros.membros || []).forEach((m) => { if (coordenacaoEfetiva(ctx, m) === id) incluir(liderancaEfetiva(ctx, m)); });
    return chefes.map((c) => ({ lideranca: pessoa(ctx, c), equipe: equipeDe(ctx, c) }))
      .sort((a, b) => a.lideranca.nome.localeCompare(b.lideranca.nome, "pt-BR"));
  }
  function membrosVisiveis(ctx, uid) {
    const p = papeis(ctx, uid);
    if (p.rh) return membrosAtivos(ctx.registros.membros || []);
    let lista = equipeDe(ctx, uid);
    if (p.coordenacao) liderancasDoSetor(ctx, uid).forEach((l) => { lista = lista.concat(l.equipe); });
    const vistos = {};
    return lista.filter((m) => (vistos[m.id] ? false : (vistos[m.id] = true)));
  }

  /* ================================================================ feriados (4.5, regra 2; Políticas de Férias e Ausências, parte IV) */
  // Desde 04/11/2026 o RH cadastra o calendário da empresa no processo Feriados. Um ano com itens lá
  // substitui, naquele ano, a lista oficial (nacionais) e os locais de SP e Salvador da Configuração.
  const SIGLA_ABRANGENCIA = { "Todos": "", "São Paulo (SP)": "SP", "Salvador (BA)": "BA" };
  const porData = (a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  /** Feriados oficiais de um ano: os nacionais da lei (calculados) e os locais de SP e Salvador da Configuração.
      O calendário do Bitrix não entra: a empresa não usa (04/11/2026). */
  function feriadosOficiais(ctx, ano) {
    const a = String(ano);
    const lista = calc.feriadosNacionais(Number(ano)).map((f) => ({ data: f.data, nome: f.nome, sigla: "", considera: true, fonte: "oficial" }));
    const locais = (ctx.config && ctx.config.feriadosLocais) || {};
    ["SP", "BA"].forEach((s) => (locais[s] || []).filter((f) => String(f.data).slice(0, 4) === a).forEach((f) => lista.push({ data: f.data, nome: f.nome, sigla: s, considera: true, fonte: "configuracao" })));
    return lista.sort(porData);
  }
  /** Os feriados que o RH cadastrou para um ano (sem os descartados) */
  function feriadosCadastrados(ctx, ano) {
    return ((ctx.registros && ctx.registros.feriados) || []).filter((f) => f.estagio !== "FAIL" && String(f.data || "").slice(0, 4) === String(ano))
      .map((f) => ({ data: f.data, nome: f.titulo || "Feriado", sigla: SIGLA_ABRANGENCIA[f.abrangencia] || "", considera: !!f.considera, fonte: "rh", id: f.id, observacao: f.observacao || "", abrangencia: f.abrangencia || "Todos" }))
      .sort(porData);
  }
  /** Calendário de um ano: o do RH, se ele cadastrou; senão o oficial. [{data, nome, sigla: ""|"SP"|"BA", considera, fonte}] */
  function feriadosDoAno(ctx, ano) {
    const cad = feriadosCadastrados(ctx, ano);
    return cad.length ? cad : feriadosOficiais(ctx, ano);
  }
  /** Feriados entre duas datas (os não considerados vêm marcados, para a tela mostrar que são dias úteis) */
  function calendarioFeriados(ctx, inicio, fim) {
    const lista = [];
    for (let a = Number(inicio.slice(0, 4)); a <= Number(fim.slice(0, 4)); a++) feriadosDoAno(ctx, a).forEach((f) => { if (f.data >= inicio && f.data <= fim) lista.push(f); });
    return lista.sort(porData);
  }
  /** Datas que não são dias úteis para quem segue SP ou BA (do ano anterior ao seguinte ao de hoje) */
  function feriadosDe(ctx, sigla) {
    const s = sigla || "SP";
    ctx._feriadosDe = ctx._feriadosDe || {};
    if (ctx._feriadosDe[s]) return ctx._feriadosDe[s];
    const ano = Number(String(ctx.hoje || calc.hojeISO()).slice(0, 4));
    const set = new Set();
    [ano - 1, ano, ano + 1].forEach((a) => feriadosDoAno(ctx, a).forEach((f) => { if (f.considera && (!f.sigla || f.sigla === s)) set.add(f.data); }));
    return (ctx._feriadosDe[s] = set);
  }
  function feriadosDoMembro(ctx, m) { return feriadosDe(ctx, /BA/.test((m && m.cidade) || "") ? "BA" : "SP"); }
  function prazo(ctx, m, iso) { return iso ? calc.ajustarPrazo(iso, feriadosDoMembro(ctx, m)) : ""; }
  function dataDe(iso) { return String(iso || "").slice(0, 10); }

  /* ================================================================ feedbacks */
  /** Retroativo sem anexo não conta (5.1) */
  function feedbackValido(f) { return f.estagio !== "FAIL" && (!f.retroativo || (f.evidencia && f.evidencia.length > 0)); }
  function feedbacksDo(ctx, membroId) {
    return doMembro(ctx, "feedbacks", membroId).filter(feedbackValido).sort((a, b) => (a.data < b.data ? 1 : -1));
  }
  /** 48 horas depois de salvo, só leitura (4.1) */
  function editavel(registroEm, agoraIso) {
    if (!registroEm) return true;
    const t = Date.parse(registroEm);
    if (isNaN(t)) return true;
    return (Date.parse(agoraIso) - t) < 48 * 3600 * 1000;
  }

  /* ================================================================ ciclo trimestral (3.3) */
  function cicloDo(ctx, membroId, chaveTri) {
    return doMembro(ctx, "ciclo", membroId).find((c) => c.trimestre === chaveTri && c.estagio !== "FAIL") || null;
  }
  function combinados(c) {
    return [1, 2, 3].map((n) => ({ n, texto: c["comb" + n + "Texto"], resp: c["comb" + n + "Resp"], prazo: c["comb" + n + "Prazo"], status: c["anterior" + n] }))
      .filter((x) => x.texto);
  }
  function cicloAnterior(ctx, c) {
    const t = calc.trimestrePorChave(c.trimestre);
    if (!t) return null;
    const ant = calc.trimestreAnterior(t);
    return cicloDo(ctx, c.membroId, ant.chave);
  }
  /** Janela do O2O (pedido do RH, 23/11/2026): o registro abre sozinho, sem esperar o RH criar o item do ciclo,
      no primeiro dia útil do trimestre, e fica aberto por duas semanas (14 dias corridos). Quem já tem o item
      criado pelo RH segue o fluxo dele (agendar e registrar) a qualquer momento. */
  const DIAS_JANELA_O2O = 14;
  function janelaO2O(ctx, tri) {
    const t = tri || ctx.tri;
    const inicio = calc.ajustarPrazo(t.inicio, feriadosDe(ctx, "SP"));
    const fim = calc.addDias(inicio, DIAS_JANELA_O2O - 1);
    return { trimestre: t, inicio, fim, aberta: ctx.hoje >= inicio && ctx.hoje <= fim, passou: ctx.hoje > fim };
  }
  /** A próxima janela do O2O que ainda não terminou (a deste trimestre ou a do seguinte) */
  function proximaJanelaO2O(ctx) {
    const j = janelaO2O(ctx);
    if (!j.passou) return j;
    const t = ctx.tri.tri === 4 ? calc.trimestre(ctx.tri.ano + 1, 1) : calc.trimestre(ctx.tri.ano, ctx.tri.tri + 1);
    return janelaO2O(ctx, t);
  }
  /** Situação do item do ciclo, na régua de cor da 4.6 */
  function statusCiclo(ctx, c) {
    const m = ctx.idx.membro[c.membroId];
    const t = calc.trimestrePorChave(c.trimestre);
    const abertura = dataDe(c.criadoEm) || (t && t.inicio);
    const r = { item: c, trimestre: t };
    // O "1:1 do trimestre" da especificação passou a se chamar O2O (sessão de desenvolvimento) em 29/10/2026
    if (c.estagio === "SUCCESS") return Object.assign(r, DESEMPENHO_ATIVO || !c.realizadoEm ? { chave: "concluido", texto: "Evidências registradas", cor: "verde" } : { chave: "realizado", texto: "O2O realizado em " + calc.fmtData(c.realizadoEm), cor: "verde" });
    if (c.estagio === "FAIL") return Object.assign(r, { chave: "cancelado", texto: "Cancelado", cor: "cinza" });
    const carencia = (ctx.config && ctx.config.parametros && ctx.config.parametros.carencia1a1) || 7;
    if (!c.realizadoEm) {
      if (!c.data1a1) {
        const p = prazo(ctx, m, calc.dataDoDia(abertura, carencia));
        const atr = atrasou(ctx, p);
        return Object.assign(r, { chave: atr ? "sem-agenda" : "agendar", texto: atr ? "O2O sem agendamento" : "O2O a agendar", cor: atr ? "vermelho" : "amarelo", prazo: p, acao: "agendar" });
      }
      if (ctx.hoje <= c.data1a1) return Object.assign(r, { chave: "agendado", texto: "O2O agendado para " + calc.fmtData(c.data1a1), cor: "azul", data: c.data1a1 });
      const p = calc.addDias(c.data1a1, 1);
      const atr = atrasou(ctx, p);
      return Object.assign(r, { chave: "registrar-1a1", texto: "Registrar o O2O de " + calc.fmtData(c.data1a1), cor: atr ? "vermelho" : "amarelo", prazo: p, acao: "registrar-1a1" });
    }
    if (!DESEMPENHO_ATIVO) return Object.assign(r, { chave: "realizado", texto: "O2O realizado em " + calc.fmtData(c.realizadoEm), cor: "verde" });
    if (t && ctx.hoje <= t.fim) return Object.assign(r, { chave: "realizado", texto: "O2O realizado em " + calc.fmtData(c.realizadoEm), cor: "azul" });
    const p = prazo(ctx, m, c.prazoEvidencias || (t && calc.prazoEvidencias(t)));
    const atr = atrasou(ctx, p);
    return Object.assign(r, { chave: atr ? "evid-atrasadas" : "evidencias", texto: atr ? "Evidências atrasadas" : "Registrar evidências até " + calc.fmtData(p), cor: atr ? "vermelho" : "amarelo", prazo: p, acao: "evidencias" });
  }

  /* ================================================================ onboarding (3.2) */
  const ESTAGIO_FASE = { NEW: "Preparação", ANCORAGEM: "Ancoragem", IMERSAO: "Imersão", MAR_ABERTO: "Mar Aberto", SUCCESS: "Concluído", FAIL: "Interrompido" };
  function statusOnboarding(ctx, ob) {
    const m = ctx.idx.membro[ob.membroId];
    const fer = feriadosDoMembro(ctx, m);
    const ingresso = ob.ingresso || (m && m.ingresso);
    const dia = ingresso ? calc.diaN(ingresso, ctx.hoje) : null;
    const fase = ESTAGIO_FASE[ob.estagio] || ob.estagio;
    const senioridade = ob.senioridade || (m && m.senioridade) || "";
    const leituras = doMembro(ctx, "leituras", ob.membroId).filter((l) => l.onboardingId === ob.id && l.estagio !== "FAIL");
    const alinhamentos = ingresso ? calc.datasAlinhamentos(ingresso, fer).map((a) => {
      const n = a.numero;
      const registrado = !!ob["al" + n + "Data"];
      const lFase = leituras.filter((l) => l.fase === a.fase);
      const lidas = lFase.filter((l) => l.leitura);
      const nota = registrado && ob["al" + n + "Nota"] !== null && ob["al" + n + "Nota"] !== undefined ? Number(ob["al" + n + "Nota"]) : calc.notaDasLeituras(lidas.map((l) => l.leitura));
      const fora = lidas.filter((l) => l.leitura === "Fora do padrão").length;
      const patamar = calc.PATAMAR[senioridade] ? calc.PATAMAR[senioridade][a.fase] : undefined;
      // registrada sem resultado (salva quando o membro ainda não tinha senioridade, 22/12/2026): a mesma regra, com o
      // patamar de hoje, até a avaliação ser salva de novo
      const salvo = registrado ? ob["al" + n + "Resultado"] || "" : "";
      const resultado = salvo || calc.resultadoFase(nota, patamar, fora);
      return Object.assign(a, {
        registrado, dataRegistro: ob["al" + n + "Data"], nota, patamar, fora,
        resultado, resultadoCalculado: registrado && !salvo && !!resultado,
        leituras: lFase, pendentesLeitura: lFase.filter((l) => !l.leitura).length,
        atrasado: !registrado && atrasou(ctx, a.data),
      });
    }) : [];
    const prazoFicha = ingresso ? calc.addDias(ingresso, -1) : "";
    const prazoEntregas = ingresso ? calc.ajustarPrazo(calc.dataDoDia(ingresso, 15), fer) : "";
    const proximo = alinhamentos.find((a) => !a.registrado) || null;
    return {
      item: ob, membro: m, ingresso, dia, fase, senioridade, alinhamentos, proximo, leituras,
      prazoFicha, fichaOk: !!ob.fichaEm, fichaAtrasada: !ob.fichaEm && atrasou(ctx, prazoFicha),
      fichaEnviada: !!ob.fichaEnviadaEm,
      prazoEntregas, entregasOk: !!ob.entregasPlanejadasEm,
      entregasAtrasadas: !ob.entregasPlanejadasEm && atrasou(ctx, prazoEntregas),
      revisaoEsperada: calc.REVISAO_ESPERADA[senioridade] || "",
      atrasado: alinhamentos.some((a) => a.atrasado) || (!ob.fichaEm && atrasou(ctx, prazoFicha)),
    };
  }
  /** Quem também acompanha um onboarding sem ser da cadeia de liderança do membro (pedido do RH, 17/12/2026: as
      lideranças de outra área que trabalham com o novo membro também avaliam). A lista fica na configuração do app
      (config.onboardingAcompanham = { <id do onboarding>: [{id, nome}] }), e não no código, porque o repositório
      é público. A leitura no CRM vem do item "disponível para todos" (aberto) mais a função "Todos abertos". */
  function acompanhantesDo(ctx, ob) {
    const mapa = (ctx.config && ctx.config.onboardingAcompanham) || {};
    return (mapa[String((ob && ob.id) || "")] || []).map((x) => String((x && typeof x === "object" ? x.id : x) || "")).filter(Boolean);
  }
  function onboardingsAcompanhados(ctx, uid) {
    const id = String(uid || "");
    return (ctx.registros.onboarding || []).filter((o) => acompanhantesDo(ctx, o).indexOf(id) >= 0);
  }
  function onboardingDo(ctx, membroId) {
    return doMembro(ctx, "onboarding", membroId).filter((o) => o.estagio !== "FAIL").sort((a, b) => (a.ingresso < b.ingresso ? 1 : -1))[0] || null;
  }
  /** Abrir o onboarding fora do prazo (15/12/2026): quem passou dos 90 dias sem onboarding (a
      sincronização e o cadastro só criam até o dia 90) ou com um encerrado antes da avaliação do
      3º mês. Devolve { acao: "criar" }, { acao: "reabrir", item, estagio } ou null (já em andamento,
      concluído com as 3 avaliações, ou membro fora do app). */
  function onboardingParaAbrir(ctx, membroId) {
    const m = ctx.idx.membro[membroId];
    if (!m || ESTAGIOS_FORA.indexOf(m.estagio) >= 0) return null;
    const obs = doMembro(ctx, "onboarding", membroId).slice().sort((a, b) => (a.ingresso < b.ingresso ? 1 : -1));
    if (obs.some((o) => ["SUCCESS", "FAIL"].indexOf(o.estagio) < 0)) return null;
    if (!obs.length) return { acao: "criar" };
    const ob = obs[0];
    if (ob.al3Data) return null;
    const estagio = ob.al2Data ? "MAR_ABERTO" : ob.al1Data ? "IMERSAO" : ob.fichaEm ? "ANCORAGEM" : "NEW";
    return { acao: "reabrir", item: ob, estagio };
  }

  /* ================================================================ 1:1 mensal (reunião de 29/10/2026) */
  /** Sem o processo "1:1 mensais" no portal (falta rodar a configuração), o 1:1 mensal não cobra ninguém */
  function temMensal(ctx) { return !(ctx.recursos && ctx.recursos.mensal === false); }
  function mensaisDo(ctx, membroId) {
    return doMembro(ctx, "mensal", membroId).filter((x) => x.estagio !== "FAIL").sort((a, b) => (a.data < b.data ? 1 : -1));
  }
  function mensalNoMes(ctx, membroId, mesChave) { return mensaisDo(ctx, membroId).find((x) => String(x.data || "").slice(0, 7) === mesChave) || null; }
  /** Último dia útil até a data (o prazo do 1:1 do mês) */
  function ultimoDiaUtil(ctx, iso) {
    const fer = feriadosDe(ctx, "SP");
    let d = iso;
    for (let i = 0; i < 10 && !calc.ehDiaUtil(d, fer); i++) d = calc.addDias(d, -1);
    return d;
  }
  /** 1:1 do mês de cada membro ativo: quem já teve e quem falta */
  function situacaoMensal(ctx, membros, mesIso) {
    const mes = calc.mesDe(mesIso || ctx.hoje);
    const ativos = membros.filter((m) => m.estagio === "ATIVO");
    const feitos = [], faltam = [];
    ativos.forEach((m) => { const r = mensalNoMes(ctx, m.id, mes.chave); if (r) feitos.push({ membro: m, registro: r }); else faltam.push(m); });
    return { mes, ativos, feitos, faltam, pct: calc.percentual(feitos.length, ativos.length), prazo: ultimoDiaUtil(ctx, mes.fim) };
  }

  /* ================================================================ planos de alinhamento (3.5.2) */
  function statusPlano(ctx, p) {
    const m = ctx.idx.membro[p.membroId];
    const termino = p.termino || (p.inicio ? calc.terminoPlano(p.inicio) : "");
    const dia = p.inicio ? Math.min(calc.diaN(p.inicio, ctx.hoje), 60) : null;
    const prazoCheckin = p.inicio ? prazo(ctx, m, calc.dataDoDia(p.inicio, 30)) : "";
    const ativo = ["NEW", "CHECKIN_ATRASO", "CHECKIN_OK", "ENC_PENDENTE", "ENC_ATRASO"].indexOf(p.estagio) >= 0;
    const checkinFeito = !!p.checkinData;
    const r = { item: p, membro: m, dia, termino, prazoCheckin, ativo, checkinFeito };
    if (p.estagio === "SUCCESS") return Object.assign(r, { texto: "Resultados atingidos", cor: "verde" });
    if (p.estagio === "FAIL") return Object.assign(r, { texto: "Resultados não atingidos", cor: "cinza" });
    if (!checkinFeito) {
      const atr = atrasou(ctx, prazoCheckin);
      return Object.assign(r, { texto: atr ? "Check-in atrasado" : "Check-in até " + calc.fmtData(prazoCheckin), cor: atr ? "vermelho" : "azul", prazo: prazoCheckin, acao: "checkin" });
    }
    if (ctx.hoje < termino) return Object.assign(r, { texto: "Dia " + dia + " de 60 · término " + calc.fmtData(termino), cor: "azul", prazo: termino, acao: calc.diffDias(ctx.hoje, termino) <= 5 ? "encerrar" : "" });
    const atr = atrasou(ctx, termino);
    return Object.assign(r, { texto: atr ? "Encerramento atrasado" : "Encerramento pendente", cor: atr ? "vermelho" : "amarelo", prazo: termino, acao: "encerrar" });
  }
  function planoAtivoDo(ctx, membroId) {
    return doMembro(ctx, "planos", membroId).find((p) => statusPlano(ctx, p).ativo) || null;
  }

  /* ================================================================ encerramento: verificação (3.5.3 e 4.1) */
  /** Confere os registros antes de aceitar a solicitação. A mesma regra que o processo de
      negócio do Bitrix aplica no servidor (ver docs/configuracao-bitrix.md). */
  function verificarRegistros(ctx, membroId, motivo, justificativa) {
    const itens = [];
    const bloqueios = [];
    let plano = null, feedbacks = [];
    if (MOTIVOS_COM_TRAVA.indexOf(motivo) >= 0) {
      // Desde 29/10/2026 o plano de melhoria não nasce de um feedback "de abertura": valem os feedbacks
      // de desenvolvimento registrados desde 30 dias antes do início do plano. Os vinculados ao plano
      // (registros antigos) entram primeiro.
      const planos = doMembro(ctx, "planos", membroId).filter((p) => p.estagio === "FAIL")
        .sort((a, b) => (String(a.termino || a.inicio || "") < String(b.termino || b.inicio || "") ? 1 : -1));
      plano = planos[0] || null;
      const desde = plano && plano.inicio ? calc.addDias(plano.inicio, -30) : "";
      const dev = feedbacksDo(ctx, membroId).filter((f) => calc.ehFeedbackDesenvolvimento(f.tipo) && (!desde || !f.data || f.data >= desde));
      const ligados = plano ? [plano.feedbackAberturaId, plano.feedbackEncerramentoId].filter((id) => id && dev.some((f) => f.id === id)) : [];
      feedbacks = ligados.concat(dev.map((f) => f.id).filter((id) => ligados.indexOf(id) < 0)).slice(0, 2);
      const okPlano = !!plano;
      const okFeedbacks = feedbacks.length >= 2;
      itens.push({ ok: okPlano, texto: "Plano de melhoria de 60 dias encerrado em \"Resultados não atingidos\"" });
      itens.push({ ok: okFeedbacks, texto: "2 feedbacks SCI de desenvolvimento registrados" + (desde ? " desde " + calc.fmtData(desde) : "") + (feedbacks.length === 1 ? " (há 1)" : "") });
      if (!(okPlano && okFeedbacks)) bloqueios.push(MSG_TRAVA);
    } else if (MOTIVOS_ABREVIADOS.indexOf(motivo) >= 0) {
      const ok = !!String(justificativa || "").trim();
      itens.push({ ok, texto: "Justificativa do fluxo abreviado registrada" });
      if (!ok) bloqueios.push(MSG_JUSTIFICATIVA);
    } else if (motivo === MOTIVO_GRAVE) {
      itens.push({ ok: true, texto: "Situação grave ou urgente: segue direto para o RH, sem aprovação da coordenação" });
    }
    return { ok: bloqueios.length === 0, bloqueios, itens, plano, feedbacks };
  }
  /** Estágio de entrada de uma solicitação (3.5.3). Ninguém aprova o próprio pedido (4.1). */
  function destinoEncerramento(op) {
    if (op.bloqueado) return "BLOQUEADA";
    if (op.motivo === MOTIVO_GRAVE) return "ENVIADA_RH";
    if (op.origem === "Formulário da coordenação") return "ENVIADA_RH";
    return "AG_COORD";
  }
  function aprovadorDe(ctx, enc) {
    const m = ctx.idx.membro[enc.membroId];
    const coord = enc.coordenacao || (m && m.coordenacao);
    const solicitante = enc.solicitante || enc.autor || enc.criadoPor;
    if (!coord || String(coord) === String(solicitante) || (m && String(m.lideranca) === String(coord))) return { rh: true, id: "" };
    return { rh: false, id: String(coord) };
  }

  /* ================================================================ pendências ("O que depende de você") */
  function pend(ctx, base) {
    const atrasoDias = base.prazo ? calc.diasAtraso(base.prazo, ctx.hoje) : 0;
    return Object.assign({ atrasoDias, atrasado: atrasoDias > 0, avisoCoordenacao: base.prazo ? calc.addDias(base.prazo, 14) : "" }, base);
  }
  function pendenciasDe(ctx, membros, opcoes) {
    const o = opcoes || {};
    const lista = [];
    const tri = ctx.tri;
    const mes = calc.mesDe(ctx.hoje);
    const prazoMensal = ultimoDiaUtil(ctx, mes.fim);
    membros.forEach((m0) => {
      const m = infoMembro(ctx, m0);
      const nome = m.nome.split(" ")[0];
      // O2O (Ciclo trimestral): trimestre atual e, com a avaliação de desempenho ligada, o anterior (evidências)
      (DESEMPENHO_ATIVO ? [tri.chave, ctx.triAnterior.chave] : [tri.chave]).forEach((chaveTri) => {
        const c = cicloDo(ctx, m.id, chaveTri);
        if (!c || m.estagio !== "ATIVO") return;
        const s = statusCiclo(ctx, c);
        if (s.acao === "agendar") lista.push(pend(ctx, { id: "1a1-" + c.id, tipo: "O2O", titulo: "Agendar o O2O de " + nome, membro: m, prazo: s.prazo, rota: "#/rotinas/ciclo/" + c.id, registro: { chave: "ciclo", id: c.id } }));
        if (s.acao === "registrar-1a1") lista.push(pend(ctx, { id: "reg1a1-" + c.id, tipo: "O2O", titulo: "Registrar o O2O de " + nome, membro: m, prazo: s.prazo, rota: "#/rotinas/ciclo/" + c.id, registro: { chave: "ciclo", id: c.id } }));
        if (s.acao === "evidencias") lista.push(pend(ctx, { id: "evid-" + c.id, tipo: "Evidências", titulo: "Registrar as evidências do " + s.trimestre.curto + " de " + nome, membro: m, prazo: s.prazo, rota: "#/desempenho/ciclo/" + c.id, registro: { chave: "ciclo", id: c.id } }));
      });
      // 1:1 do mês (conversa breve): um por membro ativo, até o último dia útil do mês
      if (m.estagio === "ATIVO" && temMensal(ctx) && !mensalNoMes(ctx, m.id, mes.chave)) {
        lista.push(pend(ctx, { id: "mensal-" + mes.chave + "-" + m.id, tipo: "1:1", titulo: "Registrar o 1:1 de " + mes.curto + " de " + nome, membro: m, prazo: prazoMensal, rota: "#/rotinas/mensal/novo/" + m.id }));
      }
      // Onboarding: a Ficha, o envio dela ao membro e as avaliações de cada mês
      const ob = onboardingDo(ctx, m.id);
      if (ob && ["SUCCESS", "FAIL"].indexOf(ob.estagio) < 0) {
        const s = statusOnboarding(ctx, ob);
        if (!s.fichaOk) lista.push(pend(ctx, { id: "ficha-" + ob.id, tipo: "Onboarding", titulo: "Completar a Ficha de " + nome, membro: m, prazo: s.prazoFicha, rota: "#/onboarding/" + ob.id }));
        else if (!s.fichaEnviada) {
          // a Ficha chega ao membro até o Dia 1; se foi preenchida depois, 2 dias depois do preenchimento
          const depois = ob.fichaEm ? calc.addDias(ob.fichaEm, 2) : "";
          const prazoEnvio = !s.ingresso ? depois : depois > s.ingresso ? depois : s.ingresso;
          lista.push(pend(ctx, { id: "fichaenv-" + ob.id, tipo: "Onboarding", titulo: "Enviar a Ficha para " + nome + " por e-mail", membro: m, prazo: prazoEnvio, rota: "#/onboarding/" + ob.id }));
        }
        const prox = s.proximo;
        if (prox && calc.diffDias(ctx.hoje, prox.data) <= 7) lista.push(pend(ctx, { id: "al" + prox.numero + "-" + ob.id, tipo: "Onboarding", titulo: prox.rotulo + " de " + nome + " (" + prox.fase + ", Dia " + prox.dia + ")", membro: m, prazo: prox.data, rota: "#/onboarding/" + ob.id }));
      }
      // Plano de melhoria (plano de alinhamento de resultados)
      doMembro(ctx, "planos", m.id).forEach((p) => {
        const s = statusPlano(ctx, p);
        if (!s.ativo) return;
        if (s.acao === "checkin" && calc.diffDias(ctx.hoje, s.prazo) <= 5) lista.push(pend(ctx, { id: "checkin-" + p.id, tipo: "Plano", titulo: "Check-in do plano de melhoria de " + nome + " (Dia 30)", membro: m, prazo: s.prazo, rota: "#/rotinas/plano/" + p.id }));
        if (s.acao === "encerrar") lista.push(pend(ctx, { id: "encplano-" + p.id, tipo: "Plano", titulo: "Encerrar o plano de melhoria de " + nome + " (Dia 60)", membro: m, prazo: s.prazo, rota: "#/rotinas/plano/" + p.id }));
      });
      // Leituras de entrega pendentes (registros anteriores a 29/10/2026: hoje as entregas do onboarding
      // são avaliadas direto na avaliação do mês). As "marcadas como relevantes" eram do desempenho.
      doMembro(ctx, "leituras", m.id).forEach((l) => {
        if (l.leitura || ["SUCCESS", "FAIL"].indexOf(l.estagio) >= 0) return;
        if (!DESEMPENHO_ATIVO && l.origem !== "Plano de alinhamento" && l.origem !== "Onboarding") return;
        const comPrazo = l.origem === "Plano de alinhamento" || l.origem === "Onboarding" || l.origem === "Prazo vencido sem conclusão";
        lista.push(pend(ctx, { id: "leit-" + l.id, tipo: "Leitura", titulo: "Ler a entrega \"" + (l.titulo || "sem título") + "\" de " + nome, membro: m, prazo: comPrazo ? l.prazoLeitura : "", rota: "#/desempenho/leitura/" + l.id, destaque: l.origem === "Plano de alinhamento" }));
      });
      // Encerramentos em rascunho ou bloqueados
      doMembro(ctx, "encerramentos", m.id).forEach((e) => {
        if (e.estagio === "NEW") lista.push(pend(ctx, { id: "encr-" + e.id, tipo: "Offboarding", titulo: "Completar a solicitação de encerramento de " + nome, membro: m, prazo: "", rota: "#/offboarding/encerramento/" + e.id }));
        if (e.estagio === "BLOQUEADA") lista.push(pend(ctx, { id: "encb-" + e.id, tipo: "Offboarding", titulo: "Corrigir a solicitação bloqueada de " + nome, membro: m, prazo: "", rota: "#/offboarding/encerramento/" + e.id }));
      });
    });
    // Avaliação de finalistas (3.1): da própria liderança
    if (o.uid) {
      (ctx.registros.finalistas || []).filter((f) => f.lideranca === String(o.uid) && ["NEW", "ATRASADO"].indexOf(f.estagio) >= 0).forEach((f) => {
        lista.push(pend(ctx, { id: "fin-" + f.id, tipo: "Recrutamento", titulo: "Avaliar a finalista " + (f.candidato || f.titulo), membro: null, prazo: f.prazo, rota: "#/recrutamento/finalista/" + f.id }));
      });
    }
    // o que tem prazo antes do início das cobranças não vira pendência (07/12/2026)
    return ordenarPendencias(lista.filter((p) => cobra(ctx, p.prazo)));
  }
  function ordenarPendencias(lista) {
    return lista.sort((a, b) => {
      if (a.atrasado !== b.atrasado) return a.atrasado ? -1 : 1;
      if (a.atrasado) return b.atrasoDias - a.atrasoDias;
      if (!!a.prazo !== !!b.prazo) return a.prazo ? -1 : 1;
      return a.prazo < b.prazo ? -1 : a.prazo > b.prazo ? 1 : 0;
    });
  }
  /** Coordenação: aprovações aguardando (3.5.3) */
  function aprovacoesPendentes(ctx, uid) {
    return (ctx.registros.encerramentos || []).filter((e) => e.estagio === "AG_COORD").filter((e) => {
      const a = aprovadorDe(ctx, e);
      return !a.rh && a.id === String(uid);
    }).map((e) => {
      // desde a entrada no estágio (movedTime): uma edição no item não reinicia o prazo nem os avisos
      const desde = dataDe(e.movidoEm || e.atualizadoEm || e.criadoEm);
      return { item: e, membro: ctx.idx.membro[e.membroId] ? infoMembro(ctx, ctx.idx.membro[e.membroId]) : null, desde, dias: desde ? calc.diffDias(desde, ctx.hoje) : 0, prazo: desde ? calc.addDias(desde, 3) : "" };
    });
  }
  /** RH: fila do que aguarda o RH */
  function filaRH(ctx) {
    const enc = (ctx.registros.encerramentos || []).filter((e) => ["ENVIADA_RH", "EM_ANALISE", "BLOQUEADA"].indexOf(e.estagio) >= 0 || (e.estagio === "AG_COORD" && aprovadorDe(ctx, e).rh));
    return enc.map((e) => ({ item: e, membro: ctx.idx.membro[e.membroId] ? infoMembro(ctx, ctx.idx.membro[e.membroId]) : null }));
  }

  /* ================================================================ indicadores (4.5, 4.6, 4.8) */
  function ultimoFeedback(ctx, membroId) { const f = feedbacksDo(ctx, membroId); return f[0] || null; }
  function indicadoresEquipe(ctx, membros, opcoes) {
    const o = opcoes || {};
    const tri = ctx.tri, ant = ctx.triAnterior;
    const ativos = membros.filter((m) => m.estagio === "ATIVO");
    // início das cobranças (07/12/2026): um período só conta se termina depois dele
    const desde = obrigacoesDesde(ctx);
    const conta = (fim) => !desde || fim >= desde;
    // 1:1 do trimestre em dia: elegíveis = Ativo e com item do ciclo no trimestre (o RH cria só para quem estava Ativo no 1º dia)
    const eleg1a1 = conta(tri.fim) ? ativos.filter((m) => cicloDo(ctx, m.id, tri.chave)) : [];
    const com1a1 = eleg1a1.filter((m) => { const c = cicloDo(ctx, m.id, tri.chave); return c.data1a1 || c.realizadoEm; });
    const sem1a1 = eleg1a1.filter((m) => com1a1.indexOf(m) < 0);
    // Evidências registradas: trimestre anterior (o atual ainda não fechou)
    const itensAnt = membros.map((m) => cicloDo(ctx, m.id, ant.chave)).filter(Boolean);
    const evidOk = itensAnt.filter((c) => c.estagio === "SUCCESS");
    // Feedback em 90 dias: membros fora de onboarding e de encerramento (4.8)
    const limite90 = calc.addDias(ctx.hoje, -89);
    const comFb = ativos.filter((m) => { const f = ultimoFeedback(ctx, m.id); return f && f.data >= limite90; });
    const semFb = ativos.filter((m) => comFb.indexOf(m) < 0);
    let maisAntigo = null;
    comFb.forEach((m) => { const f = ultimoFeedback(ctx, m.id); if (!maisAntigo || f.data < maisAntigo.data) maisAntigo = { membro: m, data: f.data }; });
    // Etapas de onboarding no prazo: etapas vencidas até hoje e feitas dentro do prazo
    let obN = 0, obD = 0;
    membros.forEach((m) => {
      const ob = onboardingDo(ctx, m.id);
      if (!ob || ob.estagio === "FAIL") return;
      const s = statusOnboarding(ctx, ob);
      // o planejamento das entregas em tarefas saiu do onboarding em 29/10/2026: contam a Ficha e as avaliações
      const etapas = [{ prazo: s.prazoFicha, feito: ob.fichaEm }]
        .concat(s.alinhamentos.map((a) => ({ prazo: a.data, feito: a.dataRegistro })));
      etapas.forEach((e) => {
        if (!e.prazo || ctx.hoje <= e.prazo && !e.feito) return; // ainda não venceu
        if (!cobra(ctx, e.prazo)) return; // prazo antes do início das cobranças
        obD++;
        if (e.feito && e.feito <= e.prazo) obN++;
      });
    });
    const pendencias = pendenciasDe(ctx, membros, { uid: o.uid });
    const atrasadas = pendencias.filter((p) => p.atrasado);
    const r1a1 = calc.percentual(com1a1.length, eleg1a1.length);
    const rEvid = calc.percentual(evidOk.length, itensAnt.length);
    const rFb = calc.percentual(comFb.length, ativos.length);
    const rOb = calc.percentual(obN, obD);
    // 1:1 mensal: o mês corrente é só acompanhamento; a nota das rotinas usa o mês que já fechou
    const comMensal = temMensal(ctx);
    const mesAtual = situacaoMensal(ctx, membros, ctx.hoje);
    const mesAnterior = situacaoMensal(ctx, membros, calc.addDias(calc.mesDe(ctx.hoje).inicio, -1));
    const contaMesAnterior = comMensal && conta(mesAnterior.mes.fim);
    // o feedback em 90 dias entra na nota quando a primeira janela inteira cabe depois do início das cobranças
    const contaFb = !desde || calc.addDias(ctx.hoje, -89) >= desde;
    const somaN = com1a1.length + (DESEMPENHO_ATIVO ? evidOk.length : 0) + (contaFb ? comFb.length : 0) + obN + (contaMesAnterior ? mesAnterior.feitos.length : 0);
    const somaD = eleg1a1.length + (DESEMPENHO_ATIVO ? itensAnt.length : 0) + (contaFb ? ativos.length : 0) + obD + (contaMesAnterior ? mesAnterior.ativos.length : 0);
    const rotinas = calc.percentual(somaN, somaD);
    // Equilíbrio e feedbacks do período
    const fbs90 = [], fbsTri = [];
    membros.forEach((m) => feedbacksDo(ctx, m.id).forEach((f) => {
      if (f.data >= limite90 && f.data <= ctx.hoje) fbs90.push(f);
      if (f.data >= tri.inicio && f.data <= tri.fim) fbsTri.push(f);
    }));
    const rec = fbs90.filter((f) => f.tipo === "Reconhecimento").length;
    return {
      tri, triAnterior: ant,
      um1a1: Object.assign(r1a1, { faltam: sem1a1 }),
      evidencias: Object.assign(rEvid, { faltam: itensAnt.filter((c) => c.estagio !== "SUCCESS").map((c) => ctx.idx.membro[c.membroId]).filter(Boolean) }),
      feedback90: Object.assign(rFb, { faltam: semFb, maisAntigo, meta: 90 }),
      mensal: Object.assign(mesAtual.pct, { faltam: mesAtual.faltam, mes: mesAtual.mes, prazo: mesAtual.prazo, ativo: comMensal && conta(mesAtual.mes.fim) }),
      mensalAnterior: Object.assign(mesAnterior.pct, { faltam: mesAnterior.faltam, mes: mesAnterior.mes }),
      onboarding: rOb,
      rotinas, atrasadas: atrasadas.length, pendencias,
      situacao: calc.situacaoLideranca(rotinas.valor, atrasadas.length),
      equilibrio: calc.equilibrioFeedbacks(rec, fbs90.length - rec),
      feedbacksTrimestre: fbsTri.length,
      conquistas: conquistas(ctx, membros, o.uid),
    };
  }
  /** Conquistas recentes: últimos 30 dias (4.5) */
  function conquistas(ctx, membros, uid) {
    const ini = calc.addDias(ctx.hoje, -30);
    const dentro = (d) => d && d >= ini && d <= ctx.hoje;
    const ev = [];
    membros.forEach((m0) => {
      const m = infoMembro(ctx, m0);
      feedbacksDo(ctx, m.id).filter((f) => f.tipo === "Reconhecimento" && dentro(f.data)).forEach((f) => ev.push({ data: f.data, texto: "Feedback de reconhecimento para " + m.nome }));
      doMembro(ctx, "planos", m.id).filter((p) => p.estagio === "SUCCESS" && dentro(dataDe(p.atualizadoEm))).forEach((p) => ev.push({ data: dataDe(p.atualizadoEm), texto: "Plano de " + m.nome + " com resultados atingidos" }));
      doMembro(ctx, "onboarding", m.id).forEach((ob) => statusOnboarding(ctx, ob).alinhamentos.forEach((a) => {
        if (a.registrado && a.resultado === "Dentro do esperado" && dentro(a.dataRegistro)) ev.push({ data: a.dataRegistro, texto: "Fase do onboarding de " + m.nome + " dentro do esperado" });
      }));
    });
    vagasDe(ctx, uid).filter((v) => v.fechada && dentro(v.fechadaEm)).forEach((v) => ev.push({ data: v.fechadaEm, texto: "Vaga fechada: " + v.titulo }));
    return ev.sort((a, b) => (a.data < b.data ? 1 : -1));
  }

  /* ================================================================ coordenação (4.4, 4.6) */
  function mapaCoordenacao(ctx, uid) {
    return liderancasDoSetor(ctx, uid).map((l) => {
      const ind = indicadoresEquipe(ctx, l.equipe, { uid: l.lideranca.id });
      return {
        lideranca: l.lideranca, equipe: l.equipe, tamanho: l.equipe.length, ind,
        atrasos: ind.pendencias.filter((p) => p.atrasado).map((p) => Object.assign({ lideranca: l.lideranca }, p)),
      };
    });
  }

  /* ================================================================ recrutamento (3.1) */
  function vagasDe(ctx, uid) {
    const v = ctx.vagas || { etapas: [], negocios: [], historico: [] };
    const abertas = (v.etapas || []).filter((e) => !e.semantica);
    const ganha = (v.etapas || []).find((e) => e.semantica === "S");
    const sequencia = abertas.concat(ganha ? [ganha] : []);
    const idAprovada = (v.etapas || []).find((e) => /aprovad/i.test(e.nome));
    const u = uid ? pessoa(ctx, uid) : null;
    const email = u && u.email ? u.email.toLowerCase() : "";
    const p = uid ? papeis(ctx, uid) : { rh: true };
    const emailsSetor = {};
    if (p.coordenacao && uid) liderancasDoSetor(ctx, uid).forEach((l) => { if (l.lideranca.email) emailsSetor[l.lideranca.email.toLowerCase()] = true; });
    return (v.negocios || []).filter((n) => {
      if (ehPromocao(n)) return false; // as solicitações de promoção dividem o funil (05/11/2026), mas não são vagas
      if (!uid || p.rh || p.ceo) return true;
      const e = String(n.UF_CRM_RV_EMAIL || "").toLowerCase();
      return e === email || emailsSetor[e];
    }).map((n) => {
      const hist = (v.historico || []).filter((h) => String(h.OWNER_ID) === String(n.ID));
      // Data de aprovação: entrada na etapa "Aprovada" ou, se ela foi pulada, na primeira etapa depois dela
      const posAprov = idAprovada ? sequencia.findIndex((s) => s.id === idAprovada.id) : -1;
      const aprov = posAprov < 0 ? null
        : hist.find((h) => h.STAGE_ID === idAprovada.id) || hist.find((h) => sequencia.findIndex((s) => s.id === h.STAGE_ID) > posAprov);
      const aprovadaEm = aprov ? dataDe(aprov.CREATED_TIME) : "";
      const etapa = (v.etapas || []).find((e) => e.id === n.STAGE_ID) || { nome: n.STAGE_ID, semantica: "" };
      const pos = sequencia.findIndex((s) => s.id === n.STAGE_ID);
      const fechada = etapa.semantica === "S";
      const won = hist.find((h) => ganha && h.STAGE_ID === ganha.id);
      const fechadaEm = fechada ? dataDe((won && won.CREATED_TIME) || n.CLOSEDATE || n.DATE_MODIFY) : "";
      return {
        id: String(n.ID), titulo: n.UF_CRM_RV_VAGA || n.TITLE, etapa: etapa.nome, semantica: etapa.semantica,
        // na primeira etapa ("Nova solicitação"): demanda nova do RH, com o alerta vermelho
        nova: pos === 0 && !etapa.semantica,
        posicao: pos >= 0 ? pos + 1 : null, totalEtapas: sequencia.length, aprovadaEm, fechada, fechadaEm,
        diasEmAberto: aprovadaEm && !fechada && !etapa.semantica ? calc.diffDias(aprovadaEm, ctx.hoje) : null,
        tempoParaFechar: aprovadaEm && fechadaEm ? calc.diffDias(aprovadaEm, fechadaEm) : null,
        solicitante: n.UF_CRM_RV_LIDER || "", entradaDesejada: dataDe(n.UF_CRM_RV_DATA_ENT), atualizadoEm: dataDe(n.DATE_MODIFY),
      };
    });
  }

  /* ================================================================ solicitação de promoção (05/11/2026) */
  /* Pedido do usuário: a liderança direta ou a coordenação pede pelo app; a coordenação e o RH aprovam; o card
     fica no funil de vagas (77), com os campos UF_CRM_PR_*. As etapas do funil viram o andamento:
       1ª etapa ("Nova solicitação")  aguarda a coordenação (o card fica com ela como responsável)
       "Em análise"                    aguarda o RH (o card passa ao responsável do funil)
       ganha ("Vaga preenchida")       aprovada (o RH aprovou pelo app, que registra a movimentação na Carreira)
       perdida ("Reprovada")           não aprovada, pela coordenação ou pelo RH
       "Cancelada"                     cancelada no funil
     Pedida pela própria coordenação, ou para um membro sem coordenação na estrutura: nasce em "Em análise". */
  const ehPromocao = (n) => !!(n && n.UF_CRM_PR_MEMBRO && String(n.UF_CRM_PR_MEMBRO) !== "0");
  const DECISAO = { aprovada: "Aprovada", naoAprovada: "Não aprovada", pelaCoordenacao: "Pedida pela própria coordenação", semCoordenacao: "Sem coordenação na estrutura" };
  /** As etapas do funil que a promoção usa, achadas pelo nome e, sem ele, pela posição */
  function etapasPromocao(etapas, categoria) {
    const lista = etapas || [];
    const abertas = lista.filter((e) => !e.semantica);
    const falhas = lista.filter((e) => e.semantica === "F");
    const pref = "C" + (categoria || 77) + ":";
    const id = (e, reserva) => (e && e.id) || reserva;
    return {
      coordenacao: id(abertas[0], pref + "NEW"),
      rh: id(abertas.find((e) => /an[aá]lise/i.test(e.nome)) || abertas[1], pref + "PREPARATION"),
      aprovada: id(lista.find((e) => e.semantica === "S"), pref + "WON"),
      naoAprovada: id(falhas.find((e) => /reprov|recus|n[aã]o aprov/i.test(e.nome)) || falhas[0], pref + "LOSE"),
    };
  }
  const textoUF = (v) => (v === undefined || v === null || v === false ? "" : String(v).trim());
  /** Os cards de promoção do funil de vagas, no formato da tela */
  function promocoes(ctx) {
    const v = ctx.vagas || { etapas: [], negocios: [] };
    const et = etapasPromocao(v.etapas, v.categoria);
    return (v.negocios || []).filter(ehPromocao).map((n) => {
      const etapa = (v.etapas || []).find((e) => e.id === n.STAGE_ID) || { id: n.STAGE_ID, nome: n.STAGE_ID, semantica: "" };
      const coordDec = textoUF(n.UF_CRM_PR_COORD_DEC), rhDec = textoUF(n.UF_CRM_PR_RH_DEC);
      let situacao;
      if (etapa.semantica === "S") situacao = "aprovada";
      else if (etapa.semantica === "F") situacao = /cancel/i.test(etapa.nome) ? "cancelada" : "naoAprovada";
      else situacao = n.STAGE_ID === et.coordenacao ? "coordenacao" : "rh";
      const membroUid = textoUF(n.UF_CRM_PR_MEMBRO);
      const doApp = n.ORIGINATOR_ID === ORIGEM_APP && n.ORIGIN_ID;
      const m = doApp && ctx.idx.membro[String(n.ORIGIN_ID)] ? ctx.idx.membro[String(n.ORIGIN_ID)] : ctx.idx.membroPorUsuario[membroUid];
      return {
        id: String(n.ID), titulo: n.TITLE || "", membroUid, membroId: m ? m.id : "", nome: pessoa(ctx, membroUid).nome,
        solicitante: textoUF(n.UF_CRM_PR_SOLICIT), coordenacao: textoUF(n.UF_CRM_PR_COORD), lideranca: m ? liderancaEfetiva(ctx, m) : "",
        atual: textoUF(n.UF_CRM_PR_ATUAL), nivelAtual: textoUF(n.UF_CRM_PR_NIVEL_ATU), nivel: textoUF(n.UF_CRM_PR_NIVEL), senioridade: textoUF(n.UF_CRM_PR_SENIOR),
        cargo: textoUF(n.UF_CRM_PR_CARGO), data: dataDe(n.UF_CRM_PR_DATA), remuneracao: textoUF(n.UF_CRM_PR_REMUN), reajuste: textoUF(n.UF_CRM_PR_REAJUSTE),
        motivo: textoUF(n.UF_CRM_PR_MOTIVO), resultados: textoUF(n.UF_CRM_PR_RESULT), responsabilidades: textoUF(n.UF_CRM_PR_RESPONS), competencias: textoUF(n.UF_CRM_PR_COMPET),
        desenvolver: textoUF(n.UF_CRM_PR_DESENV), impacto: textoUF(n.UF_CRM_PR_IMPACTO), impactoTexto: textoUF(n.UF_CRM_PR_IMPAC_DSC), ciente: textoUF(n.UF_CRM_PR_CIENTE), obs: textoUF(n.UF_CRM_PR_OBS),
        coordDecisao: coordDec, coordEm: dataDe(n.UF_CRM_PR_COORD_EM), coordObs: textoUF(n.UF_CRM_PR_COORD_OBS),
        rhDecisao: rhDec, rhPor: textoUF(n.UF_CRM_PR_RH_POR), rhEm: dataDe(n.UF_CRM_PR_RH_EM), rhObs: textoUF(n.UF_CRM_PR_RH_OBS), vigencia: dataDe(n.UF_CRM_PR_VIGENCIA),
        etapa: etapa.nome, etapaId: etapa.id, situacao,
        // quem não aprovou: a decisão gravada pelo app; sem ela, o card foi movido à mão no funil (pelo RH)
        naoAprovadaPor: situacao !== "naoAprovada" ? "" : coordDec === DECISAO.naoAprovada ? "coordenacao" : "rh",
        criadaEm: n.DATE_CREATE || "", atualizadaEm: n.DATE_MODIFY || "",
      };
    }).sort((a, b) => (a.criadaEm < b.criadaEm ? 1 : -1));
  }
  /** As promoções que a pessoa acompanha: o RH e a CEO todas; os outros, as que pediram, as que aprovam
      como coordenação e as da própria equipe direta */
  function promocoesDe(ctx, uid) {
    const id = String(uid || "");
    const p = papeis(ctx, id);
    return promocoes(ctx).filter((x) => p.rh || p.ceo || x.solicitante === id || x.coordenacao === id || x.lideranca === id);
  }
  /** Quem decide agora: "coordenacao" (a coordenação gravada no card), "rh" (qualquer pessoa do RH) ou "" */
  function decisorDaPromocao(ctx, uid, x) {
    const id = String(uid || "");
    if (x.situacao === "coordenacao" && x.coordenacao && x.coordenacao === id) return "coordenacao";
    if (x.situacao === "rh" && papeis(ctx, id).rh) return "rh";
    return "";
  }
  function promocoesAguardando(ctx, uid) { return promocoes(ctx).filter((x) => decisorDaPromocao(ctx, uid, x)); }
  /** Para quem a pessoa pode pedir promoção: os membros ativos de que ela é a coordenação. Até 11/12/2026 a liderança
      direta também pedia; o RH deixou só a coordenação ("vamos deixar apenas para coordenadores essa autorização"),
      e o pedido vai direto ao RH. Membro em encerramento fica de fora. */
  function membrosParaPromover(ctx, uid) {
    const id = String(uid || "");
    if (!id) return [];
    return membrosAtivos(ctx.registros.membros || []).filter((m) => m.estagio !== "EM_ENCERRAMENTO" && m.responsavel !== id &&
      coordenacaoEfetiva(ctx, m) === id);
  }
  /** Como a pessoa pede a promoção deste membro: "Coordenação" (a aprovação dela já conta) ou "Liderança direta" */
  function papelNaPromocao(ctx, uid, m) {
    return coordenacaoEfetiva(ctx, m) === String(uid) ? "Coordenação" : liderancaEfetiva(ctx, m) === String(uid) ? "Liderança direta" : "";
  }

  /* ================================================================ offboarding pelo funil de negócios (29/10/2026) */
  // Formulário da Luciele (03/11/2026): estas justificativas pedem no mínimo 2 registros de feedback estruturado
  const PEDE_FEEDBACKS = /desempenho|incompatibilidade/i;
  // Card criado pelo formulário do app (04/11/2026): ORIGINATOR_ID = isto, ORIGIN_ID = o item do Membros
  const ORIGEM_APP = "gestao-pessoas";
  const emLista = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === "" || v === false ? [] : [v]);
  const comOutro = (v, outro) => (v === "Outro" && outro ? "Outro: " + outro : v);
  /** Solicitações do funil "HR | Offboarding". Desde 04/11/2026 nascem do formulário do app, que copia os
      feedbacks SCI do membro para a timeline do card; as antigas vieram do formulário CRM, só com anexos.
      ctx.offboarding vem no mesmo formato das vagas ({etapas, negocios}); as listas já chegam com o texto da opção. */
  function solicitacoesOffboarding(ctx) {
    const v = ctx.offboarding || { etapas: [], negocios: [] };
    const abertas = (v.etapas || []).filter((e) => !e.semantica);
    return (v.negocios || []).map((n) => {
      const etapa = (v.etapas || []).find((e) => e.id === n.STAGE_ID) || { id: n.STAGE_ID, nome: n.STAGE_ID, semantica: "" };
      const pos = abertas.findIndex((e) => e.id === n.STAGE_ID);
      const concluida = etapa.semantica === "S";
      const motivo = n.UF_CRM_OFF_MOTIVO || "";
      const anexos = emLista(n.UF_CRM_OFF_ANEXOS).length;
      const membroId = n.ORIGINATOR_ID === ORIGEM_APP && n.ORIGIN_ID ? String(n.ORIGIN_ID) : "";
      // feedbacks SCI de desenvolvimento do membro: estão na timeline do card (o app copiou na criação)
      const sci = membroId && ctx.idx.membro[membroId] ? feedbacksDo(ctx, membroId).filter((f) => calc.ehFeedbackDesenvolvimento(f.tipo)).length : 0;
      return {
        id: String(n.ID), titulo: n.TITLE || "", membro: n.UF_CRM_OFF_MEMBRO || n.TITLE || "", membroId, doApp: !!membroId,
        // "Coordenação e Liderança" no formulário: quem pede
        solicitante: n.UF_CRM_OFF_SOLICIT || "",
        email: String(n.UF_CRM_OFF_EMAIL || "").toLowerCase(), setor: n.UF_CRM_OFF_SETOR || "",
        // motivo: a opção marcada, para contar no histórico; motivoTexto: com o "Outro" escrito
        motivo, motivoTexto: comOutro(motivo, n.UF_CRM_OFF_MOT_OUT),
        feedbacksFormais: n.UF_CRM_OFF_FEEDBACKS || "", anexos, sci, faltamFeedbacks: PEDE_FEEDBACKS.test(motivo) && anexos + sci < 2,
        sucessor: n.UF_CRM_OFF_SUCESSOR || "", novaContratacao: n.UF_CRM_OFF_REPOSICAO || "",
        riscos: emLista(n.UF_CRM_OFF_RISCOS).map((r) => comOutro(r, n.UF_CRM_OFF_RISCO_OUT)),
        etapa: etapa.nome, etapaId: etapa.id, semantica: etapa.semantica || "", posicao: pos >= 0 ? pos + 1 : null, totalEtapas: abertas.length,
        nova: pos === 0, concluida, cancelada: etapa.semantica === "F",
        criadaEm: dataDe(n.DATE_CREATE), atualizadaEm: dataDe(n.DATE_MODIFY), dataLimite: dataDe(n.UF_CRM_OFF_DATA_DES),
        dataEfetiva: dataDe(n.UF_CRM_OFF_DATA_EFET) || (concluida ? dataDe(n.CLOSEDATE || n.DATE_MODIFY) : ""),
      };
    }).sort((a, b) => (a.criadaEm < b.criadaEm ? 1 : -1));
  }
  /** Demandas novas que aguardam o RH, por módulo: o alerta vermelho do menu (reunião de 29/10/2026) */
  function demandasRH(ctx) {
    const doFunil = solicitacoesOffboarding(ctx).filter((s) => s.nova).length;
    const doApp = (ctx.registros.encerramentos || []).filter((e) => e.estagio === "ENVIADA_RH" || (e.estagio === "AG_COORD" && aprovadorDe(ctx, e).rh)).length;
    // recrutamento: vagas em "Nova solicitação" e promoções que já passaram pela coordenação (05/11/2026)
    return { offboarding: doFunil + doApp, recrutamento: vagasDe(ctx, null).filter((v) => v.nova).length + promocoes(ctx).filter((x) => x.situacao === "rh").length };
  }
  /** Histórico do offboarding por trimestre, semestre ou ano (reunião de 29/10/2026).
      - desligamentos: itens do Membros que passaram para Encerrado, pela data da mudança de estágio
        (vale para toda saída: pela esteira, pelo app ou pela desativação do usuário no Bitrix);
      - solicitações: o que entrou pelo formulário (funil) e pelo app, pela data de criação;
      - motivos: das solicitações concluídas, quando se sabe.
      filtro(m): quais membros entram (RH: todos; coordenação e liderança: os seus). */
  function historicoDesligamentos(ctx, granularidade, filtro) {
    const g = granularidade || "trimestre";
    const linhas = {};
    const linha = (iso) => {
      if (!calc.dataValida(iso)) return null;
      const p = calc.periodoDe(iso, g);
      return (linhas[p.chave] = linhas[p.chave] || { periodo: p, desligamentos: [], solicitacoes: 0, motivos: {} });
    };
    const motivo = (l, txt) => { if (l && txt) l.motivos[txt] = (l.motivos[txt] || 0) + 1; };
    (ctx.registros.membros || []).filter((m) => m.estagio === "SUCCESS" && (!filtro || filtro(m))).forEach((m) => {
      const data = dataDe(m.movidoEm || m.atualizadoEm);
      const l = linha(data);
      // quem saiu costuma estar com o usuário desativado (fora da lista): vale o nome gravado no item
      const u = ctx.idx.usuario[m.responsavel];
      if (l) l.desligamentos.push({ membro: m, nome: (u && u.nome) || m.titulo || "Usuário " + m.responsavel, data });
    });
    if (!filtro) {
      solicitacoesOffboarding(ctx).forEach((s) => {
        const l = linha(s.criadaEm);
        if (l) l.solicitacoes++;
        if (s.concluida) motivo(linha(s.dataEfetiva), s.motivo);
      });
    }
    (ctx.registros.encerramentos || []).filter((e) => e.estagio !== "NEW" && (!filtro || (ctx.idx.membro[e.membroId] && filtro(ctx.idx.membro[e.membroId])))).forEach((e) => {
      const l = linha(dataDe(e.criadoEm));
      if (l) l.solicitacoes++;
      if (e.estagio === "SUCCESS") motivo(linha(e.concluidaEm || dataDe(e.atualizadoEm)), e.motivo);
    });
    return Object.keys(linhas).sort().reverse().map((k) => linhas[k]);
  }

  /* ================================================================ excluir registros (pedido de 29/10/2026) */
  /** Quem pode excluir um registro do app:
      - RH e administrador: qualquer um (o item vai para a lixeira do CRM, que o administrador restaura);
      - quem registrou: nas primeiras 48 horas, como na edição (4.1);
      - a solicitação de encerramento ainda em rascunho ou bloqueada: quem pediu;
      - o planejamento da função: quem criou.
      O item do Membros não se exclui (os registros da pessoa dependem dele): o RH tira do app (Arquivado). */
  function podeExcluir(ctx, chave, item, uid, agoraIso) {
    if (!item || chave === "membros") return false;
    const p = papeis(ctx, uid);
    if (p.rh || p.admin) return true;
    const id = String(uid);
    const meu = [item.autor, item.criadoPor, item.solicitante].some((x) => x && String(x) === id);
    if (!meu) return false;
    if (chave === "encerramentos") return ["NEW", "BLOQUEADA"].indexOf(item.estagio) >= 0;
    if (chave === "planejamento") return true;
    if (["onboarding", "ciclo", "finalistas"].indexOf(chave) >= 0) return false;
    return editavel(item.criadoEm, agoraIso);
  }

  /* ================================================================ agenda da equipe (3.6) */
  /** As ausências do app: férias, day off e pausas que o RH registrou depois da aprovação por e-mail (o calendário do Bitrix não é lido), por data */
  function ausenciasAprovadas(ctx) {
    // o período que a liderança bloqueou (25/11/2026) não é ausência de ninguém
    return ((ctx.registros && ctx.registros.ferias) || []).filter((p) => p.estagio === "SUCCESS" && p.inicio && !p.bloqueio)
      .map((p) => ({ pessoa: String(p.responsavel), inicio: p.inicio, fim: p.fim || p.inicio, origem: "app", tipo: p.tipo }))
      .sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0));
  }
  function agendaEquipe(ctx, pessoas, opcoes) {
    const o = opcoes || {};
    const inicio = o.inicio || ctx.hoje;
    const semanas = o.semanas || 13;
    const fim = calc.addDias(inicio, semanas * 7 - 1);
    const calendario = calendarioFeriados(ctx, inicio, fim);
    const valem = calendario.filter((f) => f.considera);
    const nacionais = valem.filter((f) => !f.sigla);
    const doApp = ausenciasAprovadas(ctx);
    const linhas = pessoas.map((p) => {
      const sigla = p.cidadeSigla || "SP";
      const fer = feriadosDe(ctx, sigla);
      const aus = doApp.filter((a) => a.pessoa === p.userId && a.fim >= inicio && a.inicio <= fim)
        .map((a) => Object.assign({}, a, { volta: calc.voltaEm(a.fim, fer) }));
      let aniv = "";
      if (p.aniversario) {
        const ano = Number(inicio.slice(0, 4));
        [ano, ano + 1].forEach((y) => { const d = y + "-" + p.aniversario; if (!aniv && d >= inicio && d <= fim) aniv = d; });
      }
      return { pessoa: p, sigla, ausencias: aus, aniversario: aniv, feriadosLocais: valem.filter((f) => f.sigla === sigla) };
    });
    const todasAus = [];
    linhas.forEach((l) => l.ausencias.forEach((a) => todasAus.push({ pessoa: l.pessoa.userId, inicio: a.inicio, fim: a.fim })));
    const pico = calc.picoAusencias(todasAus, inicio, fim);
    const aviso = calc.avisoParaPlanejar(pico.pessoas, pessoas.length, o.liderancaId);
    // período do pico: dias consecutivos com o mesmo número máximo de pessoas fora
    let picoFim = pico.data;
    if (pico.data) {
      for (let d = calc.addDias(pico.data, 1); d <= fim; d = calc.addDias(d, 1)) {
        const n = todasAus.filter((a) => a.inicio <= d && a.fim >= d).length;
        if (n < pico.pessoas.length) break;
        picoFim = d;
      }
    }
    const lim14 = calc.addDias(ctx.hoje, 13);
    return {
      inicio, fim, linhas,
      feriadosNacionais: nacionais,
      feriadosLocais: ["SP", "BA"].map((s) => ({ sigla: s, lista: valem.filter((f) => f.sigla === s) })),
      // o calendário inteiro do período, com os que a empresa não considera (dia útil)
      feriados: calendario,
      pico: Object.assign({}, pico, { fim: picoFim }), aviso,
      proximos14: {
        fora: linhas.flatMap((l) => l.ausencias.filter((a) => a.inicio <= lim14 && a.fim >= ctx.hoje).map((a) => ({ pessoa: l.pessoa, ate: a.fim, volta: a.volta }))),
        feriados: nacionais.filter((f) => f.data >= ctx.hoje && f.data <= lim14),
      },
      aniversarios: linhas.filter((l) => l.aniversario).map((l) => ({ pessoa: l.pessoa, data: l.aniversario })).sort((a, b) => (a.data < b.data ? -1 : 1)),
    };
  }

  /* ================================================================ dicas-modelo (4.7, primeira fase) */
  /** As dicas usam só datas, tipos e situações — nunca o texto dos registros. Cada uma
      diz "por que estou vendo isso" com os dados usados. Uma vez por semana por situação. */
  function dicas(ctx, membros, opcoes) {
    const o = opcoes || {};
    const lista = [];
    const manual = "Manual da liderança";
    membros.forEach((m0) => {
      const m = infoMembro(ctx, m0);
      const nome = m.nome.split(" ")[0];
      // 1. Reconhecer o progresso no plano
      doMembro(ctx, "planos", m.id).forEach((p) => {
        const s = statusPlano(ctx, p);
        if (!s.ativo || !p.checkinData) return;
        const atingiu = p.checkin1 === "Atingido" || p.checkin2 === "Atingido";
        const recDepois = feedbacksDo(ctx, m.id).some((f) => f.tipo === "Reconhecimento" && f.data >= p.checkinData);
        if (atingiu && !recDepois) lista.push({
          id: "rec-plano-" + p.id, titulo: "Reconheça o progresso de " + nome + " no plano",
          texto: nome + " atingiu um dos resultados esperados no check-in de " + calc.fmtData(p.checkinData) + ". Um feedback de reconhecimento agora mostra que a evolução foi vista.",
          referencia: manual + " · Feedback SCI", acao: { rotulo: "Registrar feedback de reconhecimento", rota: "#/rotinas/feedback/novo/" + m.id + "/Reconhecimento" },
          porque: "Plano ativo desde " + calc.fmtData(p.inicio) + "; resultado \"Atingido\" no check-in; nenhum feedback de reconhecimento depois de " + calc.fmtData(p.checkinData) + ".",
        });
      });
      // 2. Agendar o O2O fora da ausência
      const c = cicloDo(ctx, m.id, ctx.tri.chave);
      if (c && m.estagio === "ATIVO") {
        const s = statusCiclo(ctx, c);
        const lim = calc.addDias(ctx.hoje, 14);
        const aus = ausenciasAprovadas(ctx).find((a) => a.pessoa === m.userId && a.inicio <= lim && a.fim >= ctx.hoje);
        if (s.chave === "sem-agenda" && aus) lista.push({
          id: "1a1-aus-" + c.id, titulo: "Agende o O2O de " + nome + " fora da ausência",
          texto: nome + " estará fora de " + calc.fmtData(aus.inicio) + " a " + calc.fmtData(aus.fim) + ". Vale marcar o O2O antes ou a partir de " + calc.fmtData(calc.voltaEm(aus.fim, feriadosDoMembro(ctx, m))) + ".",
          referencia: "Regra do app · Ciclo trimestral (3.3)", acao: { rotulo: "Agendar o O2O", rota: "#/rotinas/ciclo/" + c.id },
          porque: "O2O do " + ctx.tri.curto + " sem data; ausência confirmada nas próximas 2 semanas.",
        });
      }
      // 3. A Ficha trava o onboarding
      const ob = onboardingDo(ctx, m.id);
      if (ob && ob.estagio === "NEW") {
        const s = statusOnboarding(ctx, ob);
        if (s.fichaAtrasada) lista.push({
          id: "ficha-" + ob.id, titulo: "A Ficha de " + nome + " trava o onboarding",
          texto: "Sem a Ficha, a avaliação do 1º mês não tem referência, e o membro chega sem saber o que se espera dele. Comece pelos resultados esperados" + (ob.planejamentoId ? ": o planejamento da função já tem um modelo." : "."),
          referencia: "Guia do onboarding · Preparação", acao: { rotulo: "Completar a Ficha", rota: "#/onboarding/" + ob.id },
          porque: "Ficha com prazo em " + calc.fmtData(s.prazoFicha) + " e ainda não preenchida.",
        });
      }
    });
    // 4. Ordem de leitura das entregas (fazia parte da avaliação de desempenho, que volta em 2027)
    const pendLeit = [];
    if (DESEMPENHO_ATIVO) membros.forEach((m) => doMembro(ctx, "leituras", m.id).forEach((l) => { if (!l.leitura && ["NEW", "ATRASADA"].indexOf(l.estagio) >= 0) pendLeit.push(l); }));
    if (pendLeit.length >= 2) {
      const ord = pendLeit.slice().sort((a, b) => {
        const pa = a.origem === "Plano de alinhamento" ? 0 : 1, pb = b.origem === "Plano de alinhamento" ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return String(a.prazoLeitura || "9999") < String(b.prazoLeitura || "9999") ? -1 : 1;
      });
      lista.push({
        id: "ordem-leituras", titulo: pendLeit.length + " entregas aguardam leitura",
        texto: "Comece por \"" + ord[0].titulo + "\"" + (ord[0].origem === "Plano de alinhamento" ? ", que está ligada a um plano de melhoria" : ", que tem o prazo mais próximo") + ".",
        referencia: "Regra do app · Leituras de entrega (3.4)", acao: { rotulo: "Ver leituras pendentes", rota: "#/desempenho" },
        porque: pendLeit.length + " leituras pendentes na equipe.",
      });
    }
    // 5. Indicar substituto
    if (o.uid) {
      const lim = calc.addDias(ctx.hoje, 90);
      const aus = ausenciasAprovadas(ctx).find((a) => a.pessoa === String(o.uid) && a.inicio <= lim && a.fim >= ctx.hoje);
      if (aus) lista.push({
        id: "substituto-" + aus.inicio, titulo: "Indique quem acompanha a equipe na sua ausência",
        texto: "Você estará fora de " + calc.fmtData(aus.inicio) + " a " + calc.fmtData(aus.fim) + ". Uma liderança do mesmo setor pode receber as pendências e os avisos no período.",
        referencia: "Regra do app · Liderança ausente (4.2)", acao: { rotulo: "Ver a agenda da equipe", rota: "#/agenda" },
        porque: "Ausência confirmada nos próximos 90 dias.",
      });
    }
    const dispensadas = o.dispensadas || {};
    return lista.filter((d) => !dispensadas[d.id] || dispensadas[d.id] < ctx.hoje);
  }

  /* ================================================================ desempenho anual (3.3, 3.4, 4.8) */
  function anoDoMembro(ctx, membroId, ano) {
    const ciclos = [1, 2, 3, 4].map((t) => {
      const chave = ano + "-T" + t;
      const c = cicloDo(ctx, membroId, chave);
      const leit = doMembro(ctx, "leituras", membroId).filter((l) => l.trimestre === chave && l.leitura);
      return { chave, tri: calc.trimestre(ano, t), item: c, leituras: leit, notaLeituras: calc.notaDasLeituras(leit.map((l) => l.leitura)) };
    });
    const fbs = feedbacksDo(ctx, membroId).filter((f) => f.data.slice(0, 4) === String(ano));
    const tipos = {};
    fbs.forEach((f) => { tipos[f.tipo] = (tipos[f.tipo] || 0) + 1; });
    return { ano, ciclos, feedbacks: fbs, tipos, classificados: ciclos.filter((c) => c.item && c.item.classificacao).length };
  }

  /* ================================================================ setores sem chefe no Bitrix (1.1) */
  /** Departamentos sem chefe (fora a raiz), cada um com os grupos que precisam de coordenação gravada
      no Membros: quem está direto nele e cada departamento logo abaixo (área), com a subárvore.
      Para cada grupo: os membros, quantos estão com coordenação ou liderança incerta e o valor que
      a maioria deles já tem gravado. */
  function setoresSemChefe(ctx) {
    const deptos = ctx.departamentos || [];
    const ativos = membrosAtivos(ctx.registros.membros || []);
    const deptoDo = (m) => { const u = ctx.idx.usuario[m.responsavel]; return (u && deptoPrincipal(ctx.idx.depto, u.departamentos)) || ""; };
    const maioria = (lista) => {
      const conta = {};
      lista.filter(Boolean).forEach((v) => { conta[v] = (conta[v] || 0) + 1; });
      return Object.keys(conta).sort((a, b) => conta[b] - conta[a])[0] || "";
    };
    // o mais alto sem chefe: um sem chefe dentro de outro sem chefe já entra como área do de cima
    const paiSemChefe = (d) => { const p = ctx.idx.depto[d.pai]; return !!(p && !p.chefe && p.pai && ctx.idx.depto[p.pai]); };
    return deptos.filter((d) => !d.chefe && d.pai && ctx.idx.depto[d.pai] && !paiSemChefe(d)).map((s) => {
      const grupos = [{ depto: s, direto: true, ids: [s.id] }].concat(deptos.filter((f) => f.pai === s.id).map((f) => ({ depto: f, direto: false, ids: [f.id].concat(descendentes(ctx, f.id)) })));
      grupos.forEach((g) => {
        g.membros = ativos.filter((m) => g.ids.indexOf(deptoDo(m)) >= 0);
        g.incertos = g.membros.filter((m) => {
          const u = ctx.idx.usuario[m.responsavel];
          return !liderancaNaEstrutura(ctx.idx.depto, u.id, u.departamentos).certa || !coordenacaoNaEstrutura(ctx.idx.depto, u.id, u.departamentos).certa;
        });
        g.coordenacao = maioria(g.incertos.map((m) => m.coordenacao));
        g.chefe = g.direto ? "" : (g.depto.chefe || "");
      });
      return { depto: s, grupos: grupos.filter((g) => g.incertos.length) };
    }).filter((s) => s.grupos.length);
  }
  /** O que gravar no Membros quando o grupo passa a ter a coordenação `coord`: a coordenação de quem
      está com ela incerta e a liderança de quem está com ela incerta (a chefe da área e quem está
      direto no setor respondem à coordenação). A própria coordenação não muda o próprio item. */
  function mudancasSetorSemChefe(ctx, grupo, coord) {
    const c = String(coord || "");
    const lista = [];
    if (!c) return lista;
    grupo.incertos.forEach((m) => {
      if (m.responsavel === c) return;
      const u = ctx.idx.usuario[m.responsavel];
      const d = {};
      if (!coordenacaoNaEstrutura(ctx.idx.depto, u.id, u.departamentos).certa && String(m.coordenacao || "") !== c) d.coordenacao = c;
      if (!liderancaNaEstrutura(ctx.idx.depto, u.id, u.departamentos).certa && String(m.lideranca || "") !== c) d.lideranca = c;
      if (Object.keys(d).length) lista.push({ membro: m, dados: d });
    });
    return lista;
  }

  /* ================================================================ checagem antes de ligar o app (5.3) */
  const EMAIL_PESSOAL = /@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|icloud|me|uol|bol|terra|ig)\.(com|com\.br)$/i;
  /** Os testes que o TI roda antes de liberar o app, sobre os dados já carregados. O 5º teste (exemplos
      da 4.5) são os testes automáticos do código e a conferência dos 6 casos no ambiente de teste. */
  function checagemImplantacao(ctx) {
    const cfg = ctx.config || {};
    const pc = cfg.papeis || {};
    const fora = {};
    (pc.ceo || []).concat(pc.excecoes || []).forEach((p) => { fora[String(p.id)] = true; });
    const usuarios = (ctx.usuarios || []).filter((u) => !fora[u.id] && (u.departamentos || []).length && (!u.tipo || u.tipo === "employee"));
    const ativos = membrosAtivos(ctx.registros.membros || []);
    const porUsuario = {};
    ativos.forEach((m) => { porUsuario[m.responsavel] = m; });
    const p1 = [];
    usuarios.forEach((u) => {
      const m = porUsuario[u.id];
      if (!m) { p1.push(u.nome + ": sem item no processo Membros"); return; }
      const falta = [["lideranca", "liderança direta"], ["coordenacao", "coordenação"], ["nivel", "nível"], ["senioridade", "senioridade"], ["ingresso", "data de ingresso"]]
        .filter((x) => !m[x[0]]).map((x) => x[1]);
      if (falta.length) p1.push(u.nome + ": falta " + falta.join(", "));
    });
    const p2 = [];
    const chefes = {};
    (ctx.departamentos || []).forEach((d) => { if (d.chefe) chefes[d.chefe] = true; });
    const lids = {};
    ativos.forEach((m) => { if (m.lideranca) lids[m.lideranca] = true; });
    // quem lidera pelo item do Membros num setor sem chefe (supervisora adjunta) não precisa chefiar departamento
    const porSetorSemChefe = {};
    ativos.forEach((m) => {
      const u = ctx.idx.usuario[m.responsavel];
      if (m.lideranca && u && (u.departamentos || []).length && !liderancaNaEstrutura(ctx.idx.depto, u.id, u.departamentos).certa) porSetorSemChefe[m.lideranca] = true;
    });
    Object.keys(lids).forEach((l) => { if (!chefes[l] && !porSetorSemChefe[l]) p2.push(pessoa(ctx, l).nome + " é liderança direta no Membros, mas não chefia nenhum departamento"); });
    ativos.forEach((m) => {
      const u = ctx.idx.usuario[m.responsavel];
      if (!u || !(u.departamentos || []).length) return;
      const l = liderancaNaEstrutura(ctx.idx.depto, u.id, u.departamentos);
      const c = coordenacaoNaEstrutura(ctx.idx.depto, u.id, u.departamentos);
      if (l.certa && m.lideranca && l.id !== m.lideranca) p2.push(u.nome + ": a liderança direta no Membros é " + pessoa(ctx, m.lideranca).nome + ", e pela estrutura é " + pessoa(ctx, l.id).nome);
      const falta = [!l.certa && !m.lideranca ? "liderança direta" : "", !c.certa && !m.coordenacao ? "coordenação" : ""].filter(Boolean);
      const sem = l.semChefe || c.semChefe;
      if (falta.length) p2.push(u.nome + ": " + (sem ? sem.nome : "o departamento") + " não tem chefe no Bitrix e o item do Membros está sem " + falta.join(" e "));
    });
    const p3 = usuarios.filter((u) => !u.email || EMAIL_PESSOAL.test(u.email)).map((u) => u.nome + (u.email ? ": e-mail pessoal no cadastro" : ": sem e-mail"));
    const p4 = [];
    const ano = Number(String(ctx.hoje).slice(0, 4));
    const locais = cfg.feriadosLocais || {};
    [["SP", "São Paulo"], ["BA", "Salvador"]].forEach((s) => [ano, ano + 1].forEach((a) => {
      if (!(locais[s[0]] || []).some((f) => String(f.data).slice(0, 4) === String(a))) p4.push("Feriados de " + s[1] + " de " + a + " não cadastrados");
    }));
    ativos.filter((m) => !m.cidade).forEach((m) => p4.push(infoMembro(ctx, m).nome + ": sem cidade de referência"));
    return [
      { chave: "membros", titulo: "Todo membro ativo tem item no Membros, com liderança direta, coordenação, nível, senioridade e data de ingresso", problemas: p1 },
      { chave: "estrutura", titulo: "Toda liderança chefia um departamento, e cada membro está no departamento da sua liderança direta", problemas: p2 },
      { chave: "email", titulo: "Nenhum usuário ativo sem e-mail corporativo", problemas: p3 },
      { chave: "feriados", titulo: "Feriados de SP e Salvador do ano corrente e do seguinte, e cidade de referência de todo membro", problemas: p4 },
    ].map((x) => Object.assign(x, { ok: !x.problemas.length }));
  }

  /* ================================================================ painel geral do RH e da CEO (4.4, 4.6, 4.8) */
  function painelGeral(ctx) {
    const todos = membrosAtivos(ctx.registros.membros || []);
    const ind = indicadoresEquipe(ctx, todos, {});
    // áreas = uma por liderança: quem chefia dois departamentos aparece uma vez (a equipe é a mesma),
    // e o departamento raiz (a empresa, chefiada pela CEO) não entra
    const porChefe = {};
    (ctx.departamentos || []).filter((d) => d.chefe && d.pai).forEach((d) => { (porChefe[d.chefe] = porChefe[d.chefe] || []).push(d); });
    const areas = Object.keys(porChefe).map((chefe) => {
      const equipe = equipeDe(ctx, chefe);
      if (!equipe.length) return null;
      const deptos = porChefe[chefe].slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return { depto: { id: deptos[0].id, nome: deptos.map((d) => d.nome).join(" · ") }, deptos, lideranca: pessoa(ctx, chefe), equipe, nEquipe: equipe.length, ind: indicadoresEquipe(ctx, equipe, { uid: chefe }) };
    }).filter(Boolean).sort((a, b) => a.depto.nome.localeCompare(b.depto.nome, "pt-BR"));
    const emDia = areas.filter((a) => a.ind.situacao.chave === "em-dia").length;
    // Rotatividade: saídas (encerramentos concluídos) nos últimos 12 meses ÷ membros ativos (aproximação até existir a foto mensal)
    const ini12 = calc.addDias(ctx.hoje, -365);
    // saídas: as solicitações concluídas (app e esteira de offboarding) ou, se forem mais, os itens do
    // Membros que passaram para Encerrado (toda saída passa por lá, inclusive a pedido do membro)
    const encs = (ctx.registros.encerramentos || []).filter((e) => e.estagio === "SUCCESS" && (e.concluidaEm || "") >= ini12);
    const doFunil = solicitacoesOffboarding(ctx).filter((s) => s.concluida && s.dataEfetiva >= ini12);
    const encerrados = (ctx.registros.membros || []).filter((m) => m.estagio === "SUCCESS" && dataDe(m.movidoEm || m.atualizadoEm) >= ini12).length;
    const saidas = { length: Math.max(encs.length + doFunil.length, encerrados) };
    const aPedido = encs.filter((e) => /pedido/i.test(e.motivoSaida || "")).length + doFunil.filter((s) => /pedido/i.test(s.motivo)).length;
    const vagas = vagasDe(ctx, null);
    const ini6 = calc.addDias(ctx.hoje, -182);
    const tempos = vagas.filter((v) => v.fechada && v.fechadaEm >= ini6 && v.tempoParaFechar !== null).map((v) => v.tempoParaFechar);
    return {
      todos, nMembros: todos.length, ind, areas, areasEmDia: calc.percentual(emDia, areas.length),
      rotatividade: calc.percentual(saidas.length, todos.length + saidas.length), saidas: saidas.length, aPedido, decisao: saidas.length - aPedido,
      tempoVaga: calc.mediana(tempos), vagasAbertas: vagas.filter((v) => !v.semantica).length,
      emOnboarding: todos.filter((m) => m.estagio === "NEW").length,
      encerramentosAndamento: (ctx.registros.encerramentos || []).filter((e) => ["SUCCESS", "FAIL"].indexOf(e.estagio) < 0).length +
        solicitacoesOffboarding(ctx).filter((s) => !s.semantica).length,
    };
  }
  /** Só números, prazos e nomes de áreas e lideranças: é o que a CEO recebe (4.4: sem o conteúdo
      escrito dos registros e sem nomes de membros). Serve também de resposta do servidor (api/painel.js). */
  function resumoPainel(g) {
    const pct = (p) => ({ n: p.n, d: p.d, valor: p.valor, texto: p.texto, curto: p.curto });
    const indicadores = (i) => ({ um1a1: pct(i.um1a1), feedback90: pct(i.feedback90), atrasadas: i.atrasadas, situacao: { chave: i.situacao.chave, rotulo: i.situacao.rotulo, cor: i.situacao.cor } });
    return {
      nMembros: g.nMembros, ind: indicadores(g.ind), areasEmDia: pct(g.areasEmDia),
      areas: g.areas.map((a) => ({ depto: { id: a.depto.id, nome: a.depto.nome }, lideranca: { id: a.lideranca.id, nome: a.lideranca.nome }, nEquipe: a.nEquipe, ind: indicadores(a.ind) })),
      rotatividade: pct(g.rotatividade), saidas: g.saidas, aPedido: g.aPedido, decisao: g.decisao,
      tempoVaga: g.tempoVaga, vagasAbertas: g.vagasAbertas, emOnboarding: g.emOnboarding, encerramentosAndamento: g.encerramentosAndamento,
    };
  }

  return {
    MOTIVOS_COM_TRAVA, MOTIVOS_ABREVIADOS, MOTIVO_GRAVE, MSG_TRAVA, MSG_JUSTIFICATIVA, ESTAGIO_FASE, DESEMPENHO_ATIVO, TIPOS_FEEDBACK_REGISTRO, ORIGEM_APP, OBRIGACOES_DESDE, obrigacoesDesde, cobra, atrasou,
    indexar, pessoa, infoMembro, membrosAtivos, deptosChefiados, descendentes, papeis, papelNoApp, equipeDe, deptoPrincipal, liderancaPelaEstrutura, coordenacaoPelaEstrutura, liderancaNaEstrutura, coordenacaoNaEstrutura, liderancaEfetiva, coordenacaoEfetiva, liderancasDoSetor, membrosVisiveis,
    areaDaPessoa, pessoasDaArea, soFuncao,
    feriadosDe, feriadosDoMembro, feriadosOficiais, feriadosCadastrados, feriadosDoAno, calendarioFeriados, ausenciasAprovadas, SIGLA_ABRANGENCIA,
    feedbackValido, feedbacksDo, editavel, ultimoFeedback,
    cicloDo, cicloAnterior, combinados, statusCiclo, janelaO2O, proximaJanelaO2O, DIAS_JANELA_O2O, statusOnboarding, onboardingDo, onboardingParaAbrir, acompanhantesDo, onboardingsAcompanhados, statusPlano, planoAtivoDo,
    temMensal, mensaisDo, mensalNoMes, situacaoMensal, ultimoDiaUtil,
    verificarRegistros, destinoEncerramento, aprovadorDe,
    pendenciasDe, ordenarPendencias, aprovacoesPendentes, filaRH,
    indicadoresEquipe, conquistas, mapaCoordenacao, vagasDe, solicitacoesOffboarding, demandasRH, historicoDesligamentos, podeExcluir,
    ehPromocao, DECISAO_PROMOCAO: DECISAO, etapasPromocao, promocoes, promocoesDe, decisorDaPromocao, promocoesAguardando, membrosParaPromover, papelNaPromocao,
    agendaEquipe, dicas, anoDoMembro, painelGeral, resumoPainel, checagemImplantacao, setoresSemChefe, mudancasSetorSemChefe,
  };
});
