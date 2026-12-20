import { h } from '../shared/dom.js';
import { formatFieldValue, getOptionLabel } from '../shared/format.js';

/**
 * Renderiza a tabela de notas de um contexto com ações de edição e exclusão.
 */
export class InvoiceTable {
  #context;
  #tbody;
  #onEdit;
  #onDelete;
  #element;
  #columnCount;

  /**
   * Cria a tabela de um contexto.
   * @param {Object} options - Opções da tabela.
   * @param {import('../core/invoice-types.js').InvoiceContext} options.context - Contexto fiscal.
   * @param {(id: string) => void} options.onEdit - Chamado ao clicar em Editar.
   * @param {(id: string) => void} options.onDelete - Chamado ao clicar em Excluir.
   */
  constructor({ context, onEdit, onDelete }) {
    this.#context = context;
    this.#onEdit = onEdit;
    this.#onDelete = onDelete;
    this.#columnCount = context.tableColumns.length + 1;

    const headRow = h(
      'tr',
      {},
      ...context.tableColumns.map((key) => {
        const field = context.fields.find((item) => item.key === key);
        return h(
          'th',
          {
            scope: 'col',
            className: field?.format === 'currency' ? 'is-numeric' : '',
          },
          field?.label ?? key,
        );
      }),
      h('th', { scope: 'col', className: 'table-actions-heading' }, 'Ações'),
    );
    const thead = h('thead', {}, headRow);
    this.#tbody = h('tbody');

    const table = h('table', { className: 'invoice-table' }, thead, this.#tbody);
    this.#element = h('div', { className: 'table-wrap' }, table);

    this.#tbody.addEventListener('click', (event) => {
      const button = /** @type {HTMLElement | null} */ (
        /** @type {HTMLElement} */ (event.target).closest('button[data-action]')
      );
      if (!button) return;

      const id = button.dataset.id;
      if (!id) return;
      if (button.dataset.action === 'edit') this.#onEdit(id);
      if (button.dataset.action === 'delete') this.#onDelete(id);
    });
  }

  /**
   * Retorna o elemento raiz da tabela.
   * @returns {HTMLElement} Contêiner da tabela.
   */
  get element() {
    return this.#element;
  }

  /**
   * Substitui as linhas da tabela pelos registros fornecidos.
   * @param {Record<string, any>[]} records - Registros já filtrados e ordenados.
   * @returns {void}
   */
  render(records) {
    if (records.length === 0) {
      const content = h(
        'div',
        { className: 'empty-state' },
        h('strong', {}, 'Nenhuma nota encontrada.'),
        h('span', {}, 'Ajuste os filtros ou crie a primeira nota.'),
      );
      this.#tbody.replaceChildren(h('tr', {}, h('td', { colSpan: this.#columnCount }, content)));
      return;
    }

    this.#tbody.replaceChildren(...records.map((record) => this.#renderRow(record)));
  }

  /**
   * Monta a linha de uma nota.
   * @param {Record<string, any>} record - Registro da tabela.
   * @returns {HTMLElement} Linha criada.
   */
  #renderRow(record) {
    const cells = this.#context.tableColumns.map((key) => {
      const field = this.#context.fields.find((item) => item.key === key);
      if (!field) return h('td');

      const isNumeric = field.format === 'currency';
      if (key === 'status') {
        return h(
          'td',
          {},
          h(
            'span',
            { className: `status-badge status-badge--${record.status}` },
            getOptionLabel(field, String(record.status)),
          ),
        );
      }

      return h(
        'td',
        { className: isNumeric ? 'is-numeric' : '' },
        formatFieldValue(field, record[key]),
      );
    });

    const actions = h(
      'td',
      { className: 'table-actions' },
      h(
        'button',
        {
          type: 'button',
          className: 'btn btn--tiny btn--ghost',
          dataset: { action: 'edit', id: record.id },
          'aria-label': `Editar ${this.#context.label} nº ${record.numero}`,
        },
        'Editar',
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'btn btn--tiny btn--ghost btn--ghost-danger',
          dataset: { action: 'delete', id: record.id },
          'aria-label': `Excluir ${this.#context.label} nº ${record.numero}`,
        },
        'Excluir',
      ),
    );

    return h('tr', {}, ...cells, actions);
  }
}
