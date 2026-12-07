/* =====================================================================================
   CONTEXTO NO SERVIDOR — o mesmo `ctx` que a tela monta no navegador (90-app.js), lido
   pelo webhook de entrada, para as rotinas que calculam com as regras do domínio
   (avisos da 4.4 e painel da CEO).
   ===================================================================================== */
"use strict";
const calc = require("../src/js/10-calc.js");
const dom = require("../src/js/50-dominio.js");
const schema = require("../src/js/20-schema.js");
const { abrirPortal } = require("./bitrix-servidor.js");

/** op.vagas: categoria do funil de vagas (sem ela, as vagas não são lidas).
    op.obrigacoesDesde: troca o início das cobranças (dom.OBRIGACOES_DESDE); só os testes usam */
async function montarContexto(chamar, hoje, op) {
  const o = op || {};
  const portal = await abrirPortal(chamar);
  const registros = {};
  // ficam fora as respostas da 360° (anônimas) e as Movimentações (03/12/2026, com salário): nenhuma rotina precisa delas,
  // e só o RH lê no app
  for (const p of schema.PROCESSOS) registros[p.chave] = portal.est[p.chave] && ["rev360", "movimentacoes"].indexOf(p.chave) < 0 ? await portal.listar(p.chave) : [];
  const usuarios = await portal.usuarios();
  const departamentos = await portal.departamentos();
  const vagas = o.vagas ? await portal.vagas(o.vagas).catch(() => ({ etapas: [], negocios: [], historico: [] })) : undefined;
  // os feriados saem da lei e do calendário do RH (processo Feriados), dentro do domínio
  const config = typeof o.obrigacoesDesde === "string" ? { obrigacoesDesde: o.obrigacoesDesde } : {};
  const ctx = dom.indexar({ hoje, eu: { id: "" }, config, usuarios, departamentos, registros, vagas });
  return { ctx, portal };
}

module.exports = { montarContexto };
