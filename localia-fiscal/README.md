# LocalIA Fiscal

Estudo de um assistente fiscal **local** para duas tabelas fictícias: **NF-e** (produtos) e **NFS-e** (serviços).

O projeto une uma interface de consulta e CRUD com a **Prompt API nativa do Chrome**, usando **tools** para a IA consultar, filtrar, criar, editar e excluir registros reais da tabela ativa. Cada contexto tem sua própria documentação (`llms.txt`), sua própria sessão de IA e sua própria conversa persistida.

## Demo publicada

**Acesse:** https://ojonathanpablo.github.io/LocalIA/

A versão do GitHub Pages é estática e não precisa de instalação. As tabelas, os filtros e o CRUD funcionam em qualquer navegador moderno. O assistente de IA depende da Prompt API do Google Chrome e das flags explicadas abaixo; em outros navegadores o app mostra o diagnóstico com o que verificar.

> **Projeto de estudo.** Todos os dados são fictícios. A aplicação não emite documentos fiscais, não acessa a SEFAZ e não substitui nenhum sistema fiscal real.

![Tabela do LocalIA Fiscal em largura total, com o botão que abre o assistente em pop-up](docs/screenshot.webp)

## O que a aplicação faz

- **Duas telas independentes:** NF-e e NFS-e, com tabelas, filtros, indicadores e formulários próprios.
- **Assistente em pop-up:** um botão flutuante abre a conversa sobre a tabela; o pop-up fecha por ×, Esc ou clique no fundo. A tabela usa a largura inteira da página.
- **CRUD pela interface ou pelo chat:** os dois caminhos passam pelo mesmo `InvoiceService` e pelas mesmas validações.
- **IA com acesso aos dados por tools:** `list_invoices`, `find_invoice_by_number`, `get_invoice`, `create_invoice`, `update_invoice` e `delete_invoice`.
- **Respostas vazias tratadas:** o loop repete automaticamente; se o modelo continuar sem devolver texto, a sessão é reiniciada e o chat pede para enviar a mensagem novamente, sem contaminar o histórico.
- **Confirmação antes de alterar:** criar, editar e excluir propostos pela IA só são executados depois de um clique em “Confirmar ação”.
- **Duas conversas isoladas:** trocar de contexto não mistura mensagens; voltar restaura a conversa e a sessão daquele contexto.
- **Persistência:** dados e conversas ficam no `localStorage` e sobrevivem a um recarregamento da página.
- **Primeiro uso assistido:** quando o Chrome precisa baixar ou preparar componentes do modelo, o painel mostra o progresso e atualiza o aviso de disponibilidade.
- **Documentação enxuta:** cada contexto tem um `llms.txt` curto, usado ao mesmo tempo pelo prompt da IA e pelo painel de documentação.
- **Valores calculados pelo sistema:** totais da NF-e, ISS e líquido da NFS-e nunca são digitados pela IA.

## Requisitos

- Google Chrome atualizado com **Prompt API** disponível.
- **On-device AI** ativado em `chrome://settings/ai`.
- Suporte a **tool use** ativado. No Chrome 159 usado no desenvolvimento, a flag é:
  `chrome://flags/#prompt-api-tool-use` → **Enabled** → reiniciar o Chrome.
- Hardware e armazenamento compatíveis com o modelo local. O primeiro uso pode baixar componentes do modelo.

Sem a IA local, as tabelas, os filtros e o CRUD continuam funcionando; o painel do assistente mostra o motivo da indisponibilidade e como resolver.

## Rodar localmente

```bash
npm install
npm run dev
```

Abra `http://127.0.0.1:5173/`.

Outros scripts:

```bash
npm test              # testes com Vitest
npm run lint          # ESLint
npm run typecheck     # TypeScript sobre JSDoc (@ts-check)
npm run format:check  # Prettier
npm run build         # build de produção em dist/
```

O build de produção usa o caminho `/LocalIA/` para funcionar no GitHub Pages. O servidor de desenvolvimento continua na raiz. O deploy é feito pelo workflow [deploy-pages.yml](../.github/workflows/deploy-pages.yml) a cada push na branch `main`.

## Como testar

1. Abra a tela **NF-e** e pergunte: “Quais NF-e estão canceladas?”
2. Peça: “Crie a NF-e 1101 para Ana Paula Souza com produtos de R$ 1.200.”
3. Confira o cartão de confirmação e clique em **Confirmar ação**.
4. Veja a linha nova na tabela e tente editar ou excluir pela interface.
5. Troque para **NFS-e**, faça uma pergunta diferente e depois volte para **NF-e**: cada tela mantém sua própria conversa.
6. Recarregue a página: dados e conversas continuam de onde estavam.

Os dados iniciais vêm de [src/contexts/nfe/seed.json](src/contexts/nfe/seed.json) e [src/contexts/nfse/seed.json](src/contexts/nfse/seed.json). Para restaurar tudo, limpe as chaves `localia-fiscal:*` do `localStorage` no DevTools.

## Diagnóstico e solução de problemas

O assistente valida a capacidade da IA ao carregar e revalida quando uma resposta falha. Cada estado problemático exibe um checklist com os caminhos e flags exatos:

- **API `LanguageModel` ausente:** atualizar o Chrome, ativar On-device AI em `chrome://settings/ai`, conferir `chrome://flags/#prompt-api`, políticas em `chrome://policy` e requisitos de hardware/disco.
- **Suporte a tools ausente:** ativar `chrome://flags/#prompt-api-tool-use` com **Enabled** e clicar em **Relaunch**.
- **API presente, mas modelo indisponível:** conferir On-device AI, as duas flags, `chrome://on-device-internals` (Broker State), políticas e requisitos.
- **Primeiro uso:** quando o estado é `downloadable` ou `downloading`, o painel avisa, mostra o progresso do download e consulta a disponibilidade novamente até ficar pronto.

O botão **Verificar novamente** roda a validação sem recarregar a página. Se um erro acontecer durante uma resposta, o chat mostra um diagnóstico com passos numerados e, quando aplicável, atualiza o aviso de capacidade.

Erros de extensão no console — como `quillbot-content.js` e `chrome-extension://invalid/` — não são do LocalIA Fiscal. Eles vêm de uma extensão instalada no navegador e devem ser tratados desativando ou atualizando a extensão em `opera://extensions` (Opera) ou `chrome://extensions` (Chrome). O guia completo, também disponível no rodapé do app em **Solução de problemas**, está em [src/content/troubleshooting.md](src/content/troubleshooting.md).

## Como a IA foi desenhada para ser determinística

A IA local é pequena, então o projeto reduz o espaço de decisão:

- o modelo só pode alterar dados por tools; a UI e as tools chamam o mesmo serviço validado;
- os JSON Schemas das tools enumeram status e campos permitidos e rejeitam propriedades extras;
- quando o usuário cita o número de uma nota, o assistente deve usar `find_invoice_by_number` para descobrir o `id`; ele é instruído a nunca pedir um id ao usuário;
- o `InvoiceService` recalcula os campos derivados e rejeita campos calculados, números inválidos e números duplicados;
- a documentação de cada contexto é curta, com campos, defaults, nomes exatos das tools, regras de decisão e exemplos;
- cada `llms.txt` tem cerca de 950–970 tokens estimados; com a política base, o prompt de sistema fica em torno de 1.400–1.520 tokens, bem abaixo do limite de 30 mil;
- o histórico enviado ao modelo é limitado às últimas 20 mensagens;
- o loop de tools tem limite de seis rodadas e transforma exceções em erros estruturados para o modelo corrigir o rumo;
- respostas de escrita só são confirmadas ao usuário depois que o sistema pergunta e ele autoriza.

Veja [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para os fluxos completos e [docs/DECISIONS.md](docs/DECISIONS.md) para as decisões arquiteturais.

## Estrutura

```text
localia-fiscal/
├─ src/
│  ├─ contexts/             # configuração, seed e llms.txt de NF-e e NFS-e
│  ├─ core/                 # domínio, validação, filtros, repositório e serviço
│  ├─ ai/                   # adapter, PromptService, tools, loop e conversas
│  ├─ ui/                   # tabela, formulário, painel do assistente e diálogos
│  ├─ shared/               # DOM, formatação e Markdown sanitizado
│  ├─ app.js                # composição das dependências
│  └─ main.js               # entrada da aplicação
├─ tests/                   # 66 testes unitários e de integração
└─ docs/                    # arquitetura, decisões e captura de tela
```

## Limitações conhecidas

- A Prompt API é uma API experimental do Chrome; o suporte varia por versão e dispositivo.
- O suporte a tools no Chrome 159 ainda exige a flag citada acima.
- O português ainda não aparece na lista oficial de idiomas do modelo de fundação do Chrome; o app responde em português, mas um erro de idioma é traduzido em orientação para o usuário.
- O Chrome pode mostrar no console o aviso `No output language was specified in a LanguageModel API request`. Ele é esperado: declarar `pt` faria a API rejeitar a sessão, então o app não restringe o idioma de saída.
- O histórico persistido contém as mensagens de texto visíveis. Ao recarregar, a sessão é recriada com os pares de sucesso mais recentes; detalhes internos de chamadas de tool não são reinjetados.
- `localStorage` é suficiente para os dados fictícios deste estudo. O repositório é uma interface própria e pode ser trocado por IndexedDB sem mudar o serviço nem as tools.

## Stack

JavaScript puro (módulos ES), Vite, JSDoc + `@ts-check`, Vitest, ESLint, Prettier, `marked` e `DOMPurify`.
