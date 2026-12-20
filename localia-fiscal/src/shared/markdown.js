import DOMPurify from 'dompurify';
import { marked } from 'marked';

/**
 * Converte Markdown em HTML seguro para exibição no chat e na documentação.
 * @param {string} text - Conteúdo em Markdown.
 * @returns {string} HTML sanitizado.
 */
export function renderMarkdown(text) {
  const html = marked.parse(String(text ?? ''), { async: false });
  return DOMPurify.sanitize(/** @type {string} */ (html));
}

/**
 * Cria o elemento de uma resposta em Markdown já sanitizada.
 * @param {string} text - Conteúdo em Markdown.
 * @param {string} [className] - Classe CSS opcional para o contêiner.
 * @returns {HTMLElement} Elemento com o HTML renderizado.
 */
export function markdownElement(text, className = 'markdown') {
  const element = document.createElement('div');
  element.className = className;
  element.innerHTML = renderMarkdown(text);
  return element;
}
