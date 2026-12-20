import { describe, expect, it, vi } from 'vitest';
import { ToolRegistry } from '../src/ai/tool-registry.js';

describe('ToolRegistry', () => {
  function createRegistry() {
    return new ToolRegistry().register({
      name: 'exemplo',
      description: 'Tool de exemplo',
      inputSchema: {
        type: 'object',
        properties: {
          count: { type: 'integer', minimum: 1, maximum: 3 },
          status: { type: 'string', enum: ['aberto', 'fechado'] },
          nested: {
            type: 'object',
            properties: { label: { type: 'string', maxLength: 5 } },
            required: ['label'],
            additionalProperties: false,
          },
        },
        required: ['count'],
        additionalProperties: false,
      },
      execute: (args) => ({ received: args }),
    });
  }

  it('lista somente os campos públicos para o modelo', () => {
    const definition = createRegistry().getModelTools()[0];
    expect(Object.keys(definition).sort()).toEqual(['description', 'inputSchema', 'name']);
  });

  it('rejeita nome repetido e definição sem executor', () => {
    const registry = createRegistry();
    expect(() =>
      registry.register({
        name: 'exemplo',
        description: 'duplicada',
        inputSchema: { type: 'object' },
        execute: () => {},
      }),
    ).toThrow(/já foi registrada/);
    expect(() => registry.register(/** @type {any} */ ({ name: 'sem-executor' }))).toThrow(
      /name e execute/,
    );
  });

  it('valida obrigatórios, enum, limites, inteiros e propriedades extras', () => {
    const registry = createRegistry();
    expect(registry.validateArguments('exemplo', {})).toContain('arguments.count é obrigatório.');
    expect(registry.validateArguments('exemplo', { count: 1, status: 'outro' })).toContain(
      'arguments.status deve ser um destes valores: aberto, fechado.',
    );
    expect(registry.validateArguments('exemplo', { count: 4 })).toContain(
      'arguments.count deve ser menor ou igual a 3.',
    );
    expect(registry.validateArguments('exemplo', { count: 1.5 })).toContain(
      'arguments.count deve ser um número inteiro.',
    );
    expect(registry.validateArguments('exemplo', { count: 1, extra: true })).toContain(
      'arguments.extra não é um argumento permitido.',
    );
    expect(registry.validateArguments('exemplo', { count: 1, nested: {} })).toContain(
      'arguments.nested.label é obrigatório.',
    );
    expect(
      registry.validateArguments('exemplo', {
        count: 1,
        status: 'aberto',
        nested: { label: 'ok' },
      }),
    ).toEqual([]);
  });

  it('devolve erro amigável para tool desconhecida, validação e exceção', async () => {
    const registry = createRegistry();
    expect(await registry.execute('nao-existe', {})).toEqual({
      ok: false,
      error: 'Ferramenta desconhecida: "nao-existe".',
    });
    expect((await registry.execute('exemplo', {})).ok).toBe(false);

    registry.register({
      name: 'explode',
      description: 'Lança erro',
      inputSchema: { type: 'object', properties: {} },
      execute: () => {
        throw new Error('Falha proposital');
      },
    });
    expect(await registry.execute('explode', {})).toEqual({
      ok: false,
      error: 'Falha proposital',
    });
  });

  it('devolve o resultado quando a tool termina bem', async () => {
    const execute = vi.fn(() => ({ feito: true }));
    const registry = new ToolRegistry().register({
      name: 'ok',
      description: 'ok',
      inputSchema: { type: 'object', properties: {} },
      execute,
    });
    expect(await registry.execute('ok', {})).toEqual({ ok: true, data: { feito: true } });
    expect(execute).toHaveBeenCalledOnce();
  });
});
