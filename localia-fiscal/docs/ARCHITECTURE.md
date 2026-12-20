# Arquitetura — LocalIA Fiscal

## Visão geral

O projeto tem duas telas independentes que compartilham a mesma infraestrutura. A diferença entre NF-e e NFS-e vive em um **contexto fiscal**: um objeto que descreve campos, regras, defaults, seed, `llms.txt` e textos de interface.

```text
Contexto (nfe | nfse)
        │
        ├── InvoiceService ── LocalStorageInvoiceRepository
        │          ▲
        │          │ (mesmas validações e cálculos)
        │   InvoiceScreen / InvoiceFormDialog
        │
        └── ToolRegistry (6 tools) ── ToolLoop ── ConversationManager
                                                   │
                                            PromptService
                                                   │
                                         LanguageModelAdapter
                                                   │
                                        window.LanguageModel
```

Nenhum componente de interface chama `LanguageModel` diretamente. Nenhuma tool altera o `localStorage` diretamente. O `ConversationManager` é o único que mantém sessões e históricos.

## Módulos

| Arquivo                                        | Responsabilidade                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `src/contexts/*/context.js`                    | Define os campos, status, defaults, cálculos, textos e caminhos de storage de um contexto.                      |
| `src/contexts/*/llms.txt`                      | Documento curto e específico que a IA recebe como parte do prompt de sistema.                                   |
| `src/core/invoice-validation.js`               | Normaliza, valida e calcula os campos de uma nota. É pura e testável sem DOM.                                   |
| `src/core/invoice-filter.js`                   | Filtros comuns (busca sem acento, status, datas, valor) e ordenação.                                            |
| `src/core/invoice-service.js`                  | CRUD e listagem do contexto; garante número único, chama validação e avisa mudanças via evento `change`.        |
| `src/core/local-storage-invoice-repository.js` | Persistência versionada no `localStorage`; popula o seed na primeira leitura e se recupera de JSON inválido.    |
| `src/ai/language-model-adapter.js`             | Isola as APIs globais experimentais (`LanguageModel`, `LanguageModelToolSuccess`, `LanguageModelToolError`).    |
| `src/ai/prompt-builder.js`                     | Junta a política comum (em português) + o `llms.txt` do contexto + data atual.                                  |
| `src/ai/prompt-service.js`                     | Verifica disponibilidade e cria a sessão com histórico, modalidades e tools.                                    |
| `src/ai/tool-registry.js`                      | Registra tools, valida argumentos com um JSON Schema simplificado e converte falhas em resultados estruturados. |
| `src/ai/invoice-tools.js`                      | Define as seis tools de um contexto: schemas, resumos de confirmação e ligação com o `InvoiceService`.          |
| `src/ai/tool-loop.js`                          | Executa o ciclo aberto: prompt → `tool-call` → confirmação/execução → `tool-response` → novo prompt.            |
| `src/ai/conversation-store.js`                 | Salva e carrega mensagens visíveis por contexto no `localStorage`.                                              |
| `src/ai/conversation-manager.js`               | Mantém um estado e uma sessão viva para cada contexto; carrega histórico, controla status e confirmações.       |
| `src/ui/*`                                     | Componentes de DOM sem regra de negócio. Recebem serviços e callbacks por injeção.                              |
| `src/app.js`                                   | Composição: cria serviços, adapter, gerenciador, telas, abas e navegação por hash.                              |

## Ciclo de uma mensagem

1. O usuário envia a mensagem no `AssistantPanel`.
2. `ConversationManager.sendMessage(contextId, text)` adiciona a mensagem do usuário ao estado do contexto e emite `change` para a UI.
3. Se a sessão daquele contexto ainda não existe, `#getSession()` monta um histórico com os pares de sucesso mais recentes (limite de 20 mensagens) e chama `PromptService.createSession()`.
   Nesse caminho, o `PromptService` também registra o callback `monitor(downloadprogress)`; o `ConversationManager` transforma `event.loaded` em um percentual no texto de status.
4. `PromptService` passa ao `LanguageModel.create()`:
   - `initialPrompts`: sistema + histórico;
   - `expectedInputs`: `text` e `tool-response`;
   - `expectedOutputs`: `text` e `tool-call`;
   - `tools`: as seis declarações vindas do `ToolRegistry`.
5. `ToolLoop.run()` chama `session.prompt(text)`.
6. Como `expectedOutputs` contém `tool-call`, a resposta é uma lista de blocos `text` e/ou `tool-call`.
7. Para cada `tool-call`:
   - o `ToolRegistry.validateArguments()` valida o objeto contra o `inputSchema`;
   - se a tool for de escrita, o `ConversationManager` cria uma confirmação pendente e aguarda a decisão do usuário;
   - o `InvoiceService` executa a operação; ele emite `change` e a tabela da tela correspondente é atualizada;
   - o resultado volta ao modelo como `LanguageModelToolSuccess` com JSON em texto, ou `LanguageModelToolError` com a mensagem;
   - todos os resultados do turno são enviados juntos em uma mensagem `user` cujo `content` tem itens `tool-response`.
8. O modelo é chamado novamente. O ciclo repete até não existirem chamadas de tool ou até o limite de seis rodadas.
9. A resposta final em texto é higienizada (inclusive um eventual rótulo `markdown` no começo) e persistida como mensagem do assistente.

Se uma rodada voltar sem texto e sem `tool-call`, o `ToolLoop` repete automaticamente até duas vezes com uma instrução curta; um eventual prefácio antigo não é aceito como resposta final. Se continuar vazia, o `ConversationManager` destrói a sessão, registra uma mensagem de erro (`isError`) e pede para o usuário enviar novamente. A próxima mensagem abre uma sessão nova a partir dos pares bem-sucedidos, sem reinjetar o erro.

O prompt e os dois `llms.txt` proíbem pedir confirmação por texto: o modelo deve chamar `create_invoice`, `update_invoice` ou `delete_invoice` diretamente, e o cartão de confirmação é responsabilidade da interface. Como reforço, se o modelo responder só com um pedido de confirmação sem ter chamado nenhuma tool de escrita, o `ToolLoop` repete até duas vezes com um lembrete explícito para chamar a tool adequada. O texto incorreto de confirmação é descartado antes da nova tentativa.

## Tools e determinismo

As tools de cada contexto são criadas por `createInvoiceToolRegistry({ context, service })` e usam os mesmos descritores de campo que o formulário e a tabela.

| Tool                     | Altera dados? | Argumentos                                                                           | Resultado                                       |
| ------------------------ | ------------: | ------------------------------------------------------------------------------------ | ----------------------------------------------- |
| `list_invoices`          |           não | `query`, `status`, `dateFrom`, `dateTo`, `minAmount`, `maxAmount`, `limit`, `offset` | `{ total, limit, offset, items }`               |
| `find_invoice_by_number` |           não | `numero` exato                                                                       | `{ total, items }` com o `id` de cada resultado |
| `get_invoice`            |           não | `id`                                                                                 | registro completo                               |
| `create_invoice`         |           sim | campos editáveis do contexto                                                         | registro criado                                 |
| `update_invoice`         |           sim | `id`, `changes`                                                                      | registro atualizado                             |
| `delete_invoice`         |           sim | `id`                                                                                 | registro removido                               |

Os schemas usam `additionalProperties: false`, enumerações para status e limites para paginação. O validador de `ToolRegistry` é intencionalmente pequeno: cobre os recursos de JSON Schema usados pelo projeto (objeto, texto, número, inteiro, enum, mínimo, máximo, tamanho, obrigatórios e propriedades extras).

O usuário conhece o **número** da nota, não o id interno. Quando cita, por exemplo, "a nota 5005", o prompt manda chamar `find_invoice_by_number({ numero: "5005" })` e usar o `id` retornado nas tools seguintes. O assistente é instruído a nunca pedir um id ao usuário. Se a busca não devolver exatamente uma nota para o número, ele não deve editar nem excluir; além disso, toda escrita continua passando pela confirmação da interface.

O `InvoiceService` valida de novo antes de persistir. Isso protege contra chamadas diretas da UI e contra argumentos que passem pelo schema mas violem regras de negócio, como desconto maior que produtos + frete ou número duplicado.

## Confirmação de escrita

`create_invoice`, `update_invoice` e `delete_invoice` têm `mutates: true` e uma função `summarize(args)`. O `ToolLoop`:

1. valida os argumentos;
2. pede ao `ConversationManager` uma confirmação com o resumo humano;
3. aguarda `resolveConfirmation(contextId, true | false)`;
4. só então chama o handler da tool;
5. se recusada, devolve `LanguageModelToolError` com “Ação cancelada pelo usuário.” ao modelo.

O cartão de confirmação fica dentro do pop-up do contexto. Se o usuário fechar o pop-up, trocar de aba e abrir de novo, o pedido pendente continua visível e bloqueando aquela conversa; os dados só mudam depois de `Confirmar ação`.

## Conversas: dois estados independentes

Cada `contextId` tem sua própria entrada no `Map` do `ConversationManager`:

```text
messages           lista de mensagens visíveis (user/assistant)
session            objeto vivo do LanguageModel, quando já criado
sessionPromise     criação em andamento (evita duas sessões)
busy               existe uma resposta sendo processada?
status             texto de progresso exibido no painel
pendingConfirmation  tool de escrita aguardando decisão do usuário
```

Ao trocar de aba, o `app.js` apenas alterna `hidden` nas telas e nos painéis. Nenhum estado é apagado. Os dois painéis permanecem montados dentro de um único `<dialog>` e escutam os eventos do manager; fechar o pop-up não cancela uma resposta em andamento. Ao reabrir, o painel do contexto ativo aparece com o estado atualizado.

O botão **Nova conversa** solicita confirmação, destrói a sessão viva quando possível, limpa as mensagens e remove somente a chave de conversa daquele contexto.

## Persistência

Chaves versionadas:

```text
localia-fiscal:nfe:v1          registros fictícios de NF-e
localia-fiscal:nfse:v1         registros fictícios de NFS-e
localia-fiscal:conversation:nfe:v1   mensagens visíveis de NF-e
localia-fiscal:conversation:nfse:v1  mensagens visíveis de NFS-e
```

Ao recarregar:

1. `ConversationStore` lê as mensagens visíveis.
2. A sessão do LanguageModel não é serializável; por isso ela começa nula.
3. No primeiro envio, `#buildModelHistory()` mantém apenas pares `user → assistant` bem-sucedidos, descarta mensagens de erro e limita às últimas 20 mensagens.
4. `PromptService.createSession()` usa esse histórico como `initialPrompts`.
5. Os dados das notas são lidos do repositório e as tools continuam apontando para o serviço atual.

Chamadas internas de tool não entram no histórico reinjetado; apenas o texto visível. O modelo sempre consulta novamente os dados atuais via tools quando precisa de fatos.

## Cálculos e validação

`prepareCreate` e `prepareUpdate` normalizam cada campo pelo tipo do descritor:

- texto: trim, obrigatório, tamanho máximo;
- número: conversão de string, finitude, mínimo/máximo e arredondamento pela precisão;
- data/mês: formato e validade;
- seleção: valor dentro das opções.

Depois o contexto calcula os campos derivados:

- NF-e: `valorTotal = valorProdutos + valorFrete - valorDesconto`;
- NFS-e: `valorIss = baseCalculo * aliquotaIss / 100`; `valorLiquido = baseCalculo - valorIss`.

Campos calculados têm `editable: false` e são recusados em qualquer entrada. O serviço também rejeita número duplicado e erros de regra do contexto (desconto acima de produtos + frete).

## Recuperação de erros

- Argumentos inválidos de tool viram `LanguageModelToolError`; o modelo deve explicar e tentar de novo.
- Erros de domínio (`ValidationError`, `NotFoundError`) também viram erros de tool, não exceções que quebram a conversa.
- Falha ao criar sessão ou ao rodar o loop é capturada pelo `ConversationManager`, registrada no console e transformada em uma mensagem de assistant com `isError: true`.
- Mensagens de erro não entram no histórico reinjetado.
- O `finally` de `sendMessage` sempre limpa `busy`, `status` e `pendingConfirmation` e emite a atualização final.

## Diagnóstico acionável

`PromptService.getCapability()` não devolve apenas um rótulo: cada estado problemático traz `title`, `message` e uma lista `steps` com caminhos e flags exatos.

| Estado           | Diagnóstico e ação                                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `unsupported`    | Lista o que verificar quando `LanguageModel` não existe: Chrome atualizado, On-device AI, flag Prompt API, política e requisitos. |
| `tools-disabled` | Instrui a ativar `chrome://flags/#prompt-api-tool-use`, clicar em **Relaunch** e revalidar.                                       |
| `unavailable`    | Lista On-device AI, as duas flags, `chrome://on-device-internals`, política e requisitos de hardware.                             |
| `prepare`        | Informa que o modelo será baixado/carregado e que o primeiro envio pode demorar.                                                  |

O `AssistantPanel` renderiza os passos como lista numerada e oferece o botão **Verificar novamente**. `app.js` mantém um polling de quatro segundos somente enquanto o estado é `prepare`.

Quando uma tentativa falha, `ConversationManager.#getErrorMessage()` chama `getCapability()` de novo. Se o diagnóstico não estiver pronto, a mensagem de erro do chat é o próprio checklist formatado por `formatCapabilityAsMarkdown()`. Caso contrário, o erro é classificado por nome/mensagem: ativação do usuário, idioma não suportado, bloqueio de execução, falha de download, limite de contexto ou erro genérico. Assim, o usuário recebe uma ação concreta em vez de apenas um stack trace.

## Decisões de interface

- O input e o botão de envio ficam desabilitados durante uma resposta ou quando a IA não está disponível.
- O assistente é um pop-up modal (`<dialog>`) ancorado no canto inferior direito e aberto pelo botão flutuante “Assistente NF-e”/“Assistente NFS-e”. A tabela não divide mais a largura com o chat.
- O pop-up fecha pelo botão ×, por Esc ou por clique no backdrop; reabrir após fechar não perde a sessão nem a conversa.
- O painel mostra um aviso de capacidade com o caminho exato para ativar On-device AI ou a flag de tools.
- O painel lista os passos de correção e permite revalidar a capacidade sem recarregar a página.
- Enquanto o modelo precisa ser baixado, a interface avisa que o primeiro envio pode demorar.
- Quando o Chrome informa `downloading`, o app consulta `availability()` periodicamente e remove o aviso assim que o estado deixa de ser de preparação.
- A tabela usa `textContent` para dados dos registros; Markdown de IA e documentação passa por `DOMPurify.sanitize(marked.parse(texto))`.
- Diálogos usam o elemento nativo `<dialog>`; confirmações destrutivas do CRUD também pedem confirmação.
