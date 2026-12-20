/**
 * Cria um elemento DOM com atributos e filhos de forma declarativa.
 * @param {string} tag - Nome da tag HTML.
 * @param {Record<string, any>} [attributes] - Atributos, propriedades e eventos.
 * @param {...(Node | string | number | null | undefined | Array<Node | string | number | null | undefined>)} children - Filhos do elemento.
 * @returns {HTMLElement} Elemento criado.
 */
export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);

  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;

    if (key === 'className') {
      element.className = String(value);
    } else if (key === 'dataset') {
      Object.assign(element.dataset, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in element && key !== 'list' && key !== 'form') {
      /** @type {any} */ (element)[key] = value;
    } else if (value === true) {
      element.setAttribute(key, '');
    } else {
      element.setAttribute(key, String(value));
    }
  }

  for (const child of children.flat()) {
    if (child === null || child === undefined) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }

  return element;
}

/**
 * Junta classes condicionais em uma única string.
 * @param {...(string | false | null | undefined)} values - Classes candidatas.
 * @returns {string} Classes válidas separadas por espaço.
 */
export function classNames(...values) {
  return values.filter(Boolean).join(' ');
}

/**
 * Rola um elemento até o final.
 * @param {HTMLElement | null} element - Elemento que será rolado.
 * @returns {void}
 */
export function scrollToBottom(element) {
  if (element) element.scrollTop = element.scrollHeight;
}
