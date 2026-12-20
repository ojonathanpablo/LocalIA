/**
 * @typedef {Object} ToolResult
 * @property {boolean} ok - Indica se a tool foi executada com sucesso.
 * @property {any} [data] - Dados retornados em caso de sucesso.
 * @property {string} [error] - Mensagem de erro em caso de falha.
 */

/**
 * @typedef {Object} ToolDefinition
 * @property {string} name - Nome enviado ao modelo.
 * @property {string} description - Orientação do que a tool faz.
 * @property {Record<string, any>} inputSchema - JSON Schema dos argumentos.
 * @property {boolean} [mutates] - Indica que a tool altera dados e exige confirmação.
 * @property {string} [statusLabel] - Texto de progresso mostrado durante a execução.
 * @property {(args: Record<string, any>) => string} [summarize] - Resumo humano para confirmação.
 * @property {(args: Record<string, any>) => any | Promise<any>} execute - Implementação da tool.
 */

/**
 * Registra definições de tools e valida seus argumentos antes da execução.
 */
export class ToolRegistry {
  /** @type {Map<string, ToolDefinition>} */
  #definitions = new Map();

  /**
   * Registra uma definição de tool.
   * @param {ToolDefinition} definition - Definição completa da tool.
   * @returns {ToolRegistry} O próprio registro, permitindo encadeamento.
   * @throws {Error} Quando o nome é inválido ou já está registrado.
   */
  register(definition) {
    if (!definition?.name || typeof definition.execute !== 'function') {
      throw new Error('A tool precisa de name e execute.');
    }
    if (this.#definitions.has(definition.name)) {
      throw new Error(`A tool "${definition.name}" já foi registrada.`);
    }
    this.#definitions.set(definition.name, {
      mutates: false,
      ...definition,
      inputSchema: definition.inputSchema ?? { type: 'object', properties: {} },
    });
    return this;
  }

  /**
   * Retorna a definição de uma tool pelo nome.
   * @param {string} name - Nome da tool.
   * @returns {ToolDefinition | undefined} Definição encontrada.
   */
  getDefinition(name) {
    return this.#definitions.get(name);
  }

  /**
   * Retorna as tools no formato aceito pela opção `tools` do LanguageModel.
   * @returns {Array<{ name: string, description: string, inputSchema: Record<string, any> }>} Definições públicas.
   */
  getModelTools() {
    return [...this.#definitions.values()].map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema,
    }));
  }

  /**
   * Valida os argumentos de uma tool usando o JSON Schema simplificado da definição.
   * @param {string} name - Nome da tool.
   * @param {unknown} args - Argumentos recebidos do modelo.
   * @returns {string[]} Lista de erros de validação; vazia quando está válido.
   */
  validateArguments(name, args) {
    const definition = this.#definitions.get(name);
    if (!definition) return [`Ferramenta desconhecida: "${name}".`];
    return validateSchema(definition.inputSchema, args, 'arguments');
  }

  /**
   * Valida e executa uma tool, convertendo exceções em resultados de erro.
   * @param {string} name - Nome da tool.
   * @param {unknown} args - Argumentos recebidos.
   * @returns {Promise<ToolResult>} Resultado estruturado da execução.
   */
  async execute(name, args) {
    const definition = this.#definitions.get(name);
    if (!definition) return { ok: false, error: `Ferramenta desconhecida: "${name}".` };

    const errors = validateSchema(definition.inputSchema, args, 'arguments');
    if (errors.length > 0) return { ok: false, error: errors.join(' ') };

    try {
      const data = await definition.execute(/** @type {Record<string, any>} */ (args));
      return { ok: true, data };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'A ferramenta falhou.',
      };
    }
  }
}

/**
 * Valida um valor contra um subconjunto de JSON Schema usado pelas tools.
 * @param {Record<string, any>} schema - Esquema do valor.
 * @param {unknown} value - Valor a ser validado.
 * @param {string} path - Caminho legível do valor para as mensagens.
 * @returns {string[]} Erros encontrados.
 */
export function validateSchema(schema, value, path = 'arguments') {
  const errors = [];

  if (schema.type === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return [`${path} deve ser um objeto.`];
    }

    const object = /** @type {Record<string, any>} */ (value);
    const properties = schema.properties ?? {};
    for (const requiredKey of schema.required ?? []) {
      if (object[requiredKey] === undefined) {
        errors.push(`${path}.${requiredKey} é obrigatório.`);
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(object)) {
        if (!(key in properties)) errors.push(`${path}.${key} não é um argumento permitido.`);
      }
    }
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (object[key] !== undefined) {
        errors.push(...validateSchema(propertySchema, object[key], `${path}.${key}`));
      }
    }
    return errors;
  }

  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path} deve ser um destes valores: ${schema.enum.join(', ')}.`);
    return errors;
  }

  if (schema.type === 'string') {
    if (typeof value !== 'string') {
      errors.push(`${path} deve ser texto.`);
    } else {
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        errors.push(`${path} deve ter no máximo ${schema.maxLength} caracteres.`);
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        errors.push(`${path} deve ter no mínimo ${schema.minLength} caracteres.`);
      }
    }
  } else if (schema.type === 'number' || schema.type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push(`${path} deve ser um número.`);
    } else {
      if (schema.type === 'integer' && !Number.isInteger(value)) {
        errors.push(`${path} deve ser um número inteiro.`);
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        errors.push(`${path} deve ser maior ou igual a ${schema.minimum}.`);
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        errors.push(`${path} deve ser menor ou igual a ${schema.maximum}.`);
      }
    }
  } else if (schema.type === 'boolean' && typeof value !== 'boolean') {
    errors.push(`${path} deve ser booleano.`);
  }

  return errors;
}
