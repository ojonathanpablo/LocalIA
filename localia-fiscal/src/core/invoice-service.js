import { NotFoundError, ValidationError } from './errors.js';
import { filterInvoices } from './invoice-filter.js';
import { prepareCreate, prepareUpdate } from './invoice-validation.js';

/**
 * Serviço único de leitura e escrita das notas de um contexto fiscal.
 * A interface e as tools chamam este serviço; nenhuma delas altera o repositório diretamente.
 */
export class InvoiceService extends EventTarget {
  #context;
  #repository;
  #clock;
  #idGenerator;

  /**
   * Cria o serviço para um contexto.
   * @param {Object} options - Dependências do serviço.
   * @param {import('./invoice-types.js').InvoiceContext} options.context - Contexto fiscal.
   * @param {import('./invoice-types.js').InvoiceRepository} options.repository - Repositório de dados.
   * @param {() => Date} [options.clock] - Relógio usado nos valores padrão.
   * @param {() => string} [options.idGenerator] - Gerador de ids para novos registros.
   */
  constructor({ context, repository, clock = () => new Date(), idGenerator }) {
    super();
    this.#context = context;
    this.#repository = repository;
    this.#clock = clock;
    this.#idGenerator =
      idGenerator ??
      (() => `${context.id}-${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}`);
  }

  /**
   * Lista os registros aplicando os filtros comuns do contexto.
   * @param {import('./invoice-types.js').InvoiceFilters} [filters] - Filtros aplicados.
   * @returns {Record<string, any>[]} Lista filtrada e ordenada.
   */
  list(filters = {}) {
    return filterInvoices(this.#repository.getAll(), this.#context, filters);
  }

  /**
   * Busca um registro pelo id.
   * @param {string} id - Identificador do registro.
   * @returns {Record<string, any>} Cópia do registro encontrado.
   * @throws {NotFoundError} Quando o registro não existe.
   */
  getById(id) {
    const record = this.#repository.getAll().find((item) => item.id === id);
    if (!record) {
      throw new NotFoundError(`${this.#context.label} com id "${id}" não encontrada.`);
    }
    return record;
  }

  /**
   * Cria uma nova nota, valida os dados, calcula os totais e avisa os interessados.
   * @param {Record<string, any>} input - Campos informados.
   * @returns {Record<string, any>} Registro criado.
   * @throws {ValidationError} Quando os dados são inválidos.
   */
  create(input) {
    const prepared = prepareCreate(this.#context, input, this.#clock());
    this.#assertUniqueNumber(prepared.numero);

    const record = { id: this.#idGenerator(), ...prepared };
    const records = this.#repository.getAll();
    records.push(record);
    this.#repository.replaceAll(records);
    this.#emitChange();
    return record;
  }

  /**
   * Altera campos de uma nota existente e recalcula seus valores derivados.
   * @param {string} id - Identificador do registro.
   * @param {Record<string, any>} changes - Campos que serão alterados.
   * @returns {Record<string, any>} Registro atualizado.
   * @throws {NotFoundError | ValidationError} Quando o registro não existe ou os dados são inválidos.
   */
  update(id, changes) {
    const existing = this.getById(id);
    const prepared = prepareUpdate(this.#context, existing, changes);
    this.#assertUniqueNumber(prepared.numero, id);

    const record = { ...prepared, id };
    const records = this.#repository.getAll();
    const index = records.findIndex((item) => item.id === id);
    records[index] = record;
    this.#repository.replaceAll(records);
    this.#emitChange();
    return record;
  }

  /**
   * Exclui uma nota pelo id.
   * @param {string} id - Identificador do registro.
   * @returns {Record<string, any>} Registro removido.
   * @throws {NotFoundError} Quando o registro não existe.
   */
  remove(id) {
    const records = this.#repository.getAll();
    const index = records.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new NotFoundError(`${this.#context.label} com id "${id}" não encontrada.`);
    }

    const [removed] = records.splice(index, 1);
    this.#repository.replaceAll(records);
    this.#emitChange();
    return removed;
  }

  /**
   * Restaura os dados fictícios iniciais deste contexto.
   * @returns {void}
   */
  reset() {
    this.#repository.reset();
    this.#emitChange();
  }

  /**
   * Garante que o número da nota seja único no contexto.
   * @param {string} numero - Número que será verificado.
   * @param {string | null} [ignoredId=null] - Registro que não entra na verificação (o próprio registro editado).
   * @returns {void}
   * @throws {ValidationError} Quando já existe outro registro com o mesmo número.
   */
  #assertUniqueNumber(numero, ignoredId = null) {
    const exists = this.#repository
      .getAll()
      .some(
        (record) =>
          record.id !== ignoredId &&
          String(record.numero).trim().toLowerCase() === String(numero).trim().toLowerCase(),
      );

    if (exists) {
      throw new ValidationError(`Já existe uma ${this.#context.label} com o número ${numero}.`, {
        numero: `Já existe uma ${this.#context.label} com o número ${numero}.`,
      });
    }
  }

  /**
   * Notifica que os registros do contexto mudaram.
   * @returns {void}
   */
  #emitChange() {
    this.dispatchEvent(new Event('change'));
  }
}
