// O que o membro precisa e o login dele não lê no CRM. Escrito à mão. Duas consultas, pelo campo "o" do corpo:
//  - "ferias-equipe" (padrão): as datas de férias já reservadas por quem tem a mesma liderança direta, sem nomes
//    (lib/ferias-equipe.js). O formulário de férias usa para bloquear as datas ocupadas (protótipo do RH, 06/11/2026).
//  - "perfil": os feedbacks SCI e o alinhamento semanal da própria pessoa, para o Perfil (lib/perfil-membro.js, 18/11/2026).
//  - "papel": o acesso no app que o RH definiu no cadastro da pessoa (Membro ou Liderança), que o membro não lê no CRM (30/11/2026).
//  - "saldo": o saldo de pausa remunerada da própria pessoa: o que o RH informou e os anos de contrato, menos as
//    férias aprovadas (lib/perfil-membro.js e src/js/53-saldo.js, mensagem do RH de 01/12/2026).
//  - "salarios": a planilha de salários atuais do funil HR | CONTRATOS, só para os papéis Financeiro e RH da Configuração
//    (lib/salarios-servidor.js, 15/12/2026). O login do financeiro não lê o funil, que tem os dados pessoais.
// Era api/ferias-equipe.js; virou uma função só para o app continuar abaixo do limite de 12 funções do plano Hobby.
//
// O app chama com POST { auth: <token da sessão do Bitrix (BX24.getAuth)>, o }. O token só diz quem pede.
//
// Variáveis de ambiente na Vercel: BITRIX_WEBHOOK_URL (escopos crm, user e department), a mesma das rotinas.
"use strict";
const { criarChamadaWebhook, lerCorpo, usuarioDoToken, configDoApp } = require("../lib/bitrix-servidor.js");
const { reservasParaPessoa } = require("../lib/ferias-equipe.js");
const { perfilDoMembro, papelNoAppDoMembro, saldoDoMembro } = require("../lib/perfil-membro.js");
const { salariosAtuais } = require("../lib/salarios-servidor.js");

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(corpo));
}

module.exports = async function handler(req, res, injetado) {
  const inj = injetado || {};
  const env = inj.env || process.env;
  if (req.method !== "POST") return responder(res, 405, { ok: false, erro: "use POST" });
  if (!env.BITRIX_WEBHOOK_URL) return responder(res, 503, { ok: false, erro: "esta consulta ainda não foi ligada na Vercel (falta BITRIX_WEBHOOK_URL)" });
  const corpo = (await lerCorpo(req)) || {};
  const token = typeof corpo.auth === "string" ? corpo.auth : "";
  if (!token) return responder(res, 401, { ok: false, erro: "sem o token do Bitrix: abra pelo Bitrix" });
  let uid;
  try {
    uid = await (inj.usuarioDoToken || usuarioDoToken)(env.BITRIX_WEBHOOK_URL, token);
  } catch (e) {
    return responder(res, 401, { ok: false, erro: String((e && e.message) || e) });
  }
  const chamar = inj.chamar || criarChamadaWebhook(env.BITRIX_WEBHOOK_URL);
  try {
    if (corpo.o === "perfil") {
      const r = await perfilDoMembro({ chamar, uid });
      return responder(res, r.status, r.ok ? { ok: true, feedbacks: r.feedbacks, semanal: r.semanal, existe: r.existe } : { ok: false, erro: r.erro });
    }
    if (corpo.o === "papel") {
      const r = await papelNoAppDoMembro({ chamar, uid });
      return responder(res, r.status, r.ok ? { ok: true, papel: r.papel, membroId: r.membroId } : { ok: false, erro: r.erro });
    }
    if (corpo.o === "saldo") {
      const r = await saldoDoMembro({ chamar, uid, hoje: inj.hoje });
      return responder(res, r.status, r.ok ? { ok: true, existe: r.existe, saldos: r.saldos } : { ok: false, erro: r.erro });
    }
    if (corpo.o === "salarios") {
      // quem pode ver vem da configuração do app (gp_config), que só um administrador grava; sem ela, ninguém vê
      let cfg = null;
      try { cfg = await (inj.configDoApp || configDoApp)(env.BITRIX_WEBHOOK_URL, token); } catch (e) { console.warn("[membro] configuração do app:", String((e && e.message) || e).slice(0, 200)); }
      if (!cfg) return responder(res, 503, { ok: false, erro: "não foi possível ler a configuração do app para conferir o seu papel: tente de novo" });
      const r = await salariosAtuais({ chamar, uid, config: cfg, hoje: inj.hoje });
      return responder(res, r.status, r.ok ? { ok: true, linhas: r.linhas } : { ok: false, erro: r.erro });
    }
    // o grupo que não tira férias junto (07/12/2026) está na configuração do app, que se lê com o token da sessão;
    // sem ela, valem as equipes (mesma liderança direta)
    let config = {};
    try { config = await (inj.configDoApp || configDoApp)(env.BITRIX_WEBHOOK_URL, token); } catch (e) { console.warn("[membro] configuração do app:", String((e && e.message) || e).slice(0, 200)); }
    const r = await reservasParaPessoa({ chamar, uid, agora: inj.agora, config });
    return responder(res, r.status, r.ok ? { ok: true, reservas: r.reservas } : { ok: false, erro: r.erro });
  } catch (e) {
    console.error("[membro]", String((e && e.message) || e).slice(0, 300));
    return responder(res, 502, { ok: false, erro: "o Bitrix não respondeu: tente de novo em alguns minutos" });
  }
};
