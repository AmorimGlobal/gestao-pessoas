/* =====================================================================================
   RELATÓRIO DO TRIMESTRE NO SERVIDOR — o membro anexa, o arquivo vai para o RH (30/11/2026)
   -------------------------------------------------------------------------------------
   Só no 4º trimestre de 2026 (src/js/59-relatorio.js). O item é criado pelo webhook na tabela
   "Revisão · Autoavaliações", filho do item do membro em Membros, com o RH como responsável:
   o membro não precisa de permissão nova no CRM e não lê o item depois. O RH (GP_AVISAR_IDS)
   recebe um aviso no Bitrix com o link do card, onde fica o arquivo.
   Ao membro volta só a data e a quantidade de arquivos de cada envio: o endereço do arquivo
   leva o token do webhook e nunca sai daqui.
   ===================================================================================== */
"use strict";
const calc = require("../src/js/10-calc.js");
const dom = require("../src/js/50-dominio.js");
const R = require("../src/js/58-revisao.js");
const RT = require("../src/js/59-relatorio.js");
const { abrirPortal, hojeSaoPaulo, idsDe } = require("./bitrix-servidor.js");

const falha = (status, erro) => ({ ok: false, status, erro });

/** o = { chamar, env, uid (pelo token da sessão), anexos ([[nome, base64], ...] para enviar; sem eles, só consulta), agora }
    -> {ok, status, erro, envios: [{id, enviadoEm, arquivos}], aberto, ate} */
async function relatorioDoMembro(o) {
  const env = o.env || {};
  const uid = String(o.uid || "");
  if (!uid) return falha(401, "sessão do Bitrix não reconhecida");
  const portal = await abrirPortal(o.chamar, ["membros", "revAutoavaliacoes"]);
  if (!portal.est.membros || !portal.est.revAutoavaliacoes) return falha(503, "a tabela do relatório ainda não existe no Bitrix: um administrador cria em Configuração → Criar ou completar a estrutura");
  const hoje = hojeSaoPaulo(o.agora);
  const membro = dom.membrosAtivos(await portal.listar("membros")).find((m) => String(m.responsavel) === uid);
  if (!membro) return falha(404, "o seu cadastro em Membros não foi encontrado (avise o RH)");

  const anexos = Array.isArray(o.anexos) && o.anexos.length ? o.anexos : null;
  if (anexos) {
    if (!RT.aberto(hoje)) return falha(409, "o envio do relatório do trimestre foi até " + calc.fmtDataAno(RT.RELATORIO.ate));
    if (!portal.est.revAutoavaliacoes.presentes.has("anexos")) return falha(503, "falta o campo do arquivo na tabela do relatório: um administrador cria em Configuração → Criar ou completar a estrutura");
    const ca = R.conferirAnexos(anexos);
    if (!ca.ok) return falha(400, ca.erros.join("; "));
    const rh = idsDe(env.GP_AVISAR_IDS);
    const eu = (await portal.usuarios()).find((u) => u.id === uid);
    const nome = (eu && eu.nome) || "Membro " + uid;
    const item = await portal.criar("revAutoavaliacoes", {
      titulo: RT.titulo(nome), responsavel: rh[0] || uid, membroId: membro.id, cicloId: RT.RELATORIO.id,
      estagio: "SUCCESS", enviadaEm: (o.agora ? new Date(o.agora) : new Date()).toISOString(),
      anexos: anexos.map((a) => [String(a[0]), String(a[1])]),
    });
    // o link do card (onde fica o arquivo): o endereço do portal, sem o caminho do webhook
    let link = "";
    try { link = new URL(env.BITRIX_WEBHOOK_URL).origin + "/crm/type/" + portal.eti("revAutoavaliacoes") + "/details/" + item.id + "/"; } catch (e) { link = ""; }
    if (rh.length) {
      await portal.notificar(rh, "Relatório do trimestre: " + nome + " enviou o relatório (" + (anexos.length === 1 ? "1 arquivo" : anexos.length + " arquivos") + ")." +
        (link ? " Abra o card para baixar: " + link : " Veja no app, em Relatório do trimestre."));
    }
  }
  const envios = RT.enviosDe(await portal.doMembro("revAutoavaliacoes", membro.id), membro.id).map(RT.resumo);
  return { ok: true, status: 200, envios, aberto: RT.aberto(hoje), ate: RT.RELATORIO.ate };
}

module.exports = { relatorioDoMembro };
