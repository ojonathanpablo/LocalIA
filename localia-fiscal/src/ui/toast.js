import { h } from '../shared/dom.js';

/**
 * Exibe mensagens temporárias de sucesso, informação ou erro.
 */
export class ToastCenter {
  #root;

  /**
   * Cria o controlador de toasts.
   * @param {HTMLElement} root - Contêiner onde os avisos serão inseridos.
   */
  constructor(root) {
    this.#root = root;
  }

  /**
   * Exibe um toast que desaparece automaticamente.
   * @param {string} message - Texto do aviso.
   * @param {'success' | 'error' | 'info'} [tone='success'] - Aparência do aviso.
   * @param {number} [duration=4000] - Tempo em milissegundos antes de remover.
   * @returns {void}
   */
  show(message, tone = 'success', duration = 4000) {
    const toast = h(
      'div',
      { className: `toast toast--${tone}`, role: 'status' },
      h('span', { className: 'toast__dot' }),
      h('span', {}, message),
    );
    this.#root.append(toast);
    window.setTimeout(() => toast.remove(), duration);
  }
}
