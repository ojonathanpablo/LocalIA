import { describe, expect, it, vi } from 'vitest';
import { LanguageModelAdapter } from '../src/ai/language-model-adapter.js';
import { buildSystemPrompt } from '../src/ai/prompt-builder.js';
import { PromptService } from '../src/ai/prompt-service.js';
import { contextsById } from '../src/contexts/index.js';

const nfe = contextsById.get('nfe');
const nfse = contextsById.get('nfse');

/**
 * Cria um runtime falso da Prompt API.
 * @param {Object} [options] - Comportamento do runtime.
 * @param {boolean} [options.languageModel=true] - Expõe LanguageModel.
 * @param {boolean} [options.toolClasses=true] - Expõe os construtores de tool.
 * @param {'available' | 'downloadable' | 'downloading' | 'unavailable'} [options.availability='available'] - Resultado de availability().
 * @returns {{ runtime: any, create: ReturnType<typeof vi.fn>, availability: ReturnType<typeof vi.fn> }} Runtime e espiões.
 */
function createRuntime({
  languageModel = true,
  toolClasses = true,
  availability = 'available',
} = {}) {
  const create = vi.fn(async () => ({ prompt: vi.fn() }));
  const availabilitySpy = vi.fn(async () => availability);
  const runtime = {};

  if (languageModel) {
    runtime.LanguageModel = { create, availability: availabilitySpy };
  }
  if (toolClasses) {
    runtime.LanguageModelToolSuccess = class {};
    runtime.LanguageModelToolError = class {};
  }

  return { runtime, create, availability: availabilitySpy };
}

describe('buildSystemPrompt', () => {
  it('junta a política base, o contexto, a data e o llms.txt do contexto', () => {
    const prompt = buildSystemPrompt(nfe, new Date(2026, 11, 19, 12));
    expect(prompt).toContain('Contexto ativo: NF-e.');
    expect(prompt).toContain('Data de hoje (AAAA-MM-DD): 2026-12-19.');
    expect(prompt).toContain(nfe.docs.trim());
    expect(prompt).not.toContain(nfse.docs.trim().slice(0, 80));
    expect(prompt).toContain(
      'LEMBRETE FINAL: se o último pedido do usuário foi criar, alterar ou excluir',
    );
  });

  it('mantém o prompt de sistema bem abaixo do orçamento de 30 mil tokens', () => {
    for (const context of [nfe, nfse]) {
      const prompt = buildSystemPrompt(context, new Date(2026, 11, 19, 12));
      expect(prompt.length).toBeLessThan(6500);
    }
  });
});

describe('PromptService.getCapability', () => {
  it('informa quando o navegador não tem LanguageModel', async () => {
    const { runtime } = createRuntime({ languageModel: false, toolClasses: false });
    const capability = await new PromptService({
      adapter: new LanguageModelAdapter(runtime),
    }).getCapability();
    expect(capability.state).toBe('unsupported');
    expect(capability.steps.length).toBeGreaterThan(0);
    expect(capability.steps.join(' ')).toContain('chrome://settings/ai');
    expect(capability.steps.join(' ')).toContain('quillbot-content.js');
  });

  it('informa quando a API existe, mas falta o suporte a tools', async () => {
    const { runtime, availability } = createRuntime({ toolClasses: false });
    const capability = await new PromptService({
      adapter: new LanguageModelAdapter(runtime),
    }).getCapability();
    expect(capability.state).toBe('tools-disabled');
    expect(capability.steps.join(' ')).toContain('#prompt-api-tool-use');
    expect(capability.steps.join(' ')).toContain('Relaunch');
    expect(availability).not.toHaveBeenCalled();
  });

  it.each([
    ['available', 'ready'],
    ['downloadable', 'prepare'],
    ['downloading', 'prepare'],
    ['unavailable', 'unavailable'],
  ])('traduz availability "%s" para o estado "%s"', async (availability, expected) => {
    const { runtime } = createRuntime({
      availability: /** @type {any} */ (availability),
    });
    const capability = await new PromptService({
      adapter: new LanguageModelAdapter(runtime),
    }).getCapability();
    expect(capability.state).toBe(expected);
    if (expected === 'unavailable') {
      expect(capability.steps.join(' ')).toContain('chrome://on-device-internals');
    } else {
      expect(capability.steps).toEqual([]);
    }
  });

  it('trata exceção de availability como indisponível', async () => {
    const { runtime, availability } = createRuntime();
    availability.mockRejectedValueOnce(new Error('falha'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const capability = await new PromptService({
      adapter: new LanguageModelAdapter(runtime),
    }).getCapability();

    expect(capability.state).toBe('unavailable');
    consoleSpy.mockRestore();
  });
});

describe('PromptService.createSession', () => {
  it('envia histórico, tools, modalidades e monitor de progresso ao adaptador', async () => {
    const { runtime, create } = createRuntime();
    const service = new PromptService({ adapter: new LanguageModelAdapter(runtime) });
    const tools = [
      { name: 'list_invoices', description: 'Lista', inputSchema: { type: 'object' } },
    ];
    /** @type {Array<{ role: 'user' | 'assistant', content: string }>} */
    const history = [
      { role: 'user', content: 'Pergunta anterior' },
      { role: 'assistant', content: 'Resposta anterior' },
    ];
    const onDownloadProgress = vi.fn();

    await service.createSession(nfe, { history, tools, onDownloadProgress });

    const options = create.mock.calls[0][0];
    expect(options.expectedInputs).toEqual(
      expect.arrayContaining([{ type: 'text' }, { type: 'tool-response' }]),
    );
    expect(options.expectedOutputs).toEqual(
      expect.arrayContaining([{ type: 'text' }, { type: 'tool-call' }]),
    );
    expect(options.tools).toBe(tools);
    expect(options.initialPrompts).toHaveLength(3);
    expect(options.initialPrompts[0]).toEqual({
      role: 'system',
      content: expect.stringContaining('NF-e'),
    });
    expect(options.initialPrompts.slice(1)).toEqual(history);

    let progressListener;
    options.monitor({
      addEventListener(eventName, listener) {
        if (eventName === 'downloadprogress') progressListener = listener;
      },
    });
    progressListener({ loaded: 0.42 });
    expect(onDownloadProgress).toHaveBeenCalledWith(0.42);
  });

  it('não registra monitor quando nenhum callback de progresso é fornecido', async () => {
    const { runtime, create } = createRuntime();
    const service = new PromptService({ adapter: new LanguageModelAdapter(runtime) });
    await service.createSession(nfe);
    expect(create.mock.calls[0][0]).not.toHaveProperty('monitor');
  });
});
