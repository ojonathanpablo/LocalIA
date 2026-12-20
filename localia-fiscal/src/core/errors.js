/**
 * Erro de validação com detalhes por campo.
 */
export class ValidationError extends Error {
  /**
   * Cria um erro de validação.
   * @param {string} message - Mensagem legível para o usuário.
   * @param {Record<string, string>} [details] - Mensagens de erro por campo.
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

/**
 * Erro usado quando um registro não existe no contexto.
 */
export class NotFoundError extends Error {
  /**
   * Cria um erro de registro não encontrado.
   * @param {string} message - Mensagem legível para o usuário.
   */
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
  }
}
