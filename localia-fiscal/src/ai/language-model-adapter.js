/**
 * Adaptador fino para a Prompt API nativa do Chrome.
 * Mantém as APIs globais experimentais isoladas em um único ponto do código.
 */
export class LanguageModelAdapter {
  #runtime;

  /**
   * Cria o adaptador usando o ambiente global do navegador.
   * @param {any} [runtime=globalThis] - Ambiente que contém LanguageModel e os construtores de tools.
   */
  constructor(runtime = globalThis) {
    this.#runtime = runtime;
  }

  /**
   * Indica se a API LanguageModel está exposta no navegador.
   * @returns {boolean} true quando a API principal está disponível.
   */
  hasLanguageModel() {
    return typeof this.#runtime.LanguageModel?.create === 'function';
  }

  /**
   * Indica se os construtores necessários para responder tools estão disponíveis.
   * @returns {boolean} true quando as APIs de tool use estão expostas.
   */
  hasToolSupport() {
    return (
      typeof this.#runtime.LanguageModelToolSuccess === 'function' &&
      typeof this.#runtime.LanguageModelToolError === 'function'
    );
  }

  /**
   * Consulta a disponibilidade do modelo para as opções informadas.
   * @param {Record<string, any>} [options] - Opções de modalidades e idiomas.
   * @returns {Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>} Estado de disponibilidade.
   */
  async availability(options) {
    if (!this.hasLanguageModel()) return 'unavailable';
    return this.#runtime.LanguageModel.availability(options);
  }

  /**
   * Cria uma sessão do LanguageModel.
   * @param {Record<string, any>} options - Opções da sessão, prompts iniciais e tools.
   * @returns {Promise<any>} Sessão criada.
   */
  async create(options) {
    if (!this.hasLanguageModel()) {
      throw new Error('A API LanguageModel não está disponível neste navegador.');
    }
    return this.#runtime.LanguageModel.create(options);
  }

  /**
   * Constrói um resultado de sucesso para uma chamada de tool.
   * @param {{ callId: string, name: string, result: Array<{ type: string, value: any }> }} payload - Resultado da tool.
   * @returns {any} Instância de LanguageModelToolSuccess.
   */
  createToolSuccess(payload) {
    if (!this.hasToolSupport()) {
      throw new Error('O suporte a tools do LanguageModel não está disponível neste Chrome.');
    }
    return new this.#runtime.LanguageModelToolSuccess(payload);
  }

  /**
   * Constrói um resultado de erro para uma chamada de tool.
   * @param {{ callId: string, name: string, errorMessage: string }} payload - Erro da tool.
   * @returns {any} Instância de LanguageModelToolError.
   */
  createToolError(payload) {
    if (!this.hasToolSupport()) {
      throw new Error('O suporte a tools do LanguageModel não está disponível neste Chrome.');
    }
    return new this.#runtime.LanguageModelToolError(payload);
  }
}
