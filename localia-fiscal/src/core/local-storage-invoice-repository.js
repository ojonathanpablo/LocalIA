/**
 * Repositório de notas fictícias persistidas no localStorage do navegador.
 * A chave inclui a versão do contexto e os dados iniciais vêm do seed.
 */
export class LocalStorageInvoiceRepository {
  #storage;
  #key;
  #seed;

  /**
   * Cria o repositório de um contexto fiscal.
   * @param {Object} options - Opções do repositório.
   * @param {Storage} [options.storage=globalThis.localStorage] - Armazenamento usado.
   * @param {string} options.key - Chave dos registros no armazenamento.
   * @param {Record<string, any>[]} options.seed - Registros iniciais fictícios.
   */
  constructor({ storage = globalThis.localStorage, key, seed }) {
    this.#storage = storage;
    this.#key = key;
    this.#seed = seed;
  }

  /**
   * Lê todos os registros; na primeira execução, grava o seed.
   * @returns {Record<string, any>[]} Cópia dos registros armazenados.
   */
  getAll() {
    const raw = this.#storage.getItem(this.#key);
    if (raw === null) {
      const seed = structuredClone(this.#seed);
      this.replaceAll(seed);
      return seed;
    }

    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new TypeError('Os dados não são uma lista.');
      return parsed;
    } catch (error) {
      console.warn(`Dados inválidos em "${this.#key}". Restaurando o seed.`, error);
      this.reset();
      return structuredClone(this.#seed);
    }
  }

  /**
   * Substitui todos os registros do contexto.
   * @param {Record<string, any>[]} records - Nova lista de registros.
   * @returns {void}
   */
  replaceAll(records) {
    this.#storage.setItem(this.#key, JSON.stringify(records));
  }

  /**
   * Restaura os dados fictícios iniciais deste contexto.
   * @returns {void}
   */
  reset() {
    this.replaceAll(structuredClone(this.#seed));
  }
}
