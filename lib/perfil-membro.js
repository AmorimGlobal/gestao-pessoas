/* =====================================================================================
   PERFIL DO MEMBRO NO SERVIDOR — os próprios feedbacks e o próprio alinhamento semanal (18/11/2026)
   -------------------------------------------------------------------------------------
   Pedido do usuário: o membro vê no Perfil os feedbacks que recebeu e as respostas que deu ao
   alinhamento semanal pelo WhatsApp (até aqui só a liderança via o card semanal). Pela seção 4 dos
   docs, a função "Membros" do CRM não lê essas tabelas, então quem lê é o servidor, pelo webhook,
   e só devolve os itens em que a pessoa da sessão é a responsável (nos dois, responsável = o membro).
   - Feedbacks SCI: data, tipo, situação, comportamento, impacto, combinados, adendos e autor. Sem a
     evidência anexada e sem o vínculo com plano. Os anulados ficam de fora.
   - Revisões semanais: a semana, como respondeu e as perguntas com as respostas. As descartadas ficam de fora.
   ===================================================================================== */
"use strict";
const { abrirPortal, hojeSaoPaulo } = require("./bitrix-servidor.js");
const S = require("../src/js/53-saldo.js");

const recentes = (campo) => (a, b) => (String(a[campo] || "") < String(b[campo] || "") ? 1 : String(a[campo] || "") > String(b[campo] || "") ? -1 : Number(b.id) - Number(a.id));

/** o = { chamar, uid } -> {ok, status, feedbacks, semanal, existe: {feedbacks, semanal}, erro} */
async function perfilDoMembro(o) {
  const uid = String(o.uid || "");
  if (!uid) return { ok: false, status: 401, erro: "sessão do Bitrix não reconhecida" };
  const portal = await abrirPortal(o.chamar, ["membros", "feedbacks", "semanal"]);
  const filtro = { assignedById: Number(uid) };
  const [feedbacks, semanal] = await Promise.all([
    portal.est.feedbacks ? portal.listar("feedbacks", filtro) : [],
    portal.est.semanal ? portal.listar("semanal", filtro) : [],
  ]);
  // o filtro do Bitrix já é por responsável; a conferência aqui garante que nada de outra pessoa sai
  const meu = (x) => String(x.responsavel) === uid && x.estagio !== "FAIL";
  return {
    ok: true, status: 200,
    existe: { feedbacks: !!portal.est.feedbacks, semanal: !!portal.est.semanal },
    feedbacks: feedbacks.filter(meu).sort(recentes("data")).map((f) => ({
      id: String(f.id), data: f.data || "", tipo: f.tipo || "", situacao: f.situacao || "", comportamento: f.comportamento || "",
      impacto: f.impacto || "", combinados: f.combinados || "", adendos: f.adendos || "", autor: String(f.autor || f.criadoPor || ""),
      retroativo: !!f.retroativo, estagio: f.estagio,
    })),
    semanal: semanal.filter(meu).sort(recentes("semana")).map((s) => ({
      id: String(s.id), semana: s.semana || "", papel: s.papel || "", respostas: s.respostas || "", respondidas: Number(s.respondidas) || 0,
    })),
  };
}

/** O acesso no app que o RH definiu no cadastro da pessoa (30/11/2026): "Membro", "Liderança" ou "" (pela estrutura).
    O membro não lê o próprio item em Membros, então o app pergunta aqui na abertura. Devolve também o ID desse item
    (02/12/2026): é por ele que a Revisão sabe se a pessoa está no ciclo de teste. o = { chamar, uid } -> {ok, status, papel, membroId} */
async function papelNoAppDoMembro(o) {
  const uid = String(o.uid || "");
  if (!uid) return { ok: false, status: 401, erro: "sessão do Bitrix não reconhecida" };
  const portal = await abrirPortal(o.chamar, ["membros"]);
  if (!portal.est.membros) return { ok: true, status: 200, papel: "", membroId: "" };
  const itens = (await portal.listar("membros", { assignedById: Number(uid) })).filter((m) => String(m.responsavel) === uid && ["SUCCESS", "FAIL"].indexOf(m.estagio) < 0);
  const papel = (itens.find((m) => m.papelApp) || {}).papelApp || "";
  return { ok: true, status: 200, papel: ["Membro", "Liderança"].indexOf(papel) >= 0 ? papel : "", membroId: itens[0] ? String(itens[0].id) : "" };
}

/** O saldo de pausa remunerada da própria pessoa (mensagem do RH de 01/12/2026): o saldo que o RH informou no
    cadastro e os anos de contrato, menos as férias aprovadas (53-saldo.js). O membro não lê o próprio item em Membros.
    o = {chamar, uid, hoje?} -> {ok, status, existe, saldos} */
async function saldoDoMembro(o) {
  const uid = String(o.uid || "");
  if (!uid) return { ok: false, status: 401, erro: "sessão do Bitrix não reconhecida" };
  const portal = await abrirPortal(o.chamar, ["membros", "ferias"]);
  if (!portal.est.membros) return { ok: true, status: 200, existe: false, saldos: [] };
  const m = (await portal.listar("membros", { assignedById: Number(uid) }))
    .find((x) => String(x.responsavel) === uid && ["SUCCESS", "FAIL"].indexOf(x.estagio) < 0);
  if (!m) return { ok: true, status: 200, existe: false, saldos: [] };
  const ferias = portal.est.ferias ? await portal.listar("ferias", { assignedById: Number(uid) }) : [];
  return { ok: true, status: 200, existe: true, saldos: S.saldos(m, ferias, o.hoje || hojeSaoPaulo()) };
}

module.exports = { perfilDoMembro, papelNoAppDoMembro, saldoDoMembro };
