import { ValidationError } from './errors.js';

/**
 * Verifica se um valor é um objeto simples, que não seja array nem null.
 * @param {unknown} value - Valor a ser testado.
 * @returns {boolean} true quando o valor é um objeto simples.
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Arredonda um número para uma quantidade fixa de casas decimais.
 * @param {number} value - Número original.
 * @param {number} precision - Quantidade de casas decimais.
 * @returns {number} Número arredondado.
 */
function roundToPrecision(value, precision) {
  const factor = 10 ** precision;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Verifica se uma string representa uma data real no formato AAAA-MM-DD.
 * @param {string} value - Texto que será verificado.
 * @returns {boolean} true quando a data é válida.
 */
function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Normaliza e valida o valor de um campo de acordo com seu descritor.
 * @param {import('./invoice-types.js').InvoiceField} field - Descritor do campo.
 * @param {unknown} rawValue - Valor recebido.
 * @param {Record<string, string>} errors - Objeto que recebe erros por campo.
 * @returns {string | number | undefined} Valor normalizado ou undefined quando ausente.
 */
function normalizeFieldValue(field, rawValue, errors) {
  if (rawValue === undefined || rawValue === null) {
    if (field.required) errors[field.key] = `O campo ${field.label} é obrigatório.`;
    return undefined;
  }

  if (field.type === 'number') {
    const normalized = typeof rawValue === 'number' ? rawValue : Number(String(rawValue).trim());

    if (rawValue === '' || !Number.isFinite(normalized)) {
      errors[field.key] = `${field.label} deve ser um número válido.`;
      return undefined;
    }
    if (field.min !== undefined && normalized < field.min) {
      errors[field.key] = `${field.label} deve ser maior ou igual a ${field.min}.`;
      return undefined;
    }
    if (field.max !== undefined && normalized > field.max) {
      errors[field.key] = `${field.label} deve ser menor ou igual a ${field.max}.`;
      return undefined;
    }

    return field.precision === undefined
      ? normalized
      : roundToPrecision(normalized, field.precision);
  }

  if (field.type === 'select') {
    const value = String(rawValue);
    const allowed = field.options?.map((option) => option.value) ?? [];
    if (!allowed.includes(value)) {
      errors[field.key] = `${field.label} deve ser: ${allowed.join(', ')}.`;
      return undefined;
    }
    return value;
  }

  const value = String(rawValue).trim();

  if (field.required && value === '') {
    errors[field.key] = `O campo ${field.label} é obrigatório.`;
    return undefined;
  }
  if (field.maxLength !== undefined && value.length > field.maxLength) {
    errors[field.key] = `${field.label} deve ter no máximo ${field.maxLength} caracteres.`;
    return undefined;
  }
  if (field.type === 'date' && value !== '' && !isValidIsoDate(value)) {
    errors[field.key] = `${field.label} deve ser uma data no formato AAAA-MM-DD.`;
    return undefined;
  }
  if (field.type === 'month' && value !== '' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    errors[field.key] = `${field.label} deve ser um mês no formato AAAA-MM.`;
    return undefined;
  }

  return value;
}

/**
 * Valida os campos editáveis e calcula os campos derivados de uma nota.
 * @param {import('./invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {Record<string, any>} values - Valores que serão normalizados.
 * @param {Record<string, string>} fieldErrors - Erros já encontrados antes da normalização.
 * @returns {Record<string, any>} Registro com valores normalizados e calculados.
 * @throws {ValidationError} Quando os dados não passam nas regras do contexto.
 */
function finalizeValues(context, values, fieldErrors) {
  const errors = { ...fieldErrors };
  const editableFields = context.fields.filter((field) => field.editable !== false);

  for (const field of editableFields) {
    const normalized = normalizeFieldValue(field, values[field.key], errors);
    if (normalized === undefined) {
      delete values[field.key];
    } else {
      values[field.key] = normalized;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError(Object.values(errors).join(' '), errors);
  }

  const businessErrors = context.businessRules?.(values) ?? [];
  if (businessErrors.length > 0) {
    throw new ValidationError(businessErrors.join(' '));
  }

  const calculated = context.calculate(values);
  for (const [key, value] of Object.entries(calculated)) {
    if (!Number.isFinite(value)) {
      throw new ValidationError(`Não foi possível calcular o campo ${key}.`);
    }
    values[key] = value;
  }

  return values;
}

/**
 * Rejeita campos desconhecidos ou não editáveis em uma entrada.
 * @param {import('./invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {Record<string, any>} input - Dados recebidos.
 * @returns {Record<string, string>} Erros encontrados por campo.
 */
function findUnknownFields(context, input) {
  const editableKeys = new Set(
    context.fields.filter((field) => field.editable !== false).map((field) => field.key),
  );
  const errors = {};

  for (const key of Object.keys(input)) {
    if (!editableKeys.has(key)) {
      errors[key] = `O campo "${key}" não pode ser informado.`;
    }
  }
  return errors;
}

/**
 * Prepara um novo registro aplicando valores padrão, validações e cálculos do contexto.
 * @param {import('./invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {Record<string, any>} input - Dados informados.
 * @param {Date} [now=new Date()] - Data usada pelos valores padrão.
 * @returns {Record<string, any>} Valores normalizados e calculados, sem id.
 * @throws {ValidationError} Quando os dados são inválidos.
 */
export function prepareCreate(context, input, now = new Date()) {
  if (!isPlainObject(input)) {
    throw new ValidationError('Os dados da nota devem ser um objeto.');
  }

  const errors = findUnknownFields(context, input);
  const values = { ...context.createDefaults(now) };
  for (const field of context.fields) {
    if (field.editable === false) continue;
    if (input[field.key] !== undefined) values[field.key] = input[field.key];
  }

  return finalizeValues(context, values, errors);
}

/**
 * Prepara uma alteração parcial sobre um registro existente, recalculando os campos derivados.
 * @param {import('./invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {Record<string, any>} existing - Registro atual.
 * @param {Record<string, any>} changes - Campos que serão alterados.
 * @returns {Record<string, any>} Registro completo e normalizado.
 * @throws {ValidationError} Quando os dados são inválidos.
 */
export function prepareUpdate(context, existing, changes) {
  if (!isPlainObject(changes)) {
    throw new ValidationError('As alterações devem ser um objeto.');
  }
  if (Object.keys(changes).length === 0) {
    throw new ValidationError('Informe ao menos um campo para alterar.');
  }

  const errors = findUnknownFields(context, changes);
  const values = { ...existing };
  for (const field of context.fields) {
    if (field.editable === false) continue;
    if (changes[field.key] !== undefined) values[field.key] = changes[field.key];
  }

  const prepared = finalizeValues(context, values, errors);
  delete prepared.id;
  return prepared;
}
