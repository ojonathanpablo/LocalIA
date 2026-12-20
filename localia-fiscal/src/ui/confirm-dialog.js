import { h } from '../shared/dom.js';

/**
 * Pede confirmação antes de uma ação destrutiva usando um dialog nativo.
 */
export class ConfirmDialog {
  /**
   * Abre um diálogo de confirmação e resolve a Promise com a escolha do usuário.
   * @param {Object} options - Conteúdo do diálogo.
   * @param {string} options.title - Título da confirmação.
   * @param {string} options.message - Explicação do que será feito.
   * @param {string} [options.confirmLabel='Confirmar'] - Texto do botão de confirmação.
   * @param {string} [options.cancelLabel='Cancelar'] - Texto do botão de cancelamento.
   * @param {'danger' | 'primary'} [options.tone='danger'] - Estilo do botão principal.
   * @returns {Promise<boolean>} true quando o usuário confirmou.
   */
  ask({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', tone = 'danger' }) {
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'dialog confirm-dialog';
      dialog.setAttribute('aria-labelledby', 'confirm-dialog-title');

      let finished = false;
      const finish = (result) => {
        if (finished) return;
        finished = true;
        dialog.close();
        dialog.remove();
        resolve(result);
      };

      const form = h(
        'form',
        { className: 'dialog__body' },
        h('p', { className: 'eyebrow' }, 'Confirme a ação'),
        h('h2', { className: 'dialog__title', id: 'confirm-dialog-title' }, title),
        h('p', { className: 'dialog__text' }, message),
        h(
          'div',
          { className: 'dialog__actions' },
          h(
            'button',
            { type: 'button', className: 'btn btn--ghost', onClick: () => finish(false) },
            cancelLabel,
          ),
          h(
            'button',
            {
              type: 'submit',
              className: `btn ${tone === 'danger' ? 'btn--danger' : 'btn--primary'}`,
            },
            confirmLabel,
          ),
        ),
      );

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        finish(true);
      });
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        finish(false);
      });
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) finish(false);
      });

      dialog.append(form);
      document.body.append(dialog);
      dialog.showModal();
      /** @type {HTMLElement | null} */ (form.querySelector('button[type="submit"]'))?.focus();
    });
  }
}
