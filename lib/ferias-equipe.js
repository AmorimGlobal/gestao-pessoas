/* =====================================================================================
   FÉRIAS DA EQUIPE NO SERVIDOR — as datas já reservadas, sem nomes (protótipo do RH, 06/11/2026)
   -------------------------------------------------------------------------------------
   Regra: duas pessoas da mesma equipe (mesma liderança direta) não tiram férias ao mesmo tempo, e a
   data fica com quem pediu primeiro. O membro só lê os próprios pedidos no CRM ("Próprios"), então
   o navegador dele não vê as datas da equipe. Esta rota lê pelo webhook e devolve só os períodos e a
   situação de cada um, como no protótipo ("Já reservado na sua equipe"): sem nome, tipo nem motivo.
   As regras são as mesmas do navegador (src/js/53-ferias.js, reservasDaEquipe).
   ===================================================================================== */
"use strict";
const dom = require("../src/js/50-dominio.js");
const F = require("../src/js/53-ferias.js");
const { abrirPortal, hojeSaoPaulo } = require("./bitrix-servidor.js");

/** o = { chamar, uid, agora, config } -> {ok, status, reservas: [{inicio, fim, situacao}], erro}. Da configuração do app
    só vale o grupo que não tira férias junto (config.feriasGrupo, 07/12/2026): no grupo, as reservas são as das outras
    pessoas do grupo, e não as da equipe. */
async function reservasParaPessoa(o) {
  const uid = String(o.uid || "");
  if (!uid) return { ok: false, status: 401, erro: "sessão do Bitrix não reconhecida" };
  const portal = await abrirPortal(o.chamar, ["membros", "ferias"]);
  if (!portal.est.ferias) return { ok: false, status: 503, erro: "a tabela \"Férias e ausências\" ainda não existe no Bitrix" };
  const [usuarios, departamentos, membros, ferias] = await Promise.all([
    portal.usuarios(), portal.departamentos(), portal.est.membros ? portal.listar("membros") : [], portal.listar("ferias"),
  ]);
  const config = o.config && o.config.feriasGrupo ? { feriasGrupo: o.config.feriasGrupo } : {};
  const ctx = dom.indexar({ hoje: hojeSaoPaulo(o.agora), eu: { id: uid }, config, usuarios, departamentos, registros: { membros, ferias } });
  // só o período e a situação: nada que identifique quem pediu. O período que a liderança bloqueou (25/11/2026)
  // vem marcado, sem o motivo.
  const reservas = F.reservasDaEquipe(ctx, uid).filter((r) => r.fim >= ctx.hoje).map((r) => Object.assign({ inicio: r.inicio, fim: r.fim, situacao: r.situacao }, r.bloqueio ? { bloqueio: true } : {}));
  return { ok: true, status: 200, reservas };
}

module.exports = { reservasParaPessoa };
