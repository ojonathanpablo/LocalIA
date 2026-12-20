import troubleshootingMarkdown from '../content/troubleshooting.md?raw';
import { h } from '../shared/dom.js';
import { markdownElement } from '../shared/markdown.js';

/**
 * Exibe a solução de problemas do projeto em um diálogo.
 */
export class HelpDialog {
  /**
   * Abre o guia de solução de problemas.
   * @returns {void}
   */
  open() {
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog docs-dialog help-dialog';
    dialog.setAttribute('aria-labelledby', 'help-dialog-title');
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });

    const closeButton = h(
      'button',
      { type: 'button', className: 'icon-button', 'aria-label': 'Fechar solução de problemas' },
      '×',
    );
    closeButton.addEventListener('click', () => dialog.close());

    const content = h(
      'div',
      { className: 'docs-dialog__content' },
      h('p', { className: 'eyebrow' }, 'Ajuda do LocalIA Fiscal'),
      h('h2', { className: 'dialog__title', id: 'help-dialog-title' }, 'Solução de problemas'),
      markdownElement(troubleshootingMarkdown, 'docs-markdown'),
    );

    const header = h(
      'div',
      { className: 'docs-dialog__header' },
      h('span', { className: 'docs-dialog__tag' }, 'Diagnóstico'),
      closeButton,
    );

    dialog.append(h('div', { className: 'docs-dialog__inner' }, header, content));
    document.body.append(dialog);
    dialog.showModal();
  }
}
