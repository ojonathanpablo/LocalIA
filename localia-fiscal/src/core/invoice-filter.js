/**
 * Remove acentos e converte para minúsculas para comparações de busca.
 * @param {unknown} value - Valor que será normalizado.
 * @returns {string} Texto normalizado.
 */
function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Converte um limite de valor em número quando possível.
 * @param {number | string | undefined} value - Valor informado no filtro.
 * @returns {number | null} Número finito ou null quando o filtro está vazio.
 */
function parseAmount(value) {
  if (value === '' || value === undefined || value === null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Filtra e ordena registros de uma tabela conforme o contexto e os filtros comuns.
 * @param {Record<string, any>[]} records - Registros disponíveis.
 * @param {import('./invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {import('./invoice-types.js').InvoiceFilters} [filters] - Filtros aplicados.
 * @returns {Record<string, any>[]} Nova lista filtrada e ordenada.
 */
export function filterInvoices(records, context, filters = {}) {
  const query = normalizeText(filters.query).trim();
  const status = String(filters.status ?? '').trim();
  const dateFrom = String(filters.dateFrom ?? '').trim();
  const dateTo = String(filters.dateTo ?? '').trim();
  const minAmount = parseAmount(filters.minAmount);
  const maxAmount = parseAmount(filters.maxAmount);

  return records
    .filter((record) => {
      if (
        query &&
        !context.searchFields.some((key) => normalizeText(record[key]).includes(query))
      ) {
        return false;
      }
      if (status && record.status !== status) return false;
      if (dateFrom && String(record[context.dateField]) < dateFrom) return false;
      if (dateTo && String(record[context.dateField]) > dateTo) return false;

      const amount = Number(record[context.amountField]);
      if (minAmount !== null && amount < minAmount) return false;
      if (maxAmount !== null && amount > maxAmount) return false;
      return true;
    })
    .sort((left, right) => {
      const byDate = String(right[context.dateField]).localeCompare(
        String(left[context.dateField]),
      );
      if (byDate !== 0) return byDate;
      return String(right.numero).localeCompare(String(left.numero));
    });
}
