const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const monthNames = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

/**
 * Arredonda um valor monetário para duas casas decimais.
 * @param {number} value - Valor que será arredondado.
 * @returns {number} Valor arredondado.
 */
export function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Formata um número como moeda brasileira.
 * @param {number | string} value - Valor a ser formatado.
 * @returns {string} Texto no formato monetário de pt-BR.
 */
export function formatCurrency(value) {
  return currencyFormatter.format(Number(value));
}

/**
 * Converte uma data para o formato ISO de data, usando o fuso local.
 * @param {Date} [date=new Date()] - Data que será convertida.
 * @returns {string} Data no formato YYYY-MM-DD.
 */
export function toIsoDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converte uma data para o formato ISO de mês, usando o fuso local.
 * @param {Date} [date=new Date()] - Data que será convertida.
 * @returns {string} Mês no formato YYYY-MM.
 */
export function toIsoMonth(date = new Date()) {
  return toIsoDate(date).slice(0, 7);
}

/**
 * Formata uma data ISO para o padrão brasileiro.
 * @param {string} isoDate - Data no formato YYYY-MM-DD.
 * @returns {string} Data no formato DD/MM/YYYY.
 */
export function formatDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return String(isoDate ?? '');
  const [year, month, day] = String(isoDate).split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Formata um mês ISO para uma forma curta em português.
 * @param {string} isoMonth - Mês no formato YYYY-MM.
 * @returns {string} Mês no formato "nov/2026".
 */
export function formatMonth(isoMonth) {
  if (!/^\d{4}-\d{2}$/.test(String(isoMonth))) return String(isoMonth ?? '');
  const [year, month] = String(isoMonth).split('-');
  return `${monthNames[Number(month) - 1]}/${year}`;
}

/**
 * Retorna o rótulo legível de uma opção de campo, como o texto de um status.
 * @param {import('../core/invoice-types.js').InvoiceField} field - Campo de seleção.
 * @param {string} value - Valor armazenado.
 * @returns {string} Rótulo apresentável.
 */
export function getOptionLabel(field, value) {
  return field.options?.find((option) => option.value === value)?.label ?? String(value ?? '');
}

/**
 * Formata o valor de um campo de acordo com o descritor do contexto.
 * @param {import('../core/invoice-types.js').InvoiceField} field - Descritor do campo.
 * @param {unknown} value - Valor armazenado no registro.
 * @returns {string} Valor pronto para exibição.
 */
export function formatFieldValue(field, value) {
  if (value === null || value === undefined || value === '') return '—';

  switch (field.format) {
    case 'currency':
      return formatCurrency(Number(value));
    case 'date':
      return formatDate(String(value));
    case 'month':
      return formatMonth(String(value));
    case 'status':
      return getOptionLabel(field, String(value));
    default:
      return String(value);
  }
}

/**
 * Remove um eventual rótulo "markdown" isolado no início da resposta do modelo.
 * @param {string} text - Texto bruto retornado pela IA.
 * @returns {string} Texto sem o rótulo inicial, quando presente.
 */
export function stripFormattingLabel(text) {
  return text.replace(/^\s*(?:\*\*|__)?markdown(?:\*\*|__)?\s*[:.\-–—]?\s*(?:\r?\n|$)/i, '');
}
