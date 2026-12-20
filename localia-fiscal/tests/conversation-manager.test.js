import { describe, expect, it, vi } from 'vitest';
import { contexts } from '../src/contexts/index.js';
import { LanguageModelAdapter } from '../src/ai/language-model-adapter.js';
import { createInvoiceToolRegistry } from '../src/ai/invoice-tools.js';
import { ConversationManager } from '../src/ai/conversation-manager.js';
import { ConversationStore } from '../src/ai/conversation-store.js';
import { createMemoryStorage, createTestService } from './helpers.js';

/**
 * Cria um adaptador com construtores de tool falsos.
 * @returns {LanguageModelAdapter} Adaptador de teste.
 */
function createAdapter() {
  return new LanguageModelAdapter({
    LanguageModelToolSuccess: class {
      constructor(payload) {
        Object.assign(this, payload);
      }
    },
    LanguageModelToolError: class {
      constructor(payload) {
        Object.assign(this, payload);
      }
    },
  });
}

/**
 * Cria um PromptService falso que registra os históricos e sessões criados.
 * @param {Object} [options] - Opções de comportamento.
 * @param {boolean} [options.failFirst] - Faz a primeira criação de sessão falhar.
 */
function createFakePromptService({ failFirst = false } = {}) {
  let createCalls = 0;
  const creates = [];
  const sessions = [];

  return {
    creates,
    sessions,
    getCapability: vi.fn(
      async () =>
        /** @type {import('../src/ai/prompt-service.js').AssistantCapability} */ ({
          state: 'ready',
          title: 'IA local pronta',
          message: 'O modelo está carregado e pronto para usar.',
          steps: [],
        }),
    ),
    async createSession(context, { history = [], tools = [] } = {}) {
      creates.push({ contextId: context.id, history, tools });
      createCalls += 1;
      if (failFirst && createCalls === 1) {
        const error = new Error('The feature flag gating model execution was disabled.');
        error.name = 'NotSupportedError';
        throw error;
      }

      const session = {
        destroy: vi.fn(),
        prompt: vi.fn(async (input) => {
          if (typeof input === 'string' && input.toLowerCase().includes('criar')) {
            return [
              {
                type: 'tool-call',
                value: {
                  callId: `call-${context.id}`,
                  name: 'create_invoice',
                  arguments:
                    context.id === 'nfe'
                      ? { numero: '9001', destinatario: 'Cliente Teste', valorProdutos: 50 }
                      : {
                          numero: '7001',
                          tomador: 'Cliente Teste',
                          descricaoServico: 'Consultoria',
                          codigoServico: '0107',
                          municipioIncidencia: 'Fortaleza',
                          baseCalculo: 100,
                        },
                },
              },
            ];
          }
          if (typeof input === 'string') {
            return [{ type: 'text', value: `Resposta ${context.label}: ${input}` }];
          }
          return [{ type: 'text', value: 'Ação concluída.' }];
        }),
      };
      sessions.push({ contextId: context.id, session });
      return session;
    },
  };
}

function createHarness({
  promptService = createFakePromptService(),
  storage = createMemoryStorage(),
} = {}) {
  const registries = new Map();
  const services = new Map();

  for (const context of contexts) {
    const { service } = createTestService(context, {
      storage,
      now: new Date('2026-12-19T15:00:00'),
    });
    services.set(context.id, service);
    registries.set(context.id, createInvoiceToolRegistry({ context, service }));
  }

  const manager = new ConversationManager({
    contexts,
    promptService,
    adapter: createAdapter(),
    registries,
    store: new ConversationStore(storage),
    now: () => new Date('2026-12-19T15:00:00'),
  });

  return { manager, promptService, services, registries, storage };
}

describe('ConversationManager', () => {
  it('mantém conversas independentes por contexto e reaproveita a mesma sessão', async () => {
    const { manager, promptService } = createHarness();

    await manager.sendMessage('nfe', 'Pergunta de produtos');
    await manager.sendMessage('nfse', 'Pergunta de serviços');

    expect(manager.getConversation('nfe').messages.map((message) => message.text)).toEqual([
      'Pergunta de produtos',
      'Resposta NF-e: Pergunta de produtos',
    ]);
    expect(manager.getConversation('nfse').messages.map((message) => message.text)).toEqual([
      'Pergunta de serviços',
      'Resposta NFS-e: Pergunta de serviços',
    ]);
    expect(promptService.creates.map((create) => create.contextId)).toEqual(['nfe', 'nfse']);

    await manager.sendMessage('nfe', 'Outra pergunta');
    expect(promptService.creates.filter((create) => create.contextId === 'nfe')).toHaveLength(1);
    expect(manager.getConversation('nfe').messages).toHaveLength(4);
    expect(manager.getConversation('nfse').messages).toHaveLength(2);
  });

  it('recria a sessão a partir do histórico persistido depois de recarregar', async () => {
    const storage = createMemoryStorage();
    const first = createHarness({ storage });
    await first.manager.sendMessage('nfe', 'Pergunta persistida');

    const reloadedPromptService = createFakePromptService();
    const second = createHarness({ storage, promptService: reloadedPromptService });
    expect(second.manager.getConversation('nfe').messages).toHaveLength(2);
    expect(second.manager.getConversation('nfse').messages).toHaveLength(0);

    await second.manager.sendMessage('nfe', 'Pergunta depois do reload');
    const create = reloadedPromptService.creates[0];
    expect(create.history).toEqual([
      { role: 'user', content: 'Pergunta persistida' },
      { role: 'assistant', content: 'Resposta NF-e: Pergunta persistida' },
    ]);
    expect(create.tools.map((tool) => tool.name)).toContain('create_invoice');
    expect(second.manager.getConversation('nfe').messages).toHaveLength(4);
  });

  it('só executa a criação depois da confirmação e persiste a troca', async () => {
    const { manager, services } = createHarness();
    const service = services.get('nfe');

    const pendingSend = manager.sendMessage('nfe', 'criar nota para teste');
    await vi.waitFor(() => {
      expect(manager.getConversation('nfe').pendingConfirmation).not.toBeNull();
    });

    const pending = manager.getConversation('nfe').pendingConfirmation;
    expect(pending?.summary).toContain('Criar NF-e nº 9001');
    expect(manager.getConversation('nfe').busy).toBe(true);
    expect(service.list()).toHaveLength(8);

    expect(manager.resolveConfirmation('nfe', true)).toBe(true);
    await pendingSend;

    expect(service.list()).toHaveLength(9);
    const conversation = manager.getConversation('nfe');
    expect(conversation.pendingConfirmation).toBeNull();
    expect(conversation.busy).toBe(false);
    expect(conversation.messages.at(-1)?.text).toBe('Ação concluída.');
    expect(conversation.messages.at(-1)?.tools).toContain('create_invoice');
  });

  it('não altera os dados quando o usuário recusa a confirmação', async () => {
    const { manager, services } = createHarness();
    const service = services.get('nfe');
    const pendingSend = manager.sendMessage('nfe', 'criar nota para teste');

    await vi.waitFor(() => {
      expect(manager.getConversation('nfe').pendingConfirmation).not.toBeNull();
    });
    manager.resolveConfirmation('nfe', false);
    await pendingSend;

    expect(service.list()).toHaveLength(8);
    expect(manager.getConversation('nfe').messages.at(-1)?.text).toBe('Ação concluída.');
    expect(manager.getConversation('nfe').messages.at(-1)?.tools).toContain('create_invoice');
  });

  it('nova conversa limpa somente o contexto, destrói a sessão e é persistida', async () => {
    const storage = createMemoryStorage();
    const { manager, promptService, services } = createHarness({ storage });
    await manager.sendMessage('nfe', 'Nota de produtos');
    await manager.sendMessage('nfse', 'Nota de serviços');

    const nfeSession = promptService.sessions.find((item) => item.contextId === 'nfe')?.session;
    expect(manager.newConversation('nfe')).toBe(true);
    expect(nfeSession?.destroy).toHaveBeenCalledOnce();
    expect(manager.getConversation('nfe').messages).toEqual([]);
    expect(manager.getConversation('nfse').messages).toHaveLength(2);
    expect(services.get('nfe').list()).toHaveLength(8);

    await manager.sendMessage('nfe', 'Depois de limpar');
    expect(promptService.creates.at(-1).contextId).toBe('nfe');
    expect(promptService.creates.at(-1).history).toEqual([]);
    expect(manager.getConversation('nfe').messages).toHaveLength(2);

    const second = createHarness({ storage });
    expect(second.manager.getConversation('nfe').messages.map((message) => message.text)).toEqual([
      'Depois de limpar',
      'Resposta NF-e: Depois de limpar',
    ]);
    expect(second.manager.getConversation('nfse').messages).toHaveLength(2);
  });

  it('converte falha de inicialização em mensagem de erro e não mistura o histórico', async () => {
    const promptService = createFakePromptService({ failFirst: true });
    const { manager } = createHarness({ promptService });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await manager.sendMessage('nfe', 'Primeira tentativa');
    expect(result).toBe(false);
    const afterFailure = manager.getConversation('nfe');
    expect(afterFailure.busy).toBe(false);
    expect(afterFailure.messages).toHaveLength(2);
    expect(afterFailure.messages.at(-1)?.isError).toBe(true);
    expect(afterFailure.messages.at(-1)?.text).toMatch(/On-device AI/);

    expect(await manager.sendMessage('nfe', 'Segunda tentativa')).toBe(true);
    const successCreate = promptService.creates.at(-1);
    expect(successCreate.history).toEqual([]);
    expect(manager.getConversation('nfe').messages).toHaveLength(4);
    errorSpy.mockRestore();
  });

  it('mostra o checklist de correção quando o diagnóstico aponta tools desabilitadas', async () => {
    const promptService = createFakePromptService({ failFirst: true });
    promptService.getCapability = vi.fn(async () => ({
      state: 'tools-disabled',
      title: 'Habilite o suporte a tools no Chrome',
      message: 'A API existe, mas as ferramentas não estão ativas.',
      steps: [
        'Abra chrome://flags/#prompt-api-tool-use.',
        'Selecione Enabled e clique em Relaunch.',
      ],
    }));
    const { manager } = createHarness({ promptService });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await manager.sendMessage('nfe', 'Pergunta que falha');

    const lastMessage = manager.getConversation('nfe').messages.at(-1);
    expect(lastMessage?.isError).toBe(true);
    expect(lastMessage?.text).toContain('Habilite o suporte a tools no Chrome');
    expect(lastMessage?.text).toContain('chrome://flags/#prompt-api-tool-use');
    expect(lastMessage?.text).toContain('O que verificar');
    expect(lastMessage?.text).toContain('1. Abra chrome://flags/#prompt-api-tool-use.');
    errorSpy.mockRestore();
  });

  it('reinicia a sessão e permite tentar de novo quando o modelo devolve só respostas vazias', async () => {
    const promptService = createFakePromptService();
    const createSession = promptService.createSession.bind(promptService);
    promptService.createSession = vi.fn(async (context, options) => {
      const session = await createSession(context, options);
      if (promptService.sessions.length === 1) session.prompt = vi.fn(async () => []);
      return session;
    });
    const { manager } = createHarness({ promptService });
    const warningSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await manager.sendMessage('nfe', 'Quais NF-e estão canceladas?')).toBe(false);
    const firstSession = promptService.sessions[0].session;
    expect(firstSession.prompt).toHaveBeenCalledTimes(3);
    expect(firstSession.destroy).toHaveBeenCalledOnce();

    const afterFailure = manager.getConversation('nfe');
    expect(afterFailure.busy).toBe(false);
    expect(afterFailure.messages).toHaveLength(2);
    expect(afterFailure.messages.at(-1)?.isError).toBe(true);
    expect(afterFailure.messages.at(-1)?.text).toMatch(/não retornou texto/i);

    expect(await manager.sendMessage('nfe', 'Quais NF-e estão canceladas?')).toBe(true);
    expect(promptService.creates).toHaveLength(2);
    expect(promptService.creates[1].history).toEqual([]);
    expect(promptService.sessions).toHaveLength(2);
    expect(manager.getConversation('nfe').messages).toHaveLength(4);
    expect(manager.getConversation('nfe').messages.at(-1)?.text).toBe(
      'Resposta NF-e: Quais NF-e estão canceladas?',
    );
    warningSpy.mockRestore();
  });
});
