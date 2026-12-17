# Configuração no Bitrix24 — Gestão de Pessoas

Para o TI. Este guia cobre o que o app cria sozinho e o que precisa ser configurado à mão no Bitrix, porque a API REST não alcança. Faça tudo primeiro no **ambiente de teste** (especificação 5.2), com os 6 casos do protótipo.

## 0. Pré-requisito bloqueante: a estrutura da empresa (1.1)

O app descobre "quem é da equipe de quem" pela estrutura da empresa:

- **Liderança:** é chefe (`UF_HEAD`) de um departamento ou subdepartamento que tem **só** os membros que ela lidera.
- **Coordenação:** é chefe do departamento do setor. Os subdepartamentos são as áreas.
- **Membros:** cada um fica no departamento da sua liderança direta.

Sem isso, "Minha equipe" fica vazia. O próprio app avisa na tela.

## 1. Instalar o app local

Configure o app em Bitrix24 → Recursos para desenvolvedores → Outros → Aplicativo local:

| Item | Valor |
|---|---|
| Tipo | Aplicativo com interface, no menu principal |
| Caminho do manipulador | `https://<projeto>.vercel.app/` |
| Caminho de instalação | o mesmo |
| Nome no menu | Gestão de Pessoas |
| Escopos | `crm`, `user`, `department`, `userfieldconfig`, `im` e `mail` (desde 04/11/2026: o pedido de férias sai pela caixa de e-mail do Bitrix de quem pede, seção 11). O `calendar` não é mais usado (04/11/2026: a empresa não usa o calendário do Bitrix). O `task` entra quando as entregas forem lidas direto das tarefas. |

O app chama `BX24.installFinish()` na primeira abertura.

**Ver como outra pessoa.** Um administrador do Bitrix, ou quem está em Papéis → RH (desde 23/10/2026, a Luciele), tem no rodapé do menu o botão "Ver como outra pessoa". O app abre com a equipe, os papéis e as pendências de quem foi escolhido (uma liderança, a coordenação, o RH ou a CEO), para conferir o que cada um enxerga. Neste modo dá para registrar em nome da pessoa: o registro fica em nome dela, o histórico do Bitrix mostra quem gravou de fato e os adendos dizem "registrado por". A faixa no topo leva de volta à própria visão. A visão de RH depende de a pessoa estar em Papéis → RH.

**O link só abre pelo Bitrix.** Quando o Bitrix abre o app, ele manda o token da sessão de quem está logado. Antes de entregar a página, a Vercel pergunta ao portal de quem é esse token (`lib/acesso.js`). Aberto direto no navegador, o link mostra "Acesso só pelo Bitrix24", e a versão publicada não tem demonstração.

- **Portal:** é o do `BITRIX_WEBHOOK_URL`, ou `GP_PORTAL` se for gravada. Sem nenhuma das duas, vale `amorimglobal.bitrix24.com.br`.
- **Endpoints:** as chamadas do app ao servidor (`/api/painel` e `/api/status`) também exigem o token.
- **Demonstração:** fica só no `dist/index.html` local.

## 2. Criar a estrutura (o app faz)

Há duas formas, e as duas usam o mesmo código (`src/js/30-provision.js`). As duas são idempotentes: rodar de novo só cria o que faltar.

- **Pelo app:** um administrador abre **Configuração → Simular** e depois **Criar ou completar a estrutura**. A configuração resultante fica gravada em `BX24.appOption("gp_config")`.
- **Pelo terminal:** use um webhook de administrador com os escopos `crm` e `userfieldconfig`:
  ```
  node tools/provisionar.js --webhook https://<portal>/rest/<user>/<token>/ --simular
  node tools/provisionar.js --webhook https://<portal>/rest/<user>/<token>/ --saida config.json
  ```
  Depois, em Configuração → "Importar configuração", cole o `config.json`. Sem isso, o app ainda acha os processos pelo nome.

O que é criado:

- **9 processos inteligentes** com relação pai/filho com "Membros". A relação liga feedbacks, ciclos, planos, encerramentos, onboarding e leituras ao membro. As avaliações de finalistas ficam ligadas ao negócio da vaga.
  - **Abas no card nativo:** no portal, a relação foi gravada com "mostrar no card" desligado, mesmo com o app pedindo para ligar (`isChildrenListEnabled`). O app não depende disso, porque mostra tudo no card do membro dele. Para ver as abas também no CRM, ligue à mão:
    1. Abra CRM → Processos inteligentes → "Gestão de Pessoas · Membros" → Editar → Relações.
    2. Em cada processo filho, marque a opção de exibir a lista no card.
- **Estágios com cor**: amarelo espera ação, vermelho é atraso, azul é andamento, verde é concluído.
- **Os campos de cada processo**, com texto de ajuda.
- **A solução automatizada "Gestão de Pessoas"** no menu lateral.

Todo processo nasce **sem permissão aberta** (`isSetOpenPermissions = N`).

## 3. Sincronização com a estrutura da empresa

O processo Membros acompanha a estrutura do Bitrix sozinho:

- **Quem entra:** ganha o item com a liderança direta (o chefe do departamento) e a coordenação (o chefe do setor). Se o cadastro tem menos de 90 dias, ganha também o Onboarding.
- **Quem muda de departamento:** tem a liderança e a coordenação atualizadas.
- **Quem é desativado:** vai para Encerrado.

O RH recebe uma notificação com o resumo, e cada item ganha um comentário no histórico.

**Como o app lê a estrutura (conferido no portal em 21/10/2026).**

- **Liderança direta:** o chefe do departamento da pessoa. Departamento sem chefe (Relacionamento, Elaboração, SDR...) responde ao chefe logo acima.
- **Coordenação responsável:** o primeiro chefe de cima para baixo, abaixo da AMORIM.
  - Customer Services e Marketing têm chefe, então a coordenação é a chefe do setor.
  - Solutions e Gestão não têm chefe, então a coordenação é a chefe da área: Immigration, International Business, International Law, Administrativo & Financeiro, e assim por diante.
- **Supervisores adjuntos:** os do organograma (Taily, Rafaela e Livia em Solutions) aparecem na API lotados direto no setor. Como eles chefiam as áreas, a regra acima já os coloca no lugar certo.
- **Quem está em mais de um departamento:** vale o mais específico.
- **Sem chefe nenhum no caminho:** o app usa a liderança e a coordenação gravadas no item do Membros. O RH grava em **Configuração → Setores sem chefe no Bitrix** (o card só aparece nesse caso), e a sincronização não troca esses valores.
- **Contas genéricas:** Contato Amorim, Finance Amorim e Finance Recebimentos Amorim entram como membros se ficarem num departamento. Coloque-as em Papéis → Fora do app e em `GP_EXCECOES_IDS`.

- **Primeira carga e quando quiser:** Configuração → **Ver o que mudaria** (prévia) e depois **Sincronizar agora** (usa o login do administrador).
- **Todo dia às 6h:** a rotina `api/sincronizar.js` na Vercel. Ela só liga depois que estas variáveis forem configuradas em Vercel → Settings → Environment Variables, seguidas de um Redeploy:

| Variável | Valor |
|---|---|
| `BITRIX_WEBHOOK_URL` | Webhook de entrada (Aplicativos → Recursos para desenvolvedores → Outros → Webhook de entrada), criado por um administrador, com as permissões CRM, Usuários, Estrutura da empresa e Chat e notificações |
| `CRON_SECRET` | Uma senha longa qualquer. A Vercel a envia nas chamadas do agendamento e a rotina recusa chamadas sem ela |
| `GP_AVISAR_IDS` | IDs de usuário do RH que recebem o resumo, separados por vírgula. O ID aparece na URL do perfil: `/company/personal/user/<ID>/` |
| `GP_CEO_IDS` | ID de usuário da CEO. Obrigatória: é o que garante que ela não ganhe item no Membros nem receba aviso, e que só ela abra o painel calculado no servidor |
| `GP_EXCECOES_IDS` | IDs de quem fica fora do app (hoje, só a Giselle) |

No app, **Configuração → Rotinas no servidor** mostra quais rotinas já estão ligadas (pergunta a `/api/status`, que só diz sim ou não e o nome do que falta). Mostra também os valores de `GP_AVISAR_IDS`, `GP_CEO_IDS`, `GP_EXCECOES_IDS` e `GP_LINK_APP`, tirados dos Papéis, para copiar.

Para testar sem esperar o dia seguinte: Vercel → projeto → Settings → Cron Jobs → **Run**. A resposta mostra quantos itens foram criados, atualizados e encerrados.

### Avisos da 4.4 (rotina das 8h)

A rotina `api/avisos.js` roda todo dia às 8h (horário de Brasília, com a margem de até 59 minutos do plano Hobby). Ela usa as mesmas variáveis da sincronização e calcula as pendências com a mesma regra da tela "O que depende de você":

| Aviso | Quando | Para quem |
|---|---|---|
| Resumo semanal | Primeiro dia útil da semana (segunda, ou terça se a segunda for feriado) | Cada liderança e coordenação com pendências, em **uma** mensagem. O RH recebe também a fila do RH e o total de atrasadas |
| Venceu o prazo | No dia útil em que a pendência atrasa | Quem responde por ela, numa mensagem só com tudo o que venceu |
| Lembrete de 7 dias | No dia útil em que o atraso chega a 7 dias | Quem responde, um lembrete por pendência, com o nome, a data original e o link |
| Aviso de 14 dias | No dia útil em que o atraso chega a 14 dias | A coordenação do membro. Se a coordenação é quem responde, ou não há coordenação, vai para o RH |

- **Destinatários:** o membro e quem está em `GP_EXCECOES_IDS` (a CEO) nunca recebem. Os avisos não levam conteúdo de feedback, leitura ou plano, só o nome da pendência e as datas.
- **Uma vez só, sem guardar estado:** cada marco sai no dia útil em que é cruzado. O que cruzar no fim de semana ou num feriado sai no dia útil seguinte. Se a rotina falhar num dia, os marcos daquele dia não são reenviados (o resumo da semana seguinte mostra tudo de novo).
- **Link:** grave `GP_LINK_APP` com o endereço do app no Bitrix (abra o app e copie o endereço, algo como `https://amorimglobal.bitrix24.com.br/marketplace/app/<número>/`). Sem a variável, o aviso diz "Abra o app Gestão de Pessoas no Bitrix".
- **E-mail:** os avisos saem como notificação do Bitrix (`im.notify.system.add`). O Bitrix manda por e-mail as notificações não lidas conforme a configuração de notificações de cada pessoa. Confirme no portal se isso atende ao "e-mail de lembrete" da 4.4. Desde 29/10/2026 o servidor tem envio por SMTP (seção 9), usado na ficha do onboarding e nos funis de vagas e de offboarding; os avisos da 4.4 continuam como notificação.
- **Rodar de novo no mesmo dia reenvia:** um "Run" manual no painel da Vercel manda de novo os avisos do dia (a rotina não guarda o que já enviou). Para testar, use o `?simular=1` abaixo.
- **Parâmetros:** o servidor usa os padrões (7 dias para agendar o 1:1, 7 dias para a leitura), porque a Configuração do app fica no Bitrix e só o navegador lê. Se o RH mudar esses números na Configuração, os avisos e o painel da CEO podem divergir da tela em um ou dois dias.
- **Feriados:** o servidor conhece os feriados nacionais. Os de SP e Salvador ficam na Configuração do app, que só o navegador lê. Por isso, um prazo que cai num feriado local pode gerar o aviso um dia antes da tela.
- **Para conferir sem enviar:**

  ```
  curl -H "Authorization: Bearer <CRON_SECRET>" "https://gestao-pessoas-bice.vercel.app/api/avisos?simular=1"
  ```

  A resposta lista as mensagens do dia sem enviar nenhuma.

## 4. Funções de acesso (2.4) — à mão

Configure em CRM → Configurações → Permissões. Para cada um dos 11 processos de registros da equipe (o "1:1 mensais" entrou em 29/10/2026, e as "Revisões semanais" em 04/11/2026, seção 12). Os dois de 04/11/2026, "Férias e ausências" e "Feriados", têm regras próprias, logo abaixo da tabela:

| Função | Ler | Criar e editar | Observação |
|---|---|---|---|
| Liderança | Do departamento | Do departamento | Em "Encerramentos de contrato", só leitura a partir de "Enviada ao RH" (permissão por estágio) |
| Coordenação | Departamento e subdepartamentos | Departamento e subdepartamentos | — |
| RH | Todos | Todos | Administra estágios |
| Membros e demais usuários | Nenhum | Nenhum | O membro não lê os registros no CRM. Desde 18/11/2026 o Perfil do app mostra a ele os próprios feedbacks SCI e o próprio alinhamento semanal, lidos pelo servidor (`api/membro.js`); a permissão continua "Nenhum" |

**Férias e ausências e Feriados (04/11/2026).** Desde essa data todo funcionário entra no app: quem não lidera ninguém vê só "Férias e ausências" e o Perfil. Só o RH grava nessas duas tabelas do CRM: registra as ausências aprovadas por e-mail e cadastra os feriados (seção 11). Os outros só leem:

| Tabela do CRM | Membros (todos, opcional) | Liderança | Coordenação | RH |
|---|---|---|---|---|
| Férias e ausências | Ler, Adicionar e Editar: Próprios | Ler e Editar: Departamento e subdepartamentos | Ler: Departamento e subdepartamentos | Todos |
| Feriados | Ler: Todos | Ler: Todos | Ler: Todos | Todos (o RH cadastra) |

Quem tem mais de uma função soma as permissões, então a liderança continua com as dela nas outras tabelas.

**Revisão de Progresso (05/11/2026):** as 5 tabelas "Revisão · …" têm permissões próprias, mais fechadas que as dos outros registros. Estão na seção 14, item 3.

**Desde 05/11/2026, a função "Membros" é necessária para todos os funcionários** (ligada ao departamento raiz), porque o pedido de férias e ausências volta a ser gravado no app:
- Com "Adicionar", a pessoa cria o próprio pedido.
- Com "Editar: Próprios", ela cancela o pedido enquanto ele está em andamento.
- Com "Ler", ela acompanha os próprios pedidos. "Próprios" funciona porque a pessoa é a responsável pelo pedido.
- Sem a função, o app avisa que falta a permissão e oferece mandar o pedido só por e-mail.
- Em "Feriados", a leitura mostra o calendário do RH; sem ela, a pessoa vê a lista oficial.

A Liderança confirma pedidos da equipe, por isso precisa de **Editar** nesta tabela, além de Ler. Use "Departamento e subdepartamentos" para cobrir quem chefia uma área com setores abaixo.

**Aplicado em 09/12/2026, pelo console do navegador.** As tabelas ficam na seção própria "Gestão de Pessoas" da tela de Permissões de acesso, separada das funções do CRM, e ela não tinha nenhuma função: só os administradores acessavam as tabelas. O REST não tem método para isso. O script do console chama a mesma ação da tela (`BX.ajax.runComponentAction('bitrix:crm.config.perms.v2', 'save', …)`) e criou 5 funções: Membros (a empresa inteira, pelo nó raiz do organograma), Liderança, Coordenação, RH e "Ausências: quem valida o grupo". Diferenças em relação às tabelas acima:
- **Liderança com "Departamento e subdepartamentos"** nos registros, e não "Do departamento". Nos setores sem chefe (Relacionamento, SDR...), a equipe fica num subdepartamento.
- **Na tabela Membros, a Liderança e a Coordenação só leem e editam.** Não criam nem excluem: quem cria é a sincronização, e quem arquiva é o RH.
- **Em Férias e ausências, a função Membros só move o pedido para "Recusada ou cancelada"** (cancelar). Também não edita pedidos aprovados nem cancelados.
- **"Mover para a etapa" vem "Negar acesso" numa função nova.** Toda função que edita precisa de "Para qualquer etapa", senão a gravação que troca a etapa é recusada.

Liderança, Coordenação e RH são listas de pessoas. Quem passar a liderar alguém precisa entrar na função pela tela.

**Onboarding acompanhado por quem é de outra área (17/12/2026):** uma sexta função, com "Todos abertos" em Onboarding, Membros e Leituras de entrega, para as lideranças que acompanham o onboarding de alguém fora da própria estrutura. Funciona junto com os itens que o app deixa "disponíveis para todos" (seção 20).

**O RH precisa de "Todos" mesmo.** O app lê os registros com o login de quem usa. Com "Do departamento", a pessoa do RH só enxerga o próprio setor, e em "Ver como outra pessoa" a equipe da liderança escolhida aparece vazia. Foi o que aconteceu em 28/10/2026. Desde 29/10/2026 o app avisa o RH e o administrador no topo da tela quando a permissão esconde registros: ele compara o que o login leu com o total do processo, contado no servidor por `api/contagem.js`, com o mesmo `BITRIX_WEBHOOK_URL` e `GP_AVISAR_IDS`.

Mais três permissões:

- **Funil 77 (HR \| Requisição de Vagas):** a Liderança e a Coordenação precisam de **Ler** para a aba Recrutamento mostrar as vagas que pediram (o app filtra pelo e-mail do solicitante, `UF_CRM_RV_EMAIL`), e de **Adicionar** e **Editar** com "Próprios" para o formulário de vaga do app criar o card (04/11/2026).
  - **Desde 05/11/2026 o funil 77 também recebe as solicitações de promoção (seção 13), que são sensíveis.** O card de promoção nasce restrito (fora de "disponível para todos"). Só o veem o responsável pelo card, os observadores (quem pediu, a coordenação e a liderança direta do membro) e quem tem "Todos". Por isso, no funil 77, a leitura da Liderança e da Coordenação deve ser no máximo **"Todos abertos"**, nunca "Todos". Assim elas continuam vendo as vagas, que nascem abertas, e não veem as promoções dos outros.
  - A Coordenação aprova a promoção pelo app, num card que está com ela como responsável: "Editar: Próprios" basta. O RH precisa de **"Todos"** (Ler e Editar) no funil 77 para decidir qualquer solicitação.
  - **Para a decisão final ficar com o RH:** enquanto o card está com a coordenação, o "Editar: Próprios" também deixaria a coordenação mover o card direto para "Vaga preenchida" no Bitrix, sem passar pelo RH. Use a permissão por etapa do funil 77 para que a Liderança e a Coordenação não movam cards para as etapas finais ("Vaga preenchida", "Reprovada" e "Cancelada"). As vagas não mudam com isso, porque é o RH quem conduz o funil.
- **Funil 79 (HR \| Offboarding):** o RH precisa de leitura e edição ("Todos"). A Liderança e a Coordenação recebem só **Ler, Adicionar e Editar com "Próprios"**: é o que o formulário de encerramento do app precisa para criar o card, gravar o histórico na timeline e passar o card ao RH. Depois disso o card não é mais "próprio" de quem pediu, e ela deixa de vê-lo. As solicitações são sensíveis: não dê "Todos" nem "Do departamento" às lideranças neste funil.
- **Como o formulário do app grava (04/11/2026):** o card nasce com quem pede como responsável (por isso o "Próprios" basta), recebe os comentários do histórico e passa para o responsável do funil (Configuração → Parâmetros; vazio, a primeira pessoa do RH em Papéis). Sem a permissão, o app mostra o que liberar e não perde o que foi digitado.
- **CEO:** **nenhuma** permissão nos 9 processos. O painel dela é calculado no servidor (`api/painel.js`), que devolve só números. Para ligar, grave na Vercel:
  - `GP_CEO_IDS` com o ID de usuário da CEO;
  - `GP_CATEGORIA_VAGAS`, opcional (padrão 77), para o tempo de preenchimento de vaga.
  
  Use o mesmo `BITRIX_WEBHOOK_URL` da seção 3. Sem essas variáveis, a visão da CEO mostra o aviso "Os números do painel não puderam ser carregados".

## 5. Campos obrigatórios por estágio — à mão

O app já valida nos formulários, mas a especificação pede a trava também no Bitrix. Marque no editor do card de cada processo, em "obrigatório a partir do estágio":

- **Ciclo trimestral:**
  - Data do 1:1 em "1:1 agendado".
  - Campos do 1:1 em "1:1 realizado".
  - Resultados, Crescimento e Classificação em "Evidências registradas".
- **Planos:**
  - Feedback de abertura, início, término, resultados, evidências e apoio em "Em andamento".
  - Check-in em "Check-in realizado".
  - Feedback de encerramento e situação final nos estágios finais.
- **Encerramentos:**
  - Motivo e coordenação em "Rascunho".
  - Descrição, data desejada, reposição e apoio do RH em "Aguardando coordenação".
  - Data da conversa em "Conversa realizada".

## 6. Regras de automação (robôs) — à mão

O app move os estágios quando a pessoa age pela tela: agendar, registrar, aprovar. Os robôs abaixo cuidam do **tempo**, isto é, do que acontece quando ninguém age. O "supervisor do responsável" é o destinatário nativo que segue a estrutura.

| Processo · estágio | Robô |
|---|---|
| Ciclo · 1:1 a agendar | Ao entrar: notificar o supervisor do responsável. Esperar 7 dias e mover para "1:1 sem agendamento" |
| Ciclo · 1:1 sem agendamento | Ao entrar: notificar a liderança e o RH |
| Ciclo · 1:1 agendado | 7 dias antes da "Data do 1:1": tarefa ao membro pedindo 2 ou 3 temas (a resposta vai para "Temas trazidos pelo membro"). 1 dia depois da data: lembrete à liderança |
| Ciclo · 1:1 realizado | No "Fim do trimestre": lembrete das evidências. No "Prazo das evidências": mover para "Evidências atrasadas" |
| Ciclo · Evidências atrasadas | Ao entrar: notificar a liderança e o RH |
| Feedbacks SCI · Editável | Esperar 48 horas e mover para "Registrado" (estágio só de leitura) |
| Planos · Em andamento | Ao entrar: notificar coordenação e RH. "Data de início" + 24 dias: lembrete do check-in. + 30 dias: mover para "Check-in atrasado" |
| Planos · Check-in realizado | 5 dias antes do término: lembrete. Na data de término: mover para "Encerramento pendente" |
| Planos · Encerramento pendente | 1 dia depois: mover para "Encerramento atrasado" (com notificação) |
| Encerramentos · Enviada ao RH | Criar a tarefa "Analisar solicitação de encerramento" (o aviso ao RH já sai do app e da trava no servidor, seção 7) |
| Encerramentos · Aprovada | Tarefas à liderança: "Conduzir a conversa de encerramento" (prazo = data desejada) e "Comunicar o time" (mesmo dia). Se a reposição for "Substituição de membro", notificar o RH |
| Encerramentos · Conversa realizada | Tarefas das semanas 1, 2 e 4 (clima) e notificar o RH (distrato e acessos) |
| Encerramentos · Acompanhamento | Esperar 28 dias e notificar o RH para concluir |
| Onboarding · Preparação | Tarefa "Completar a Ficha do membro", com prazo no dia anterior ao Dia 1 |
| Onboarding · Ancoragem | No Dia 15: cobrar o planejamento das 2 entregas. No Dia 30: tarefa do Alinhamento 1 |
| Onboarding · Imersão / Mar Aberto | No Dia 60 / Dia 90: tarefa do alinhamento |
| Leituras · Aguardando leitura | No "Prazo da leitura": mover para "Leitura atrasada" |
| Finalistas · Aguardando parecer | No "Prazo do parecer": mover para "Parecer atrasado" |

Algumas decisões do app que diferem do texto da especificação:

- **Plano terminado sem os resultados:** o item de encerramento **não** é criado por robô. O app mostra a sugestão, e o item nasce em Rascunho só se a liderança decidir seguir (3.5). Com isso, nenhum rascunho fica parado sem dono.
- **Membro e onboarding:** quando o RH cadastra o membro pelo app, o item de Onboarding em Preparação já é criado junto.
- **Dia 90:** quando o alinhamento final é registrado com continuidade confirmada, o app move o membro para Ativo.

Ainda sem robô nem código, a decidir:

- **Criação da leitura ao concluir a tarefa "Entrega":** precisa do modelo de tarefa e de um processo de negócio nas tarefas.

## 7. Trava do encerramento no servidor (4.1) — webhook de saída

A tela confere os registros antes de enviar (`dominio.verificarRegistros`). A especificação exige que o servidor confira de novo, para cobrir uma solicitação que chegue por outro caminho: o formulário do Bitrix, um item criado direto no kanban ou um item arrastado de estágio. Quem faz isso é a função `api/eventos.js` na Vercel (regra em `lib/trava-encerramento.js`), e não um processo de negócio, porque o designer de processos não consegue contar feedbacks ligados a um plano.

Como funciona:

- **Item novo vindo de fora do app** (em Rascunho e sem autor, como o formulário grava): a função preenche a origem ("Formulário da coordenação") e o solicitante (quem criou), e liga o item ao membro pelo Responsável. Depois confere os registros:
  - se passou, o item vai direto para "Enviada ao RH" e o RH é avisado;
  - se não passou, o item vai para "Bloqueada", com o motivo.
- **Item em "Aguardando coordenação", "Enviada ao RH" ou "Em análise"** sem "Liberação excepcional do RH": a função confere de novo. Se não passar, o item volta para "Bloqueada", com o motivo em "Motivo do bloqueio" e um comentário no histórico. Quem pediu recebe um aviso.
- **As regras são as da tela:**
  - "Resultados abaixo do acordado" e "Desalinhamento de perfil" exigem um plano em "Resultados não atingidos", com os feedbacks SCI de abertura e de encerramento.
  - "Reestruturação da área" e "Fim do prazo previsto no contrato" exigem a justificativa do fluxo abreviado.
  - "Situação grave ou urgente" segue sem bloqueio.
- **Avisos:** nunca vão para o membro nem para quem está em `GP_EXCECOES_IDS`, e nunca trazem o conteúdo dos registros.
- **Rascunhos:** os rascunhos do app e os itens a partir de "Aprovada" não são tocados.

Para ligar:

1. Em **Aplicativos → Recursos para desenvolvedores → Outros → Webhook de saída**, crie um webhook com:
   - o endereço `https://gestao-pessoas-bice.vercel.app/api/eventos`;
   - os eventos **ONCRMDYNAMICITEMADD** (item de processo inteligente criado) e **ONCRMDYNAMICITEMUPDATE** (item atualizado).
2. Copie o **token de aplicação** que o Bitrix mostra e grave na Vercel, em Settings → Environment Variables, como `BITRIX_EVENTO_TOKEN`. A função recusa chamadas sem esse token.
3. Confirme que `BITRIX_WEBHOOK_URL`, `GP_AVISAR_IDS` e `GP_EXCECOES_IDS` estão gravadas (são as mesmas da seção 3) e faça um Redeploy.
4. Para testar, crie no kanban de "Encerramentos de contrato" um item com Motivo "Reestruturação da área", sem justificativa, e mova para "Enviada ao RH". Em até um minuto, o item deve voltar para "Bloqueada" com *"Registre a justificativa do fluxo abreviado."*

O Bitrix manda o evento de qualquer processo inteligente do portal. A função ignora todos que não são de "Encerramentos de contrato", e a própria gravação dela não entra em repetição: depois que ela move o item, o evento seguinte já não tem nada a fazer.

A aprovação da coordenação pode ser feita de duas formas:

- **Pelo app:** botões "Aprovar" e "Devolver" na solicitação. Quem pediu nunca aprova o próprio pedido: quando a coordenação é a liderança direta, a aprovação vai para o RH.
- **Pela aprovação nativa:** a ação "Aprovar documento" atribuída ao campo "Coordenação responsável".

## 8. Outros itens nativos

- **Avisos ao membro (4.1):** como o Responsável de todo registro é o membro, desligue para ele as notificações de CRM desses processos. Esta é uma validação pendente (veja a tabela 2.7).
- **Modelo de tarefa "Entrega" (3.4):** a liderança é a criadora, o "controle após a conclusão" fica ligado e há o campo "Complexidade".
- **Calendário do Bitrix: não é usado** (04/11/2026, a empresa não usa). As ausências da Agenda são as férias, os day offs e as pausas contratuais que o RH registra em Férias e ausências (seção 11). Os feriados são os nacionais da lei, os de SP e Salvador da Configuração e o calendário que o RH cadastra (seção 11). O atalho "Agendar na agenda" das pendências e o compromisso do O2O na agenda saíram.
- **Painéis do BI Builder (RH e CEO):** o app já tem uma versão própria. O BI Builder entra se o RH quiser os gráficos nativos.
- **Base de Conhecimento:** guias, modelos SCI e o guia de offboarding. Cadastre os links em Configuração.

## 9. E-mail da Ficha do onboarding

Decisão da reunião de 29/10/2026: o novo membro recebe por e-mail a Ficha da função. O Bitrix não tem um método REST que mande e-mail para um endereço qualquer, então o servidor envia pelo SMTP de uma caixa da Amorim (`lib/email.js`). Sem a caixa, o app mostra a Ficha em texto para mandar à mão e o botão "Marcar como enviada".

- **Ficha do onboarding** (`api/ficha.js`): botão no onboarding do membro. Só envia quem o próprio Bitrix deixa ler aquele onboarding (o servidor pergunta ao portal com o login de quem clicou), e nunca o próprio membro.
  - O e-mail leva o escopo, as competências comportamentais, os indicadores, as entregas de cada fase com as datas das conversas dos Dias 30, 60 e 90 e quem acompanha o membro.
  - Nunca leva notas, leituras, resultados ou justificativas.
  - A resposta ao e-mail vai para quem enviou.
  - O item ganha "Ficha enviada ao membro em" e um comentário no histórico.
  - As datas usam os feriados nacionais. Os de SP e Salvador ficam na Configuração do app, que só o navegador lê.

| Variável (Vercel) | Valor |
|---|---|
| `SMTP_HOST` | Servidor SMTP da caixa. Na HostGator, `mail.<domínio>`. No Google Workspace, `smtp.gmail.com` |
| `SMTP_PORTA` | Opcional, padrão 465 (SSL). Use 587 se o provedor pedir STARTTLS |
| `SMTP_USUARIO` | O e-mail completo da caixa que envia |
| `SMTP_SENHA` | A senha da caixa. No Google, uma senha de app, que exige a verificação em duas etapas. É segredo: grave direto na Vercel |
| `EMAIL_REMETENTE` | Opcional: outro endereço de remetente. Muitos servidores só aceitam o próprio login |

Depois de gravar, faça um Redeploy e confira a linha "E-mail: Ficha do onboarding" em Configuração → Rotinas no servidor.

**E-mails dos funis de vagas (77) e de offboarding (79):** saíram do app em 30/10/2026. O usuário configura nas regras de automação de cada funil, no próprio Bitrix. Use o robô **"Enviar e-mail para o funcionário"**, com o destinatário **"Criado por"** (quem pediu, que é quem cria o card pelo app) e uma caixa do RH conectada como remetente. Coloque o robô na etapa de entrada e em cada etapa que deve avisar. O robô "Enviar e-mail" comum manda para o cliente do negócio, e esses cards não têm cliente: ele não serve (corrigido em 05/11/2026). Nos textos, os campos entram como `{=Document:UF_CRM_OFF_MEMBRO}`, `{=Document:UF_CRM_OFF_DATA_DES}` e `{=Document:CREATED_BY_PRINTABLE}`. Um robô "Notificação" para o RH na entrada é opcional. Desde 04/11/2026 o formulário do app já avisa o RH e a coordenação quando cria o card, e o próprio Bitrix avisa o RH quando o card passa para ele: o robô de notificação na entrada ficou opcional. Os campos `UF_CRM_RV_ULT_AVISO` e `UF_CRM_OFF_ULT_AVISO`, que serviam de controle aos e-mails do app, não são mais usados: podem ficar ou ser apagados. Em 03/11/2026 as listas "Justificativa" (`UF_CRM_OFF_MOTIVO`) e "Será necessária nova contratação?" (`UF_CRM_OFF_REPOSICAO`) trocaram de opções: robô com condição numa opção antiga precisa ser refeito. O webhook de saída da seção 7 não precisa dos eventos de negócio (ONCRMDEAL*): se chegarem, são ignorados.

## 10. Reunião de 29/10/2026: o que muda no Bitrix

O relatório da reunião (`Relatório.docx`) mudou o escopo do app. O que precisa de configuração no portal:

1. **Processo novo "1:1 mensais"** (o 1:1 do mês, a conversa breve) e o campo "Ficha enviada ao membro em" no Onboarding. **Criados em 03/11/2026** por `tools/provisionar.js`, com um webhook de administrador que tem o escopo `userfieldconfig` (o do servidor não tem). O processo é o `entityTypeId 1134`, filho do Membros e incluído na solução "Gestão de Pessoas". O app acha o processo pelo título, sem reimportar a configuração. **Falta dar as permissões da seção 4 ao processo novo**: até lá, só administradores leem e gravam nele.
2. **Esteira "HR \| Offboarding" (funil de negócios 79)**, criada em 29/10/2026 por `amorim-api/offboarding-bitrix/criar-funil.js`:
   - etapas: Nova solicitação, Aguardando coordenação, Em análise (RH), Aprovada, Conversa realizada, Pós-encerramento, Concluída (ganho) e Cancelada (perda);
   - os campos `UF_CRM_OFF_*` seguem, desde 03/11/2026, o formulário "Solicitação de Encerramento de Contrato" da Luciele. São as perguntas dela, um campo por pergunta (justificativa, feedbacks formais e anexos, sucessor, nova contratação, riscos), mais a data efetiva e o motivo de saída, que só o RH preenche. Os campos da primeira versão sem pergunta no formulário (`OFF_PAPEL`, `OFF_CONTRATO`, `OFF_PLANO`, `OFF_APOIO_RH`, `OFF_ULT_AVISO`) ficaram no portal, fora do formulário e do card;
   - os negócios novos ficam com o RH como responsável.
3. **Formulários de vaga e de encerramento no próprio app (04/11/2026).** Pedido do usuário: os dois formulários saíram do Bitrix e são feitos dentro do app, com as mesmas perguntas (`src/js/52-formularios.js`):
   - **Recrutamento → "Solicitar vaga"**: a Solicitação de Contratação (o antigo formulário CRM 259). O card nasce no funil 77, em "Nova solicitação". O app preenche quem pede pelo login (e-mail, nome, departamento, setor e coordenação).
   - **Offboarding → "Solicitar encerramento"**: a Solicitação de Encerramento de Contrato da Luciele. O card nasce na esteira (funil 79), e o app copia para a **timeline do card** o histórico do membro: os feedbacks SCI, os 1:1 mensais e os planos de melhoria (quando há). O membro é escolhido na equipe, e a área, a coordenação, a liderança e o cargo vêm preenchidos.
   - **A regra dos 2 registros** (desempenho abaixo da média ou incompatibilidade com a função) conta os feedbacks SCI de desenvolvimento do app mais os arquivos anexados. A liderança não envia sem os registros; o RH pode enviar mesmo assim, com confirmação. Na esteira, os cards criados pelo app (origem `gestao-pessoas`, com o item do Membros em `ORIGIN_ID`) contam os feedbacks SCI do membro.
   - **Diferenças em relação aos formulários do Bitrix:** a pergunta "sem sucessor nem previsão de nova contratação" aparece com as duas condições (o Bitrix só aceitava uma); "Riscos" ganhou a opção "Nenhum desses pontos", que deixa o campo vazio no card (a pergunta da Luciele é obrigatória e não tinha essa saída).
   - **Não precisa mais:** o script do console (`amorim-api/offboarding-bitrix/form-console.txt`) e os links em Configuração → Links. O formulário CRM 259 pode ser desativado em CRM → Formulários, para não haver duas entradas.
   - **Permissões:** seção 4 (funis 77 e 79).

   As solicitações do fluxo anterior do app (processo "Encerramentos de contrato") ficam na aba Offboarding só para consulta; um rascunho antigo é enviado pelo formulário novo.
4. **Alerta vermelho do RH:** o menu mostra quantas solicitações novas aguardam o RH no Recrutamento (vagas em "Nova solicitação" no funil 77) e no Offboarding (cards em "Nova solicitação" no funil 79 e solicitações do fluxo anterior do app em "Enviada ao RH"). O alerta some quando o card sai da primeira etapa.
5. **Robôs da seção 6 que deixaram de valer:**
   - "Planejar as 2 entregas" (Dia 15 do onboarding): o onboarding não cria mais tarefas;
   - os de "Evidências" do Ciclo: a avaliação de desempenho saiu do app até 2027;
   - "Leituras · Aguardando leitura": as entregas do onboarding são avaliadas direto na avaliação do mês.

   O Ciclo trimestral continua: é nele que fica o O2O (o antigo "1:1 do trimestre").

## 11. Férias e ausências, feriados do RH, notificações e aniversário (04/11/2026)

Pedidos do usuário de 04/11/2026, com base no PDF "Políticas de Férias e Ausências Programadas" do RH. As regras ficam em `src/js/53-ferias.js`.

1. **Estrutura:** dois processos novos, "Gestão de Pessoas · Férias e ausências" e "Gestão de Pessoas · Feriados". Um administrador cria pelo app: Configuração → "Criar ou completar a estrutura". Até lá, o app mostra o aviso no topo e a tela de férias diz o que falta. Depois, dê as permissões da seção 4. A função "Membros" para todos os funcionários é opcional.
2. **Férias e ausências:** desde 05/11/2026, o pedido e a aprovação ficam no app. O usuário pediu: "não apenas no e-mail, mas no app, principalmente para a liderança e o RH aprovarem e ficar registrado para o RH quais colaboradores estarão ausentes". De 04/11 a 05/11 tudo ficava no e-mail, e o RH registrava a ausência aprovada.
   - **Pedir (qualquer pessoa):** em "Pedir férias ou ausência", a pessoa escolhe o tipo, lê as regras e marca que leu.
     - **Férias de PJ e associação:** seguem o protótipo do RH (item 8).
     - **Day off, pausa contratual e férias de CLT e estágio:** o app confere o pedido com a política: antecedência, 12 meses de contrato, day off no mês do aniversário e longe de feriado e das férias, pausa de até 7 dias. Nas férias de CLT e estágio, a duração e a divisão seguem a lei, e o RH confere. O que não bate não trava: vira "ponto fora da política", e a pessoa justifica.
   - **"Enviar o pedido"** grava o pedido na tabela "Férias e ausências", na etapa "Aguardando o RH", com a pessoa como responsável. O pedido leva a liderança direta, as regras lidas, a cobertura, a justificativa e os pontos fora da política. O RH e a liderança direta recebem o aviso no Bitrix e no sino.
   - **A ordem é a da política: o RH autoriza primeiro, e depois a liderança valida** (as palavras do protótipo do RH, desde 06/11/2026).
     - O RH autoriza ou devolve em até 3 dias úteis (5 na pausa contratual). Autorizado, o pedido vai para "Aguardando a liderança".
     - A liderança valida ou devolve em até 2 dias úteis (5 na pausa). Validado, o pedido vai para "Aprovada" e entra na Agenda da equipe.
     - Na devolução, o motivo é obrigatório e vai para quem pediu. A data volta a ficar livre na equipe.
     - Nas férias, o RH e a liderança veem uma conferência antes de decidir: contrato desde quando, início depois dos 12 meses, conflito com outro pedido da equipe (com o nome e quem pediu antes) e a autorização do RH.
     - Sem liderança direta, ou quando a liderança direta é a própria pessoa do RH que aprova, a aprovação do RH já fecha o pedido.
     - O prazo vencido fica em vermelho.
     - O número no menu "Férias e ausências" é o que espera quem está vendo: os pedidos aguardando o RH, para o RH, e os aguardando a confirmação, para a liderança. A fila do RH, no Início, também lista os pedidos.
   - Quem pediu cancela enquanto o pedido está em andamento, e o RH e a liderança recebem o aviso.
   - Depois de gravar, o app mostra o e-mail que a política pede (para hr@amorimlawfirm.com, com cópia para a liderança direta), já com a frase de que o pedido está no app. É um complemento: a pessoa pode ajustar o texto, enviar e fechar.
     - **"Enviar pelo e-mail do Bitrix"** manda pela caixa do Bitrix de quem pede (a Amorim usa o e-mail do Bitrix, pedido do usuário de 04/11/2026). O e-mail fica nos enviados dela, e o pedido guarda "E-mail ao RH enviado em".
     - Sem a permissão de gravar na tabela (função "Membros", seção 4), o app explica e oferece mandar o pedido só por e-mail.
   - O envio usa o REST 3.0 (`mail.mailbox.senders` e `mail.message.send`, chamados por `fetch` em `/rest/api/` com o token da sessão; o portal responde com CORS aberto). **O aplicativo precisa do escopo `mail`**: em Desenvolvedores → Outros → aplicativo local Gestão de Pessoas, marque "E-mail (mail)" e salve. Sem o escopo, sem caixa conectada ou com recusa do Bitrix, o app explica, e **"Abrir o e-mail do Bitrix"** copia o texto e abre a tela de escrever do Bitrix (`/mail/message/new`) sobre o app. "Copiar" continua como reserva. O Gmail e o e-mail do computador saíram.
   - **Registrar direto (o RH):** para uma ausência combinada fora do app, o RH usa "Registrar ausência" (pessoa, tipo, primeiro e último dia, observação).
     - O item nasce direto na etapa "Aprovada", com a pessoa como responsável, e a pessoa e a liderança direta recebem o aviso.
     - O RH também edita esse registro.
     - O RH exclui qualquer item, pedido ou registro, e a exclusão avisa as duas.
     - O app separa o pedido do registro direto pelo campo "Regras lidas em": só o pedido feito no app tem esse campo.
   - **Acompanhar:**
     - O RH vê todos os pedidos e todas as ausências.
     - A liderança e a coordenação veem os da equipe.
     - O membro vê os seus.
     - Só a etapa "Aprovada" entra na Agenda da equipe.
   - Não há saldo de dias por ano corrido. Desde 06/11/2026, as férias de PJ e associação contam os 23 dias por ciclo (item 8).
   - O Gmail, o e-mail do computador e o "Já enviei" não voltaram: o e-mail sai pela caixa do Bitrix e o envio fica anotado sozinho.
3. **Feriados:** o RH cadastra o calendário de cada ano em Agenda da equipe → Editar feriados. O cadastro começa pela lista oficial (nacionais da lei, mais os locais de SP e Salvador da Configuração). Depois o RH marca o que não vale ("não considerar", vira dia útil), exclui ou acrescenta (recesso, por exemplo), para todos ou só para quem segue SP ou Salvador. Um ano cadastrado substitui a lista oficial naquele ano, nos prazos do app, nos pedidos de day off e na agenda. O calendário do Bitrix não é lido.
4. **Notificações:** o sino no topo do menu mostra os pedidos e os registros dos últimos 30 dias para quem vê:
   - os pedidos de férias e ausências e cada decisão: o pedido avisa o RH e a liderança direta; a autorização do RH avisa a liderança (que valida) e quem pediu; a validação avisa o RH e quem pediu; a devolução avisa quem pediu (05/11/2026, palavras de 06/11);
   - as ausências registradas direto pelo RH (a própria pessoa e a liderança direta);
   - solicitações de vaga (RH e coordenação do setor) e de encerramento de contrato (RH);
   - finalistas para avaliar e o calendário de feriados atualizado.

   As notificações saem dos próprios registros, sem nada guardado à parte, e o "lido" é de cada pessoa (`gp_notif_visto` no BX24.userOption). Cada evento também sai como aviso do Bitrix (im.notify).
5. **Link do card depois de enviar (vaga e encerramento):** quem pede entra como observador do card. Ao enviar, o app mostra o link do card na pipe (abrir ou copiar), e o mesmo link vai no aviso do Bitrix para quem pediu, para o RH e para a coordenação. Na aba Recrutamento, cada vaga da lista abre o card. Com "Ler: Próprios" no funil, o observador abre o card mesmo depois que ele passa ao RH (a ajuda do Bitrix diz que o observador vê o card quando a função tem leitura); confira no primeiro envio real.
6. **Altura do app dentro do Bitrix:** o app cresce até a altura do conteúdo e encolhe quando a página é menor. O menu termina logo depois dos itens, o painel lateral ocupa a área visível da tela, com os botões à vista, e o aviso rápido aparece perto do clique (`modoBitrix` e `ajustarAltura` em `60-ui-base.js`).
7. **Aniversário:** cada pessoa cadastra o seu em Perfil, na Agenda ou na tela de férias. A data vem preenchida quando o perfil do Bitrix já tem. Ela é gravada no próprio perfil do Bitrix (`user.update`, escopo `user`), de onde a agenda já lia. O app mostra só o dia e o mês.
8. **Férias pelo protótipo do RH (06/11/2026).** O protótipo é `Solicitacao_Ferias_Amorim.html`. O usuário aprovou estes pontos, inclusive os que mudam o PDF: a divisão 7 + 16, o início em qualquer dia da semana e a escolha da semana de férias coletivas por pessoa.
   - **Para quem:** contratos PJ e de associação, e quem não tem contrato no cadastro. CLT e estágio seguem a lei, como antes.
   - **Ciclo:** de novembro a outubro. O formulário mostra o ciclo em que ainda dá para pedir, e os dois quando os dois servem.
   - **Abertura:** o pedido abre com **10 meses de contrato**. A primeira data possível é a mais tardia entre o dia seguinte aos **12 meses** e **hoje + 60 dias**.
     - A data do contrato é o "Ingresso" do cadastro do membro. Sem ele, vale a data de cadastro no Bitrix.
     - Confira o ingresso de cada membro: com a data errada, a pessoa é barrada.
   - **Os 23 dias:** de uma vez, 7 + 16 ou 8 + 15, escolhidos no pedido.
     - Dá para pedir um período agora e o outro depois. O app sabe o que falta: quem pediu 8 tem os 15 pela frente.
     - Pedidos devolvidos ou cancelados não contam.
     - Cada período fica dentro do ciclo.
   - **Datas:** a pessoa escolhe o início numa lista, e o fim sai sozinho.
     - Os períodos começam em **qualquer dia da semana**.
     - A lista já marca o que não pode: a semana de férias coletivas da pessoa, outro pedido dela e o que a equipe já reservou.
   - **Semana de férias coletivas:** são duas semanas de segunda a sexta, a do Natal e a seguinte, a do Ano Novo (no ciclo 2026/27, 21/12 a 25/12 e 28/12 a 01/01).
     - Cada pessoa escolhe a sua no pedido: metade da equipe tira cada semana.
     - A escolha vira um item da tabela, com o campo "Semana de férias coletivas" marcado, e passa pela mesma autorização e validação.
     - Não conta nos 23 dias e é **exceção à regra da equipe**.
   - **Regra da equipe:** duas pessoas com a mesma liderança direta não tiram férias ao mesmo tempo, e a data fica com quem pediu primeiro.
     - O membro só lê os próprios pedidos no CRM. Por isso o formulário busca as datas da equipe em **`api/membro.js`** (era `api/ferias-equipe.js`), que lê pelo webhook e devolve só os períodos e a situação, sem nomes.
     - Antes de gravar, o app lê as datas de novo. Se o servidor não responder, usa o que o login enxerga e avisa que o RH confere.
     - Se dois pedidos cruzarem mesmo assim, a conferência do RH mostra quem pediu antes.
   - **Agenda de férias** (Férias e ausências → "Agenda de férias", para o RH e as lideranças): mostra o ciclo inteiro.
     - Números: fora nos próximos 14 dias, aguardando o RH, aguardando a liderança e aprovadas.
     - Filtro por equipe (o setor principal no Bitrix).
     - Linha do tempo por pessoa, com as semanas coletivas marcadas.
     - A lista de todas as solicitações.
   - **Para ligar:**
     - Rode "Criar ou completar a estrutura": ela cria o campo "Semana de férias coletivas". Sem o campo, a escolha da semana fica desligada, com o aviso.
     - Na Vercel não entra variável nova: a rota usa o `BITRIX_WEBHOOK_URL` (escopos crm, user e department).
     - O projeto passa a ter 11 funções em `api/`. O plano Hobby da Vercel aceita até 12.
9. **Texto novo do RH para a seção de férias (25/11/2026).** O RH mandou o texto ("Regras gerais" e "Como solicitar"), e o app passou a seguir o que ele diz. Isso muda três pontos do item 8.
   - **Texto:** as regras das férias aparecem por blocos, com as palavras do RH (`F.POLITICA["Férias"]` e `F.POLITICA.comoSolicitar`), no formulário e em "Políticas de Férias e Ausências". O day off continua com o texto e o fluxo de 04/11.
   - **Fluxo:** as férias não passam mais pelo RH. O app confere o pedido e o manda direto para a **liderança direta** ("Aguardando a liderança"), que valida em até **2 dias úteis contados do pedido**. Sem liderança direta no Bitrix, o pedido vai ao RH. O e-mail ao RH saiu das férias ("todas as solicitações pelo aplicativo"). O day off segue igual: o RH autoriza, depois a liderança, com o e-mail. Os pedidos de férias feitos antes de 25/11 terminam o caminho antigo.
   - **Segunda-feira:** os períodos de PJ e associação começam sempre numa **segunda-feira**, o que desfaz o "qualquer dia da semana" do item 8. A lista de datas só traz segundas. CLT e estágio seguem a lei.
   - **Períodos bloqueados:** a liderança com equipe direta bloqueia períodos de alta demanda em Férias e ausências → "Períodos bloqueados da sua equipe".
     - O bloqueio é um item da tabela com o campo novo **"Período bloqueado pela liderança"** marcado, sem tipo, já em "Aprovada". A liderança é a responsável e também a liderança direta.
     - Quem tem essa liderança direta não pede férias no período. A equipe vê só as datas, como "Bloqueado pela liderança", sem o motivo (`api/membro.js`).
     - O bloqueio não é ausência: fica fora da agenda e dos avisos.
     - Quem bloqueou e o RH tiram o bloqueio. Pedidos feitos antes do bloqueio não mudam, e a conferência de quem valida mostra que caem nele.
   - **Semana coletiva:**
     - É uma preferência. Quando mais da metade da equipe escolhe a mesma semana, a conferência da liderança mostra quem tem prioridade, que é quem tem mais tempo de contrato.
     - A escolha abre na **primeira segunda-feira de outubro** do ano do Natal; antes disso, o formulário não a oferece.
   - **Formulário (pedido do RH do mesmo dia):**
     - Saiu o "Seu modelo de contrato". Sem contrato no cadastro, valem as regras da política.
     - A ordem passou a ser: os 23 dias, o que a equipe já reservou, o **Calendário** e a semana coletiva. O "Ciclo" virou "Calendário", com os 12 meses marcados.
     - A semana coletiva traz a observação do RH: "A escolha do período desejado não garante a aprovação da solicitação. Em caso de empate, terá prioridade de escolha o membro com maior tempo de contrato."
   - **Para ligar:** rode "Criar ou completar a estrutura", que cria o campo do bloqueio. Sem ele, o cartão avisa e não deixa bloquear.


## 12. Revisões semanais: o alinhamento pelo WhatsApp no card do membro (04/11/2026)

Pedido do usuário: guardar a revisão semanal de cada membro, ligando o app de gestão semanal (repositório AmorimGlobal/app-gestao-semanal, `https://app-gestao-semanal.vercel.app`) ao Gestão de Pessoas.

1. **O que é guardado:** as respostas de cada pessoa ao alinhamento semanal pelo WhatsApp. Os liderados respondem de sexta até segunda 07h, e as lideranças na segunda. Fica um item por pessoa e por semana na tabela do CRM **"Gestão de Pessoas · Revisões semanais"**, filha de Membros, com estes campos:
   - a semana (a sexta-feira da semana de trabalho);
   - "Respondeu como" (membro ou liderança);
   - as perguntas e respostas;
   - quantas foram respondidas;
   - quando foi guardada;
   - a chave no app semanal.

   No app, aparece no card do membro, na aba **Semanal**.
2. **Por que todo dia:** o app semanal só guarda o ciclo atual e apaga as respostas quando começa o ciclo seguinte (às sextas, para os liderados). A rotina das 6h (`api/sincronizar.js`) guarda todo dia, antes do ciclo novo, e o botão **Configuração → Revisões semanais → Buscar agora** (`api/semanal.js`, só o RH e os administradores) faz o mesmo na hora.
3. **Como lê:** pelas rotas do painel do próprio app semanal (`/api/status` e, por liderança, `/api/respostas` e `/api/respostas-liderados`). O app semanal não foi alterado. Ele não informa a data de cada resposta, então a semana segue o calendário dele: as respostas que estão lá são as do ciclo mais recente, que começa às 8h de sexta (liderados) ou de segunda (lideranças). A mesma resposta da semana anterior não vira semana nova. A lógica está em `src/js/56-semanal.js` e `lib/semanal-servidor.js`.
4. **Quem é quem:** a pessoa do Bitrix é achada pelo celular do perfil (DDD e os 8 últimos dígitos, com ou sem o 9). Sem telefone, vale o nome completo e, depois, o primeiro e o último nome, quando só uma pessoa bate. Quem não for achado aparece no resultado do "Buscar agora", para o RH conferir o celular no perfil ou o nome no app semanal. O telefone nunca vai para o Bitrix.
5. **Quem vê:** a pergunta 2 é "Casos sensíveis". A tabela segue as permissões dos outros registros da equipe (seção 4): a liderança, a coordenação e o RH veem, e o membro não vê.
6. **Para ligar:**
   - um administrador cria a tabela em Configuração → "Criar ou completar a estrutura";
   - dá as permissões da seção 4;
   - clica em "Buscar agora" antes do ciclo novo de sexta.

   Na Vercel nada muda: o endereço padrão já é o do app semanal. `SEMANAL_URL` troca o endereço, e `SEMANAL_TOKEN` vai como "Authorization: Bearer" quando o app semanal pedir senha (ver o item 7).
7. **Atenção: o app semanal está aberto.** O painel e as rotas `/api/*` dele não pedem login nem senha. Quem tiver o endereço lê as respostas e os WhatsApps de todo mundo, e consegue começar um ciclo (que manda WhatsApp para todos) ou apagar as respostas (`/api/reset-semana`). Conferido no código e no endereço publicado em 04/11/2026. A correção é no app semanal: exigir um token nessas rotas e passar o mesmo valor em `SEMANAL_TOKEN` aqui.


## 13. Solicitação de promoção (05/11/2026)

Pedido do usuário: "aqui devia ter algo de solicitar promoção também, já que possui a aba Carreira no perfil de cada um". Pedem a **liderança direta e a coordenação**. **A coordenação e o RH aprovam.** O formulário foi elaborado no app, porque não havia modelo do RH, e **os cards caem no mesmo funil da requisição de vagas** (77).

1. **Onde se pede:** Recrutamento → **"Solicitar promoção"** (ao lado de "Solicitar vaga") ou a aba **Carreira** do card do membro. Cada pessoa vê os membros ativos de que é a liderança direta ou a coordenação. Membro em encerramento fica de fora, e cada membro tem no máximo uma solicitação em andamento.
2. **O formulário** (`52-formularios.js`, `formPromocao`), em 4 seções:
   - **Membro e posição atual:** o cargo e área e o nível vêm do card do membro. Abaixo do membro aparece um resumo:
     - o tempo de casa;
     - a última movimentação na Carreira;
     - o próximo nível do último O2O;
     - os registros no app;
     - o aviso de plano de melhoria em andamento.
   - **Proposta:**
     - o nível proposto, da lista da Arquitetura de Cargos da Configuração;
     - a senioridade e o cargo novos, se mudam;
     - a data sugerida;
     - se vem com reajuste salarial, e o reajuste sugerido.
   - **Justificativa e evidências:**
     - por que agora;
     - os resultados dos últimos 6 a 12 meses;
     - as responsabilidades do novo nível que a pessoa já assume;
     - as competências que se destacam, do glossário da Configuração;
     - o que desenvolver.
   - **Impacto e comunicação:**
     - como ficam as atividades atuais e, se forem redistribuídas ou for preciso contratar, como fica a operação;
     - se a pessoa já sabe;
     - observações.

   O app não deixa enviar nível abaixo do atual, proposta em que nada muda, nem data no passado.
3. **O card:** fica no funil 77, com o título "Promoção · Nome".
   - Tem os 28 campos `UF_CRM_PR_*` (`20-schema.js`, `CAMPOS_PROMOCAO`), todos texto, data ou pessoa, sem lista.
   - É restrito, e a origem é o item do Membros.
   - Na timeline entra o histórico do membro (planos de melhoria, O2O, 1:1 mensais e feedbacks SCI) e, por cima, o pedido inteiro.
   - **As promoções não contam como vagas:** ficam fora da lista de vagas, do tempo de preenchimento e do painel.
4. **A aprovação segue as etapas do funil:**

   | Etapa | Na promoção | Responsável pelo card |
   |---|---|---|
   | Nova solicitação | aguarda a coordenação | a coordenação do membro |
   | Em análise | aguarda o RH | o responsável do funil (Configuração → Parâmetros) |
   | Vaga preenchida (ganha) | aprovada | não muda |
   | Reprovada | não aprovada, pela coordenação ou pelo RH | não muda |
   | Cancelada | cancelada no funil | não muda |

   - A solicitação já nasce em "Em análise" quando a própria coordenação pede, ou quando o membro não tem coordenação na estrutura.
   - A decisão é dada no app, na tela da solicitação (Recrutamento → a solicitação). O comentário é obrigatório para não aprovar.
   - Cada decisão grava os campos de decisão, a etapa, o novo responsável e um comentário na timeline.
   - O app acha as etapas pelo nome ("Em análise", "Reprovada") e, sem ele, pela posição. Por isso dá para renomear "Vaga preenchida" para algo como "Concluída" sem mexer no app.
5. **Aprovada pelo RH:** o RH confirma a data em que a promoção vale. Com a caixa marcada (padrão), o app atualiza o card do membro: o nível, a senioridade e a linha "AAAA-MM-DD · de X para Y · promoção aprovada pelo RH" na aba Carreira. O cargo do perfil do Bitrix não muda sozinho.
6. **Avisos:** saem pelo Bitrix (com o link do card) e pelo sino.
   - Quem decide recebe o pedido.
   - Quem pediu, a liderança direta e a coordenação recebem cada decisão que não foi delas.
   - **O membro nunca é avisado pelo app:** a conversa fica com a liderança.
7. **Para ligar:**
   - Um administrador clica em Configuração → **"Criar ou completar a estrutura"**. Isso cria os 28 campos de negócio e põe as seções "Promoção: …" no layout do card do funil 77.
     - No mesmo layout, os campos da vaga (`UF_CRM_RV_*`) passam a aparecer só quando preenchidos, para o card de promoção não mostrar a vaga vazia.
     - Sem os campos, o formulário avisa e não envia.
   - Ajuste as permissões do funil 77 (seção 4).
   - Os robôs de e-mail do funil 77 usam `UF_CRM_RV_EMAIL`, que fica vazio no card de promoção, então não mandam e-mail sobre promoções. Já um robô de notificação ao RH na entrada avisa também das promoções.

## 14. Revisão de Progresso (05/11/2026)

Pedido do usuário: "implemente o Revisao_de_Progresso_Prototipo.html". É o protótipo do RH, com as matrizes v1.2 de 04/11/2026. A avaliação acontece em ciclos que o RH abre em junho e novembro, nesta ordem:

1. autoavaliação do membro;
2. avaliação da liderança direta e avaliação 360°;
3. calibração do RH;
4. devolutiva da liderança;
5. retornos do RH.

O protótipo traz a matriz inteira de 40 cargos (KPIs e competências). Os nomes dos cargos estão na planilha `Template_Revisao_de_Progresso_v1.2.xlsx`, que não veio junto. Por decisão do usuário, o app segue sem a planilha: o RH dá nome aos cargos em Configuração.

### 1. Para ligar

1. Um administrador abre Configuração → **"Criar ou completar a estrutura"**. Isso cria:
   - as 5 tabelas do CRM do item 2;
   - o campo "Cargo na matriz da Revisão de Progresso" no Membros.
2. Em Configuração → **"Revisão de Progresso: nomes dos cargos"**, dê nome aos 40 códigos (C01 a C40).
   - Três já vêm com o nome do protótipo: C04 Estágio em SDR, C05 SDR e C06 Analista de Pós-vendas.
   - Para reconhecer cada cargo, veja os KPIs em Revisão de Progresso → **Matrizes dos cargos**.
   - Os nomes ficam na configuração do app, que só um administrador do Bitrix grava.
3. No cadastro de cada membro (Minha equipe → membro → **Editar cadastro**), escolha o **cargo na matriz**. Membro sem cargo fica fora do ciclo, e a tela do RH mostra quem está nessa situação.
4. Dê as permissões do item 3.
5. Na Vercel não entra variável nova. A 360° usa as variáveis que já existem:
   - `BITRIX_WEBHOOK_URL`, com os escopos crm, user e department;
   - `GP_AVISAR_IDS`: o primeiro ID vira o responsável pelas respostas;
   - `GP_CEO_IDS` e `GP_EXCECOES_IDS`: a CEO e quem está fora do app não entram na 360°.

   A rota nova é `api/revisao360.js`.
6. O RH prepara e abre o ciclo em Revisão de Progresso → **"Preparar a abertura do ciclo"**. O botão "Abrir ciclo" só libera com as 3 conferências marcadas. A última delas é a demonstração do anonimato pela TI (item 5).

### 2. As tabelas

| Tabela do CRM | O que guarda | Responsável pelo item |
|---|---|---|
| Revisão · Ciclos | período, prazos de cada etapa, quem participa, regras da 360° e dos retornos, mensagem às lideranças | o RH |
| Revisão · Avaliações da liderança (filha de Membros) | KPIs e competências do cargo, ajustes, itens novos, conclusão, perguntas de decisão, calibração do RH, PDI e promoção | **a liderança que avalia**: o membro nunca é dono do item |
| Revisão · Autoavaliações (filha de Membros) | as 5 respostas do membro | o membro |
| Revisão · Respostas 360° (sem vínculo com ninguém) | as 8 afirmações, os textos, a relação (Superior ou Par), o modo e a área da pessoa avaliada | o RH; gravada pelo webhook |
| Revisão · Retornos (filha de Membros) | o que chega ao membro: a devolutiva, as metas, a ciência, o retorno do RH sobre os pares e a data da conversa sobre os liderados | **a liderança que avalia, até a conversa de devolutiva; o membro, depois** (desde 18/11/2026: com "Próprios", o membro não lê no CRM o que ainda não foi conversado) |

As respostas longas ficam em JSON num campo de texto. O formulário muda com o cargo e não cabe em campos fixos. As chaves do JSON são os nomes dos campos do protótipo (`kpi_1_nivel`, `comp_2_evidencia`, `pdi_1_acao`…).

### 3. Permissões (CRM → Configurações → Permissões)

| Tabela do CRM | Membros | Liderança | Coordenação | RH |
|---|---|---|---|---|
| Revisão · Ciclos | Ler: Todos | Ler: Todos | Ler: Todos | Todos |
| Revisão · Avaliações da liderança | **Nenhum** | Ler, Adicionar e Editar: Próprios | Ler: Departamento e subdepartamentos. Adicionar e Editar: Próprios | Todos |
| Revisão · Autoavaliações | Ler, Adicionar e Editar: Próprios | Ler: Departamento e subdepartamentos | Ler: Departamento e subdepartamentos | Todos |
| Revisão · Respostas 360° | **Nenhum** | **Nenhum** | **Nenhum** | Ler e Editar: Todos. **Sem Adicionar** |
| Revisão · Retornos | Ler e Editar: Próprios | Ler, Adicionar e Editar: Departamento e subdepartamentos | Ler, Adicionar e Editar: Departamento e subdepartamentos | Todos |

Regras que valem para as 5 tabelas:

- **Exportar e Importar: Nenhum para todas as funções**, inclusive o RH. O protótipo pede a exportação bruta bloqueada, e o app não tem exportação da Revisão.
- **Respostas 360°:** só o webhook grava, e o RH só lê e descarta (etapa "Descartada", para uma resposta de teste). Ninguém mais tem acesso.
- **Membros:** recomendamos dar "Ler: Próprios" também na tabela Membros. Assim o app sabe o cargo da pessoa e se ela participa. Sem isso, o app deixa a pessoa responder a autoavaliação mesmo assim, e a liderança acha a resposta pelo responsável.

O CRM não tem um nível "só liderados diretos". Por isso:

- O app mostra a cada liderança só a equipe direta.
- O app só mostra a autoavaliação à liderança **depois** que ela envia a própria avaliação.
- O rascunho de fora do ciclo não aparece para o RH.

Quem tem "Departamento e subdepartamentos" ou "Todos" ainda consegue abrir esses itens direto no CRM. Esse limite é do Bitrix, não do app.

### 4. Como funciona no app (menu → Revisão de Progresso)

- **RH:**
  - **Abertura do ciclo:** ciclo e período, prazos de cada etapa, quem participa (todos, sem estágios ou áreas escolhidas, e os membros fora deste ciclo), as regras da 360° e dos retornos, as 3 conferências e a mensagem às lideranças.
    - A tela lista cada membro com o cargo e a liderança direta, para a conferência.
    - Ao abrir, quem participa e as lideranças recebem um aviso no Bitrix.
  - **Calibração:** para cada avaliação enviada, o RH registra se houve ajuste de nível, a data, o motivo e a evidência. A liderança recebe o aviso para fazer a devolutiva. O RH também pode **devolver** a avaliação para revisão, com o motivo.
  - **Retornos:** na tela de cada membro, o RH escreve o retorno sobre os pares, em temas, e registra a data da conversa sobre os liderados. O membro lê em "Seus retornos", só depois da conversa de devolutiva com a liderança.
  - **Cargo na matriz:** "Trocar cargo" em cada linha da lista do ciclo e no topo da revisão do membro ("Definir cargo" para quem está fora do ciclo por falta de cargo). Grava no cadastro do membro, o mesmo campo de Minha equipe → Editar cadastro. Se a avaliação já foi enviada, ela continua com o cargo antigo; se está em rascunho, o app avisa que os KPIs e as competências mudam.
  - **Relatório 360°:** traz as médias de cada afirmação por pessoa avaliada e relação.
    - Só aparecem grupos com o mínimo de respostas definido na abertura.
    - Abaixo do mínimo, o grupo entra junto na área ou fica de fora, conforme a regra escolhida.
    - Os comentários só aparecem com o mínimo de comentários, em ordem alfabética, sem autor.
    - **Cada abertura do relatório fica registrada** no histórico do item do ciclo (quem e quando).
  - **Encerrar o ciclo:** depois disso, a liderança não envia mais avaliações e a 360° fecha.
- **Liderança direta:** na lista da equipe, clique no liderado.
  - **Etapa 1, avaliação:** com o ciclo fechado, só dá para salvar rascunho. Com o ciclo aberto, o rascunho entra no ciclo e o envio ao RH fica liberado.
    - O contador no rodapé mostra o que falta.
    - Cada KPI e cada competência tem "Ajustar" e "Não se aplica neste ciclo". Dá para incluir até 2 KPIs e 2 competências.
    - O RH recebe o registro do que mudou.
    - A situação frente ao nível mínimo aparece sozinha.
  - **Etapa 2:** a autoavaliação do membro, liberada só depois do envio da etapa 1.
  - **Etapa 3, devolutiva:** liberada depois da calibração, em dois tempos (18/11/2026, pedido do usuário: "esse feedback não pode ser solto imediatamente, e sim após ser dado verbalmente").
    - **Preparar a devolutiva:** a conversa (pontos fortes e de desenvolvimento), as metas, o PDI e a promoção. Fica salva só com a liderança e o RH; a avaliação continua "Calibrada" e a lista mostra "Devolutiva preparada · falta a conversa".
    - **Conversa feita: liberar ao membro:** depois da conversa, a liderança confirma e informa a data (não pode ser depois de hoje). Só então a conversa, as metas e o retorno do RH sobre os pares aparecem em "Seus retornos", o item passa ao membro e ele recebe o aviso para confirmar a ciência. Também dá para preparar e liberar de uma vez, marcando "Já conversei" no formulário.
    - O PDI (até 3 ações) e a indicação de promoção ficam só com o RH.
- **Coordenação:** acompanha as equipes que coordena. Lê as avaliações enviadas, mas não as perguntas de decisão nem o PDI, e não edita.
- **Todos que participam**, inclusive o membro, que agora vê "Revisão de Progresso" no menu:
  - a **autoavaliação**: 5 perguntas, rascunho e envio. Depois de enviada, não se edita mais.
  - a **360°** dos superiores e dos pares:
    - superiores: o imediato e, quando ele é uma supervisão, quem está acima dela (cargo com "supervis" no Bitrix);
    - pares: a mesma liderança direta, inclusive entre lideranças;
    - liderados diretos: só o link para a Revisão formal;
    - a resposta é anônima ou identificada. Dá para pular uma pessoa. O app avisa quando o grupo é pequeno.
  - **"Seus retornos":** depois da conversa de devolutiva, o que foi combinado, com a confirmação de ciência ("ciência, não concordância"), e o retorno do RH sobre os pares; para quem lidera, a conversa sobre os liderados. Antes da conversa, a linha diz "Depois da conversa" e nada aparece.
- **Avisos** pelo Bitrix e pelo sino:
  - a abertura do ciclo;
  - as avaliações a enviar;
  - a calibração concluída, com a devolutiva a fazer;
  - a devolutiva registrada, com a ciência a confirmar;
  - a ciência confirmada;
  - a avaliação enviada ao RH.

  Os avisos nunca levam o conteúdo das avaliações.
- **Robôs:** não precisa de nenhum.

### 5. Anonimato da 360°: como funciona e como a TI demonstra

- O navegador nunca grava na tabela "Revisão · Respostas 360°", e as pessoas nem têm acesso a ela. A resposta vai para `api/revisao360.js`, que:
  - confere quem responde pelo token da sessão;
  - confere se o ciclo está aberto, se a parte da 360° foi liberada e se a relação existe na estrutura do Bitrix;
  - confere os valores da escala;
  - **grava pelo webhook**.
- No item gravado:
  - O Bitrix registra como autor o **dono do webhook**, e o responsável é o RH.
  - "Quem respondeu" só é preenchido na resposta **identificada**.
  - O item não tem vínculo com o card de ninguém.
- A rota não escreve nos logs da Vercel quem respondeu, nem quando dá erro.
- O "já respondi" fica guardado com a própria pessoa (preferência do usuário no Bitrix, `gp_360_<ciclo>`), só com os IDs de quem ela já avaliou ou pulou, sem o conteúdo.
- O rascunho da 360° ("Salvar para depois") fica só no navegador da pessoa e é apagado no envio.
- **Demonstração da TI** (conferência 3 da abertura):
  1. Com um ciclo de teste aberto, responda uma 360° anônima.
  2. Abra o item em CRM → "Revisão · Respostas 360°" e confira que o autor é o dono do webhook e que "Quem respondeu" está vazio.
  3. Abra o Relatório 360° no app e confira o comentário "Relatório 360° aberto…" no histórico do item do ciclo.
  4. Tente exportar a tabela pelo CRM: deve estar bloqueado.
  5. Mova a resposta de teste para "Descartada".
- **Limites conhecidos:**
  - O servidor sabe quem chama no momento da gravação, para conferir a relação, mas não guarda.
  - Quem tiver acesso aos registros de chamadas da Vercel e do Bitrix poderia, em tese, cruzar horários.
  - Quem apagar as próprias preferências pode responder a mesma pessoa de novo.
  - Em grupos pequenos, o app avisa quem responde e não mostra o grupo sozinho no relatório.

### 5.1 Ciclo de teste (18/11/2026)

Para o RH e a TI testarem o ciclo inteiro antes do de verdade: Revisão de Progresso → Abertura do ciclo → **Abrir um ciclo de teste** (só aparece sem ciclo aberto).

1. Marque as pessoas e confira o cargo na matriz de cada uma (vem preenchido; para quem não tem, escolha um). O que mudar fica gravado no cadastro do membro, como no ciclo de verdade. Com o teste aberto, o cargo ainda pode ser trocado em "Trocar cargo", na lista de participantes.
2. Os prazos já vêm curtos (de amanhã a 5 dias) e podem mudar em "Editar prazos e regras".
3. Só as pessoas marcadas recebem o aviso, veem a autoavaliação e entram na 360°. A liderança de fora do teste (a CEO, por exemplo) não avalia ninguém e não recebe nada; quem está fora vê só "O RH está testando".
4. No teste, o relatório 360° usa mínimo de 1 resposta, então ele **não é anônimo para o RH**. As conferências da abertura não são pedidas.
5. No fim, **Encerrar e apagar o teste**: o ciclo e os registros dele vão para a etapa de descartados e somem das telas. O ciclo de verdade só abre depois disso.

Exemplo do primeiro teste: Fernando (membro), Mathias (a liderança dele) e Luciele (RH). Mathias avalia Fernando; Fernando faz a 360° do Mathias; Mathias e Luciele, que têm a mesma liderança, se avaliam como pares; a Luciele calibra e dá os retornos. Na devolutiva, o Mathias prepara, conversa com o Fernando e só então clica em "Conversa feita: liberar ao membro": antes disso, Seus retornos do Fernando fica vazio.

### 5.2 Entrega por anexo e ajustes do RH (23/11/2026)

O RH adaptou o primeiro ciclo para receber as avaliações **em arquivo**. Os formulários do app ficam para quando o RH revisar (2027). Pedidos e o que mudou:

1. **Campos novos (falta criar no portal):** um administrador abre Configuração → **"Criar ou completar a estrutura"**. Sem eles, o app avisa "Falta o campo do arquivo no Bitrix" e não deixa enviar.
   - "Encerramento das entregas" (`UF_CRM_<typeId>_ENCERRAMENTO`) em Revisão · Ciclos;
   - "Avaliação em arquivo" / "Autoavaliação em arquivo" (`…_ANEXOS`, arquivo múltiplo) em Revisão · Avaliações da liderança, Revisão · Autoavaliações e Revisão · Respostas 360°.
2. **Abertura do ciclo:** o RH escolhe "Como as avaliações chegam": em arquivo (padrão, `regras.entrega = "anexos"`) ou pelos formulários do app. No modo por arquivo:
   - **Datas:** pede a abertura e o **encerramento das entregas**. As pessoas veem só essas duas datas, no lugar dos prazos de cada etapa. A autoavaliação e a avaliação da liderança vão até o encerramento; os prazos internos (calibração, devolutivas, retornos) ficam para o RH.
   - **Modelos:** os links dos modelos de cada categoria (autoavaliação, lideranças, pares, liderados), por exemplo um arquivo no Bitrix Drive com acesso para a empresa. Cada pessoa vê "Baixar o modelo".
   - **Sem cargo na matriz:** o cargo na matriz não é exigido, e a conferência das matrizes sai da lista para abrir.
3. **No início da Revisão, o membro vê o cartão "Avaliação 360º"**, com o texto do RH e três categorias:
   - **Faça sua autoavaliação:** o arquivo vai para o item da autoavaliação (responsável = o membro), pelo navegador.
   - **Avalie suas lideranças** e **Pares:** cada pessoa tem o botão Anexar. O arquivo vai pelo servidor (`api/revisao360.js`), como a resposta da 360°: na anônima, o item e o arquivo não têm autor. O app avisa para tirar o nome do arquivo e conferir as propriedades do documento, porque o Word e o Excel gravam o autor.
   - **Colegas da área:** em Pares, além de quem tem a mesma liderança direta, dá para escolher outro colega da mesma área. Ficam de fora quem está acima ou abaixo na cadeia de liderança.
4. **A liderança** anexa a avaliação de cada liderado em "Sua equipe direta" (Anexar avaliação). A avaliação vai direto para "Enviada ao RH", e o RH é avisado. A autoavaliação do membro fica liberada para a liderança depois do envio, como antes.
5. **O RH** vê o que chegou na revisão de cada membro (cartão "Entregas", com "Abrir no Bitrix") e as avaliações 360° em arquivo no Relatório 360° (por pessoa avaliada, com o modo de cada uma). Os arquivos ficam no card de cada item do CRM. As respostas só com arquivo ficam fora das médias.
6. **"Ver os formulários"** (Revisão de Progresso, só RH e administrador): os formulários do app como cada pessoa os vê, sem gravar nada (autoavaliação, 360° sobre a liderança e sobre um par, avaliação da liderança por cargo, resumo da devolutiva).
7. **Retornos ao membro desligados** (`R.RETORNOS_AO_MEMBRO = false`). O RH quer garantir a segurança antes de algum membro receber algo que não deveria.
   - O membro não vê "Seus retornos" nem recebe aviso de devolutiva ou de ciência.
   - O item de retornos fica sempre com a liderança.
   - O botão da liderança vira "Registrar a conversa".
   - Para religar, troque a constante e publique.
8. **Guia de preenchimento:** saiu "O PDI e a seção Promoção ficam só com o RH. Depois da conversa, o membro confirma a ciência no app dele". Em "Como ler os níveis", "Comportamento" virou "Competência".
9. **Abrir sem avisar** (pedido do usuário, mesmo dia): na abertura, "Ao abrir, avisar agora quem participa e as lideranças" vem desmarcado. Sem marcar, o ciclo abre em silêncio (`regras.silencioso`):
   - nenhuma notificação do Bitrix e nada no sino nem no número do menu, inclusive pelos envios (autoavaliação, avaliação da liderança, calibração);
   - o RH continua vendo no sino as avaliações que chegam;
   - quem abrir o app já vê a Revisão de Progresso: o silêncio é só dos avisos.

   Na tela do ciclo, "Avisar as pessoas" manda o aviso de abertura e grava `regras.avisadoEm`. Daí em diante, tudo avisa normalmente. Ciclos abertos antes (o de teste) não têm a regra e avisam como antes.

10. **Ajustes do RH depois do primeiro uso (24/11/2026, lançamento em 27/11):**
    - **Tela principal mais simples:** no topo, o ciclo com a abertura e o encerramento, sem o cartão repetido. Depois vem um cartão só, "Avaliação 360º", com o contador de entregas ("3 de 9 enviadas") e as categorias: autoavaliação, lideranças, pares e, para quem lidera, **"Avalie seus liderados"**. O "Sua equipe direta" saiu: os liderados entram no cartão, cada um com Anexar ou Enviada. A coordenação não vê mais as equipes que coordena nessa tela.
    - **Liderança acima:** a CEO passa a ser avaliada por quem se reporta a ela (`R.avaliavelComoLideranca`). Ela continua sem avaliar ninguém e fora da lista de quem participa. No ciclo de teste, só quem está no teste.
    - **Sem matrizes e sem formulários na tela:** no ciclo por anexo, somem os botões "Matrizes dos cargos" e "Ver os formulários", o "Trocar cargo"/"Definir cargo", o código do cargo ("C06 · …") e a escala dos níveis. Na abertura, a coluna mostra o cargo do Bitrix. O teste não pede mais o cargo na matriz. As telas continuam no app para 2027.
    - **RH:**
      - O "Encerrar e apagar o teste" e o "Avisar as pessoas" aparecem num aviso no topo da tela principal.
      - O botão do topo passou a se chamar "Abertura do ciclo", como no guia.
      - Quem tem o papel de RH, mas está em outra visão, recebe a dica de trocar em "Ver como".
      - Abaixo do próprio cartão vem o "Acompanhamento do RH": números, a lista com busca e, por pessoa, "Autoavaliação" e "Avaliação da liderança" em verde quando chegaram.
      - Quem tem a CEO como liderança aparece com "Liderança: CEO".
      - O "Relatório 360°" virou "Avaliações 360° recebidas" e, sem respostas por formulário, mostra só os arquivos.
    - **Revisão de um membro:** só o ciclo, a liderança direta e as entregas. A devolutiva aparece depois da calibração.

Fora da Revisão, no mesmo pedido:

- **O2O sem esperar o RH** (`dom.janelaO2O`): o registro abre sozinho no primeiro dia útil de cada trimestre e fica aberto por 14 dias corridos. Em Feedbacks → O2O, quem não tem o item do RH ganha "Registrar O2O", que cria o item do trimestre já com o registro. A liderança cria esse item, com a permissão "Criar e editar: Do departamento" da seção 4. Quem já tem o item do RH segue como antes, agora também com "Registrar O2O" ao lado de "Agendar". A próxima janela é de 04/01 a 17/01/2027.
- **Offboarding:** "desligamento" virou "encerramento" nos textos, no formulário de encerramento e no nome do CSV. O rótulo do campo `UF_CRM_OFF_DATA_DES` no Bitrix ("Data limite para o desligamento") só muda no editor do card do funil 79.
- **Férias e ausências:** a pausa contratual saiu das opções e da política na tela. Os pedidos antigos dela continuam com as regras e os prazos.

### 6. Pendências do protótipo

- **Estágios:** o formato da avaliação segue pendente de validação jurídica (Lei 11.788/2008). Na abertura, o RH pode escolher "Todos, exceto estágios".
- **Nomes dos cargos:** quando a planilha v1.2 chegar, basta preencher os nomes em Configuração. Se a matriz mudar, rode `node tools/revisao-matriz.js <protótipo.html>` para gerar `src/js/57-revisao-matriz.js` de novo.
- **Promoção:** a Revisão só **indica** a elegibilidade. A promoção em si segue pela solicitação da seção 13, no funil 77, como o protótipo pede ("liga ao pipeline do Plano de Carreira · decisão da CEO").
- **Retorno à CEO e ao RH:** fica registrado nas regras do ciclo (consultoria externa, ou a CEO dá ao RH e a consultoria dá à CEO). Esse retorno acontece fora do app.

## 15. Políticas internas, relatório do trimestre e acesso no app (27/11 e 30/11/2026)

1. **Políticas internas (27/11/2026; desde 07/12/2026 o menu só abre a base de conhecimento do Bitrix, veja a seção 18):** a lista ficava em Configuração → Cadastros → "Políticas internas", uma linha por item (`Categoria | Título | link`; `# Grupo` abre um grupo). Ela não fica no código porque o repositório é público. Os PDFs do Google Drive abrem dentro do app. Um arquivo restrito no Drive pede acesso a quem não tem permissão.
2. **Relatório do trimestre (30/11/2026):** saiu do app em 02/12/2026. O RH passou a receber o relatório por um formulário do Google. O link "Documento do relatório do trimestre" saiu da Configuração.
3. **Acesso no app (30/11/2026):**
   - **Campo:** novo campo "Acesso no app" (`PAPEL_APP`, lista Membro/Liderança) na tabela Membros. Um administrador cria em Configuração → "Criar ou completar a estrutura".
   - **Uso:** depois disso, o RH marca cada pessoa em Minha equipe → membro → Editar cadastro. Vazio vale a estrutura do Bitrix.
   - **Permissão:** não muda nenhuma permissão no CRM. Quem vira liderança no app só enxerga a equipe que a estrutura e o campo "Liderança direta" lhe dão, e os registros que o próprio login lê.
4. **Revisão de Progresso (30/11/2026):** fica só com o RH e as lideranças até nova ordem (`PARA_MEMBROS` em `src/js/58-revisao.js`). Quem é só membro não vê o item no menu nem recebe os avisos dela no sino. A exceção (02/12/2026) são as pessoas que o RH põe num ciclo de teste: enquanto o teste está aberto, elas veem a Revisão.

## 16. Saldo de pausa remunerada e avisos de expiração (01/12/2026)

Mensagem do RH de 01/12/2026: "a partir do momento em que o contrato completa 12 meses, o membro passa a ter mais 12 meses para usufruir dos 30 dias de pausa remunerada. Caso os dias não sejam utilizados dentro desse prazo, eles expiram". O membro recebe um aviso quando faltam 6 meses e outro quando faltam 3, só com os dias ainda não usados.

1. **Como o app calcula** (`src/js/53-saldo.js`):
   - **Saldo em aberto:** o app não tem as férias de antes dele existir. Por isso o RH informa no cadastro de cada pessoa quantos dias ela ainda tem e até quando valem. Os 16 da mensagem do RH ("não tiraram tudo em 2026") valem até 30/06/2027.
   - **Anos de contrato:** a cada aniversário de contrato a partir de 01/12/2026 (pela data de ingresso do Membros), o app soma 30 dias, que valem até a véspera do aniversário seguinte.
   - **Desconto:** as férias aprovadas descontam primeiro do saldo que expira antes. Do saldo do RH, só descontam as registradas depois da conferência, porque as anteriores o RH já descontou. De um ano de contrato, só as que começam dentro dele. Day off não desconta; a semana de férias coletivas desconta.
2. **Onde aparece:**
   - **Cada pessoa:** em Férias e ausências, "Sua pausa remunerada". O membro, que não lê o Membros, recebe pelo servidor (`api/membro.js`, `o: "saldo"`).
   - **RH:** Férias e ausências → **Saldos**. Lista todos, do que expira primeiro ao último, com "Editar saldo" e "Colar a lista do RH" (uma pessoa por linha, "Nome: 9 dias", e um prazo para todos).
3. **Avisos:** saem pela rotina das 8h (`lib/avisos.js`), como notificação do Bitrix ao próprio membro. A regra é a mesma dos avisos da 4.4: o marco que cai num fim de semana sai no dia útil seguinte. A CEO, quem está fora do app e quem está em encerramento não recebem. Para os saldos de 2026, o primeiro aviso sai em 30/12/2026 e o segundo em 30/03/2027.
4. **Para ligar:**
   - **Campos:** um administrador roda Configuração → "Criar ou completar a estrutura". Isso cria em Membros os campos `SALDO_DIAS`, `SALDO_ATE` e `SALDO_EM`.
   - **Saldos de 2026:** depois disso, o RH (ou a TI) lança os 16 saldos em Saldos → "Colar a lista do RH".
   - **Escopo `im` no webhook (obrigatório para os avisos):** o webhook de entrada da Vercel (`BITRIX_WEBHOOK_URL`) precisa ter o escopo **`im`** ("Chat e notificações"). Em 01/12/2026 ele tinha só `crm`, `department`, `user`, `imbot` e `im.import`, e a notificação de teste voltou `insufficient_scope`. Ou seja, **nenhum aviso do servidor estava chegando**: nem os avisos da 4.4, nem o aviso ao RH do Relatório do trimestre. Para corrigir, edite o webhook no Bitrix, marque "Chat e notificações" e salve. O endereço não muda.


## 17. Movimentações: entradas, saídas, promoções e salário num lugar só, só para o RH (03/12/2026)

Pedido do usuário para o RH (Luciele): uma ferramenta única com as entradas, as saídas, as promoções, as alterações salariais e as outras mudanças de cada pessoa. Fica no menu "Movimentações", só na visão RH (`src/js/59-movimentacoes.js` e `src/js/69-ui-movimentacoes.js`).

1. **De onde vem cada coisa:**
   - **Entradas e saídas:** o funil de negócios **HR | CONTRATOS (categoria 7)**, que tem um card por contrato. O app lê a etapa, a data de entrada, a data de saída, o tipo e o motivo da saída, a forma de vínculo e o salário (ou a bolsa auxílio, no estágio). Nunca lê CPF, RG, endereço, estado civil nem os dados da faculdade. O app não cria nem encerra contratos.
   - **Etapas:** a etapa perdida do funil conta como saída. As etapas do Academy e as canceladas ficam fora.
   - **Promoções:** as aprovadas pelo app no funil 77 (seção 13).
   - **O resto:** o RH registra em "Registrar movimentação": promoção, alteração salarial, mudança de vínculo, mudança de função ou área, ou outra. O registro fica na tabela do CRM nova "Gestão de Pessoas · Movimentações", filha de Membros.
2. **Quem é quem:**
   - **Como os cards se juntam:** pelo título, que é o nome da pessoa. Quem saiu e voltou tem dois cards e aparece uma vez só.
   - **Ligação com o Membros:** primeiro pelo campo novo "Card no HR | CONTRATOS (ID)" (`NEGOCIO_CONTRATO`, em Membros). Com o campo vazio, a ligação é pelo nome.
   - **O que não casou:** a aba Pessoas lista os cards em andamento sem pessoa no app e as pessoas ativas sem card. Quase sempre é o nome escrito diferente no Bitrix. O RH resolve em Movimentações → a pessoa → "Ligar card".
3. **Registro completo (03/12/2026, depois do primeiro uso):**
   - **Várias mudanças de uma vez:** um registro muda nível e senioridade, função ou área, vínculo e salário juntos. O tipo (promoção, alteração salarial...) só classifica e marca o que costuma mudar, e o RH marca o resto em "O que muda". Cada grupo marcado mostra o valor atual da pessoa, que dá para corrigir, e o novo.
   - **Salário pelo valor ou pelo %:** o RH digita o valor novo ou o % de reajuste, e o app calcula o outro. A tela mostra a diferença por mês e o valor por extenso que vai para o card.
   - **Nível da lista:** o nível novo sai da lista de Configuração → Cadastros → Níveis. Numa promoção, o app sugere o nível seguinte, e "Outro" deixa digitar. Sem a lista, o campo é de texto.
   - **Documentos:** o aditivo, a carta de promoção ou outro documento vão anexados ao item (até 5 por vez, 10 MB cada). "Documentos", na linha do tempo, abre o item no Bitrix, onde ficam os arquivos.
   - **Editar:** um registro feito pode ser corrigido. O card e o cadastro do membro só mudam se o RH marcar isso na correção, e a aba Carreira não ganha linha nova.
   - **Filtros:** Ativos, Saíram e Todos, com a contagem, nas duas abas.
4. **O que "Registrar movimentação" grava:**
   - **Tabela Movimentações:** um item com tipo, vigência, o antes e o depois de cada grupo marcado, salário anterior e novo, motivo, observações, documentos, o card do contrato e quem registrou. Os primeiros itens, de antes do registro completo, guardavam a mudança em "De" e "Para"; o app continua lendo esses itens e, ao editar, passa para os campos novos.
   - **Card do HR | CONTRATOS:** o valor atual, no formato que o funil já usa (salário com o valor por extenso; no estágio, a bolsa auxílio) e a forma de vínculo. A timeline do card recebe um comentário com o que mudou e o % do reajuste.
   - **Membros:** nível, senioridade, função, modelo de contrato e a linha da aba Carreira. **O salário nunca vai para o Membros**, porque as lideranças leem essa tabela.
   - **Opções:** a gravação no card e a no Membros são caixas do formulário, marcadas por padrão no registro e desmarcadas na correção.
   - **Excluir:** apagar uma movimentação não desfaz o que foi gravado no card nem no Membros.
   - **A entrada:** o card guarda o vínculo de hoje. Quando a pessoa mudou de vínculo pelo app, a linha do tempo mostra a entrada com o vínculo de antes da primeira mudança.
5. **Permissões (à mão, em CRM → Configurações → Permissões):**
   - **Tabela Movimentações:** só o RH, com "Todos". Liderança, Coordenação, Membros e CEO ficam com "Nenhum", porque a tabela tem salário.
   - **Funil 7 (HR | CONTRATOS):** o RH precisa de **Ler e Editar com "Todos"**. O app lê os cards com o login de quem usa e grava o valor novo no card. As lideranças não precisam de nada no funil 7 para o app, e não devem receber, porque o card tem salário e dados pessoais.
   - **No app:** só a visão RH vê o menu e a rota; as outras visões veem "As movimentações ficam só com o RH". O servidor (`lib/contexto-servidor.js`) não lê a tabela.
6. **Para ligar:**
   - Um administrador roda Configuração → "Criar ou completar a estrutura", que cria a tabela Movimentações e o campo `NEGOCIO_CONTRATO` em Membros. Com a tabela criada antes do registro completo, rodar de novo cria os campos novos (nível, senioridade, função e vínculo de antes e de depois, e Documentos). Sem eles, a tela consulta e avisa que o registro precisa da estrutura.
   - O funil fica em Configuração → Cadastros → "Funil de contratos" (padrão 7).
   - Sem a tabela, a tela mostra as entradas, as saídas e as promoções, e avisa que o registro precisa da estrutura.

## 18. Ajustes do RH antes de mandar o app às lideranças (07/12/2026)

1. **Políticas internas:** o item do menu abre a base de conhecimento do Bitrix (`/knowledge/politicasinternas/`) em outra aba, para todas as visões. A tela do app e a lista da Configuração saíram.
2. **Feedback SCI:**
   - Todos os campos são obrigatórios, inclusive os combinados.
   - Os combinados vão para o membro: ao clicar em "Registrar e enviar combinados", ele recebe um aviso do Bitrix com eles. Se a liderança mudar os combinados nas 48 horas de edição, o membro recebe os novos. O feedback inteiro continua no Perfil dele ("Meus feedbacks"), como desde 18/11/2026.
   - O aviso sai pelo login de quem registra (`im.notify.system.add`, escopo `im` do aplicativo local). Sem usuário do Bitrix no item do Membros, o app registra e avisa que os combinados não foram enviados.
3. **Início das cobranças, 01/01/2027:** nenhuma obrigação com prazo em 2026 aparece como pendência, atraso, aviso ou dica, nem entra nos indicadores e na situação da equipe. O calendário do 1:1 do mês começa em janeiro de 2027 e o do O2O no 1º trimestre de 2027. A Revisão de Progresso segue as datas dela. Pedidos e aprovações (encerramento, férias, promoção) continuam como estavam.
4. **Agenda da equipe:** a linha do tempo mostra uma coluna por semana, com os feriados, quantas pessoas estão fora, as ausências com as datas e os aniversários.
5. **Revisão de Progresso por formulário (pedido do RH para o ciclo de dezembro):**
   - Em Configuração → "Revisão de Progresso: envio dos anexos por formulário", um administrador preenche o link do formulário do Google, o link do guia de preenchimento, o prazo (dia e hora de Brasília) e, se quiser, troca a mensagem do RH. Salvar liga o envio na hora; apagar o link desliga.
   - Ligado, a aba Revisão de Progresso aparece para todos. Quem não é do RH vê só um quadro com a mensagem, o prazo com o tempo que falta (azul, âmbar a partir de 3 dias, vermelho nas últimas 24 horas), o botão do formulário e o do guia. O sino avisa todos, menos o RH, até o prazo.
   - O RH vê o mesmo quadro no alto da aba e continua com o ciclo do app (por exemplo, para encerrar o ciclo de teste).
   - O guia não fica no app, porque o código é público: suba o PDF no Drive do Bitrix (ou no Google Drive) e cole um link que todos consigam abrir.
6. **Ajustar o saldo de pausa remunerada:** além de Ausências Programadas → Saldos, o RH ajusta o saldo de uma pessoa pelo botão "Ajustar saldo" na ficha dela (Minha equipe) e na tela de cada pedido de férias. O painel mostra o saldo de hoje antes da mudança. Os dias informados são o saldo do RH (com o prazo "usar até") e substituem o anterior; os 30 dias de cada ano de contrato que fecha a partir de 01/12/2026 o app continua somando.
7. **"Férias" virou "Ausências Programadas"** no menu, nos títulos e nos avisos. É só o nome do módulo: a tabela do CRM continua "Férias e ausências" (o app acha a tabela pelo título, então ela não pode ser renomeada), e o tipo do pedido continua "Férias". A CEO passou a ver o módulo, para validar os pedidos do grupo (item 8).
8. **Grupo que não tira férias junto:**
   - Em Configuração → "Ausências Programadas: grupo que não tira férias junto", um administrador adiciona as pessoas e escolhe quem valida. Os nomes ficam só na configuração do app (o código é público). Liga com as duas coisas preenchidas.
   - Duas pessoas do grupo não ficam de férias ao mesmo tempo: a data fica com quem pediu primeiro, como na regra da equipe. A semana de férias coletivas fica de fora, como nas equipes. Quem está no grupo sai da regra da equipe de origem, e os pedidos dela deixam de ocupar as datas dessa equipe.
   - Todos os pedidos de quem está no grupo (férias e day off) nascem em "Aguardando a liderança", com quem valida no lugar da liderança direta, sem o e-mail ao RH. O RH só acompanha: o sino avisa, sem pedir ação. Os períodos que quem valida bloquear valem para o grupo.
   - Se quem valida também estiver no grupo, os pedidos dela seguem o caminho de sempre.
   - As datas já reservadas que o formulário mostra vêm de `api/membro.js`, que lê a configuração (`app.option.get`) com o token de quem pede. Se a leitura falhar, valem as equipes, e o servidor deixa o aviso no log.
   - **Permissão:** quem valida precisa ler e editar os itens das pessoas do grupo na tabela "Férias e ausências" (CRM → Configurações → Permissões). Para a CEO, que chefia o departamento raiz, "Departamento e subdepartamentos" já cobre todos.
9. **Pausa remunerada da equipe (sugestão de 08/12/2026):**
   - Em Ausências Programadas, a liderança e a coordenação veem quantos dias cada pessoa da equipe tem para usar, o que expira primeiro e quando vem o próximo ano de contrato.
   - O número é uma estimativa do app, e cada linha diz se o RH conferiu e quando. Sem conferência do RH, a linha tem a marca "sem conferência do RH" e não mostra "0 dias" ("não informado").
   - **O saldo que o RH confere é o daquele dia:** os anos de contrato que fecharam até a conferência já estão nele, e o app só soma os que fecham depois. Assim o "Ajustar saldo" corrige qualquer número. Sem dias em aberto, salve em branco: fica registrado que o RH conferiu. Na lista colada, "Nome: 0 dias" faz o mesmo.
   - Em Ausências Programadas → Saldos, o RH vê quantas pessoas estão sem conferência.
10. **A situação de cada pessoa no lugar de "0 dias" (pedido do RH de 08/12/2026):** quem agendou e ainda não tirou aparecia com o saldo zerado. Nas listas de Saldos (RH) e da pausa remunerada da equipe (liderança e coordenação), cada pessoa tem uma situação (`S.situacao`, 53-saldo.js), nesta ordem:
    - **De férias:** está de férias hoje (mostra até quando).
    - **Férias agendadas:** tem férias aprovadas que ainda não começaram (mostra o período, e os dias que ainda sobram).
    - **Férias pendentes:** tem dias para usar e nada agendado (mostra os dias e o prazo).
    - **Saldo indisponível:** ainda não completou 12 meses de contrato (mostra a data em que completa).
    - **Férias concluídas:** sem dias para usar, com o saldo conferido pelo RH.
    - **A conferir pelo RH:** sem dias e sem conferência. O app não sabe se a pessoa tirou tudo, então não diz "concluídas". O "Ajustar saldo" (ou "Nome: 0 dias" na lista) resolve.
    - Contam só as férias aprovadas (não o day off, os bloqueios nem as recusadas). A marca "Expira em menos de 6 (ou 3) meses" continua quando há dias perto do prazo. No alto de cada lista, quantas pessoas há em cada situação.
    - Em "Próximas ausências", quem está fora hoje aparece com "De férias" ou "De day off" (era "fora agora", em âmbar).
11. **Fim de ano só com a semana coletiva (pedido do usuário de 08/12/2026):** as 3 últimas semanas do ano (a semana antes da do Natal, a do Natal e a do Ano Novo, de segunda a domingo; em 2026, de 14/12/2026 a 03/01/2027; em 2027, de 13/12/2027 a 02/01/2028) ficam trancadas para as férias comuns, todo ano (`F.fimDeAno`, `F.fimDeAnoQueCruza`).
    - Vale para todos os contratos: no PJ e na associação, as datas de início que cruzam o fim de ano aparecem como "fim de ano: só a semana coletiva"; na CLT e no estágio, o pedido não sai (é erro, não ponto fora da política).
    - A semana coletiva continua valendo. O day off e o registro direto do RH não entram. As férias já registradas nesse período continuam como estão.
    - O calendário do formulário mostra essas semanas riscadas.
12. **Campos sim/não gravados como "N" (achado em 08/12/2026):** o app gravava 1/0, e o `crm.item.*` só aceita "Y"/"N": todo "sim" ficava "N". Uma semana coletiva pedida pelo app (pedido #21, 28/12 a 01/01) e o teste #3 ficaram gravados como férias comuns, e o formulário passou a contar esses 5 dias como parte dos 23 ("Você já pediu os 23 dias"), sem mostrar a escolha da data. Afetava também o "Ocultar o aniversário" (Membros), o "Registro retroativo" (Feedbacks), o "Período bloqueado pela liderança" e o "Considera" (Feriados). Agora `escreverValor` grava "Y"/"N". O que foi gravado antes continua "N" no portal e precisa ser marcado de novo.

## 19. Pedidos do RH de 11/12/2026

1. **Solicitação de vaga: até dois perfis comportamentais.** A pergunta "Qual perfil tem as características mais compatíveis..." aceita marcar um ou dois perfis; marcados dois, os outros ficam desabilitados.
   - O campo antigo `UF_CRM_RV_PERFIL` é de um valor só, e o Bitrix não deixa trocar isso depois de criado. Por isso há um campo novo, `UF_CRM_RV_PERFIS` (lista múltipla, em caixas), que o provisionamento cria e põe no card do funil 77 no lugar do antigo.
   - **Falta no portal:** um administrador roda Configuração → "Criar ou completar a estrutura". Até lá, o app grava o primeiro perfil no campo antigo e manda os dois num comentário da timeline do card ("Perfis comportamentais marcados na solicitação").
2. **Solicitação de promoção:**
   - Só a coordenação pede, e só para os membros que ela coordena (`dom.membrosParaPromover`). Como quem pede já é a coordenação, o card vai direto ao RH. A liderança direta não vê mais o botão; os pedidos antigos continuam na lista.
   - A introdução do formulário é o texto do RH.
   - Saiu a pergunta do reajuste salarial. Os campos `UF_CRM_PR_REMUN` e `UF_CRM_PR_REAJUSTE` ficam no portal, e o detalhe do pedido só mostra a linha "Reajuste salarial" nos pedidos antigos que têm a resposta.
3. **Ficha do membro (Onboarding):** as listas de Supervisão (a Bússola) e Colega de trabalho (o Mapa) mostram só as pessoas da área do membro, sem ele. A área é o primeiro nível abaixo da raiz da estrutura do Bitrix (`dom.areaDaPessoa`, o mesmo dos "colegas da área" da Revisão de Progresso). Um nome já salvo de outra área continua na lista. Sem área (pessoa na raiz ou sem departamento), a lista mostra todos.
4. **Legenda do membro só com a função:** onde o cadastro tem "Setor · Função" (por exemplo, "Vendas e Customer Success · SDR"), a tela mostra só a função ("SDR"): Minha equipe, card e dossiê do membro, Feedbacks e Movimentações (`dom.soFuncao`). O campo no Membros continua com o texto inteiro.
5. **"Modelo de contrato" saiu do card do membro e do dossiê.** Continua em "Editar cadastro", porque as regras de férias usam o contrato.
6. **Ausências Programadas:**
   - **Título:** "Políticas de Ausências Programadas" (a política na tela e o e-mail do pedido).
   - **Day off direto para a liderança:** o mesmo fluxo das férias (`F.estagioInicial`). Nasce em "Aguardando a liderança" e a liderança direta valida em até 2 dias úteis. Sem liderança direta no Bitrix, vai ao RH. O pedido que já estava em "Aguardando o RH" segue com o RH.
   - **As regras do day off travam o pedido:** fora da regra (colado a feriado ou às férias, fora do mês do aniversário, segundo day off de aniversário no ano, antecedência curta), o pedido não sai, nem com justificativa. O formulário mostra o ponto e "O day off só sai dentro das regras", e a justificativa virou "Observação para a liderança" (opcional).
   - **Semana de férias coletivas só com o RH:** nasce em "Aguardando o RH", com a liderança da estrutura no item (no grupo que não tira férias junto, também não vai para quem valida o grupo). A de quem é do RH (Configuração → Papéis) já nasce aprovada. A semana coletiva que estava em "Aguardando a liderança" passa a aguardar o RH: a liderança não decide mais e só recebe o aviso no sino quando o RH aprova ou devolve.
   - **Semanas coletivas** (botão no alto de Ausências Programadas, só na visão RH; `#/ferias/coletivas`): uma linha por pessoa com departamento no Bitrix, menos quem saiu do app, com busca e filtros por área e por semana. O RH marca a semana do Natal ou a do Ano-Novo (ou "Marcar todas" para quem está sem semana) e clica em "Salvar a escala":
     - quem não tem semana ganha um item já aprovado, registrado pelo RH (sem aviso do Bitrix; a pessoa e a liderança veem no sino do app);
     - um pedido de semana coletiva em andamento é aprovado com a semana marcada, e a pessoa recebe o aviso;
     - uma semana já aprovada e trocada muda de data, e a pessoa recebe o aviso.
     O calendário é o do ano até a semana do Ano-Novo passar; depois, o seguinte. Para tirar uma semana registrada, o RH abre a ausência e exclui. Se a gravação parar no meio, salvar de novo grava só o que faltou.
   - **Saldo de pausa remunerada:** a semana coletiva não desconta do saldo que o RH informou, que é o que resta dos 23 dias (a lista de 01/12/2026 trazia 7, 8, 15 e 16). Nos anos de contrato (30 dias), ela continua contando. A semana coletiva sozinha pela frente não faz a situação virar "Férias agendadas"; durante ela, a pessoa aparece "De férias".

## 20. Onboarding acompanhado por lideranças de outra área (17/12/2026)

Pedido do RH: dois membros de um setor ligado direto à área precisavam aparecer no Onboarding de duas lideranças de um setor vizinho, que trabalham com eles, e essas lideranças também avaliam. A estrutura da empresa no Bitrix **não muda**: a equipe e a liderança direta continuam vindo dela.

1. **No app (um administrador do Bitrix):** Onboarding → o onboarding da pessoa → quadro **"Também acompanham"** → **Adicionar** e escolher quem. O ✕ tira. A lista fica na configuração do app (`config.onboardingAcompanham = { <id do onboarding>: [{id, nome}] }`, que só um administrador grava), e nunca no código, porque o repositório é público.
2. **O que o app faz no CRM ao gravar:** deixa **"disponível para todos"** (`opened = Y`) só o item do onboarding, o item do membro no Membros e as avaliações (Leituras de entrega) daquele onboarding. As avaliações registradas depois nascem abertas (`aberto` em 65-ui-onboarding.js). Ao tirar a última pessoa, fecha tudo de novo; o membro só fecha se nenhum outro onboarding dele tiver quem acompanha. Em 17/12/2026 nenhum item dessas três tabelas estava aberto.
3. **Permissão (à mão, uma vez por pessoa):** quem acompanha precisa de uma função na seção "Gestão de Pessoas" com **"Todos abertos"** em Onboarding (Ler, Editar), Leituras de entrega (Ler, Adicionar, Editar) e Membros (Ler, Editar: no Dia 90 o app passa o membro para Ativo), e "Para qualquer etapa" nas três. A função foi feita por script do console, guardado fora do repositório. Como nenhum outro item está aberto, a função não mostra mais nada.
4. **Para quem acompanha, no app:** o onboarding aparece na lista do Onboarding com "você acompanha", e a pessoa completa a Ficha, envia e registra as avaliações como a liderança direta. Não entra na equipe dela (Minha equipe, pendências, avisos das 8h, Agenda): quem recebe as cobranças continua sendo a liderança direta.
5. **Cuidado:** se alguém marcar à mão outro item dessas tabelas como "disponível para todos" no CRM, as pessoas dessa função passam a lê-lo.
