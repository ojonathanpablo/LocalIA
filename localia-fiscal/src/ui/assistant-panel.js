import { h, scrollToBottom } from '../shared/dom.js';
import { markdownElement } from '../shared/markdown.js';

/**
 * Painel de conversa com o assistente de um contexto fiscal.
 * Renderiza mensagens, pedidos de confirmação, status e o compositor.
 */
export class AssistantPanel {
  #context;
  #manager;
  #capability;
  #confirmDialog;
  #onRecheck;
  #onClose;
  #root;
  #messagesElement;
  #pendingElement;
  #statusElement;
  #statusText;
  #capabilityElement;
  #form;
  #textarea;
  #sendButton;
  #newConversationButton;
  #renderedMessageCount = -1;

  /**
   * Cria o painel do assistente de um contexto.
   * @param {Object} options - Dependências do painel.
   * @param {import('../core/invoice-types.js').InvoiceContext} options.context - Contexto fiscal.
   * @param {import('../ai/conversation-manager.js').ConversationManager} options.manager - Gerenciador de conversas.
   * @param {import('../ai/prompt-service.js').AssistantCapability} options.capability - Estado da IA local.
   * @param {import('./confirm-dialog.js').ConfirmDialog} options.confirmDialog - Diálogo de confirmação.
   * @param {() => void | Promise<void>} [options.onRecheck] - Revalida a disponibilidade da IA.
   * @param {() => void} [options.onClose] - Fecha o pop-up do assistente.
   */
  constructor({ context, manager, capability, confirmDialog, onRecheck, onClose }) {
    this.#context = context;
    this.#manager = manager;
    this.#capability = capability;
    this.#confirmDialog = confirmDialog;
    this.#onRecheck = onRecheck;
    this.#onClose = onClose;
    this.#root = this.#build();
    this.#renderCapability();
    this.#manager.addEventListener('change', (event) => {
      const custom = /** @type {CustomEvent} */ (event);
      if (custom.detail?.contextId === context.id) this.render();
    });
  }

  /**
   * Retorna o elemento raiz do painel.
   * @returns {HTMLElement} Elemento raiz.
   */
  get element() {
    return this.#root;
  }

  /**
   * Monta o painel em um contêiner e faz a primeira renderização.
   * @param {HTMLElement} container - Elemento que receberá o painel.
   * @returns {void}
   */
  mount(container) {
    container.append(this.#root);
    this.render();
  }

  /**
   * Atualiza o estado de disponibilidade da IA e redesenha o painel.
   * @param {import('../ai/prompt-service.js').AssistantCapability} capability - Novo estado de disponibilidade.
   * @returns {void}
   */
  setCapability(capability) {
    this.#capability = capability;
    this.#renderCapability();
    this.render();
  }

  /**
   * Constrói a estrutura estável do painel e liga os eventos do compositor.
   * @returns {HTMLElement} Elemento raiz construído.
   */
  #build() {
    const context = this.#context;
    const fieldId = `assistant-input-${context.id}`;
    const titleId = `assistant-title-${context.id}`;

    this.#messagesElement = h('div', {
      className: 'assistant-messages',
      'aria-label': `Mensagens do assistente de ${context.label}`,
      'aria-live': 'polite',
    });
    this.#pendingElement = h('div', { className: 'assistant-pending', hidden: true });
    this.#statusText = h('span', { className: 'assistant-status__text' });
    this.#statusElement = h(
      'div',
      { className: 'assistant-status', role: 'status', 'aria-live': 'polite', hidden: true },
      h('span', { className: 'spinner', 'aria-hidden': 'true' }),
      this.#statusText,
    );
    this.#capabilityElement = h('div', { className: 'assistant-capability', hidden: true });
    this.#textarea = h('textarea', {
      id: fieldId,
      className: 'composer__input',
      rows: 1,
      maxLength: 2000,
      placeholder: `Pergunte sobre ${context.label} ou peça uma alteração...`,
    });
    this.#sendButton = h(
      'button',
      { type: 'submit', className: 'composer__send', 'aria-label': 'Enviar mensagem' },
      'Enviar',
    );
    this.#form = h(
      'form',
      { className: 'composer' },
      h('label', { className: 'sr-only', htmlFor: fieldId }, 'Mensagem para o assistente'),
      this.#textarea,
      this.#sendButton,
    );
    this.#newConversationButton = h(
      'button',
      {
        type: 'button',
        className: 'assistant-reset',
        onClick: () => void this.#startNewConversation(),
      },
      'Nova conversa',
    );
    const closeButton = h(
      'button',
      {
        type: 'button',
        className: 'assistant-close',
        'aria-label': 'Fechar assistente',
        title: 'Fechar',
        onClick: () => this.#onClose?.(),
      },
      '×',
    );

    this.#form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.#send();
    });
    this.#textarea.addEventListener('input', () => {
      this.#autoResize();
      this.#updateSendButton();
    });
    this.#textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        this.#form.requestSubmit();
      }
    });

    return h(
      'article',
      {
        className: 'assistant-panel',
        'aria-labelledby': titleId,
        dataset: { context: context.id },
      },
      h(
        'header',
        { className: 'assistant-header' },
        h(
          'div',
          { className: 'assistant-heading' },
          h('span', { className: 'assistant-mark', 'aria-hidden': 'true' }, 'IA'),
          h(
            'div',
            {},
            h('p', { className: 'assistant-eyebrow' }, 'Assistente local'),
            h('h2', { id: titleId }, `Assistente ${context.label}`),
          ),
        ),
        h(
          'div',
          { className: 'assistant-header__actions' },
          this.#newConversationButton,
          closeButton,
        ),
      ),
      this.#capabilityElement,
      this.#messagesElement,
      this.#pendingElement,
      this.#statusElement,
      this.#form,
      h(
        'p',
        { className: 'assistant-hint' },
        'Enter envia · Shift+Enter quebra linha · inferência no seu dispositivo',
      ),
    );
  }

  /**
   * Mostra ou oculta o aviso de disponibilidade da IA local.
   * @returns {void}
   */
  #renderCapability() {
    const capability = this.#capability;
    if (capability.state === 'ready') {
      this.#capabilityElement.hidden = true;
      return;
    }

    this.#capabilityElement.hidden = false;
    this.#capabilityElement.className = `assistant-capability assistant-capability--${capability.state}`;
    const content = [h('strong', {}, capability.title), h('p', {}, capability.message)];

    if (capability.steps?.length > 0) {
      content.push(
        h(
          'ol',
          { className: 'assistant-capability__steps' },
          ...capability.steps.map((step) => h('li', {}, step)),
        ),
      );
    }

    if (capability.state !== 'prepare' && this.#onRecheck) {
      content.push(
        h(
          'div',
          { className: 'assistant-capability__actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'assistant-capability__retry',
              onClick: () => void this.#onRecheck?.(),
            },
            'Verificar novamente',
          ),
        ),
      );
    }

    this.#capabilityElement.replaceChildren(...content);
  }

  /**
   * Indica se o estado de disponibilidade impede novos envios.
   * @returns {boolean} true quando o assistente não pode ser usado.
   */
  #isBlocked() {
    return ['unsupported', 'tools-disabled', 'unavailable'].includes(this.#capability.state);
  }

  /**
   * Renderiza a conversa atual, o pedido de confirmação e o estado do compositor.
   * @returns {void}
   */
  render() {
    const state = this.#manager.getConversation(this.#context.id);
    this.#renderMessages(state);
    this.#renderPending(state);
    this.#renderStatus(state);
    this.#updateComposer(state);
  }

  /**
   * Reconstrói a lista de mensagens da conversa.
   * @param {ReturnType<import('../ai/conversation-manager.js').ConversationManager['getConversation']>} state - Estado da conversa.
   * @returns {void}
   */
  #renderMessages(state) {
    const children = [];

    if (state.messages.length === 0) {
      const suggestions = h(
        'div',
        { className: 'suggestion-list' },
        ...this.#context.quickPrompts.map((prompt) =>
          h(
            'button',
            {
              type: 'button',
              className: 'suggestion',
              disabled: state.busy || this.#isBlocked(),
              onClick: () => void this.#sendSuggestion(prompt),
            },
            prompt,
          ),
        ),
      );
      children.push(
        h(
          'div',
          { className: 'assistant-empty' },
          h('span', { className: 'assistant-empty__mark', 'aria-hidden': 'true' }, '✦'),
          h('strong', {}, `Converse com a IA sobre ${this.#context.label}`),
          h(
            'p',
            {},
            'Pergunte sobre os dados ou peça para criar, editar, filtrar e excluir registros.',
          ),
          suggestions,
        ),
      );
    } else {
      for (const message of state.messages) {
        if (message.role === 'user') {
          children.push(
            h(
              'div',
              { className: 'message message--user' },
              h('div', { className: 'message__bubble' }, message.text),
            ),
          );
          continue;
        }

        const tools =
          message.tools?.length > 0
            ? h(
                'div',
                { className: 'message__tools' },
                h('span', { className: 'message__tools-label' }, 'Usou'),
                ...message.tools.map((name) => h('code', { className: 'tool-chip' }, name)),
              )
            : null;

        children.push(
          h(
            'div',
            {
              className: `message message--assistant${message.isError ? ' message--error' : ''}`,
            },
            h('div', { className: 'message__avatar', 'aria-hidden': 'true' }, 'IA'),
            h(
              'div',
              { className: 'message__assistant-content' },
              markdownElement(message.text, 'message__bubble markdown'),
              tools,
            ),
          ),
        );
      }
    }

    this.#messagesElement.replaceChildren(...children);
    if (state.messages.length !== this.#renderedMessageCount) {
      this.#renderedMessageCount = state.messages.length;
      scrollToBottom(this.#messagesElement);
    }
  }

  /**
   * Renderiza o cartão de confirmação de uma ação de escrita sugerida pela IA.
   * @param {{ pendingConfirmation: { callId: string, name: string, summary: string } | null }} state - Estado da conversa.
   * @returns {void}
   */
  #renderPending(state) {
    const pending = state.pendingConfirmation;
    if (!pending) {
      this.#pendingElement.hidden = true;
      this.#pendingElement.replaceChildren();
      return;
    }

    this.#pendingElement.hidden = false;
    this.#pendingElement.replaceChildren(
      h('p', { className: 'pending-eyebrow' }, 'Confirmação necessária'),
      h('p', { className: 'pending-summary' }, pending.summary),
      h('p', { className: 'pending-help' }, 'A IA só altera os dados depois que você confirmar.'),
      h(
        'div',
        { className: 'pending-actions' },
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn--ghost btn--small',
            onClick: () => this.#manager.resolveConfirmation(this.#context.id, false),
          },
          'Cancelar',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn--primary btn--small',
            onClick: () => this.#manager.resolveConfirmation(this.#context.id, true),
          },
          'Confirmar ação',
        ),
      ),
    );
  }

  /**
   * Atualiza a linha de status de progresso do assistente.
   * @param {{ busy: boolean, status: string }} state - Estado da conversa.
   * @returns {void}
   */
  #renderStatus(state) {
    const show = state.busy && Boolean(state.status);
    this.#statusElement.hidden = !show;
    if (show) this.#statusText.textContent = state.status;
  }

  /**
   * Atualiza os controles do compositor conforme o estado e a disponibilidade.
   * @param {{ busy: boolean, messages: Array<unknown> }} state - Estado da conversa.
   * @returns {void}
   */
  #updateComposer(state) {
    const blocked = this.#isBlocked();
    const disabled = blocked || state.busy;

    this.#textarea.disabled = disabled;
    this.#textarea.placeholder = blocked
      ? 'Assistente indisponível neste navegador'
      : state.busy
        ? 'Aguarde a resposta...'
        : `Pergunte sobre ${this.#context.label} ou peça uma alteração...`;
    this.#sendButton.disabled = disabled || this.#textarea.value.trim() === '';
    this.#newConversationButton.disabled = state.busy || state.messages.length === 0;
  }

  /**
   * Ajusta a altura do textarea ao conteúdo atual.
   * @returns {void}
   */
  #autoResize() {
    this.#textarea.style.height = 'auto';
    this.#textarea.style.height = `${Math.min(this.#textarea.scrollHeight, 128)}px`;
  }

  /**
   * Reavalia se o botão Enviar deve ficar disponível.
   * @returns {void}
   */
  #updateSendButton() {
    const state = this.#manager.getConversation(this.#context.id);
    this.#sendButton.disabled =
      this.#isBlocked() || state.busy || this.#textarea.value.trim() === '';
  }

  /**
   * Envia o texto atual do compositor pelo gerenciador de conversas.
   * @returns {Promise<void>}
   */
  async #send() {
    const state = this.#manager.getConversation(this.#context.id);
    const text = this.#textarea.value.trim();
    if (!text || state.busy || this.#isBlocked()) return;

    this.#textarea.value = '';
    this.#autoResize();
    await this.#manager.sendMessage(this.#context.id, text);
  }

  /**
   * Envia uma sugestão de pergunta clicada no estado vazio do chat.
   * @param {string} prompt - Texto sugerido.
   * @returns {Promise<void>}
   */
  async #sendSuggestion(prompt) {
    const state = this.#manager.getConversation(this.#context.id);
    if (state.busy || this.#isBlocked()) return;
    await this.#manager.sendMessage(this.#context.id, prompt);
  }

  /**
   * Pede confirmação e apaga apenas a conversa deste contexto.
   * @returns {Promise<void>}
   */
  async #startNewConversation() {
    const state = this.#manager.getConversation(this.#context.id);
    if (state.busy || state.messages.length === 0) return;

    const confirmed = await this.#confirmDialog.ask({
      title: `Nova conversa de ${this.#context.label}?`,
      message:
        'As mensagens desta conversa serão apagadas. A conversa do outro contexto e os dados das tabelas não serão afetados.',
      confirmLabel: 'Apagar conversa',
      tone: 'danger',
    });
    if (confirmed) this.#manager.newConversation(this.#context.id);
  }
}
