import { LanguageModelAdapter } from './language-model-adapter.js';
import { buildSystemPrompt } from './prompt-builder.js';

const SESSION_MODALITIES = {
  expectedInputs: [{ type: 'text' }, { type: 'tool-response' }],
  expectedOutputs: [{ type: 'text' }, { type: 'tool-call' }],
};

/**
 * @typedef {Object} AssistantCapability
 * @property {'ready' | 'prepare' | 'unsupported' | 'tools-disabled' | 'unavailable'} state - Estado do assistente.
 * @property {string} title - Título curto para a interface.
 * @property {string} message - Orientação para o usuário.
 * @property {string[]} steps - O que verificar ou habilitar para resolver o problema.
 */

const CAPABILITY_STEPS = {
  unsupported: [
    'Use o Google Chrome atualizado para desktop (148 ou mais recente).',
    'Ative On-device AI em chrome://settings/ai e reinicie o Chrome.',
    'Confira também chrome://flags/#prompt-api: a opção Prompt API precisa estar habilitada; depois clique em Relaunch.',
    'Em navegador gerenciado, verifique chrome://policy e se as APIs de IA estão liberadas.',
    'Requisitos: mais de 4 GB de VRAM ou 16 GB de RAM com 4 núcleos, e 22 GB livres no volume do perfil.',
    'Se o console mostrar erros de extensões (ex.: quillbot-content.js ou chrome-extension://invalid/), desative ou atualize a extensão em opera://extensions (Opera) ou chrome://extensions (Chrome). Esses erros não são do LocalIA Fiscal.',
  ],
  toolsDisabled: [
    'Abra chrome://flags/#prompt-api-tool-use.',
    'Selecione Enabled e clique em Relaunch.',
    'Volte para esta página e clique em Verificar novamente.',
    'Se a opção não aparecer, atualize o Chrome e verifique chrome://policy.',
  ],
  unavailable: [
    'Ative On-device AI em chrome://settings/ai e reinicie o Chrome.',
    'Confirme as flags Prompt API (chrome://flags/#prompt-api) e Prompt API Tool Use (chrome://flags/#prompt-api-tool-use).',
    'Abra chrome://on-device-internals e confira Broker State e o estado do modelo. Se a página estiver bloqueada, habilite as páginas internas em chrome://chrome-urls.',
    'Confira os requisitos: mais de 4 GB de VRAM ou 16 GB de RAM com 4 núcleos, e 22 GB livres no volume do perfil.',
    'Em navegador gerenciado, verifique chrome://policy (BuiltInAIAPIsEnabled e GenAILocalFoundationalModelSettings).',
  ],
};

/**
 * Orquestra a disponibilidade e a criação de sessões da Prompt API.
 */
export class PromptService {
  #adapter;

  /**
   * Cria o serviço com o adaptador da API do Chrome.
   * @param {Object} [options] - Dependências do serviço.
   * @param {LanguageModelAdapter} [options.adapter] - Adaptador do LanguageModel.
   */
  constructor({ adapter = new LanguageModelAdapter() } = {}) {
    this.#adapter = adapter;
  }

  /**
   * Verifica o ambiente e devolve um estado compreensível para a interface.
   * @returns {Promise<AssistantCapability>} Estado atual do assistente neste navegador.
   */
  async getCapability() {
    if (!this.#adapter.hasLanguageModel()) {
      return {
        state: 'unsupported',
        title: 'Prompt API indisponível neste navegador',
        message:
          'O Chrome não expôs a API LanguageModel que o assistente usa. Veja o que verificar:',
        steps: CAPABILITY_STEPS.unsupported,
      };
    }

    if (!this.#adapter.hasToolSupport()) {
      return {
        state: 'tools-disabled',
        title: 'Habilite o suporte a tools no Chrome',
        message:
          'A Prompt API existe, mas o Chrome não expôs as ferramentas de function calling. Sem elas o assistente não consegue consultar nem alterar as notas.',
        steps: CAPABILITY_STEPS.toolsDisabled,
      };
    }

    try {
      const availability = await this.#adapter.availability(SESSION_MODALITIES);
      if (availability === 'available') {
        return {
          state: 'ready',
          title: 'IA local pronta',
          message: 'O modelo está carregado e pronto para usar.',
          steps: [],
        };
      }
      if (availability === 'downloadable') {
        return {
          state: 'prepare',
          title: 'Modelo será preparado',
          message: 'No primeiro envio, o Chrome poderá baixar o modelo local. Isso pode demorar.',
          steps: [],
        };
      }
      if (availability === 'downloading') {
        return {
          state: 'prepare',
          title: 'Modelo em download',
          message:
            'O modelo local ainda está sendo baixado; o primeiro envio pode demorar até ficar pronto.',
          steps: [],
        };
      }
      return {
        state: 'unavailable',
        title: 'IA local indisponível',
        message:
          'O Chrome reconhece a API, mas não conseguiu disponibilizar o modelo local com as opções necessárias.',
        steps: CAPABILITY_STEPS.unavailable,
      };
    } catch (error) {
      console.error('Falha ao consultar a disponibilidade da IA local:', error);
      return {
        state: 'unavailable',
        title: 'IA local indisponível',
        message:
          'Não foi possível consultar a disponibilidade do modelo local. Verifique as configurações e recarregue a página.',
        steps: CAPABILITY_STEPS.unavailable,
      };
    }
  }

  /**
   * Cria uma sessão de IA com a documentação do contexto, histórico e tools fornecidos.
   * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
   * @param {Object} [options] - Opções da sessão.
   * @param {Array<{ role: 'user' | 'assistant', content: string }>} [options.history] - Mensagens anteriores para retomar a conversa.
   * @param {Array<Record<string, any>>} [options.tools] - Definições de tools no formato exigido pelo LanguageModel.
   * @param {(loaded: number) => void} [options.onDownloadProgress] - Recebe o progresso de download entre 0 e 1.
   * @returns {Promise<any>} Sessão do LanguageModel criada.
   */
  async createSession(context, { history = [], tools = [], onDownloadProgress } = {}) {
    /** @type {Record<string, any>} */
    const options = {
      ...SESSION_MODALITIES,
      initialPrompts: [{ role: 'system', content: buildSystemPrompt(context) }, ...history],
      tools,
    };

    if (onDownloadProgress) {
      options.monitor = (monitor) => {
        monitor.addEventListener('downloadprogress', (event) => {
          onDownloadProgress(Number(event.loaded));
        });
      };
    }

    return this.#adapter.create(options);
  }
}
