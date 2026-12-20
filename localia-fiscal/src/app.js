import { LanguageModelAdapter } from './ai/language-model-adapter.js';
import { ConversationManager } from './ai/conversation-manager.js';
import { createInvoiceToolRegistry } from './ai/invoice-tools.js';
import { PromptService } from './ai/prompt-service.js';
import { contexts, contextsById } from './contexts/index.js';
import { InvoiceService } from './core/invoice-service.js';
import { LocalStorageInvoiceRepository } from './core/local-storage-invoice-repository.js';
import { h } from './shared/dom.js';
import { AssistantPanel } from './ui/assistant-panel.js';
import { ConfirmDialog } from './ui/confirm-dialog.js';
import { DocumentationDialog } from './ui/documentation-dialog.js';
import { HelpDialog } from './ui/help-dialog.js';
import { InvoiceScreen } from './ui/invoice-screen.js';
import { ToastCenter } from './ui/toast.js';

/**
 * Inicializa a aplicação LocalIA Fiscal no elemento raiz.
 * Monta dados, serviços, Prompt API, conversas e a interface das duas telas.
 * @param {HTMLElement} root - Elemento raiz da aplicação.
 * @returns {Promise<void>}
 */
export async function bootstrapApp(root) {
  const adapter = new LanguageModelAdapter();
  const promptService = new PromptService({ adapter });
  const services = new Map();
  const registries = new Map();

  for (const context of contexts) {
    const repository = new LocalStorageInvoiceRepository({
      key: context.storageKey,
      seed: context.seed,
    });
    const service = new InvoiceService({ context, repository });
    services.set(context.id, service);
    registries.set(context.id, createInvoiceToolRegistry({ context, service }));
  }

  const manager = new ConversationManager({
    contexts,
    promptService,
    adapter,
    registries,
  });
  const capability = await promptService.getCapability();
  const toastRoot = h('div', { className: 'toast-region', 'aria-live': 'polite' });
  const toast = new ToastCenter(toastRoot);
  const confirmDialog = new ConfirmDialog();
  const docsDialog = new DocumentationDialog();
  const helpDialog = new HelpDialog();

  const tabs = contexts.map((context) =>
    h(
      'button',
      {
        type: 'button',
        role: 'tab',
        id: `tab-${context.id}`,
        className: 'context-tab',
        dataset: { contextId: context.id },
        'aria-controls': `screen-${context.id}`,
        'aria-selected': 'false',
        tabIndex: -1,
      },
      h('span', { className: 'context-tab__label' }, context.label),
      h('span', { className: 'context-tab__hint' }, context.id === 'nfe' ? 'Produtos' : 'Serviços'),
    ),
  );
  const tablist = h(
    'nav',
    { className: 'context-tabs', role: 'tablist', 'aria-label': 'Contextos fiscais' },
    ...tabs,
  );
  const tabsById = new Map(tabs.map((tab) => [tab.dataset.contextId, tab]));

  const header = h(
    'header',
    { className: 'topbar' },
    h(
      'div',
      { className: 'brand' },
      h('span', { className: 'brand__mark', 'aria-hidden': 'true' }, 'LF'),
      h(
        'div',
        {},
        h('p', { className: 'brand__name' }, 'LocalIA Fiscal'),
        h('p', { className: 'brand__tagline' }, 'Estudo de assistente fiscal local'),
      ),
    ),
    tablist,
    h(
      'div',
      { className: 'topbar__tags', 'aria-label': 'Características do projeto' },
      h('span', { className: 'tag' }, 'Dados fictícios'),
      h('span', { className: 'tag tag--local' }, '100% local'),
    ),
  );

  const screensContainer = h('div', { className: 'workspace__screens' });
  const workspace = h('main', { className: 'workspace' }, screensContainer);
  const footer = h(
    'footer',
    { className: 'page-footer' },
    h('span', {}, 'Projeto de estudo com dados fictícios — não emite documentos fiscais.'),
    h(
      'div',
      { className: 'page-footer__right' },
      h('span', { className: 'page-footer__stack' }, 'Prompt API · tools · estado local'),
      h(
        'button',
        {
          type: 'button',
          className: 'footer-link',
          onClick: () => helpDialog.open(),
        },
        'Solução de problemas',
      ),
    ),
  );

  const assistantDialog = document.createElement('dialog');
  assistantDialog.id = 'assistant-dialog';
  assistantDialog.className = 'assistant-dialog';
  assistantDialog.setAttribute('aria-label', 'Assistente de IA');
  const assistantLauncherLabel = h(
    'span',
    { className: 'assistant-launcher__label' },
    'Assistente IA',
  );
  const assistantLauncher = h(
    'button',
    {
      type: 'button',
      className: 'assistant-launcher',
      'aria-haspopup': 'dialog',
      'aria-controls': 'assistant-dialog',
      onClick: () => void openAssistant(),
    },
    h('span', { className: 'assistant-launcher__mark', 'aria-hidden': 'true' }, 'IA'),
    assistantLauncherLabel,
  );

  root.replaceChildren(
    h(
      'div',
      { className: 'app-shell' },
      header,
      workspace,
      footer,
      toastRoot,
      assistantDialog,
      assistantLauncher,
    ),
  );

  const screensById = new Map();
  const panelsById = new Map();
  let capabilityPollId = null;
  let activeContextId = 'nfe';

  /**
   * Revalida a disponibilidade da IA, atualiza os dois painéis e controla o polling de preparação.
   * @returns {Promise<void>}
   */
  async function refreshCapability() {
    try {
      const next = await promptService.getCapability();
      for (const panel of panelsById.values()) panel.setCapability(next);
      scheduleCapabilityPolling(next.state === 'prepare');
    } catch (error) {
      console.error('Falha ao revalidar a disponibilidade da IA local:', error);
      scheduleCapabilityPolling(false);
    }
  }

  /**
   * Liga ou desliga a verificação periódica enquanto o modelo está sendo preparado.
   * @param {boolean} shouldPoll - true para manter a verificação a cada quatro segundos.
   * @returns {void}
   */
  function scheduleCapabilityPolling(shouldPoll) {
    if (shouldPoll && capabilityPollId === null) {
      capabilityPollId = window.setInterval(() => void refreshCapability(), 4000);
      return;
    }
    if (!shouldPoll && capabilityPollId !== null) {
      window.clearInterval(capabilityPollId);
      capabilityPollId = null;
    }
  }

  /**
   * Revalida a IA e abre o painel da conversa em um pop-up sobre a tabela.
   * @returns {Promise<void>}
   */
  async function openAssistant() {
    if (assistantDialog.open) return;
    await refreshCapability();
    assistantDialog.showModal();
    const input = panelsById.get(activeContextId)?.element.querySelector('.composer__input');
    if (input instanceof HTMLTextAreaElement && !input.disabled) {
      window.setTimeout(() => input.focus(), 50);
    }
  }

  for (const context of contexts) {
    const screen = new InvoiceScreen({
      context,
      service: services.get(context.id),
      notify: toast,
      confirmDialog,
      docsDialog,
    });
    screen.element.id = `screen-${context.id}`;
    screen.element.setAttribute('role', 'tabpanel');
    screen.element.setAttribute('aria-labelledby', `tab-${context.id}`);
    screen.mount(screensContainer);
    screensById.set(context.id, screen);

    const panel = new AssistantPanel({
      context,
      manager,
      capability,
      confirmDialog,
      onRecheck: refreshCapability,
      onClose: () => assistantDialog.close(),
    });
    panel.element.id = `assistant-${context.id}`;
    panel.mount(assistantDialog);
    panelsById.set(context.id, panel);
  }

  assistantDialog.addEventListener('click', (event) => {
    if (event.target === assistantDialog) assistantDialog.close();
  });
  assistantDialog.addEventListener('close', () => assistantLauncher.focus());

  /**
   * Ativa uma das duas telas, atualizando abas, painéis e o hash da URL.
   * @param {string} contextId - Id do contexto que será exibido.
   * @param {Object} [options] - Opções de atualização.
   * @param {boolean} [options.updateHash=true] - Se true, grava o contexto no hash.
   * @returns {void}
   */
  function setActiveContext(contextId, { updateHash = true } = {}) {
    if (!contextsById.has(contextId)) return;
    activeContextId = contextId;

    for (const context of contexts) {
      const selected = context.id === contextId;
      const tab = tabsById.get(context.id);
      tab?.classList.toggle('is-active', selected);
      tab?.setAttribute('aria-selected', String(selected));
      if (tab) tab.tabIndex = selected ? 0 : -1;
      screensById.get(context.id).element.hidden = !selected;
      panelsById.get(context.id).element.hidden = !selected;
    }

    assistantLauncherLabel.textContent = `Assistente ${contextsById.get(contextId).label}`;
    document.title = `LocalIA Fiscal — ${contextsById.get(contextId).label}`;
    if (updateHash && window.location.hash !== `#${contextId}`) {
      window.history.replaceState(null, '', `#${contextId}`);
    }
  }

  tablist.addEventListener('click', (event) => {
    const tab = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (event.target).closest('[data-context-id]')
    );
    const contextId = tab?.dataset.contextId;
    if (contextId) setActiveContext(contextId);
  });

  tablist.addEventListener('keydown', (event) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();

    const currentIndex = tabs.findIndex((tab) => tab.classList.contains('is-active'));
    let nextIndex = currentIndex;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;

    const nextTab = tabs[nextIndex];
    const contextId = nextTab?.dataset.contextId;
    if (!contextId) return;
    setActiveContext(contextId);
    nextTab.focus();
  });

  window.addEventListener('hashchange', () => {
    const contextId = window.location.hash.slice(1);
    if (contextsById.has(contextId)) setActiveContext(contextId, { updateHash: false });
  });

  const initialContextId = window.location.hash.slice(1);
  const initial = contextsById.has(initialContextId) ? initialContextId : 'nfe';
  setActiveContext(initial);
  tabsById.get(initial)?.focus({ preventScroll: true });

  scheduleCapabilityPolling(capability.state === 'prepare');
}
