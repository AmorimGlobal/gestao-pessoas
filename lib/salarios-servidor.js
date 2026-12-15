/* =====================================================================================
   SALÁRIOS ATUAIS NO SERVIDOR — a planilha do financeiro (15/12/2026)
   -------------------------------------------------------------------------------------
   Pedido do usuário: o financeiro pega o salário atual de todos sem pedir ao RH todo mês. O
   login do financeiro não lê o funil HR | CONTRATOS (que tem CPF, RG e endereço), então o
   servidor lê pelo webhook, monta com as mesmas regras da tela (59-movimentacoes.js) e devolve
   só as colunas da planilha. Só para quem está nos papéis "financeiro" ou "rh" da Configuração
   (gp_config, que só um administrador grava).
   ===================================================================================== */
"use strict";
const { abrirPortal, listarTudo, hojeSaoPaulo } = require("./bitrix-servidor.js");
const reg = require("../src/js/35-registros.js");
const M = require("../src/js/59-movimentacoes.js");

const naPapel = (config, papel, uid) => (((config && config.papeis) || {})[papel] || []).some((p) => p && String(p.id) === String(uid));
/** Quem pode ver a planilha: o financeiro e o RH */
const podeVerSalarios = (config, uid) => !!uid && (naPapel(config, "financeiro", uid) || naPapel(config, "rh", uid));

/** As listas do card chegam como ID da opção: troca pelo texto (o mesmo que o navegador faz em 40-bitrix.js) */
function listasPeloTexto(negocios, campos) {
  M.LISTAS.map((k) => M.CAMPOS[k]).forEach((codigo) => {
    const f = campos && campos[codigo];
    if (!f || !Array.isArray(f.items)) return;
    const textos = {};
    f.items.forEach((i) => { textos[String(i.ID)] = i.VALUE; });
    negocios.forEach((n) => {
      const v = n[codigo];
      if (Array.isArray(v)) n[codigo] = v.map((x) => textos[String(x)] || x);
      else if (v !== undefined && v !== null && v !== "" && v !== false) n[codigo] = textos[String(v)] || v;
    });
  });
}

/** o = { chamar, uid, config, hoje } -> { ok, status, linhas, atualizadoEm, erro } */
async function salariosAtuais(o) {
  const uid = String(o.uid || "");
  if (!podeVerSalarios(o.config, uid)) return { ok: false, status: 403, erro: "a planilha de salários é só do financeiro e do RH (Configuração → Papéis no app)" };
  const cat = Number(((o.config || {}).contratos || {}).categoria) || 0;
  if (!cat) return { ok: false, status: 409, erro: "o funil HR | CONTRATOS não está ligado na Configuração do app" };
  const chamar = o.chamar;
  const portal = await abrirPortal(chamar, ["membros", "movimentacoes"]);
  const [etapas, negocios, campos, membros, movimentacoes, usuarios] = await Promise.all([
    chamar("crm.dealcategory.stage.list", { id: cat }).then((r) => r.dados || []),
    listarTudo(chamar, "crm.deal.list", { filter: { CATEGORY_ID: cat }, order: { ID: "ASC" }, select: M.SELECT }),
    chamar("crm.deal.fields", {}).then((r) => r.dados || {}, () => ({})),
    portal.est.membros ? portal.listar("membros") : [],
    portal.est.movimentacoes ? portal.listar("movimentacoes") : [],
    portal.usuarios(),
  ]);
  listasPeloTexto(negocios, campos);
  const nomePorId = {};
  usuarios.forEach((u) => { nomePorId[String(u.id)] = u.nome; });
  const r = M.montar({
    negocios, etapas: reg.etapasDoFunil(etapas), membros, hoje: o.hoje || hojeSaoPaulo(),
    nomeDe: (m) => nomePorId[String(m.responsavel || "")] || m.titulo || "",
    promocoes: [], movimentacoes,
  });
  // só as colunas da planilha: nada do card além do salário, do vínculo e das datas
  const linhas = M.planilhaSalarios(r).map((l) => ({
    nome: l.nome, situacao: l.situacao, vinculo: l.vinculo, funcao: l.funcao, nivel: l.nivel, senioridade: l.senioridade, entrada: l.entrada,
    valor: l.valor, texto: l.valor ? "" : l.texto, campo: l.campo, fonte: l.fonte, negocioId: l.negocioId,
  }));
  return { ok: true, status: 200, linhas };
}

module.exports = { salariosAtuais, podeVerSalarios };
