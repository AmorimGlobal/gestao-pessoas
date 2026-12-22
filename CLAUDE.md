# CLAUDE.md

Guia para o Claude Code (e para quem mantiver) o app **Gestão de Pessoas** da Amorim.

## O que é

App local do Bitrix24 (`amorimglobal.bitrix24.com.br`) onde cada liderança executa as rotinas de gestão da equipe: Minha equipe, Agenda, Recrutamento, Onboarding, Feedbacks (feedbacks SCI, 1:1 mensal, O2O trimestral e plano de melhoria) e Offboarding, além do Painel. Desde 04/11/2026 todo funcionário entra: quem não lidera ninguém vê só Ausências Programadas (era "Férias e ausências" até 07/12/2026) e o Perfil (visão "membro"). A aba Desempenho saiu em 29/10/2026 e volta em 2027 (`dom.DESEMPENHO_ATIVO = false`; o código continua no app). A especificação do RH está em `../Gestão de Pessoas · Especificação para TI.docx` (08/10/2026, revisão de arquitetura de 13/10). Telas, campos e textos seguem o glossário da seção 1.4: "membro", "liderança", "encerramento de contrato", "feedback de reconhecimento/desenvolvimento". Nunca "colaborador", "líder", "desligamento", "faltas" ou linguagem impositiva.

## Arquitetura: o servidor só entrega a página

- **Dados:** 12 processos inteligentes nativos: os 10 de registros da equipe ("Gestão de Pessoas · Membros", "· Feedbacks SCI", "· 1:1 mensais", "· Ciclo trimestral", "· Planos de alinhamento de resultados", "· Encerramentos de contrato", "· Onboarding", "· Leituras de entrega", "· Planejamento da função", "· Avaliações de finalistas"), mais "· Férias e ausências" e "· Feriados" (04/11/2026), agrupados na solução automatizada "Gestão de Pessoas". Depois vieram as "Revisões semanais", as 5 da Revisão de Progresso e "· Movimentações" (03/12/2026): são 19 no `20-schema.js`. Três funis de negócios são lidos. O 77 e o 79, desde 04/11/2026, também recebem os cards dos formulários do app:
  - **HR | CONTRATOS (categoria 7, 03/12/2026):** um card por contrato (entrada, saída, vínculo, salário). Só a tela Movimentações lê, só na visão RH, e grava o valor atual quando o RH registra uma movimentação (docs, seção 17).
  - **HR | Requisição de Vagas (categoria 77):** as vagas. O "Solicitar vaga" do Recrutamento cria o card.
  - **HR | Offboarding (categoria 79, 29/10/2026):** a esteira das solicitações de encerramento, criada por `amorim-api/offboarding-bitrix`. Só o RH lê. O "Solicitar encerramento" do Offboarding cria o card e grava na timeline dele o histórico do membro (feedbacks SCI, 1:1 mensais e planos de melhoria).
- **Formulários de vaga e de encerramento (04/11/2026):** são os antigos formulários CRM do Bitrix (o 259 e o da Luciele), com as mesmas perguntas, feitos no app (`52-formularios.js` + `60-ui-formulario.js`). O card nasce com quem pede como responsável, recebe o histórico e passa ao responsável do funil (Configuração → Parâmetros; vazio, o primeiro do RH). Por isso a liderança precisa de Ler, Adicionar e Editar "Próprios" nos funis 77 e 79 (docs, seção 4). Listas vão pelo texto da opção, que o repositório troca pelo ID lido do `crm.item.fields` do negócio (entityTypeId 2).
- **Nomes que mudaram na tela (29/10/2026), sem mudar os nomes dos processos:**
  - "1:1 do trimestre" virou **O2O**, e continua no "Ciclo trimestral".
  - O plano de alinhamento virou **plano de melhoria**, e foi para o módulo Feedbacks.
  - "Padrões" virou **competências comportamentais**, e o sufixo continua `PADROES`.
  - Os alinhamentos do onboarding viraram **avaliações do 1º, 2º e 3º mês**.
  - O título do processo é a chave da descoberta (`descobrirEstrutura`): renomear um processo quebra o app.
  - **Título repetido no portal** (10/11/2026): em 05/11 nasceram duas "Revisões semanais" no mesmo minuto (1150 e 1154). A configuração gravada apontava a 1154, vazia, e o servidor guardava as respostas na 1150. Por isso o card ficava vazio e o RH via "Revisões semanais: 0 de 25". Agora todos escolhem pelo `schema.tipoPorTitulo`, que fica com o mais antigo (menor entityTypeId): o servidor, o provisionamento e o navegador, que troca a configuração gravada se ela apontar um repetido ou um processo apagado. O RH e o administrador veem o aviso da tabela repetida (`processosRepetidos`), e o "Criar ou completar" roda uma vez por vez e confere o título de novo antes de criar.
- **Interface:** uma página única (HTML, CSS e JS sem framework), servida por uma função da Vercel. Toda chamada ao Bitrix sai do **navegador** por `BX24.callMethod`, com o login de quem abriu o app. Por isso as funções de acesso do CRM (2.4) valem sozinhas: a liderança só recebe os itens do departamento que chefia. É o mesmo padrão do `widget-rotina-contabil`.
- **Servidor (só o que o navegador não pode fazer), em `api/` + `lib/`, pelo webhook de entrada:**
  - `api/sincronizar.js` (cron 6h): Membros acompanha a estrutura da empresa.
  - `api/avisos.js` (cron 8h): avisos da 4.4.
  - `api/eventos.js`: webhook de saída do Bitrix, para a trava do encerramento (4.1).
  - `api/painel.js`: números da CEO, que não tem leitura nos processos.
  - `api/contagem.js`: total de itens de cada processo, para o aviso do RH quando a permissão do CRM esconde registros.
  - `api/ficha.js`: manda a Ficha do onboarding ao membro por e-mail (SMTP, `lib/email.js`).
  - `api/semanal.js` (e a rotina das 6h): copia as respostas do alinhamento semanal pelo WhatsApp (app-gestao-semanal) para a tabela "Revisões semanais" (`lib/semanal-servidor.js`).
  - `api/revisao360.js`: grava a resposta da avaliação 360° da Revisão de Progresso pelo webhook, sem ligar a quem respondeu (`lib/revisao360.js`). É a única gravação do app que não sai do navegador.
  - `api/membro.js` (era `api/ferias-equipe.js`; juntou em 18/11/2026 para não passar de 12 funções): o que o membro precisa e o login dele não lê no CRM, pelo campo `o` do corpo.
    - Sem `o` ou `o: "ferias-equipe"`: as datas de férias já reservadas pela equipe de quem pede, sem nomes (`lib/ferias-equipe.js`).
    - `o: "perfil"`: os feedbacks SCI e o alinhamento semanal da própria pessoa, para o Perfil (`lib/perfil-membro.js`). Só os itens em que a pessoa da sessão é a responsável; sem anulados, sem a evidência anexada e sem o vínculo com plano.
    - `o: "salarios"`: a planilha de salários atuais do HR | CONTRATOS (`lib/salarios-servidor.js`, 15/12/2026), só para quem está nos papéis Financeiro ou RH do `gp_config` (lido com o token da sessão). Devolve só as colunas da planilha.
  - São 11 funções em `api/`, e o plano Hobby da Vercel aceita até 12. Antes de criar outra, junte numa que já exista.
  - Os e-mails a quem pede nos funis 77 e 79 saíram do app em 30/10/2026: são regras de automação de cada funil no Bitrix.
  
  Todos calculam com as mesmas regras do navegador (`src/js/50-dominio.js`, `35-registros.js`). Variáveis e passo a passo: `docs/configuracao-bitrix.md`.
- **Acesso:** a versão publicada (`api/app.js`) só sai para um POST do Bitrix com sessão confirmada no portal (`lib/acesso.js`). Ela é marcada com `window.GP_SO_BITRIX` pelo `build.js` e nunca cai na demonstração.
- **Fora do Bitrix, só no `dist/index.html` local** (aberto direto no navegador, ou `?demo=1`), o app roda em **demonstração**, com os 6 casos do protótipo e hoje = 08/10/2026. Os parâmetros são `?papel=lideranca|coordenacao|rh|ceo`, `?hoje=AAAA-MM-DD` e `?tour=0`.

## Estrutura

```
src/index.html        casca (marcadores /*__CSS__*/ e /*__JS__*/)
src/styles.css        visual de 30/10/2026 (referência "Quadro de Dependências": índigo #4154ee, Poppins), claro e escuro por tokens
src/js/00-util.js     esc(), ícones, nomes
src/js/05-marca.js    logo da Amorim (PNG branco em base64, copiada do app Inovação), usada como máscara na cor do tema. Não leia o arquivo inteiro.
src/js/10-calc.js     regras de cálculo da 4.5 (datas, Dia N, dia útil, %, notas, situação)  [Node + navegador]
src/js/20-schema.js   ESQUEMA: processos, estágios (com cor) e campos — fonte única           [Node + navegador]
src/js/30-provision.js cria/completa a estrutura no Bitrix (idempotente, com simulação)      [Node + navegador]
src/js/35-registros.js conversão item do Bitrix (ufCrm<id>…, stageId, parentId) <-> objeto do app; descoberta pelo título [Node + navegador]
src/js/40-bitrix.js   repositório Bitrix (BX24): paginação, lote, pessoas, agenda, vagas, painel da CEO (fetch /api/painel)
src/js/45-demo.js     repositório de demonstração (mesma interface) + dados dos 6 casos     [Node + navegador]
src/js/55-sync.js     sincronização com a estrutura da empresa: entradas, mudanças de liderança e saídas  [Node + navegador]
lib/acesso.js         a página e as chamadas do app só saem com a sessão do Bitrix confirmada no portal
lib/bitrix-servidor.js  webhook de entrada: chamar/paginar, abrirPortal (listar/obter/criar/atualizar/comentar/notificar), vagas, token da sessão
lib/contexto-servidor.js o mesmo ctx da tela, montado no servidor
lib/sincronizacao-servidor.js  a sincronização no servidor
lib/trava-encerramento.js  trava do encerramento (4.1): decidir() puro + tratar()
lib/avisos.js         avisos da 4.4: planejar() puro (marcos cruzados desde o dia útil anterior) + enviar()
lib/semanal-servidor.js  revisões semanais: lê o app semanal (rotas do painel dele) e grava no Bitrix pelo webhook
api/sincronizar.js, api/avisos.js, api/eventos.js, api/painel.js  funções da Vercel (escritas à mão; crons em vercel.json)
src/js/50-dominio.js  regras de negócio puras: papéis, equipe, pendências, indicadores, verificação do encerramento, agenda, dicas  [Node + navegador]
src/js/52-formularios.js as perguntas da Solicitação de Contratação, da Solicitação de Encerramento e da Solicitação de Promoção, condições, regra dos 2 registros, conferência da promoção, histórico para a timeline  [Node + navegador]
src/js/53-ferias.js  Políticas de Ausências Programadas: texto das regras, conferência de cada pedido, quem decide cada etapa, e-mail pronto para a caixa do Bitrix (corpoHtml, escolherRemetente), ausências registradas pelo RH e quem vê cada uma, a escala das semanas coletivas (escalaColetiva, planoDaEscala)  [Node + navegador]
src/js/53-saldo.js   saldo de pausa remunerada (01/12/2026): o saldo em aberto do RH + 30 dias por ano de contrato a partir de 01/12/2026, menos as férias aprovadas; os avisos de 6 e 3 meses; ler a lista do RH  [Node + navegador]
src/js/54-notificacoes.js o sino: notificações calculadas dos registros (pedidos e registros), lido por pessoa  [Node + navegador]
src/js/56-semanal.js  revisões semanais do WhatsApp: quem é quem (telefone, nome), a semana pelo calendário do app semanal, o texto guardado e o plano (criar/atualizar sem duplicar)  [Node + navegador]
src/js/57-revisao-matriz.js  GERADO por tools/revisao-matriz.js a partir do protótipo do RH: 40 cargos (KPIs e competências) e o glossário. Não edite à mão; não leia inteiro (179 KB)  [Node + navegador]
src/js/58-revisao.js  Revisão de Progresso: ciclo e regras, quem participa, o que falta no formulário, mínimo das competências, ajustes, quem avalia quem na 360°, relatório com os mínimos, avisos do sino  [Node + navegador]
src/js/69-ui-revisao.js telas da Revisão de Progresso (#/revisao…): início (com a entrega por anexo, 23/11/2026), abertura do ciclo, revisão de um membro (avaliação, calibração, devolutiva), autoavaliação, 360°, retornos, relatório 360°, matrizes, formulários (só leitura)
src/js/59-movimentacoes.js  Movimentações (03/12/2026): campos do funil HR | CONTRATOS, juntar os cards por pessoa e ligar ao Membros, linha do tempo, resumo do ano, o registro completo (grupos marcados, % de reajuste, nível seguinte, editar) e o plano dele (item, card, Membros), salário por extenso, CSV  [Node + navegador]
src/js/69-ui-movimentacoes.js telas das Movimentações, só do RH (#/movimentacoes, #/movimentacoes/pessoas, #/movimentacoes/pessoa/<chave>): lista com filtros (Ativos/Saíram/Todos em c.chips), pessoas e conferência, linha do tempo, "Registrar movimentação" e "Editar", documentos, "Ligar card"
src/js/68-ui-saldo.js  saldo de pausa remunerada: "Sua pausa remunerada" em Férias e a tela do RH (#/ferias/saldos) com editar e colar a lista
src/js/68-ui-coletivas.js a escala das semanas coletivas, só do RH (#/ferias/coletivas): uma linha por pessoa, a semana do Natal ou a do Ano-Novo, "Salvar a escala" (cria aprovadas, aprova pedidos, troca semanas)
lib/revisao360.js     a 360° no servidor: confere ciclo, liberação, relação e escala, e grava pelo webhook sem autor
lib/ferias-equipe.js  as datas de férias reservadas pela equipe de quem pede, sem nomes (a regra "quem pediu primeiro fica com a data")
lib/perfil-membro.js  os próprios feedbacks SCI e o próprio alinhamento semanal, para o Perfil (api/membro.js, o: "perfil")
tools/revisao-matriz.js gera 57-revisao-matriz.js do HTML do protótipo
src/js/60-ui-base.js  estado, rotas (hash), layout, componentes, painel lateral, eventos
src/js/60-ui-formulario.js formulário a partir da definição (seções, condicionais, grade de níveis) e enviarCard (cria o card, histórico, passa ao RH)
src/js/61..70-ui-*.js telas: início/painel, equipe/card do membro, feedbacks (63-ui-rotinas: SCI, 1:1 mensal, O2O), plano de melhoria (63-ui-planos), desempenho (fora até 2027), onboarding, offboarding, recrutamento, agenda (e o calendário de feriados do RH), férias e ausências (68-ui-ferias, com o "Meu aniversário"), exportar CSV do RH (69), configuração
src/js/90-app.js      inicialização (Bitrix ou demonstração)
build.js              junta tudo em dist/index.html e gera api/app.js
tools/provisionar.js  CLI de provisionamento por webhook (crm + userfieldconfig)
test/                 node --test: calc, provisionamento, domínio, sincronização, trava, avisos, painel, repositório do navegador (vm + BX24 falso).
                      test/fake-bitrix.js é o portal em memória: provisiona e depois guarda itens, comentários, avisos e usuários
docs/                 configuração manual no Bitrix e tabela 2.7 / validações 6.2
```

## Comandos

```
node build.js                         # SEMPRE depois de mexer em src/ (gera dist/ e api/app.js)
node --test test/*.test.js            # 259 testes; os exemplos da 4.5 são casos de teste
node tools/provisionar.js --webhook https://<portal>/rest/<user>/<token>/ --simular
```

Produção: **https://gestao-pessoas-bice.vercel.app** (Vercel, conta `amorims-projects-ee19b0fd`, deploy a cada push na `main`). Esse é o endereço do app local no Bitrix. `gestao-pessoas.vercel.app` é OUTRO app, de outra conta. Os endereços de deploy com letras aleatórias pedem login da Vercel e não servem para o Bitrix.

`api/app.js` é **gerado**: não edite à mão. Ele embute a página como string porque o Bitrix abre o app local com **POST**, e a hospedagem estática só responde GET. O `vercel.json` manda toda rota para `/api/app`. Se a conta da Vercel for Hobby, o commit precisa ser do autor da conta (veja a nota do `widget-rotina-contabil` sobre `staff@amorimglobal.com`).

Teste no navegador: rode `node build.js` e abra `dist/index.html` (é a demonstração; `dist/` não é versionado, `api/app.js` é). Os testes de interface usados até aqui rodaram com o Edge headless (`--dump-dom`), com um script de driver injetado antes do `</body>`.

## Convenções e armadilhas

- **Visual (30/10/2026), pela referência do "Quadro de Dependências" que o usuário mandou:**
  - **Topo das telas:** a data por extenso, o título e as ações em pílula. Os módulos usam `c.cabecalho`. As telas de entrada (Início, Painéis, Meu setor) usam `faixa()` em `61-ui-inicio.js`, que soma o "ao vivo" ("Demonstração" na demo) e o quadro de números `c.kpis` (`tom`: azul, ambar, roxo, vermelho, verde; zero fica esmaecido).
  - **Claro e escuro:** toda cor é token em `styles.css`, com `<html data-tema="claro|escuro">`. Não ponha cor fixa no JS, senão o modo escuro quebra.
  - **Tema inicial:** começa no claro, como o Bitrix em volta, e não segue o sistema. O botão ao lado da logo troca o tema e salva `gp_tema` no `localStorage`. O `<head>` aplica o tema antes do primeiro desenho, e a impressão sai sempre no claro.
- **Modelo de render:** cada tela é uma função que devolve uma string de HTML, e `render()` redesenha a área principal. Formulários abrem no **painel lateral** (`#painel`), que o `render()` não toca, então o que foi digitado sobrevive. Interação por delegação (`data-acao`, `data-rota`, `data-mudar`, `data-filtro`). Todo dado externo passa por `esc()`.
- **Gravação:** `ui.salvar(botao, async () => { await ui.criar/atualizar(...) })`. A tarefa atualiza o registro no contexto, reindexa e redesenha. Erros aparecem no rodapé do painel, nunca são engolidos.
- **Campos:** o código do campo é `UF_CRM_<typeId>_<SUFIXO>`, e na API `crm.item.*` vira camelCase: `ufCrm41DataIngresso`. Listas gravam o ID do item da lista (vem de `crm.item.fields`). Sim/não grava "Y"/"N" (até 08/12/2026 gravava 1/0, e o Bitrix guardava tudo como "N"). Arquivo grava `[{id}, …, [nome, base64]]`. Lista vazia não atravessa o `callMethod`, então para limpar se manda `""`. Esse formato vem do widget-rotina-contabil, que foi testado.
- **Vínculos:** com o Membro, pela relação nativa pai/filho (`parentId<entityTypeId>`, abas no card nativo). Entre outros processos, por campo texto "(ID)".
- **Paginação:** `crm.item.list` devolve 50 por página e `bxTudo` percorre todas. Não troque por `bx` em listas.
- **Datas:** strings ISO `AAAA-MM-DD`, cálculo em UTC (`GP.calc`). Dia N = início + (N − 1). Prazo em dia não útil passa para o próximo dia útil (feriados nacionais mais os de SP/BA pela cidade de referência).
- **Bloqueio de 48 h** (4.1): a tela respeita o prazo (`dom.editavel`). Depois dele, só adendo, com data, autor e justificativa. O bloqueio "de verdade" é o robô e a permissão por estágio no Bitrix (docs).
- **Leitura de entrega** (4.8): só onboarding, plano e "marcada como relevante". Não é indicador. A nota do trimestre é a classificação da liderança em 4 níveis.
- **Equipe e coordenação vêm da estrutura do Bitrix** (`dom.liderancaNaEstrutura`/`coordenacaoNaEstrutura`), conferidas contra o portal em 21/10/2026:
  - **Liderança direta:** o chefe do departamento da pessoa. Se o departamento não tem chefe (Relacionamento, SDR...) ou a pessoa é a chefe, sobe até o primeiro chefe acima.
  - **Coordenação:** o primeiro chefe de cima para baixo no caminho, abaixo da raiz. Em setor com chefe (Customer Services, Marketing) é a chefe do setor. Em setor sem chefe (Solutions, Gestão) é a chefe da área (Immigration, International Law, Administrativo...). Para a própria coordenação, a liderança acima.
  - **Mais de um departamento:** vale o mais específico, o mais fundo na árvore (`dom.deptoPrincipal`).
  - **Os "supervisores adjuntos" do organograma** aparecem na API lotados direto no setor, e na prática chefiam as áreas.
  - **Sem chefe nenhum no caminho:** vale o item do Membros, a sincronização não troca e manda para o RH conferir (Configuração → Setores sem chefe no Bitrix, que só aparece nesse caso).
- **Ver como outra pessoa** (`GP.app.verComo`, para administrador do Bitrix ou papel RH, `ui.podeVerComo`): troca `E.eu` e as visões pela pessoa escolhida. Desde 27/10/2026 **grava normalmente** (pedido do RH): o registro sai em nome da pessoa, o histórico do Bitrix mostra quem gravou de fato (o login é de quem usa), e o adendo diz "registrado por". O original fica em `E.euReal` e `E.repoReal`. A CEO, nesse modo, tem o resumo calculado no navegador.
- **Excluir** (pedido de 29/10/2026), pelo `c.botaoExcluir` e pela regra `dom.podeExcluir`:
  - **Quem exclui:** o RH e o administrador excluem qualquer registro. Quem registrou exclui nas primeiras 48 horas. Um encerramento em rascunho ou bloqueado, quem pediu. Um planejamento da função, quem criou.
  - **Para onde vai:** o item vai para a lixeira do CRM, e o card do membro ganha um comentário dizendo quem excluiu.
  - **O Membros não se exclui:** o RH "tira do app", que manda o item para "Arquivado". A sincronização deixa os itens arquivados como estão, sem mandar conferir.
- **Onboarding (29/10/2026):**
  - **Ficha:** o envio ao membro é um passo separado do salvar. Sem a caixa de e-mail na Vercel, o app mostra a Ficha em texto para mandar à mão e o botão "Marcar como enviada".
  - **Avaliações do mês:** as entregas viram itens de "Leituras de entrega" (origem Onboarding), avaliados na régua 100, 70, 30 e 0. Uma entrega tirada da lista vai para "Cancelada".
  - **Classificação:** o resultado usa a regra do patamar por senioridade da 3.2 até o RH mandar a fórmula final.
  - **Privacidade:** notas e justificativas nunca vão para o membro.
  - **Abrir fora do prazo (15/12/2026, pedido da Luciele para o Alexandre):** a sincronização e o cadastro só criam o onboarding até o Dia 90, então quem passou disso sem onboarding (ou com um encerrado antes da avaliação do 3º mês) sumia da tela. O card do membro e o quadro "Sem onboarding em andamento" da tela de Onboarding (quem entrou nos últimos 6 meses) têm "Abrir onboarding" / "Reabrir onboarding" (`dom.onboardingParaAbrir`, `GP.telas.onboarding.botaoAbrir`) para o RH, o administrador e a liderança direta. Cria em Preparação com o ingresso do Membros, ou volta o encerrado para a fase da primeira avaliação que falta; as avaliações passadas ficam atrasadas e podem ser registradas.
- **`build.js` compila o JS (`new Function`) antes de gravar**: um erro de sintaxe derruba o build, e a Vercel mantém a versão anterior no ar.
- **Mudou o esquema?** Altere `20-schema.js`, rode os testes, rode o provisionamento (simulação primeiro) e reconstrua.

## Estado (29/10/2026)

- **Reunião de RH e TI em 29/10/2026** (`Relatório.docx`, fora do Git):
  - Feito no app:
    - "Rotinas" virou "Feedbacks", com o 1:1 mensal, o O2O e o plano de melhoria;
    - a aba Desempenho saiu até 2027;
    - o onboarding foi simplificado (Ficha com competências e envio por e-mail, avaliações do 1º, 2º e 3º mês na régua, painel da evolução);
    - o offboarding passa a ter esteira, alerta vermelho e histórico por trimestre, semestre e ano;
    - entraram o exportar CSV do RH, os botões de excluir e o "tirar do app";
    - o app avisa quando a permissão do CRM esconde registros.
  - Esperando o RH:
    - o glossário de competências (Configuração → Cadastros);
    - os campos e a fórmula das avaliações do onboarding;
    - a estrutura do plano de melhoria;
    - as especificações do 1:1 e do O2O.
- **30/10/2026:**
  - **Visual novo:** feito pela referência que o usuário mandou, em lugar da referência visual que se esperava do RH.
  - **Offboarding:** os e-mails dos funis 77 e 79 saíram do app e viraram automação do Bitrix, feita pelo usuário. O pedido de encerramento continua no app até o formulário da Luciele existir. O alerta, a esteira, o histórico e o Exportar ficam.
  - **Vocabulário:** "processo" confundiu o usuário, que entendeu "Processos" do Bitrix (fluxos com grupos e tarefas). Fale em "tabela do CRM (processo inteligente)".
- **03/11/2026, formulário de offboarding:** a Luciele mandou o dela (Google Forms "Solicitação de Encerramento de Contrato"). Feito:
  - **Funil 79:** os campos `UF_CRM_OFF_*` foram acertados e criados por `criar-funil.js --gravar`, com o card em 5 seções. Os da v1 sem pergunta ficaram no portal, fora do formulário e do card.
  - **App:** a esteira lê os campos novos e avisa quando faltam os 2 registros de feedback. Também mostra os riscos e exporta as colunas novas.
- **04/11/2026, formulários no app (pedido do usuário):** a Solicitação de Contratação (aba Recrutamento) e a Solicitação de Encerramento de Contrato (aba Offboarding) passaram a ser formulários do próprio app, com as perguntas dos formulários CRM. Cada envio cria o card no funil (77 ou 79). No encerramento, o histórico de feedbacks SCI, 1:1 mensais e planos de melhoria do membro vai para a timeline do card. O script do console de 03/11 e os links de formulário em Configuração deixaram de ser usados. O fluxo anterior do app (processo "Encerramentos de contrato", com aprovação da coordenação) ficou só para consulta: o único item no portal estava cancelado. Testado na demonstração com o Edge headless (liderança, RH e coordenação); no portal, o primeiro envio real é o teste (falta a permissão da seção 4).
- **04/11/2026, férias, feriados, notificações e aniversário (pedido do usuário, docs seção 11):** fluxo de férias, day off e pausa contratual pela política do RH ("Políticas de Férias e Ausências Programadas", PDF de 04/11 em `amorim-api/`), com as regras lidas antes do pedido e o e-mail pronto para hr@amorimlawfirm.com com cópia à liderança. O RH cadastra o calendário de feriados de cada ano. O sino mostra pedidos e registros para o RH, as lideranças e quem pede. Cada pessoa grava o aniversário no próprio perfil do Bitrix. **Falta no portal:** as permissões de CRM das 2 tabelas novas (seção 4); a função "Membros" para todos é opcional.
- **04/11/2026, férias só por e-mail (decisão do usuário):** "a comunicação é feita majoritariamente por e-mail; o interessante é acompanhar quais membros estarão ausentes em quais dias". O pedido e a decisão ficam no e-mail; o app só conserva as regras, a conferência e o e-mail pronto, sem gravar nada. O RH registra a ausência aprovada ("Registrar ausência", direto na etapa "Aprovada", com a pessoa como responsável), edita e exclui. A pessoa e a liderança direta recebem o aviso. Só os itens em "Aprovada" contam (`ferias.registradas` e `dom.ausenciasAprovadas`). Saíram as aprovações, os prazos, o "Já enviei" e o contador do menu. A função "Membros" do CRM passou a ser opcional (só leitura dos próprios). O usuário achou a tabela Feriados desnecessária; foi mantida porque é só onde o app guarda o calendário que o RH edita na Agenda.
- **05/11/2026, férias e ausências de volta ao app (pedido do usuário, docs seção 11, item 2):** o pedido é gravado na tabela "Férias e ausências" e passa por "Aguardando o RH" → "Aguardando a liderança" → "Aprovada", na ordem da política: o RH analisa e a liderança confirma, cada um com o seu prazo.
  - O e-mail da política sai depois, como complemento, pela caixa do Bitrix, e o envio marca `emailEnviadoEm`.
  - O RH ainda registra direto, já em "Aprovada".
  - Pedido do app = tem `regrasLidasEm` (`ferias.ehPedido`); sem ele, é registro direto do RH. O sino e a tela usam isso.
  - A função "Membros" do CRM passou a ser necessária, para cada pessoa criar o próprio pedido. A Liderança precisa de Editar na tabela.
- **06/11/2026, férias pelo protótipo do RH (`Solicitacao_Ferias_Amorim.html`, docs seção 11, item 8):** o usuário aprovou o que muda o PDF: 7 + 16, início em qualquer dia e a semana de férias coletivas escolhida por pessoa, exceção à regra da equipe.
  - Para PJ e associação (`F.segueALei` separa CLT e estágio, que seguem a lei como antes):
    - ciclo de novembro a outubro (`cicloDe`);
    - o pedido abre com 10 meses de contrato; a primeira data é a mais tardia entre 12 meses + 1 dia e hoje + 60 (`liberacao`);
    - 23, 7 + 16 ou 8 + 15 por ciclo (`restanteDoCiclo`);
    - a regra da equipe (`reservasDaEquipe`, pelo campo `lideranca` do pedido).
  - Essas regras **travam** o pedido (erros), em vez de virar "ponto fora da política".
  - A semana coletiva é um item com `coletiva = true` (campo novo). `ehColetiva` a tira dos 23 dias e da regra da equipe.
  - O formulário redesenha o bloco a cada escolha, com o estado em `f._st`. As datas da equipe vêm de `repo.reservasEquipe()` (`api/membro.js`, sem nomes).
  - Autorizar/Validar/Devolver são só palavras: o valor gravado continua "Aprovada" ou "Recusada".
  - A Agenda de férias é `#/ferias/agenda`.
- **05/11/2026, Revisão de Progresso (pedido do usuário: "implemente o Revisao_de_Progresso_Prototipo.html", docs seção 14):**
  - O usuário escolheu seguir sem a planilha dos nomes dos cargos e fazer as 3 visões de uma vez. O RH dá nome aos cargos em Configuração (`config.revisao.cargos`; `NOMES_DO_PROTOTIPO` cobre C04, C05 e C06). O cargo de cada membro é `cargoMatriz` no Membros.
  - São 5 tabelas (`revCiclos`, `revAvaliacoes`, `revAutoavaliacoes`, `rev360`, `revRetornos`). As respostas longas ficam em JSON, com as chaves dos `name` do protótipo.
  - Na avaliação, o responsável é **a liderança** (o membro nunca é dono). Na autoavaliação, o responsável é o membro. Nos retornos, é a liderança até a conversa de devolutiva e o membro depois (`R.donoAntesDaConversa`, 18/11/2026). `autoavaliacaoDe` acha pelo responsável, porque o membro pode não ler o próprio item do Membros; `retornoDe` acha pelo `membroId` e, sem o item do Membros, pelo responsável, desde que o item não seja de outra pessoa (o de um liderado fica com a liderança antes da conversa).
  - Anonimato: `rev360` só é gravada por `api/revisao360.js`, sem autor, e o RH é o responsável. O "já respondi" fica em `userOption gp_360_<ciclo>` e o rascunho, no localStorage.
    - `lib/contexto-servidor.js` não lê `rev360`.
    - O relatório só traz textos de grupos com o mínimo (`relatorio360` devolve `textos: null` abaixo dele).
    - A abertura do relatório vira comentário no item do ciclo.
  - O que o CRM não fecha, o app fecha na tela:
    - a liderança só lê a autoavaliação depois do envio (`avaliacaoEnviada`);
    - o RH não vê rascunho;
    - a coordenação não vê as perguntas de decisão nem o PDI.
  - A 360° tira a CEO e quem está fora do app (Papéis no navegador; `GP_CEO_IDS` e `GP_EXCECOES_IDS` no servidor), e quem está em encerramento. Superior: a liderança efetiva; se o cargo dela tem "supervis", também quem está acima.
  - A demonstração tem um ciclo aberto, com uma avaliação em cada etapa e 14 respostas 360°.
- **18/11/2026, Perfil e ciclo de teste (pedidos do usuário):**
  - **Perfil:** cada pessoa vê os próprios feedbacks SCI (com autor, situação, comportamento, impacto, combinados e adendos) e as próprias respostas ao alinhamento semanal pelo WhatsApp, que antes só a liderança via. A função "Membros" do CRM continua sem leitura nessas tabelas: quem lê é `api/membro.js` (`o: "perfil"`), pelo webhook, só o que é da pessoa da sessão. Em "Ver como", o Perfil usa o que o login do RH ou do administrador já leu. 1:1, O2O, plano de melhoria e onboarding continuam fora do Perfil (o onboarding nunca vai para o membro).
  - **Cargo editável e devolutiva depois da conversa** (pedidos do usuário no primeiro teste, mesmo dia):
    - O RH troca o cargo na matriz em "Trocar cargo" (cada linha da lista do ciclo, topo da revisão do membro, e o formulário do teste, que agora traz o cargo de todos já preenchido). Grava `cargoMatriz` no Membros. A avaliação guarda o próprio `cargo`, então a enviada continua lida com o cargo antigo; em rascunho, o app avisa.
    - A devolutiva tem dois tempos: "Preparar a devolutiva" grava o item de retornos sem `devolutivaEm`, em NEW, com a liderança como responsável; a avaliação fica em CALIBRADA. "Conversa feita: liberar ao membro" (`liberarDevolutiva`) grava a data da conversa (`devolutivaEm`, que é o que libera: `R.devolutivaLiberada`), DEVOLUTIVA nas duas tabelas, passa o item ao membro, comenta e avisa. Antes disso o membro não vê nada em Seus retornos (nem o retorno do RH sobre os pares) e não recebe aviso; o RH salvando os pares antes da conversa cria o item com a liderança como responsável.
  - **Ciclo de teste da Revisão de Progresso** (Abertura do ciclo → "Abrir um ciclo de teste"): o RH marca as pessoas e, para quem está sem cargo na matriz, escolhe um (fica no Membros). As regras ganham `publico: "pessoas"`, `pessoas` (IDs do Membros) e `teste: true`. No teste: não pede as conferências; mínimos 1 e 1 (a 360° não é anônima para o RH); `ativos`, `superioresDe`, `paresDe`, `lideradosDe`, `relacaoCom` e o servidor (`lib/revisao360.js`) recebem o ciclo e ficam só entre as pessoas do teste; quem está fora não responde a 360° nem avalia (`equipeNoCiclo` vazio para a liderança de fora, como a CEO); o aviso vai só para os participantes; quem está fora vê "O RH está testando". "Encerrar e apagar o teste" leva o ciclo e os registros dele (avaliações, autoavaliações, retornos e 360°) para FAIL.
- **23/11/2026, notas de melhoria do RH (docs seção 14, item 5.2):**
  - **Entrega por anexo:** o primeiro ciclo recebe as avaliações em arquivo (`regras.entrega = "anexos"`, o padrão).
    - **Membro:** no início da Revisão, o cartão "Avaliação 360º" com autoavaliação, lideranças e pares. Em Pares entram também os colegas da área (`R.colegasDaArea`, fora da cadeia de liderança).
    - **Liderança:** anexa a avaliação de cada liderado em "Sua equipe direta".
    - **Para onde vão os arquivos:** a 360° vai pelo servidor, sem autor na anônima. A autoavaliação e a avaliação da liderança vão pelo navegador. O campo `anexos` existe nas três tabelas.
    - **Ciclo:** sem cargo na matriz, todo mundo participa. Abertura e encerramento (`encerramento`, `R.encerramentoDo`) são as únicas datas na tela. A abertura guarda os links dos modelos (`regras.modelos`).
    - **RH:** "Ver os formulários" (`#/revisao/formularios`) mostra os formulários do app só para leitura.
  - **Abrir sem avisar** (`regras.silencioso`, `R.silencioso`): por padrão o ciclo abre sem notificação do Bitrix nem do sino, inclusive pelos envios, até o RH clicar em "Avisar as pessoas" (grava `regras.avisadoEm`). Os avisos da Revisão passam por `avisarRev`/`avisarRHRev` em 69-ui-revisao.js.
  - **Retornos ao membro desligados** (`R.RETORNOS_AO_MEMBRO = false`): sem "Seus retornos", sem avisos ao membro, e o item de retornos fica com a liderança.
  - **O2O:** abre sozinho na janela do trimestre (`dom.janelaO2O`: primeiro dia útil + 14 dias). "Registrar O2O" cria o item quando o RH não criou.
  - **Outros:** "desligamento" virou "encerramento" no Offboarding. A pausa contratual saiu de Férias e ausências. No guia da Revisão, "Comportamento" virou "Competência" nos níveis, e saiu a frase do PDI e da ciência.
  - **Falta no portal:** um administrador roda "Criar ou completar a estrutura", que cria os 4 campos novos.
- **30/11/2026, Revisão só com o RH e as lideranças e o acesso no app definido pelo RH:**
  - **Revisão de Progresso fora do membro por enquanto** ("apresentaremos" às lideranças primeiro): `R.PARA_MEMBROS = false` (58-revisao.js) tira o item do menu, a rota (`ROTAS_MEMBRO`) e os avisos da Revisão no sino de quem é só membro. `true` devolve tudo.
    - **Exceção, 02/12/2026:** quem o RH pôs no ciclo de teste aberto vê a Revisão (menu, rota e sino), mesmo sendo só membro (`R.paraOMembro`). Como o membro não lê o Membros no CRM, o `o: "papel"` de `api/membro.js` devolve também o ID do próprio item, que fica em `ctx.meuMembro` e entra em `R.usuariosDoTeste`. Sem isso, um membro do teste via "Você não participa deste teste".
  - **Acesso no app** (`papelApp` em Membros, lista "Membro"/"Liderança"; vazio = pela estrutura): o RH marca em Minha equipe → membro → Editar cadastro, e o card mostra o acesso. `dom.papelNoApp` / `dom.papeis`: "Liderança" liga a visão de liderança, "Membro" desliga a que viria da estrutura; RH, coordenação e CEO da Configuração continuam valendo. A equipe de cada liderança continua vindo da estrutura e do campo Liderança direta.
  - **O membro não lê o próprio item em Membros:** na abertura, o app pede o valor ao servidor (`api/membro.js`, `o: "papel"`, `papelNoAppDoMembro` em lib/perfil-membro.js), em paralelo com as leituras, e usa só quando o login não achou o próprio item (`ctx.papeisApp`).
  - **Falta no portal:** "Criar ou completar a estrutura" cria o campo `PAPEL_APP`. Até lá, o formulário avisa e não manda o campo.
- **30/11/2026, Relatório do trimestre: tirado do app em 02/12/2026.** O membro anexava o documento do RH em `#/relatorio`, e o servidor gravava na tabela "Revisão · Autoavaliações" com `cicloId = "relatorio-2026-t4"`. A Luciele preferiu um formulário do Google, e a aba saiu inteira (telas, rota, ramo `relatorio` de `api/membro.js`, link da Configuração e testes; o código está no commit f17c91e e no 9adaa28). O único item gravado no portal (#3) foi um teste. As telas da Revisão filtram essa tabela pelo ID do ciclo, então um item com aquele `cicloId` não aparece em lugar nenhum.
- **01/12/2026, saldo de pausa remunerada e avisos de expiração (mensagem do RH; docs seção 16):**
  - **Regra do RH:** ao completar 12 meses de contrato, a pessoa tem mais 12 meses para usar os 30 dias; o que não usar expira. Avisos ao próprio membro quando faltam 6 e 3 meses, só com os dias não usados.
  - **De onde vem o saldo (escolha do usuário):** o RH informa o saldo em aberto no Membros (`saldoDias`, `saldoAte`; o app grava `saldoEm` ao salvar), porque o app não tem as férias de antes dele. A cada aniversário de contrato a partir de `S.INICIO` (01/12/2026), +30 dias até a véspera do aniversário seguinte.
  - **Desconto:** as férias aprovadas descontam do que expira antes. No saldo do RH, só as criadas depois de `saldoEm`; num ano de contrato, só as que começam dentro dele. O saldo do RH vale na hora (a conferência é gravada em UTC, e à noite já é o dia seguinte).
  - **Telas:** "Sua pausa remunerada" em Férias (o membro pergunta ao servidor, `api/membro.js`, `o: "saldo"`). O RH tem Férias → Saldos (`#/ferias/saldos`), com "Editar saldo" e "Colar a lista do RH".
  - **Avisos:** pela rotina das 8h (`lib/avisos.js`, tipos `saldo6` e `saldo3`), pela regra do marco cruzado. Não vão para a CEO, para quem está fora do app nem para quem está em encerramento.
  - **No mesmo dia:** as 7 férias agendadas da mensagem do RH foram registradas no portal (itens 5 a 17 de "Férias e ausências", já aprovados) pelo webhook do app.
  - **Achado:** o webhook do servidor não tinha o escopo `im`. Todo `im.notify.system.add` do servidor voltava `insufficient_scope`, incluindo os avisos da 4.4 e o aviso do Relatório do trimestre. Falta o administrador marcar "Chat e notificações" no webhook.
  - **Falta no portal:** "Criar ou completar a estrutura" (cria `SALDO_DIAS`, `SALDO_ATE` e `SALDO_EM`), e depois lançar os 16 saldos de 2026 com prazo 30/06/2027.
- **03/12/2026, Movimentações (pedido do usuário para a Luciele: "Ferramenta de Gestão unificada de colaboradores", docs seção 17):**
  - **Escolhas do usuário:** consultar e registrar; tabela nova mais o card do funil 7; salário só para o RH.
  - **O que mostra:** entradas e saídas do funil HR | CONTRATOS (categoria 7, `cfg.contratos.categoria`), as promoções aprovadas no funil 77 e o que o RH registra na tabela "Movimentações", filha de Membros. Há a lista do ano com números e "Saídas por motivo", as pessoas com a conferência e a linha do tempo de cada pessoa. Só a visão RH vê; o membro tem o botão "Movimentações" no card, também só para o RH.
  - **Quem é quem:** `M.montar` junta os cards pelo título (o nome; quem voltou tem dois cards) e liga ao Membros pelo `negocioContrato` ou pelo nome (`acharPorNome`, mais estrito para quem saiu). O que não casou aparece em Pessoas, e o RH resolve com "Ligar card".
  - **Funil 7:** é lido no navegador (`repo.contratos`), só com os campos de `M.SELECT`. Os dados pessoais do card (CPF, RG, endereço) nunca são pedidos, e um teste confere isso.
  - **Registrar** (`M.planoRegistro`): cria o item e grava o valor atual no card (salário com extenso, ou a bolsa no estágio, e a forma de vínculo) por `repo.atualizarNegocio`, com um comentário. No Membros grava nível, senioridade, função, contrato e a linha da Carreira, nunca o salário. Uma falha parcial vira aviso, e `cardAtualizado` diz se o card foi gravado.
  - **Privacidade:** `lib/contexto-servidor.js` não lê a tabela.
  - **Registro completo (mesmo dia, depois do primeiro uso: "achei pouca feature para registrar aumento de salário, mudança de cargo"; o usuário escolheu só esse pacote, sem reajuste em lote, evolução salarial nem quadro por cargo):**
    - Um registro muda nível e senioridade, função, vínculo e salário juntos. As caixas são `m_nivel`, `m_funcao`, `m_vinculo` e `m_salario`, e o tipo marca as do `PADRAO_DO_TIPO`. Só o que está marcado vai para o item; ao editar, o grupo desmarcado fica vazio.
    - O salário vai pelo valor ou pelo % (`aplicarPct`, `reajuste`), com a conta ao vivo no evento `input`, sem redesenhar. O nível sai de `config.niveis`, com o seguinte sugerido (`proximoNivel`) e "Outro" (`OUTRO_NIVEL`).
    - Documentos ficam no campo `anexos` do item. O input do arquivo fica fora da parte que redesenha, para não perder o arquivo escolhido.
    - "Editar" usa `itemParaForm`, que também lê os itens antigos em "De"/"Para". A correção não troca responsável nem autor, não escreve na Carreira, e só grava no card e no Membros se o RH marcar.
    - Os campos novos são `nivelDe/nivelPara`, `senioridadeDe`, `funcaoDe` e `vinculoDe/vinculoPara` (`CAMPOS_REGISTRO`). Sem eles no Bitrix, a tela não registra e pede "Criar ou completar".
    - **A entrada:** a linha do tempo mostra a entrada com o vínculo de antes da primeira mudança de vínculo pelo app, porque o card guarda o vínculo de hoje.
  - **Conferido no portal em 03/12/2026 (só leitura):** 3 cards ativos sem pessoa no app e 9 pessoas ativas sem card.
  - **Falta no portal:**
    - "Criar ou completar a estrutura" (cria a tabela e o `NEGOCIO_CONTRATO`);
    - permissão da tabela só para o RH;
    - o RH com Ler e Editar "Todos" no funil 7.
- **07/12/2026, "Ajustar saldo" mais fácil de achar (pedido do usuário):** o ajuste do saldo de pausa remunerada (o saldo do RH: dias em aberto e "usar até", 68-ui-saldo.js) já existia em Férias → Saldos. Agora o botão "Ajustar saldo" também fica na ficha do membro e na tela de cada pedido de férias (só a visão RH, e só com os campos no Bitrix), a ficha mostra a linha "Pausa remunerada", e o painel mostra o saldo de hoje, com cada saldo valendo, antes da mudança (`GP.telas.saldo.botaoAjustar` e `resumoDoMembro`).
- **08/12/2026, pausa remunerada da equipe (sugestão da Coordenação Comercial, pelo RH; docs seção 18, item 9):**
  - `GP.telas.saldo.equipeHtml` (68-ui-saldo.js), em Ausências Programadas para a liderança e a coordenação (`dom.membrosVisiveis`, fora a própria pessoa): dias para usar, o que expira primeiro e o próximo ano de contrato de cada um.
  - Confiabilidade (o usuário temia o saldo "não fidedigno"): cada linha diz "conferido pelo RH em" ou "sem conferência do RH", e sem conferência e sem dias mostra "não informado", nunca "0 dias". A tela do RH conta quem falta conferir.
  - **Regra nova em 53-saldo.js:** o saldo do RH é o do dia da conferência (`diaDaConferencia`, `saldoEm` em Brasília). Os anos de contrato que fecharam até esse dia não somam mais (`creditos`). Antes, um aniversário depois de 01/12/2026 somava 30 dias mesmo quando o RH já tinha contado o ano, e o "Ajustar saldo" não conseguia corrigir. Os 16 saldos de 01/12 não mudam: ninguém fazia aniversário de contrato nesse dia. "Ajustar saldo" em branco e "Nome: 0 dias" registram "conferido, sem dias em aberto".
- **08/12/2026, fim de ano só com a semana coletiva e campos sim/não (docs seção 18, itens 11 e 12):** a semana antes da do Natal, a do Natal e a do Ano Novo ficam trancadas para as férias comuns, todo ano (`F.fimDeAno`, `fimDeAnoQueCruza`; erro em `conferirPedido` para todos os contratos, motivo em `opcoesDeInicio`, riscadas no calendário). O day off e o registro direto do RH não entram. No mesmo dia: `escreverValor` passou a gravar sim/não como "Y"/"N"; com 1/0 tudo ficava "N", e a semana coletiva pedida pelo app virava férias comuns (contava nos 23 dias e travava o formulário).
- **08/12/2026, a situação de cada pessoa no lugar de "0 dias" (pedido do RH; docs seção 18, item 10):** quem agendou e não tirou aparecia com o saldo zerado. `S.situacao` (53-saldo.js) dá "De férias", "Férias agendadas", "Férias pendentes", "Saldo indisponível" (menos de 12 meses), "Férias concluídas" (sem dias, conferido pelo RH) ou "A conferir pelo RH" (sem dias e sem conferência: o app não sabe se a pessoa tirou tudo). Vale nas listas de Saldos do RH e da equipe (`ladoHtml` em 68-ui-saldo.js), com a contagem por situação. Em "Próximas ausências", "fora agora" virou "De férias"/"De day off" (68-ui-ferias.js).
- **11/12/2026, pedidos do RH (docs seção 19):**
  - **Vaga:** o perfil comportamental aceita até dois (`tipo: "multi"`, `maximo: 2` em 52-formularios.js; o 60-ui-formulario.js desabilita as outras caixas). O campo `UF_CRM_RV_PERFIL` é de um valor só e o Bitrix não troca o MULTIPLE depois de criado: entrou `UF_CRM_RV_PERFIS` (`CAMPOS_VAGA_APP` em 20-schema.js; o provisionamento cria e troca no layout do card, `layoutComCamposDaVaga`). Sem ele no portal, `perfisParaOCard` (52-formularios.js) manda o primeiro perfil ao campo antigo e os dois num comentário do card.
  - **Promoção:** só a coordenação pede (`dom.membrosParaPromover` = os membros que ela coordena), e o card vai direto ao RH. Introdução nova do RH; saiu a pergunta do reajuste (os campos REMUN/REAJUSTE ficam no portal, e o detalhe só mostra a linha nos pedidos antigos).
  - **Área** (`dom.areaDaPessoa`, `dom.pessoasDaArea`): o primeiro nível abaixo da raiz, o mesmo dos "colegas da área" da Revisão (58-revisao.js delega). Supervisão e Colega da Ficha do onboarding mostram só a área do membro.
  - **Legenda só com a função** (`dom.soFuncao`, "Setor · Função" → "Função") nas telas; o campo do Membros não muda. "Modelo de contrato" saiu do card e do dossiê (continua no Editar cadastro).
  - **Day off:** vai direto para a liderança direta, como as férias (`F.vaiDireto`), e a regra trava (em `conferirPedido`, os pontos fora viram erros). O formulário troca a justificativa por "Observação para a liderança" (`observacaoDayOff`).
  - **Semana coletiva só com o RH:** `estagioInicial` dá NEW, ou SUCCESS para quem é do RH (`dadosDaPessoa().rh`, por `config.papeis.rh`), com `liderancaDireta` (a da estrutura, não a de quem valida o grupo) no item. A que ficou em AG_LIDERANCA (antes da mudança) é do RH: `comRHAgora`, `paraRH`, `decisorDoPedido`, `situacao` e o sino tratam assim, e `semRH` é sempre false na coletiva.
  - **Semanas coletivas** (`#/ferias/coletivas`, 68-ui-coletivas.js): a escala do RH, pelo pedido "nesse ano como já fizemos a escala... apenas para já aparecer na agenda da equipe". `F.cicloDaEscala`, `F.escalaColetiva` (pessoas com departamento, menos quem tem todos os itens do Membros encerrados ou arquivados) e `F.planoDaEscala` (criar, aprovar, mudar). As escolhas ficam num objeto do módulo até salvar; o que foi gravado sai da marcação, também quando a gravação para no meio.
  - **Saldo:** a coletiva não desconta do saldo do RH (`cabe`, 53-saldo.js: o número do RH é o resto dos 23 dias) e sozinha não dá "Férias agendadas".
  - **Falta no portal:** "Criar ou completar a estrutura" (cria `UF_CRM_RV_PERFIS` e troca o campo no card do funil 77).
- **15/12/2026, salários atuais para o financeiro (pedido do usuário: "o financeiro pega o salário atual de todos sem solicitar mensalmente ao RH"):**
  - **Escolhas do usuário:** papel Financeiro com leitura pelo servidor; o card do HR | CONTRATOS continua sendo a fonte (quem não tem card não grava).
  - **RH:** Movimentações → aba "Salários atuais" (`#/movimentacoes/salarios`, `abaSalarios` em 69-ui-movimentacoes.js). Uma linha por pessoa que não saiu, com o salário editável. "Salvar alterações" grava só o que mudou no card (`M.planoSalarioAtual`: salário e extenso, ou a bolsa no estágio) e comenta no card que é conferência, não movimentação. Não cria item na tabela Movimentações. Apagar o valor não limpa o card. Sem card, a linha leva a "Ligar card".
  - **Financeiro:** papel novo em Configuração → Papéis (`config.papeis.financeiro`, `dom.papeis().financeiro`). Em qualquer visão, o menu ganha "Salários atuais" (`#/salarios`, liberado também nas visões membro e CEO). A tela é só leitura e lê pelo servidor (`repo.salariosAtuais` → `api/membro.js`, `o: "salarios"`), então o financeiro não precisa de permissão no funil 7 nem vê CPF, RG e endereço.
  - **Exportar para o Excel** (`M.linhasCsvSalarios`): CSV com ";" e BOM, o salário como número com vírgula, o tipo (salário ou bolsa) e a origem ("HR | CONTRATOS", "última movimentação registrada no app" ou "não informado").
  - **Demonstração:** `?papel=financeiro` entra como Bruno, que está no papel.
  - **Nomes repetidos na planilha (mesmo dia):** o card com o nome completo ("Adrielle Chiesa Gaio") não achava o membro com o nome curto do Bitrix ("Adrielle Chiesa") e virava duas linhas. `acharPorNome` liga quando todas as palavras do nome do Bitrix estão no card e só um membro cabe (fora do modo estrito, que vale para contrato encerrado).
  - **Falta no portal:** pôr as pessoas do financeiro em Configuração → Papéis no app → Financeiro, e o RH preencher os salários que faltam.
  - **Planilha inteira editável e "Tirar" (22/12/2026, pedido da Luciele):** o RH edita também vínculo, função, nível e entrada (`M.planoLinhaSalarios`, só o que mudou; apagar não limpa). Vínculo, função (`CAMPOS.funcao`, "Função" do card, vazio em todos os cards nesse dia), entrada e salário vão ao card; função e nível vão ao Membros (a função guarda o departamento, `trocarFuncao`; o card não tem nível). "Tirar" (`M.planoTirarDaLista`) move o card para uma coluna final (padrão Desligamentos, `etapaDeSaida`, que pede a data de saída; tipo e motivo opcionais) e põe o cadastro em Encerrado, Arquivado ou deixa como está. Sem card, só o cadastro muda.
- **17/12/2026, onboarding acompanhado por lideranças de outra área (pedido do RH; docs seção 20):** duas lideranças de um setor vizinho também veem e avaliam o onboarding de membros que a estrutura do Bitrix põe em outro ramo. O usuário pediu para **não mudar a estrutura**.
  - **Quem:** `config.onboardingAcompanham = { <id do onboarding>: [{id, nome}] }`, gravado por um administrador no quadro "Também acompanham" da tela do onboarding (`acompanhamHtml`, `gravarAcompanhantes` em 65-ui-onboarding.js). `dom.acompanhantesDo` e `dom.onboardingsAcompanhados` leem; a lista do Onboarding soma esses aos da visão e marca "você acompanha".
  - **Leitura no CRM:** o campo nativo `opened` ("disponível para todos") virou `aberto` em 35-registros.js (`normalizar`/`montarCampos`). Ao gravar quem acompanha, o app abre só o onboarding, o item do membro e as Leituras de entrega dele; as avaliações novas desse onboarding nascem abertas. Uma função da seção "Gestão de Pessoas" com "Todos abertos" nas três tabelas dá a leitura (script do console fora do repositório). Em 17/12/2026 nenhum item delas estava aberto.
  - **Fora de propósito:** quem acompanha não ganha o membro na equipe, nas pendências, nos avisos das 8h nem na Agenda.
- **07/12/2026, "Ausências Programadas" e o grupo que não tira férias junto (pedidos do RH, docs seção 18, itens 7 e 8):**
  - **Nome do módulo:** "Férias" e "Férias e ausências" viraram "Ausências Programadas" no menu, nos títulos, nos voltar e nos avisos. A tabela do CRM continua "Férias e ausências" (o título é a chave da descoberta), e o tipo continua "Férias". A CEO ganhou o módulo (`ROTAS_CEO`), para validar o grupo.
  - **Grupo:** `gp_config.feriasGrupo = { pessoas: [{id, nome}], validador: {id, nome} }` (Configuração → "Ausências Programadas: grupo que não tira férias junto"). Nada disso vai para o código: o repositório é público.
    - Regras em 53-ferias.js: `grupoDe` (null sem pessoas ou sem quem valida), `noGrupo` (quem valida fica fora), `mesmaEquipe` (no grupo, as outras pessoas do grupo; fora dele, a mesma liderança e fora do grupo). `dadosDaPessoa` troca a liderança por quem valida e devolve `grupo`; `estagioInicial` manda o day off do grupo direto para AG_LIDERANCA, sem o e-mail. `reservasDaEquipe` e os conflitos de `conferenciaParaDecidir` usam `mesmaEquipe`; os bloqueios de quem valida valem para o grupo.
    - Servidor: `configDoApp(webhookUrl, token)` em lib/bitrix-servidor.js lê o `gp_config` por `app.option.get` com o token da sessão (o webhook não lê as opções do aplicativo local). `api/membro.js` passa a configuração a `reservasParaPessoa`; sem ela, valem as equipes.
    - O sino do RH diz quem valida, sem pedir ação. Testes em test/ferias.test.js.
  - **Falta:** preencher o grupo e quem valida em Configuração, e a permissão de quem valida na tabela "Férias e ausências".
- **07/12/2026, correção: salvar a Configuração fazia as gravações perderem os campos:**
  - `salvarConfig` (40-bitrix.js) remontava a estrutura de todos os processos sem reler o `crm.item.fields`. Sem os campos "presentes", o `montarCampos` descartava todos os personalizados, e até recarregar o app cada gravação ficava só com o título, a etapa e o responsável. Apareceu com o "Salvar o envio" da Revisão: o pedido de férias #19 foi gravado sem tipo, datas e liderança.
  - Agora `montarEstrutura` mantém o processo com a mesma configuração (`assinatura`) e devolve os remontados, que relêem os campos (`carregarMetadados(chaves)`). Teste em test/bitrix-cliente.test.js.
  - A tela do pedido (#/ferias/<id>) quebrava com "Invalid time value" num pedido sem datas (`calc.voltaEm("")`). Agora ela e a lista mostram "Gravado sem o tipo ou as datas... Cancele e faça o pedido de novo" (`incompleto` em 68-ui-ferias.js).
- **07/12/2026, Revisão de Progresso por formulário externo (docs, seção 18, item 5):**
  - Pedido do RH: os anexos do ciclo de dezembro vão por um formulário do Google, e a aba mostra a todos o link, o guia de preenchimento e o prazo, com o tempo que falta em destaque.
  - O link do formulário, o link do guia, o prazo (dia e hora de Brasília) e a mensagem ficam em `gp_config.revisaoEnvio` (Configuração → "Revisão de Progresso: envio dos anexos por formulário"). Nada disso vai para o código: o repositório é público. O guia (PDF do RH) precisa de um link que todos abram (Drive do Bitrix ou Google Drive).
  - Regras em 58-revisao.js: `envioExterno(ctx)` (null sem link https), `textoPrazo`, `faltaParaOPrazo(limite, agora)` (longe, perto até 3 dias, urgente até 24 h, encerrado) e `avisoDoEnvio`. Testes: test/revisao-envio.test.js.
  - Com o link preenchido, `paraOMembro` é true para todos: a aba aparece no menu do membro. Quem não é do RH vê só o quadro do envio, em qualquer rota da Revisão (`telaEnvio` em 69-ui-revisao.js); a contagem anda a cada 30 s. O RH vê o mesmo quadro no alto e o resto das telas (o ciclo de teste continua lá).
  - Sino: quem não é do RH recebe só o aviso do formulário, até o prazo; os avisos do ciclo do app e o número no menu da liderança ficam com o RH.
- **07/12/2026, ajustes do RH antes de mandar o app às lideranças (docs, seção 18):**
  - **Políticas internas:** o item do menu só abre a base de conhecimento do Bitrix em outra aba (`URL_POLITICAS` em 60-ui-base.js). Saíram a tela, a rota, a lista da Configuração, `59-politicas.js` e `68-ui-politicas.js` (o código está no commit 9cdb59b). A lista gravada em `gp_config.politicas` ficou no portal, sem uso.
  - **Feedback SCI:** todos os campos são obrigatórios, inclusive os combinados.
    - Os combinados vão para o membro: o botão é "Registrar e enviar combinados", e `enviarCombinados` (63-ui-rotinas.js) manda um aviso do Bitrix ao membro só com eles. Ao editar, o aviso sai de novo se os combinados mudarem. Uma falha no aviso não desfaz o registro: vira a mensagem final.
    - O RH pediu também que o registro do feedback nunca fosse ao membro, e o Perfil passou a mostrar só "Meus combinados". No mesmo dia o usuário achou ruim e pediu para voltar: o Perfil continua com "Meus feedbacks" inteiros (18/11/2026), e o aviso do formulário diz isso.
  - **Início das cobranças** (`dom.OBRIGACOES_DESDE = "2027-01-01"`, `dom.obrigacoesDesde`, `dom.cobra`, `dom.atrasou`):
    - Nada com prazo antes da data vira pendência, atraso (`c.prazo` fica cinza), aviso das 8h, dica ou data do Painel, nem conta nos indicadores.
    - O 1:1 do mês e o O2O contam a partir do mês e do trimestre que terminam depois da data. O feedback em 90 dias entra na nota quando a primeira janela inteira cabe depois dela (31/03/2027).
    - Ficam de fora a Revisão de Progresso (datas próprias) e os pedidos e aprovações (encerramento, férias, promoção).
    - `config.obrigacoesDesde` troca a data ("" desliga). A demonstração (`config.demo`) desliga, porque o hoje dela é 2026. O servidor monta o contexto com `config: {}`, então vale o padrão; os testes de avisos passam `obrigacoesDesde: ""`.
  - **Agenda da equipe:** a linha do tempo virou uma grade com uma coluna por semana: os feriados com a data (SP ou BA marcados), quantas pessoas estão fora (âmbar a partir de 30%), a faixa azul de cada ausência com as datas e os aniversários. Saiu a frase do fim sobre as ausências.
- **27/11/2026, Políticas internas (pedido do RH: "o canal de políticas internas dentro do app, como uma categoria"; desfeito em 07/12/2026, veja acima):**
  - **O que é:** a base de conhecimento "Políticas Internas" do Bitrix (site 35, `/knowledge/politicasinternas/`) como item do menu para todas as visões, inclusive membro e CEO (`ROTAS_MEMBRO`, `ROTAS_CEO`). A base exige o login do Bitrix e manda `x-frame-options: SAMEORIGIN`, então não dá para embutir; o conteúdo dela é um bloco HTML com links para PDFs no Google Drive e para o formulário de tickets (`*.bitrix24.site`).
  - **A lista fica em `gp_config.politicas`** (Configuração → Cadastros → Políticas internas, uma linha por item: `Categoria | Título | link`, `# Grupo` abre um grupo), **nunca no código**: o repositório é público e o link do Drive abre para quem tiver o endereço.
  - **Como abre** (`GP.politicas.comoAbre`): Drive e Docs pela pré-visualização (`/preview`) dentro do app, `bitrix24.site` embutido, o resto em outra aba. `#/politicas/app/ferias` mostra a política de férias do próprio app (o PDF da base é restrito no Drive).
- **25/11/2026, texto novo do RH para as férias e o formulário (docs seção 11, item 9):**
  - **Fluxo:** as férias nascem em "Aguardando a liderança" (`F.estagioInicial`). Sem liderança direta, vão ao RH. `F.semRH` marca o pedido que foi direto, e `prazoLideranca` conta do pedido. O day off segue RH → liderança, com o e-mail; as férias não têm mais o e-mail.
  - **Períodos de PJ e associação:** só numa segunda-feira (`proximaSegunda`, `liberacao().primeiraSegunda`).
  - **Bloqueios:** item com `bloqueio = true`, sem tipo, em SUCCESS, com `lideranca` = quem bloqueou. `itensDe` os tira de pedidos, agenda e avisos; `reservasDaEquipe` os devolve com `bloqueio: true`. Quem lê `registros.ferias` direto precisa pular `bloqueio` (`dom.ausenciasAprovadas` e `54-notificacoes` já pulam).
  - **Semana coletiva:** preferência; `prioridadeColetiva` (metade da equipe pelo `dom.equipeDe`, desempate por ingresso) aparece na conferência da liderança. A escolha abre na primeira segunda de outubro (`aberturaColetiva`).
  - **Formulário:** sem "Seu modelo de contrato". A ordem é: 23 dias, já reservado, "Calendário" (`calendarioHtml`, 12 meses) e semana coletiva. "Ciclo" virou "calendário" nas mensagens do pedido; a Agenda de férias manteve "ciclo".
- **24/11/2026, ajustes do RH depois do primeiro uso (docs seção 14, item 5.2.10; lançamento em 27/11):**
  - **Tela principal simplificada:** no ciclo por anexo, `telaInicioSimples` mostra o topo com as datas, os avisos do RH e um cartão só, "Avaliação 360º" (`entregas360Html`). O cartão tem o contador e as categorias, com "Avalie seus liderados" para quem lidera. Para o RH, há ainda o acompanhamento (`acompanhamentoHtml`, com busca `data-filtro="rev-part"`).
  - **O que saiu:** "Sua equipe direta", as equipes da coordenação, a matriz (botões, códigos de cargo, "Trocar cargo") e a escala dos níveis.
  - **A CEO** é avaliada como liderança por quem se reporta a ela (`R.avaliavelComoLideranca`), mas não avalia ninguém.
  - **Avisos do topo** (`avisosDoTopo`): "Encerrar e apagar o teste" e "Avisar as pessoas" na tela principal do RH, e a dica de trocar de visão para quem tem o papel de RH.
- **05/11/2026, solicitação de promoção (pedido do usuário, docs seção 13):**
  - A liderança direta e a coordenação pedem (Recrutamento → "Solicitar promoção" e aba Carreira do membro). A coordenação e o RH aprovam no app.
  - O card cai no funil 77, o mesmo das vagas, com os campos `UF_CRM_PR_*` (`20-schema.js`, `CAMPOS_PROMOCAO`: texto, data ou pessoa, sem lista).
  - Um card é promoção quando tem `UF_CRM_PR_MEMBRO` (`dom.ehPromocao`). `vagasDe` tira as promoções, então todo leitor do funil precisa selecionar esse campo, inclusive `lib/bitrix-servidor.js`.
  - As etapas viram o andamento (`dom.etapasPromocao`, pelo nome e pela posição): a 1ª é a coordenação, "Em análise" é o RH, a ganha é aprovada e "Reprovada" é não aprovada.
  - O card fica restrito e com quem decide agora como responsável. Quem pediu, a coordenação e a liderança são observadores.
  - A decisão (`repo.atualizarNegocio`) grava campos, etapa e responsável numa chamada. O comentário da timeline vai antes, enquanto quem decide ainda é responsável. Aprovada pelo RH, o app grava nível, senioridade e a linha na Carreira do Membros.
  - O provisionamento cria os campos de negócio (`crm.deal.userfield.add`, FIELD_NAME até 20 caracteres) e as seções no layout do card do funil (`crm.deal.details.configuration.set` + `forceCommonScopeForAll`). Os `UF_CRM_RV_*` passam a "só preenchidos". Falha nessa parte não para o resto.
  - O membro nunca é avisado.
- **04/11/2026, e-mail do Bitrix e revisões semanais (pedidos do usuário):**
  - O pedido de férias sai pela caixa do Bitrix de quem pede ("a Amorim usa o e-mail do Bitrix"). São métodos do REST 3.0 (`mail.mailbox.senders` e `mail.message.send`), que o BX24.callMethod não chama: `repo.v3` faz `fetch` em `https://<portal>/rest/api/<método>` com `auth` = token da sessão no corpo. O portal responde com CORS aberto (conferido). O app precisa do escopo `mail`, que o administrador marca no aplicativo local. Sem ele, "Abrir o e-mail do Bitrix" copia o texto e faz `BX24.openPath('/mail/message/new')`. Gmail e mailto saíram.
  - As revisões semanais do app-gestao-semanal ficam na tabela "Revisões semanais" (filha de Membros, aba Semanal do card), guardadas pela rotina das 6h e pelo "Buscar agora" (docs seção 12). O app semanal não foi alterado: a leitura usa as rotas do painel dele, que **não pedem senha** (risco anotado na seção 12, item 7). A semana sai do calendário do app semanal (ciclo às 8h de sexta e de segunda), porque ele não informa a data de cada resposta.
- **04/11/2026, ajustes pedidos depois do primeiro uso:** o calendário do Bitrix saiu do app (a empresa não usa): ausências pelos pedidos aprovados, feriados pela lei e pelo RH, sem o "Agendar na agenda". O saldo de férias saiu (cada pedido é conferido sozinho). Depois de enviar uma vaga ou um encerramento, o app mostra o link do card na pipe e manda o link nos avisos; quem pede vira observador do card. Dentro do Bitrix o app tem a altura do conteúdo (`modoBitrix`/`ajustarAltura` em 60-ui-base.js; nada mede 100vh, senão o iframe nunca encolhe). No encerramento, o quadro de registros lista todos os feedbacks SCI e marca os de reconhecimento como "não conta".
- **Portal:**
  - A estrutura está completa: os 10 processos e a primeira carga do Membros (59 itens, 21/10).
  - Em 03/11, com o ok do usuário, `tools/provisionar.js` criou o "1:1 mensais" (`entityTypeId 1134`) e o campo "Ficha enviada ao membro em" do Onboarding. Usou o webhook de administrador do Mathias, o único com `userfieldconfig`. Depois disso, a simulação não acha mais nada a criar.
  - Em 29/10 foi criado o funil de negócios **HR | Offboarding (79)**. Os campos `UF_CRM_OFF_*` seguem o formulário da Luciele desde 03/11.
  - **Falta o administrador:**
    - ~~dar as permissões de CRM (docs, seção 4)~~: feito em 09/12/2026 pelo console (docs, seção 4, "Aplicado em 09/12/2026"). Até então a seção "Gestão de Pessoas" das permissões não tinha nenhuma função, e só os administradores acessavam as tabelas (um membro não conseguia pedir férias). Quem passar a liderar alguém precisa entrar na função Liderança pela tela;
    - nos funis 77 e 79, dar à Liderança e à Coordenação Ler, Adicionar e Editar "Próprios" (no 77 o Ler continua como está), para os formulários do app criarem os cards;
    - escolher a caixa de e-mail do SMTP.
- **Vercel:**
  - As variáveis estão na seção 3 de `docs/configuracao-bitrix.md`, mais as da seção 9 (SMTP, opcional, só para a Ficha). O webhook de saída (`BITRIX_EVENTO_TOKEN`) ainda não existe.
  - Em 03/11/2026 a Vercel pausou a conta, que é Hobby. Os 4 projetos dela (este, `recebimentos-docs`, `webflow-btrix-api` e `widget-rotina-contabil`) passaram a responder `402 DEPLOYMENT_DISABLED`. A tela de Usage da Vercel mostra qual limite estourou, e a saída é o plano Pro ou o suporte.
- **Pendências e riscos:** `docs/tabela-2.7-e-validacoes.md`.
