/**
 * @typedef {Object} ChatMessage
 * @property {string} id - Identificador único da mensagem.
 * @property {'user' | 'assistant'} role - Autor da mensagem.
 * @property {string} text - Texto exibido.
 * @property {string} createdAt - Data ISO de criação.
 * @property {string[]} [tools] - Nomes das tools usadas na resposta.
 * @property {boolean} [isError] - Marca uma mensagem de erro técnico ou de ambiente.
 */

/**
 * Persiste o histórico visível de cada contexto no localStorage.
 */
export class ConversationStore {
  #storage;

  /**
   * Cria o armazenamento das conversas.
   * @param {Storage} [storage=globalThis.localStorage] - Storage usado.
   */
  constructor(storage = globalThis.localStorage) {
    this.#storage = storage;
  }

  /**
   * Carrega as mensagens persistidas de um contexto.
   * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
   * @returns {ChatMessage[]} Lista de mensagens válidas, ou uma lista vazia.
   */
  load(context) {
    try {
      const raw = this.#storage.getItem(context.conversationStorageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (message) =>
          message &&
          (message.role === 'user' || message.role === 'assistant') &&
          typeof message.text === 'string',
      );
    } catch (error) {
      console.warn(`Não foi possível carregar a conversa de ${context.label}.`, error);
      return [];
    }
  }

  /**
   * Salva a lista de mensagens de um contexto, descartando campos não persistíveis.
   * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
   * @param {ChatMessage[]} messages - Mensagens atuais da conversa.
   * @returns {void}
   */
  save(context, messages) {
    const serializable = messages.map((message) => ({
      id: message.id,
      role: message.role,
      text: message.text,
      createdAt: message.createdAt,
      ...(message.tools?.length ? { tools: message.tools } : {}),
      ...(message.isError ? { isError: true } : {}),
    }));
    this.#storage.setItem(context.conversationStorageKey, JSON.stringify(serializable));
  }

  /**
   * Remove o histórico persistido de um contexto.
   * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
   * @returns {void}
   */
  clear(context) {
    this.#storage.removeItem(context.conversationStorageKey);
  }
}
