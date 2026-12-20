import { LocalStorageInvoiceRepository } from '../src/core/local-storage-invoice-repository.js';
import { InvoiceService } from '../src/core/invoice-service.js';

/**
 * Cria um Storage em memória para testes sem navegador.
 * @returns {Storage} Implementação mínima de Storage.
 */
export function createMemoryStorage() {
  const values = new Map();
  return /** @type {Storage} */ ({
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    key(index) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key) {
      values.delete(key);
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
  });
}

/**
 * Cria um serviço com repositório em memória e dependências determinísticas.
 * @param {import('../src/core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {Object} [options] - Opções de teste.
 * @param {Storage} [options.storage] - Storage em memória reaproveitado.
 * @param {Date} [options.now] - Relógio fixo.
 * @returns {{ service: InvoiceService, storage: Storage }} Serviço e storage criados.
 */
export function createTestService(context, { storage = createMemoryStorage(), now } = {}) {
  const repository = new LocalStorageInvoiceRepository({
    key: context.storageKey,
    seed: context.seed,
    storage,
  });
  let id = 0;
  const service = new InvoiceService({
    context,
    repository,
    clock: () => now ?? new Date('2026-12-19T12:00:00'),
    idGenerator: () => `${context.id}-test-${++id}`,
  });
  return { service, storage };
}
