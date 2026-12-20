import { describe, expect, it, vi } from 'vitest';
import { contextsById } from '../src/contexts/index.js';
import { LocalStorageInvoiceRepository } from '../src/core/local-storage-invoice-repository.js';
import { createMemoryStorage } from './helpers.js';

const context = contextsById.get('nfe');

describe('LocalStorageInvoiceRepository', () => {
  it('grava o seed na primeira leitura e devolve cópias', () => {
    const storage = createMemoryStorage();
    const repository = new LocalStorageInvoiceRepository({
      key: context.storageKey,
      seed: context.seed,
      storage,
    });

    const first = repository.getAll();
    expect(first).toHaveLength(8);
    first[0].numero = 'alterado';
    expect(repository.getAll()[0].numero).toBe('1001');
    expect(storage.getItem(context.storageKey)).not.toBeNull();
  });

  it('persiste alterações feitas com replaceAll', () => {
    const storage = createMemoryStorage();
    const repository = new LocalStorageInvoiceRepository({
      key: context.storageKey,
      seed: context.seed,
      storage,
    });
    repository.getAll();
    repository.replaceAll([{ id: 'x', numero: '1' }]);
    expect(repository.getAll()).toEqual([{ id: 'x', numero: '1' }]);
  });

  it('restaura o seed quando o JSON armazenado é inválido', () => {
    const storage = createMemoryStorage();
    storage.setItem(context.storageKey, '{invalido');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const repository = new LocalStorageInvoiceRepository({
      key: context.storageKey,
      seed: context.seed,
      storage,
    });

    expect(repository.getAll()).toHaveLength(8);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('reset restaura os dados originais', () => {
    const storage = createMemoryStorage();
    const repository = new LocalStorageInvoiceRepository({
      key: context.storageKey,
      seed: context.seed,
      storage,
    });
    repository.getAll();
    repository.replaceAll([]);
    repository.reset();
    expect(repository.getAll()).toHaveLength(8);
  });
});
