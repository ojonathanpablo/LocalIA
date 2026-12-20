import { describe, expect, it, vi } from 'vitest';
import { contextsById } from '../src/contexts/index.js';
import { LanguageModelAdapter } from '../src/ai/language-model-adapter.js';
import { createInvoiceToolRegistry } from '../src/ai/invoice-tools.js';
import { ToolLoop } from '../src/ai/tool-loop.js';
import { createTestService } from './helpers.js';

const nfe = contextsById.get('nfe');

/**
 * Cria um adaptador com classes de tool falsas para inspecionar os objetos devolvidos ao modelo.
 * @returns {LanguageModelAdapter} Adaptador de teste.
 */
function createAdapter() {
  class Success {
    constructor(payload) {
      Object.assign(this, payload);
      this.kind = 'success';
    }
  }
  class ToolError {
    constructor(payload) {
      Object.assign(this, payload);
      this.kind = 'error';
    }
  }
  return new LanguageModelAdapter({
    LanguageModelToolSuccess: Success,
    LanguageModelToolError: ToolError,
  });
}

class ScriptedSession {
  constructor(responses) {
    this.responses = [...responses];
    this.inputs = [];
  }

  async prompt(input) {
    this.inputs.push(input);
    if (this.responses.length === 0) throw new Error('Sem respostas roteirizadas.');
    const response = this.responses.shift();
    if (response instanceof Error) throw response;
    return response;
  }
}

function setup() {
  const { service } = createTestService(nfe);
  const registry = createInvoiceToolRegistry({ context: nfe, service });
  return { service, registry, adapter: createAdapter() };
}

describe('ToolLoop', () => {
  it('executa uma tool de leitura e devolve o resultado ao modelo', async () => {
    const { registry, adapter } = setup();
    const session = new ScriptedSession([
      [
        { type: 'text', value: 'Vou consultar.' },
        {
          type: 'tool-call',
          value: { callId: 'c1', name: 'list_invoices', arguments: { status: 'cancelada' } },
        },
      ],
      [{ type: 'text', value: 'Há 2 NF-e canceladas.' }],
    ]);

    const result = await new ToolLoop({ registry, adapter }).run(session, 'Quais canceladas?');

    expect(result.toolsUsed).toEqual([{ name: 'list_invoices', ok: true }]);
    expect(result.text).toContain('Há 2 NF-e canceladas.');
    expect(session.inputs[0]).toBe('Quais canceladas?');
    expect(session.inputs[1]).toHaveLength(1);
    expect(session.inputs[1][0].role).toBe('user');
    expect(session.inputs[1][0].content[0]).toMatchObject({
      type: 'tool-response',
      value: { kind: 'success', callId: 'c1', name: 'list_invoices' },
    });
    const payload = JSON.parse(session.inputs[1][0].content[0].value.result[0].value);
    expect(payload.ok).toBe(true);
    expect(payload.data.total).toBe(2);
  });

  it('pede confirmação antes de criar e só altera os dados depois de autorizar', async () => {
    const { service, registry, adapter } = setup();
    const session = new ScriptedSession([
      [
        {
          type: 'tool-call',
          value: {
            callId: 'c2',
            name: 'create_invoice',
            arguments: { numero: '1101', destinatario: 'Ana', valorProdutos: 100 },
          },
        },
      ],
      [{ type: 'text', value: 'Nota criada.' }],
    ]);
    const confirm = vi.fn(async () => true);
    const result = await new ToolLoop({ registry, adapter }).run(session, 'Crie uma nota', {
      requestConfirmation: confirm,
    });

    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ summary: expect.stringContaining('Criar NF-e nº 1101') }),
    );
    expect(service.list()).toHaveLength(9);
    expect(result.toolsUsed).toEqual([{ name: 'create_invoice', ok: true }]);
    expect(result.text).toBe('Nota criada.');
  });

  it('envia erro ao modelo e não executa quando o usuário cancela', async () => {
    const { service, registry, adapter } = setup();
    const session = new ScriptedSession([
      [
        {
          type: 'tool-call',
          value: {
            callId: 'c3',
            name: 'create_invoice',
            arguments: { numero: '1102', destinatario: 'Ana', valorProdutos: 100 },
          },
        },
      ],
      [{ type: 'text', value: 'Ação cancelada.' }],
    ]);

    const result = await new ToolLoop({ registry, adapter }).run(session, 'Crie', {
      requestConfirmation: async () => false,
    });

    expect(service.list()).toHaveLength(8);
    expect(result.toolsUsed).toEqual([{ name: 'create_invoice', ok: false }]);
    expect(session.inputs[1][0].content[0].value).toMatchObject({
      kind: 'error',
      errorMessage: 'Ação cancelada pelo usuário.',
    });
  });

  it('devolve erro de validação ao modelo sem pedir confirmação', async () => {
    const { registry, adapter } = setup();
    const session = new ScriptedSession([
      [
        {
          type: 'tool-call',
          value: { callId: 'c4', name: 'delete_invoice', arguments: {} },
        },
      ],
      [{ type: 'text', value: 'Desculpe, faltou o id.' }],
    ]);
    const confirm = vi.fn(async () => true);
    const result = await new ToolLoop({ registry, adapter }).run(session, 'Exclua', {
      requestConfirmation: confirm,
    });

    expect(confirm).not.toHaveBeenCalled();
    expect(result.toolsUsed).toEqual([{ name: 'delete_invoice', ok: false }]);
    expect(session.inputs[1][0].content[0].value.errorMessage).toContain(
      'arguments.id é obrigatório',
    );
  });

  it('devolve erro de tool desconhecida e respeita o limite de rodadas', async () => {
    const { registry, adapter } = setup();
    const unknown = new ScriptedSession([
      [{ type: 'tool-call', value: { callId: 'c5', name: 'x', arguments: {} } }],
      [{ type: 'text', value: 'Não conheço essa ferramenta.' }],
    ]);
    const result = await new ToolLoop({ registry, adapter }).run(unknown, 'oi');
    expect(result.toolsUsed).toEqual([{ name: 'x', ok: false }]);
    expect(unknown.inputs[1][0].content[0].value.errorMessage).toMatch(/Ferramenta desconhecida/);

    const loopCall = {
      type: 'tool-call',
      value: { callId: 'c6', name: 'list_invoices', arguments: {} },
    };
    const repetitive = new ScriptedSession([[loopCall], [loopCall]]);
    await expect(
      new ToolLoop({ registry, adapter, maxRounds: 1 }).run(repetitive, 'oi'),
    ).rejects.toThrow(/limite de rodadas/);
  });

  it('repete automaticamente quando o modelo devolve uma resposta vazia', async () => {
    const { registry, adapter } = setup();
    const session = new ScriptedSession([[], [{ type: 'text', value: 'Há 2 NF-e canceladas.' }]]);

    const result = await new ToolLoop({ registry, adapter }).run(session, 'Quais canceladas?');

    expect(result).toEqual({ text: 'Há 2 NF-e canceladas.', toolsUsed: [] });
    expect(session.inputs).toHaveLength(2);
    expect(session.inputs[1]).toContain('resposta anterior veio vazia');
  });

  it('repete quando a resposta final fica vazia depois de executar uma tool', async () => {
    const { registry, adapter } = setup();
    const session = new ScriptedSession([
      [
        { type: 'text', value: 'Vou consultar.' },
        {
          type: 'tool-call',
          value: { callId: 'c7', name: 'list_invoices', arguments: { status: 'cancelada' } },
        },
      ],
      [],
      [{ type: 'text', value: 'Há 2 NF-e canceladas.' }],
    ]);

    const result = await new ToolLoop({ registry, adapter }).run(session, 'Quais canceladas?');

    expect(result.text).toBe('Vou consultar.\n\nHá 2 NF-e canceladas.');
    expect(result.toolsUsed).toEqual([{ name: 'list_invoices', ok: true }]);
    expect(session.inputs).toHaveLength(3);
    expect(session.inputs[2]).toContain('resposta anterior veio vazia');
  });

  it('devolve texto vazio depois de esgotar as tentativas automáticas', async () => {
    const { registry, adapter } = setup();
    const session = new ScriptedSession([[], [], []]);
    const warningSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await new ToolLoop({ registry, adapter }).run(session, 'Quais canceladas?');

    expect(result).toEqual({ text: '', toolsUsed: [] });
    expect(session.inputs).toHaveLength(3);
    warningSpy.mockRestore();
  });

  it('força a tool de escrita quando o modelo só pede confirmação em texto', async () => {
    const { service, registry, adapter } = setup();
    const session = new ScriptedSession([
      [
        {
          type: 'text',
          value:
            'Vou alterar o valor dos produtos da nota 1008 para 2600. Por favor, confirme se deseja prosseguir.',
        },
      ],
      [
        {
          type: 'tool-call',
          value: {
            callId: 'c8',
            name: 'update_invoice',
            arguments: { id: 'nfe-008', changes: { valorProdutos: 2600 } },
          },
        },
      ],
      [{ type: 'text', value: 'Alteração realizada.' }],
    ]);
    const confirm = vi.fn(async () => true);

    const result = await new ToolLoop({ registry, adapter }).run(
      session,
      'Quero alterar o valor dos produtos da nota 1008 para 2600.',
      { requestConfirmation: confirm },
    );

    expect(session.inputs).toHaveLength(3);
    expect(session.inputs[1]).toContain('Chame agora a tool de escrita adequada');
    expect(confirm).toHaveBeenCalledOnce();
    expect(result).toEqual({
      text: 'Alteração realizada.',
      toolsUsed: [{ name: 'update_invoice', ok: true }],
    });
    expect(service.getById('nfe-008').valorProdutos).toBe(2600);
  });
});
