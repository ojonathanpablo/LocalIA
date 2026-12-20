import { stripFormattingLabel } from '../shared/format.js';
import { formatCapabilityAsMarkdown } from './assistant-guidance.js';
import { ConversationStore } from './conversation-store.js';
import { ToolLoop } from './tool-loop.js';

const MAX_MODEL_HISTORY = 20;

/**
 * @typedef {Object} PendingConfirmation
 * @property {string} callId - Id da chamada de tool.
 * @property {string} name - Nome da tool.
 * @property {string} summary - Resumo legível da ação.
 * @property {Record<string, any>} args - Argumentos propostos.
 * @property {(approved: boolean) => void} resolve - Função que destrava o tool loop.
 */

/**
 * @typedef {Object} ConversationState
 * @property {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @property {import('./conversation-store.js').ChatMessage[]} messages - Mensagens da conversa.
 * @property {any | null} session - Sessão viva do LanguageModel, quando existir.
 * @property {Promise<any> | null} sessionPromise - Criação de sessão em andamento.
 * @property {boolean} busy - Indica uma resposta em produção.
 * @property {string} status - Texto de progresso exibido na interface.
 * @property {PendingConfirmation | null} pendingConfirmation - Confirmação aguardando o usuário.
 */

/**
 * Mantém uma conversa independente por contexto fiscal e coordena o assistente.
 * Emite o evento "change" com detail.contextId sempre que um estado muda.
 */
export class ConversationManager extends EventTarget {
  #promptService;
  #adapter;
  #registries;
  #store;
  #now;
  /** @type {Map<string, ConversationState>} */
  #states = new Map();

  /**
   * Cria o manager e carrega os históricos persistidos de todos os contextos.
   * @param {Object} options - Dependências do manager.
   * @param {import('../core/invoice-types.js').InvoiceContext[]} options.contexts - Contextos fiscais.
   * @param {Pick<import('./prompt-service.js').PromptService, 'createSession' | 'getCapability'>} options.promptService - Serviço que cria sessões e diagnostica a Prompt API.
   * @param {import('./language-model-adapter.js').LanguageModelAdapter} options.adapter - Adaptador do LanguageModel.
   * @param {Map<string, import('./tool-registry.js').ToolRegistry>} options.registries - Registros de tools por contexto.
   * @param {ConversationStore} [options.store] - Armazenamento de históricos.
   * @param {() => Date} [options.now] - Relógio de criação de mensagens.
   */
  constructor({
    contexts,
    promptService,
    adapter,
    registries,
    store = new ConversationStore(),
    now = () => new Date(),
  }) {
    super();
    this.#promptService = promptService;
    this.#adapter = adapter;
    this.#registries = registries;
    this.#store = store;
    this.#now = now;

    for (const context of contexts) {
      this.#states.set(context.id, {
        context,
        messages: store.load(context),
        session: null,
        sessionPromise: null,
        busy: false,
        status: '',
        pendingConfirmation: null,
      });
    }
  }

  /**
   * Retorna uma visão segura do estado de um contexto para a interface.
   * @param {string} contextId - Id do contexto fiscal.
   * @returns {{ context: import('../core/invoice-types.js').InvoiceContext, messages: import('./conversation-store.js').ChatMessage[], busy: boolean, status: string, pendingConfirmation: { callId: string, name: string, summary: string, args: Record<string, any> } | null }} Estado pronto para renderização.
   */
  getConversation(contextId) {
    const state = this.#getState(contextId);
    const pending = state.pendingConfirmation;
    return {
      context: state.context,
      messages: [...state.messages],
      busy: state.busy,
      status: state.status,
      pendingConfirmation: pending
        ? {
            callId: pending.callId,
            name: pending.name,
            summary: pending.summary,
            args: pending.args,
          }
        : null,
    };
  }

  /**
   * Envia uma mensagem do usuário no contexto ativo e adiciona a resposta do assistente.
   * @param {string} contextId - Id do contexto fiscal.
   * @param {string} rawText - Texto enviado pelo usuário.
   * @returns {Promise<boolean>} true quando a troca foi concluída; false quando ignorada ou falhou.
   */
  async sendMessage(contextId, rawText) {
    const state = this.#getState(contextId);
    const text = String(rawText ?? '').trim();
    if (!text || state.busy) return false;

    const previousMessages = [...state.messages];
    /** @type {import('./conversation-store.js').ChatMessage} */
    const userMessage = {
      id: this.#newMessageId(),
      role: 'user',
      text,
      createdAt: this.#now().toISOString(),
    };

    state.messages.push(userMessage);
    state.busy = true;
    state.status = state.session ? 'Gerando resposta...' : 'Preparando a IA local...';
    this.#emit(contextId);

    try {
      const session = await this.#getSession(state, previousMessages);
      state.status = 'Gerando resposta...';
      this.#emit(contextId);

      const registry = this.#registries.get(contextId);
      if (!registry) throw new Error(`Não há tools registradas para o contexto ${contextId}.`);

      const loop = new ToolLoop({ registry, adapter: this.#adapter });
      const result = await loop.run(session, text, {
        requestConfirmation: (details) => this.#requestConfirmation(state, details),
      });

      const answer = stripFormattingLabel(result.text).trim();
      if (!answer) {
        this.#discardSession(state);
        const notice = [
          '⚠️ **O modelo local não retornou texto desta vez**',
          '',
          'A sessão foi reiniciada para a próxima tentativa. Envie a pergunta novamente; o histórico anterior foi preservado.',
        ];
        if (result.toolsUsed.length > 0) {
          notice.push(
            '',
            'Se alguma alteração foi confirmada, confira a tabela antes de repetir a operação.',
          );
        }
        state.messages.push({
          id: this.#newMessageId(),
          role: 'assistant',
          text: notice.join('\n'),
          createdAt: this.#now().toISOString(),
          ...(result.toolsUsed.length > 0
            ? { tools: [...new Set(result.toolsUsed.map((tool) => tool.name))] }
            : {}),
          isError: true,
        });
        this.#store.save(state.context, state.messages);
        return false;
      }

      /** @type {import('./conversation-store.js').ChatMessage} */
      const assistantMessage = {
        id: this.#newMessageId(),
        role: 'assistant',
        text: answer,
        createdAt: this.#now().toISOString(),
        ...(result.toolsUsed.length > 0
          ? { tools: [...new Set(result.toolsUsed.map((tool) => tool.name))] }
          : {}),
      };

      state.messages.push(assistantMessage);
      this.#store.save(state.context, state.messages);
      return true;
    } catch (error) {
      console.error('Falha ao gerar resposta do assistente:', error);
      state.messages.push({
        id: this.#newMessageId(),
        role: 'assistant',
        text: await this.#getErrorMessage(error),
        createdAt: this.#now().toISOString(),
        isError: true,
      });
      this.#store.save(state.context, state.messages);
      return false;
    } finally {
      state.busy = false;
      state.status = '';
      state.pendingConfirmation = null;
      this.#emit(contextId);
    }
  }

  /**
   * Responde a uma confirmação pendente da IA.
   * @param {string} contextId - Id do contexto fiscal.
   * @param {boolean} approved - true para autorizar a ação; false para cancelar.
   * @returns {boolean} true quando havia uma confirmação aguardando.
   */
  resolveConfirmation(contextId, approved) {
    const state = this.#getState(contextId);
    const pending = state.pendingConfirmation;
    if (!pending) return false;

    state.pendingConfirmation = null;
    state.status = approved ? 'Executando ação...' : 'Continuando sem alterar os dados...';
    this.#emit(contextId);
    pending.resolve(Boolean(approved));
    return true;
  }

  /**
   * Cria uma nova conversa no contexto, limpando histórico e sessão sem afetar o outro contexto.
   * @param {string} contextId - Id do contexto fiscal.
   * @returns {boolean} true quando a conversa foi limpa; false quando há uma resposta em andamento.
   */
  newConversation(contextId) {
    const state = this.#getState(contextId);
    if (state.busy) return false;

    this.#discardSession(state);
    state.messages = [];
    state.pendingConfirmation = null;
    state.status = '';
    this.#store.clear(state.context);
    this.#emit(contextId);
    return true;
  }

  /**
   * Encerra a sessão viva do modelo para que a próxima mensagem seja recriada a partir do histórico.
   * @param {ConversationState} state - Estado interno do contexto.
   * @returns {void}
   */
  #discardSession(state) {
    try {
      state.session?.destroy?.();
    } catch (error) {
      console.warn('Não foi possível destruir a sessão anterior:', error);
    }

    state.session = null;
    state.sessionPromise = null;
  }

  /**
   * Obtém a sessão do contexto, criando-a com o histórico persistido quando necessário.
   * @param {ConversationState} state - Estado interno do contexto.
   * @param {import('./conversation-store.js').ChatMessage[]} previousMessages - Mensagens anteriores à nova pergunta.
   * @returns {Promise<any>} Sessão do LanguageModel.
   */
  async #getSession(state, previousMessages) {
    if (state.session) return state.session;
    if (state.sessionPromise) return state.sessionPromise;

    const registry = this.#registries.get(state.context.id);
    if (!registry) throw new Error(`Não há tools registradas para ${state.context.label}.`);

    const history = this.#buildModelHistory(previousMessages);
    state.status = 'Preparando a IA local...';
    this.#emit(state.context.id);
    let lastPercent = -1;

    state.sessionPromise = this.#promptService
      .createSession(state.context, {
        history,
        tools: registry.getModelTools(),
        onDownloadProgress: (loaded) => {
          const percent = Math.round(Math.min(1, Math.max(0, loaded)) * 100);
          if (percent === lastPercent) return;
          lastPercent = percent;
          state.status =
            percent > 0 && percent < 100
              ? `Preparando a IA local... ${percent}%`
              : 'Preparando a IA local...';
          this.#emit(state.context.id);
        },
      })
      .then((session) => {
        state.session = session;
        return session;
      })
      .finally(() => {
        state.sessionPromise = null;
      });

    return state.sessionPromise;
  }

  /**
   * Converte as mensagens visíveis em um histórico de pares user/assistant aceito pela API.
   * Mensagens de erro e perguntas sem resposta não entram no contexto restaurado.
   * @param {import('./conversation-store.js').ChatMessage[]} messages - Mensagens persistidas.
   * @returns {Array<{ role: 'user' | 'assistant', content: string }>} Histórico limitado às últimas mensagens.
   */
  #buildModelHistory(messages) {
    const usable = [];

    for (let index = 0; index < messages.length; index += 1) {
      const message = messages[index];
      if (message.role === 'user') {
        const reply = messages[index + 1];
        if (reply?.role === 'assistant' && !reply.isError) usable.push(message);
      } else if (message.role === 'assistant' && !message.isError) {
        usable.push(message);
      }
    }

    let recent = usable.slice(-MAX_MODEL_HISTORY);
    while (recent[0]?.role === 'assistant') recent = recent.slice(1);
    return recent.map((message) => ({ role: message.role, content: message.text }));
  }

  /**
   * Cria a Promise que aguarda a decisão do usuário sobre uma tool de escrita.
   * @param {ConversationState} state - Estado interno do contexto.
   * @param {{ callId: string, name: string, summary: string, arguments: Record<string, any> }} details - Dados da ação proposta.
   * @returns {Promise<boolean>} Decisão do usuário.
   */
  #requestConfirmation(state, details) {
    return new Promise((resolve) => {
      state.pendingConfirmation = {
        callId: details.callId,
        name: details.name,
        summary: details.summary,
        args: details.arguments,
        resolve,
      };
      state.status = 'Aguardando sua confirmação...';
      this.#emit(state.context.id);
    });
  }

  /**
   * Revalida a capacidade da IA e traduz o erro em uma orientação acionável para o chat.
   * @param {unknown} error - Erro capturado.
   * @returns {Promise<string>} Mensagem amigável em Markdown.
   */
  async #getErrorMessage(error) {
    const name = /** @type {any} */ (error)?.name;
    const rawMessage = String(/** @type {any} */ (error)?.message ?? '');
    let capability = null;

    try {
      capability = await this.#promptService.getCapability();
    } catch (capabilityError) {
      console.warn('Não foi possível revalidar a disponibilidade da IA local:', capabilityError);
    }

    if (capability && capability.state !== 'ready' && capability.state !== 'prepare') {
      return formatCapabilityAsMarkdown(capability);
    }

    if (name === 'NotAllowedError') {
      return [
        '⚠️ **O Chrome precisa de uma interação sua para continuar**',
        '',
        'Envie a mensagem novamente. Se o modelo ainda estiver sendo baixado, mantenha esta aba aberta e aguarde o término.',
      ].join('\n');
    }

    if (name === 'NotSupportedError') {
      if (/language/i.test(rawMessage)) {
        return [
          '⚠️ **Idioma não suportado pelo modelo local**',
          '',
          'O Chrome ainda não lista português entre os idiomas oficiais do modelo de fundação (en, es, de, fr, ja). O app não declara `pt` para não bloquear a sessão.',
          '',
          'Use inglês, espanhol, francês, alemão ou japonês nos prompts, ou aguarde o suporte ao português.',
        ].join('\n');
      }
      return [
        '⚠️ **O Chrome não conseguiu executar o modelo local**',
        '',
        '**O que verificar:**',
        '1. Ative On-device AI em chrome://settings/ai e reinicie o Chrome.',
        '2. Confirme as flags Prompt API e Prompt API Tool Use em chrome://flags/ e clique em Relaunch se precisar.',
        '3. Em navegador gerenciado, verifique chrome://policy.',
        '4. Recarregue esta página e tente novamente.',
      ].join('\n');
    }

    if (name === 'NetworkError') {
      return [
        '⚠️ **Falhou o download ou o carregamento do modelo local**',
        '',
        'Verifique a conexão com a internet, aguarde alguns instantes e tente novamente. O Chrome também pode ser reiniciado para retomar o download.',
      ].join('\n');
    }

    if (name === 'QuotaExceededError') {
      return [
        '⚠️ **A conversa atingiu o limite de contexto do modelo**',
        '',
        'Clique em Nova conversa e tente novamente. Os dados das tabelas não serão apagados.',
      ].join('\n');
    }

    return [
      '⚠️ **Não foi possível concluir a solicitação**',
      '',
      'Verifique o console (F12) para os detalhes. Se persistir, confira as flags e o On-device AI em chrome://settings/ai e recarregue a página.',
    ].join('\n');
  }

  /**
   * Busca o estado interno de um contexto.
   * @param {string} contextId - Id do contexto fiscal.
   * @returns {ConversationState} Estado correspondente.
   * @throws {Error} Quando o contexto não existe.
   */
  #getState(contextId) {
    const state = this.#states.get(contextId);
    if (!state) throw new Error(`Contexto desconhecido: ${contextId}.`);
    return state;
  }

  /**
   * Gera um id único para uma mensagem do chat.
   * @returns {string} Identificador da mensagem.
   */
  #newMessageId() {
    const random = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
    return `msg-${random}`;
  }

  /**
   * Notifica a interface sobre uma mudança em um contexto.
   * @param {string} contextId - Id do contexto alterado.
   * @returns {void}
   */
  #emit(contextId) {
    this.dispatchEvent(new CustomEvent('change', { detail: { contextId } }));
  }
}
