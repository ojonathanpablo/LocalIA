import { h } from '../shared/dom.js';
import { formatCurrency, getOptionLabel } from '../shared/format.js';
import { InvoiceFormDialog } from './invoice-form-dialog.js';
import { InvoiceTable } from './invoice-table.js';

/**
 * Tela de um contexto fiscal: resumo, filtros, tabela e ações de CRUD.
 */
export class InvoiceScreen {
  #context;
  #service;
  #notify;
  #confirmDialog;
  #docsDialog;
  #root;
  #formDialog;
  #table;
  #filters = { query: '', status: '', dateFrom: '', dateTo: '', minAmount: '', maxAmount: '' };
  #filterInputs = new Map();
  #statTotal;
  #statPrimary;
  #statAmount;
  #summary;

  /**
   * Cria a tela de um contexto fiscal.
   * @param {Object} options - Dependências da tela.
   * @param {import('../core/invoice-types.js').InvoiceContext} options.context - Contexto fiscal.
   * @param {import('../core/invoice-service.js').InvoiceService} options.service - Serviço de notas do contexto.
   * @param {import('./toast.js').ToastCenter} options.notify - Central de avisos.
   * @param {import('./confirm-dialog.js').ConfirmDialog} options.confirmDialog - Diálogo de confirmação.
   * @param {import('./documentation-dialog.js').DocumentationDialog} options.docsDialog - Diálogo de documentação.
   */
  constructor({ context, service, notify, confirmDialog, docsDialog }) {
    this.#context = context;
    this.#service = service;
    this.#notify = notify;
    this.#confirmDialog = confirmDialog;
    this.#docsDialog = docsDialog;

    this.#formDialog = new InvoiceFormDialog({
      context,
      onSave: (payload) => this.#saveRecord(payload),
    });
    this.#table = new InvoiceTable({
      context,
      onEdit: (id) => this.#editRecord(id),
      onDelete: (id) => void this.#deleteRecord(id),
    });

    this.#root = this.#build();
    this.#service.addEventListener('change', () => this.render());
  }

  /**
   * Retorna o elemento raiz da tela.
   * @returns {HTMLElement} Elemento raiz.
   */
  get element() {
    return this.#root;
  }

  /**
   * Monta a tela em um contêiner e faz a primeira renderização.
   * @param {HTMLElement} container - Elemento que receberá a tela.
   * @returns {void}
   */
  mount(container) {
    container.append(this.#root);
    this.render();
  }

  /**
   * Monta a estrutura estática da tela uma única vez.
   * @returns {HTMLElement} Elemento raiz construído.
   */
  #build() {
    const context = this.#context;
    const statusField = context.fields.find((field) => field.key === 'status');
    const primaryStatusLabel = statusField
      ? getOptionLabel(statusField, context.primaryStatus)
      : context.primaryStatus;

    const root = h('section', {
      className: 'invoice-screen',
      'aria-labelledby': `${context.id}-screen-title`,
    });

    const header = h(
      'header',
      { className: 'screen-header' },
      h(
        'div',
        { className: 'screen-heading' },
        h('p', { className: 'eyebrow' }, 'Tabela fictícia · contexto fiscal'),
        h('h1', { id: `${context.id}-screen-title` }, context.title),
        h('p', { className: 'screen-subtitle' }, context.description),
      ),
      h(
        'div',
        { className: 'screen-actions' },
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn--ghost',
            onClick: () => this.#docsDialog.open(context),
          },
          'Documentação',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn--primary',
            onClick: () => this.#formDialog.openCreate(),
          },
          `+ Nova ${context.label}`,
        ),
      ),
    );

    this.#statTotal = h('strong', { className: 'stat-card__value' }, '—');
    this.#statPrimary = h('strong', { className: 'stat-card__value' }, '—');
    this.#statAmount = h('strong', { className: 'stat-card__value stat-card__value--money' }, '—');
    const stats = h(
      'div',
      { className: 'stats-grid' },
      h(
        'article',
        { className: 'stat-card' },
        h('span', { className: 'stat-card__label' }, 'Registros'),
        this.#statTotal,
        h('span', { className: 'stat-card__hint' }, 'Total na tabela'),
      ),
      h(
        'article',
        { className: 'stat-card' },
        h('span', { className: 'stat-card__label' }, `${primaryStatusLabel}s`),
        this.#statPrimary,
        h('span', { className: 'stat-card__hint' }, 'Status principal'),
      ),
      h(
        'article',
        { className: 'stat-card stat-card--accent' },
        h(
          'span',
          { className: 'stat-card__label' },
          context.fields.find((field) => field.key === context.amountField)?.label ?? 'Valor',
        ),
        this.#statAmount,
        h('span', { className: 'stat-card__hint' }, 'Somatório dos registros'),
      ),
    );

    const filterBar = this.#buildFilters();
    this.#summary = h('p', { className: 'table-summary', 'aria-live': 'polite' });
    const panel = h(
      'section',
      { className: 'panel table-panel', 'aria-label': `Registros de ${context.label}` },
      filterBar,
      this.#table.element,
      h(
        'footer',
        { className: 'table-panel__footer' },
        this.#summary,
        h('span', { className: 'table-panel__legend' }, 'Dados locais e fictícios'),
      ),
    );

    root.append(header, stats, panel);
    return root;
  }

  /**
   * Cria os controles de filtro, ligados ao estado local da tela.
   * @returns {HTMLElement} Barra de filtros.
   */
  #buildFilters() {
    const context = this.#context;
    const statusField = context.fields.find((field) => field.key === 'status');
    const searchLabels = context.searchFields
      .map((key) => context.fields.find((field) => field.key === key)?.label ?? key)
      .join(', ');

    const createInput = (key, attributes) => {
      const input = h('input', attributes);
      this.#filterInputs.set(key, input);
      return input;
    };

    const query = createInput('query', {
      type: 'search',
      className: 'filter-input',
      placeholder: `Buscar em: ${searchLabels}`,
      'aria-label': 'Buscar notas',
    });
    const status = h(
      'select',
      { className: 'filter-input', 'aria-label': 'Filtrar por status' },
      h('option', { value: '' }, 'Todos os status'),
      ...(statusField?.options ?? []).map((option) =>
        h('option', { value: option.value }, option.label),
      ),
    );
    this.#filterInputs.set('status', status);
    const dateFrom = createInput('dateFrom', {
      type: 'date',
      className: 'filter-input',
      'aria-label': 'Data inicial',
    });
    const dateTo = createInput('dateTo', {
      type: 'date',
      className: 'filter-input',
      'aria-label': 'Data final',
    });
    const minAmount = createInput('minAmount', {
      type: 'number',
      className: 'filter-input',
      min: '0',
      step: '0.01',
      placeholder: 'Mín.',
      'aria-label': 'Valor mínimo',
    });
    const maxAmount = createInput('maxAmount', {
      type: 'number',
      className: 'filter-input',
      min: '0',
      step: '0.01',
      placeholder: 'Máx.',
      'aria-label': 'Valor máximo',
    });

    const field = (label, input, extraClass = '') =>
      h(
        'label',
        { className: `filter-field ${extraClass}`.trim() },
        h('span', { className: 'filter-label' }, label),
        input,
      );

    const reset = h(
      'button',
      {
        type: 'button',
        className: 'btn btn--ghost btn--small filter-reset',
        onClick: () => this.#resetFilters(),
      },
      'Limpar filtros',
    );

    const bar = h(
      'div',
      { className: 'filter-bar', role: 'search' },
      field('Busca', query, 'filter-field--search'),
      field('Status', status),
      field('De', dateFrom),
      field('Até', dateTo),
      field('Valor mín.', minAmount, 'filter-field--amount'),
      field('Valor máx.', maxAmount, 'filter-field--amount'),
      reset,
    );

    bar.addEventListener('input', () => {
      this.#readFilters();
      this.#renderTable();
    });

    return bar;
  }

  /**
   * Copia os valores dos controles para o estado de filtros e volta à primeira página visual.
   * @returns {void}
   */
  #readFilters() {
    for (const [key, input] of this.#filterInputs) {
      this.#filters[key] = input.value;
    }
  }

  /**
   * Limpa todos os controles e filtros aplicados.
   * @returns {void}
   */
  #resetFilters() {
    for (const input of this.#filterInputs.values()) input.value = '';
    this.#readFilters();
    this.#renderTable();
  }

  /**
   * Atualiza os cartões de resumo, a tabela e o contador de resultados.
   * @returns {void}
   */
  render() {
    const all = this.#service.list();
    const filtered = this.#service.list(this.#filters);

    this.#statTotal.textContent = String(all.length);
    this.#statPrimary.textContent = String(
      all.filter((record) => record.status === this.#context.primaryStatus).length,
    );
    const totalAmount = all.reduce(
      (sum, record) => sum + Number(record[this.#context.amountField] ?? 0),
      0,
    );
    this.#statAmount.textContent = formatCurrency(totalAmount);

    this.#table.render(filtered);
    this.#summary.textContent =
      filtered.length === all.length
        ? `${all.length} registros na tabela.`
        : `Exibindo ${filtered.length} de ${all.length} registros.`;
  }

  /**
   * Renderiza apenas a tabela e o contador após uma mudança de filtros.
   * @returns {void}
   */
  #renderTable() {
    const filtered = this.#service.list(this.#filters);
    this.#table.render(filtered);
    this.#summary.textContent = `Exibindo ${filtered.length} de ${this.#service.list().length} registros.`;
  }

  /**
   * Persiste a criação ou edição feita pelo formulário e avisa o usuário.
   * @param {{ mode: 'create' | 'update', id: string | null, values: Record<string, any> }} input - Dados do formulário.
   * @returns {void}
   */
  #saveRecord({ mode, id, values }) {
    if (mode === 'create') {
      const created = this.#service.create(values);
      this.#notify.show(`${this.#context.label} nº ${created.numero} criada.`, 'success');
      return;
    }

    if (!id) throw new Error('Não foi possível identificar o registro que será editado.');
    const updated = this.#service.update(id, values);
    this.#notify.show(`${this.#context.label} nº ${updated.numero} atualizada.`, 'success');
  }

  /**
   * Abre o formulário de edição de um registro.
   * @param {string} id - Identificador do registro.
   * @returns {void}
   */
  #editRecord(id) {
    try {
      this.#formDialog.openEdit(this.#service.getById(id));
    } catch (error) {
      this.#notify.show(
        error instanceof Error ? error.message : 'Não foi possível abrir a nota.',
        'error',
      );
    }
  }

  /**
   * Pede confirmação e exclui um registro da interface.
   * @param {string} id - Identificador do registro.
   * @returns {Promise<void>}
   */
  async #deleteRecord(id) {
    try {
      const record = this.#service.getById(id);
      const confirmed = await this.#confirmDialog.ask({
        title: `Excluir ${this.#context.label} nº ${record.numero}?`,
        message: `A nota de ${record[this.#context.partyField]} será removida da tabela fictícia. Essa ação não pode ser desfeita.`,
        confirmLabel: 'Excluir',
        tone: 'danger',
      });
      if (!confirmed) return;

      this.#service.remove(id);
      this.#notify.show(`${this.#context.label} nº ${record.numero} excluída.`, 'success');
    } catch (error) {
      this.#notify.show(
        error instanceof Error ? error.message : 'Não foi possível excluir a nota.',
        'error',
      );
    }
  }
}
