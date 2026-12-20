# Decisões arquiteturais

Registro curto das escolhas que mais afetam a manutenção do projeto.

## ADR-001 — Vite, JavaScript puro e JSDoc

**Decisão:** usar módulos ES nativos, Vite, JSDoc com `@ts-check` e Vitest. Sem framework de UI.

**Por quê:** o objetivo é estudar DOM, estado, IA e desenho de módulos sem adicionar o custo conceitual de um framework. O Vite oferece desenvolvimento rápido e build simples; `tsc -p jsconfig.json --noEmit` verifica os tipos declarados em JSDoc.

**Consequência:** componentes de UI são classes pequenas que criam DOM e emitem chamadas explícitas aos serviços. Tipos existem em tempo de edição/CI, não em runtime.

## ADR-002 — Repositório local atrás de uma interface

**Decisão:** a persistência fica atrás de `InvoiceRepository`, implementada inicialmente por `LocalStorageInvoiceRepository`.

**Por quê:** o conjunto fictício é pequeno, síncrono e precisa apenas sobreviver a recargas. O serviço não deve conhecer `localStorage`.

**Consequência:** trocar por IndexedDB ou API remota exige outro adaptador que cumpra `getAll`, `replaceAll` e `reset`; o restante do código não muda.

## ADR-003 — Duas sessões e duas conversas por contexto

**Decisão:** `ConversationManager` mantém um estado independente para `nfe` e outro para `nfse`, incluindo sessão viva, mensagens, estado de ocupado e confirmação pendente.

**Por quê:** o requisito é que a IA de uma tabela não acesse dados da outra e que a conversa continue ao voltar para a aba.

**Consequência:** trocar de aba é apenas alternar visibilidade; não cria sessão nova nem apaga mensagens. “Nova conversa” age somente no contexto ativo.

## ADR-004 — Tool use nativo em modo open loop

**Decisão:** usar `tools`, `expectedOutputs: [{ type: 'tool-call' }, { type: 'text' }]` e `expectedInputs` com `tool-response` da Prompt API. O modelo devolve chamadas; o app valida, confirma quando necessário, executa e devolve o resultado em uma mensagem `tool-response`.

**Por quê:** é o mecanismo nativo descrito no explainer e evita pedir à IA pequena que invente JSON de comando ou tenha acesso direto ao armazenamento.

**Consequência:** o `ToolLoop` é um módulo próprio, testável com sessões roteirizadas. A execução exige Chrome com a flag de tools do Prompt API habilitada (Chrome 159: `#prompt-api-tool-use`).

## ADR-005 — Confirmação humana para toda escrita

**Decisão:** `create_invoice`, `update_invoice` e `delete_invoice` são marcadas com `mutates: true` e só executam após `resolveConfirmation(contextId, true)`.

**Por quê:** mesmo com dados fictícios, uma IA pode escolher o registro errado. A confirmação é uma pausa determinística entre a proposta e a alteração e demonstra human-in-the-loop no portfólio.

**Consequência:** o `ToolLoop` aguarda uma Promise; a UI mostra um cartão com resumo gerado pelo `summarize(args)` da tool. Se o usuário recusar, o modelo recebe um `LanguageModelToolError` e pode responder de forma coerente.

## ADR-006 — Cálculos e validações no serviço, não no modelo

**Decisão:** o `InvoiceService` recalcula totais, valida tipos, campos obrigatórios, unicidade, campos calculados e regras do contexto. A IA recebe os valores já calculados.

**Por quê:** um modelo pequeno pode errar contas, inventar campos ou preferir atalhos. A fonte de verdade precisa ser determinística.

**Consequência:** campos como `valorTotal`, `valorIss` e `valorLiquido` têm `editable: false`; tentativas de enviá-los são rejeitadas com mensagem clara.

## ADR-007 — Documentação curta, dois `llms.txt`

**Decisão:** cada contexto tem seu próprio `llms.txt` em Markdown, e o prompt de sistema é a política comum + esse documento. O mesmo arquivo aparece no painel “Documentação”.

**Por quê:** o modelo tem contexto menor e é mais fraco; documentos longos gastam orçamento e aumentam a chance de respostas vagas. Também não queremos duplicar a documentação para humano e IA.

**Consequência:** cada `llms.txt` descreve visão geral, campos, tools, regras de decisão e exemplos — sem dados atuais; estes só vêm das tools.

## ADR-008 — Loop com `session.prompt()` e limite de rodadas

**Decisão:** no primeiro corte, o `ToolLoop` usa `session.prompt()` e trata a resposta estruturada em blocos. O limite é seis rodadas.

**Por quê:** a resposta com tools é uma lista de blocos `text`/`tool-call`, mais simples de validar do que misturar streaming estruturado. Também evita apostar em um formato de streaming ainda em evolução.

**Consequência:** a UI mostra status de progresso, mas a resposta final aparece de uma vez. Streaming do texto final fica como evolução depois de o loop estar estável.

## ADR-009 — Histórico reinjetado contém apenas pares bem-sucedidos

**Decisão:** `ConversationStore` salva as mensagens visíveis; ao recarregar, `#buildModelHistory()` inclui apenas pares `user → assistant` sem erro, limitados a 20 mensagens.

**Por quê:** o objeto `LanguageModelSession` não é serializável. Reconstruí-lo com `initialPrompts` é o caminho suportado. Mensagens de erro não devem contaminar o contexto; chamadas internas de tool não são necessárias para a próxima resposta.

**Consequência:** após reload, o modelo continua a conversa em nível de diálogo, mas precisa chamar tools novamente para saber o estado atual dos dados — o que já deve fazer sempre.

## ADR-010 — Markdown sanitizado

**Decisão:** renderizar Markdown com `marked` e passar por `DOMPurify.sanitize` antes de inserir HTML.

**Por quê:** texto vindo do modelo ou de documentação não deve ser confiável como HTML.

**Consequência:** `markdownElement` é a única porta para HTML rico; dados de registro e mensagens do usuário usam texto plano/DOM.

## ADR-011 — Número da nota não é id interno

**Decisão:** o usuário identifica uma nota pelo número. O assistente deve chamar `find_invoice_by_number({ numero })` e usar o `id` devolvido nas tools que exigem id; nunca deve pedir um id ao usuário.

**Por quê:** ids como `nfse-005` são detalhes internos. Pedir esse dado transfere ao usuário uma responsabilidade que a IA pode resolver com uma tool determinística.

**Consequência:** editar ou excluir exige uma correspondência exata. Se a busca não devolver exatamente uma nota, o assistente não deve alterar e deve pedir esclarecimento. A confirmação final com número e cliente continua obrigatória antes de qualquer escrita.

## ADR-012 — Diagnóstico acionável e revalidação

**Decisão:** `PromptService.getCapability()` devolve, além de estado/título/mensagem, uma lista de passos com as flags e configurações a verificar. A interface mostra a lista e um botão de revalidação. Em falha durante uma resposta, o `ConversationManager` chama `getCapability()` novamente e transforma o diagnóstico em Markdown no chat.

**Por quê:** “a IA não funcionou” não é uma instrução útil. Um usuário em navegador gerenciado ou com flag desligada precisa saber exatamente onde olhar e o que habilitar.

**Consequência:** erros conhecidos (modelo bloqueado, tools desligadas, idioma não suportado, falha de download, limite de contexto) têm passos próprios. A validação é reexecutada sem recarregar a página e o polling de disponibilidade só continua enquanto o modelo está em preparação.
