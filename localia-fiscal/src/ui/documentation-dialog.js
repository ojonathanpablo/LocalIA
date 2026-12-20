import { h } from '../shared/dom.js';
import { markdownElement } from '../shared/markdown.js';

/**
 * Exibe a documentação do contexto ativo em um diálogo sanitizado.
 */
export class DocumentationDialog {
  /**
   * Abre a documentação de um contexto fiscal.
   * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
   * @returns {void}
   */
  open(context) {
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog docs-dialog';
    dialog.setAttribute('aria-labelledby', 'docs-dialog-title');
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });

    const closeButton = h(
      'button',
      { type: 'button', className: 'icon-button', 'aria-label': 'Fechar documentação' },
      '×',
    );
    closeButton.addEventListener('click', () => dialog.close());

    const content = h(
      'div',
      { className: 'docs-dialog__content' },
      h('p', { className: 'eyebrow' }, 'Documentação do contexto'),
      h('h2', { className: 'dialog__title', id: 'docs-dialog-title' }, context.title),
      h(
        'p',
        { className: 'dialog__text' },
        'Este é o mesmo guia usado pelo assistente para entender a tabela e as ferramentas.',
      ),
      h(
        'div',
        { className: 'docs-dialog__note' },
        h('strong', {}, 'Documento para estudo. '),
        'Os dados e as regras desta aplicação são fictícios e não representam obrigações fiscais reais.',
      ),
      markdownElement(context.docs, 'docs-markdown'),
    );

    const header = h(
      'div',
      { className: 'docs-dialog__header' },
      h('span', { className: 'docs-dialog__tag' }, context.label),
      closeButton,
    );

    dialog.append(h('div', { className: 'docs-dialog__inner' }, header, content));
    document.body.append(dialog);
    dialog.showModal();
  }
}
