import { h } from '../shared/dom.js';

/**
 * Formulário modal para criar ou editar uma nota de um contexto.
 */
export class InvoiceFormDialog {
  #context;
  #onSave;
  #dialog;
  #form;
  #title;
  #error;
  #submitButton;
  /** @type {Map<string, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>} */
  #inputs = new Map();
  #mode = 'create';
  #recordId = null;

  /**
   * Cria o diálogo de formulário do contexto.
   * @param {Object} options - Dependências do formulário.
   * @param {import('../core/invoice-types.js').InvoiceContext} options.context - Contexto fiscal.
   * @param {(input: { mode: 'create' | 'update', id: string | null, values: Record<string, any> }) => void | Promise<void>} options.onSave - Callback que persiste os dados.
   */
  constructor({ context, onSave }) {
    this.#context = context;
    this.#onSave = onSave;
    this.#dialog = document.createElement('dialog');
    this.#dialog.className = 'dialog invoice-dialog';
    this.#dialog.setAttribute('aria-labelledby', `${context.id}-invoice-form-title`);
    this.#dialog.addEventListener('close', () => this.#clearError());
    this.#dialog.addEventListener('click', (event) => {
      if (event.target === this.#dialog) this.#dialog.close();
    });

    this.#title = h('h2', {
      className: 'dialog__title',
      id: `${context.id}-invoice-form-title`,
    });
    this.#error = h('p', { className: 'form-error', role: 'alert' });
    this.#submitButton = h('button', { type: 'submit', className: 'btn btn--primary' }, 'Salvar');

    const grid = h('div', { className: 'form-grid' });
    for (const field of context.fields) {
      if (field.editable === false) continue;
      grid.append(this.#buildField(field));
    }

    const computed = context.fields.filter((field) => field.editable === false);
    const computedNote =
      computed.length > 0
        ? h(
            'p',
            { className: 'form-note' },
            `Calculado automaticamente pelo sistema: ${computed.map((field) => field.label).join(', ')}.`,
          )
        : null;

    const actions = h(
      'div',
      { className: 'dialog__actions' },
      h(
        'button',
        {
          type: 'button',
          className: 'btn btn--ghost',
          onClick: () => this.#dialog.close(),
        },
        'Cancelar',
      ),
      this.#submitButton,
    );

    this.#form = h(
      'form',
      { className: 'dialog__body invoice-form', noValidate: true },
      this.#title,
      this.#error,
      grid,
      computedNote,
      actions,
    );
    this.#form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.#handleSubmit();
    });
    this.#form.addEventListener('input', () => {
      this.#error.textContent = '';
      for (const input of this.#inputs.values()) input.removeAttribute('aria-invalid');
    });

    this.#dialog.append(this.#form);
    document.body.append(this.#dialog);
  }

  /**
   * Cria o grupo de label, controle e ajuda de um campo.
   * @param {import('../core/invoice-types.js').InvoiceField} field - Descritor do campo.
   * @returns {HTMLElement} Grupo do campo.
   */
  #buildField(field) {
    const id = `${this.#context.id}-field-${field.key}`;
    const helpId = `${id}-help`;
    const common = {
      id,
      name: field.key,
      'aria-describedby': helpId,
      autocomplete: 'off',
    };

    /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} */
    let input;

    if (field.type === 'select') {
      input = /** @type {HTMLSelectElement} */ (
        h(
          'select',
          common,
          h('option', { value: '' }, 'Selecione...'),
          ...(field.options ?? []).map((option) =>
            h('option', { value: option.value }, option.label),
          ),
        )
      );
    } else if (field.type === 'textarea') {
      input = /** @type {HTMLTextAreaElement} */ (
        h('textarea', {
          ...common,
          rows: 3,
          placeholder: field.placeholder ?? '',
          maxLength: field.maxLength,
        })
      );
    } else {
      input = /** @type {HTMLInputElement} */ (
        h('input', {
          ...common,
          type: field.type,
          placeholder: field.placeholder ?? '',
          min: field.min,
          max: field.max,
          step: field.type === 'number' ? String(1 / 10 ** (field.precision ?? 0)) : undefined,
          maxLength: field.type === 'text' ? field.maxLength : undefined,
          inputMode: field.type === 'number' ? 'decimal' : undefined,
        })
      );
    }

    input.required = Boolean(field.required);
    this.#inputs.set(field.key, input);

    const label = h(
      'label',
      { htmlFor: id },
      field.label,
      field.required
        ? h('span', { className: 'required-mark', 'aria-hidden': 'true' }, ' *')
        : null,
    );
    const help = h('p', { className: 'field-help', id: helpId }, field.help ?? '');

    return h(
      'div',
      { className: `form-field${field.type === 'textarea' ? ' form-field--wide' : ''}` },
      label,
      input,
      help,
    );
  }

  /**
   * Preenche os campos com os valores fornecidos.
   * @param {Record<string, any>} values - Valores do registro ou padrões.
   * @returns {void}
   */
  #fill(values) {
    for (const [key, input] of this.#inputs) {
      const value = values[key];
      input.value = value === undefined || value === null ? '' : String(value);
    }
  }

  /**
   * Abre o formulário para criar um novo registro com os padrões do contexto.
   * @returns {void}
   */
  openCreate() {
    this.#mode = 'create';
    this.#recordId = null;
    this.#title.textContent = `Nova ${this.#context.label}`;
    this.#fill(this.#context.createDefaults(new Date()));
    this.#clearError();
    this.#dialog.showModal();
  }

  /**
   * Abre o formulário preenchido para editar um registro existente.
   * @param {Record<string, any>} record - Registro que será editado.
   * @returns {void}
   */
  openEdit(record) {
    this.#mode = 'update';
    this.#recordId = record.id;
    this.#title.textContent = `Editar ${this.#context.label} nº ${record.numero}`;
    this.#fill(record);
    this.#clearError();
    this.#dialog.showModal();
  }

  /**
   * Coleta os valores do formulário, convertendo campos numéricos.
   * @returns {Record<string, any>} Valores prontos para o serviço.
   */
  #collectValues() {
    const values = {};
    for (const field of this.#context.fields) {
      if (field.editable === false) continue;
      const input = this.#inputs.get(field.key);
      if (!input) continue;
      const raw = input.value;
      values[field.key] = field.type === 'number' ? (raw === '' ? undefined : Number(raw)) : raw;
    }
    return values;
  }

  /**
   * Envia os dados ao callback de persistência e trata erros de validação no próprio formulário.
   * @returns {Promise<void>}
   */
  async #handleSubmit() {
    this.#clearError();
    this.#submitButton.disabled = true;
    try {
      await this.#onSave({
        mode: this.#mode,
        id: this.#recordId,
        values: this.#collectValues(),
      });
      this.#dialog.close('saved');
    } catch (error) {
      this.#error.textContent =
        error instanceof Error ? error.message : 'Não foi possível salvar a nota.';
      const details = /** @type {any} */ (error)?.details;
      if (details && typeof details === 'object') {
        for (const [key, input] of this.#inputs) {
          if (details[key]) input.setAttribute('aria-invalid', 'true');
        }
      }
    } finally {
      this.#submitButton.disabled = false;
    }
  }

  /**
   * Limpa a mensagem de erro e as marcas de validação.
   * @returns {void}
   */
  #clearError() {
    this.#error.textContent = '';
    for (const input of this.#inputs.values()) input.removeAttribute('aria-invalid');
  }
}
