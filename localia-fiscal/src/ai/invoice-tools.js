import { formatCurrency } from '../shared/format.js';
import { ToolRegistry } from './tool-registry.js';

/**
 * Encontra um campo do contexto pela chave.
 * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {string} key - Chave do campo.
 * @returns {import('../core/invoice-types.js').InvoiceField} Descritor do campo.
 */
function fieldOf(context, key) {
  const field = context.fields.find((item) => item.key === key);
  if (!field) throw new Error(`Campo "${key}" não existe em ${context.label}.`);
  return field;
}

/**
 * Constrói a descrição de um registro para uma confirmação legível.
 * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @param {Record<string, any>} record - Registro que será descrito.
 * @returns {string} Texto curto com tipo, número e parte relacionada.
 */
function describeRecord(context, record) {
  return `${context.label} nº ${record.numero} — ${record[context.partyField] ?? 'sem cliente'}`;
}

/**
 * Converte a definição de um campo em uma propriedade JSON Schema para tools.
 * @param {import('../core/invoice-types.js').InvoiceField} field - Campo do contexto.
 * @returns {Record<string, any>} Propriedade equivalente para o modelo.
 */
function toToolProperty(field) {
  /** @type {Record<string, any>} */
  const property = {
    description: field.help ?? field.label,
  };

  if (field.type === 'number') {
    property.type = 'number';
    if (field.min !== undefined) property.minimum = field.min;
    if (field.max !== undefined) property.maximum = field.max;
  } else {
    property.type = 'string';
    if (field.type === 'select') property.enum = field.options?.map((option) => option.value);
    if (field.maxLength !== undefined) property.maxLength = field.maxLength;
  }

  return property;
}

/**
 * Monta as propriedades editáveis e a lista de obrigatórias para criar uma nota.
 * @param {import('../core/invoice-types.js').InvoiceContext} context - Contexto fiscal.
 * @returns {{ properties: Record<string, any>, required: string[] }} Esquema de criação.
 */
function buildCreateSchema(context) {
  const editableFields = context.fields.filter((field) => field.editable !== false);
  const properties = Object.fromEntries(
    editableFields.map((field) => [field.key, toToolProperty(field)]),
  );
  return {
    properties,
    required: context.createRequiredFields.filter((key) => properties[key]),
  };
}

/**
 * Cria o registro de tools de um contexto, ligado ao seu InvoiceService.
 * @param {Object} options - Dependências das tools.
 * @param {import('../core/invoice-types.js').InvoiceContext} options.context - Contexto fiscal.
 * @param {import('../core/invoice-service.js').InvoiceService} options.service - Serviço de notas do contexto.
 * @returns {ToolRegistry} Registro com as seis tools do contexto.
 */
export function createInvoiceToolRegistry({ context, service }) {
  const registry = new ToolRegistry();
  const editables = context.fields.filter((field) => field.editable !== false);
  const createSchema = buildCreateSchema(context);
  const statusField = fieldOf(context, 'status');
  const searchLabels = context.searchFields
    .map((key) => fieldOf(context, key).label.toLowerCase())
    .join(', ');
  const amountLabel = fieldOf(context, context.amountField).label;
  const idDescription =
    'Id exato retornado por find_invoice_by_number ou list_invoices. Nunca invente um id e nunca peça um id ao usuário.';

  registry.register({
    name: 'list_invoices',
    description: `Lista e filtra ${context.label}. Use SEMPRE antes de responder perguntas sobre registros existentes. Para localizar pelo número exato, prefira find_invoice_by_number. Retorna { total, limit, offset, items }.`,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: `Busca textual em: ${searchLabels}.`,
        },
        status: {
          type: 'string',
          enum: statusField.options?.map((option) => option.value),
          description: `Status exato. Valores: ${statusField.options?.map((option) => option.value).join(', ')}.`,
        },
        dateFrom: {
          type: 'string',
          description: 'Data inicial inclusiva do período, no formato AAAA-MM-DD.',
        },
        dateTo: {
          type: 'string',
          description: 'Data final inclusiva do período, no formato AAAA-MM-DD.',
        },
        minAmount: {
          type: 'number',
          description: `Valor mínimo de ${amountLabel}, em reais.`,
        },
        maxAmount: {
          type: 'number',
          description: `Valor máximo de ${amountLabel}, em reais.`,
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Quantidade máxima de registros retornados. Padrão: 20.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Quantidade de registros a pular para paginar. Padrão: 0.',
        },
      },
      additionalProperties: false,
    },
    statusLabel: 'Consultando a tabela...',
    execute(args) {
      const limit = args.limit ?? 20;
      const offset = args.offset ?? 0;
      const { limit: _limit, offset: _offset, ...filters } = args;
      const all = service.list(filters);
      return {
        total: all.length,
        limit,
        offset,
        items: all.slice(offset, offset + limit),
      };
    },
  });

  registry.register({
    name: 'find_invoice_by_number',
    description: `Localiza ${context.label} pelo número exato. Use quando o usuário citar um número de nota (ex.: "5005"). Retorna { total, items } e cada item inclui o campo id. Nunca peça um id ao usuário.`,
    inputSchema: {
      type: 'object',
      properties: {
        numero: {
          type: 'string',
          description: `Número exato da ${context.label}, sem "#". Ex.: "5005".`,
        },
      },
      required: ['numero'],
      additionalProperties: false,
    },
    statusLabel: 'Localizando a nota pelo número...',
    execute(args) {
      const target = String(args.numero).trim().toLowerCase();
      const matches = service
        .list()
        .filter((record) => String(record.numero).trim().toLowerCase() === target);
      return { total: matches.length, items: matches };
    },
  });

  registry.register({
    name: 'get_invoice',
    description: `Retorna todos os campos de uma ${context.label} pelo id exato. Se você só tem o número da nota, chame find_invoice_by_number antes; nunca peça um id ao usuário.`,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: idDescription },
      },
      required: ['id'],
      additionalProperties: false,
    },
    statusLabel: 'Consultando o registro...',
    execute(args) {
      return service.getById(args.id);
    },
  });

  registry.register({
    name: 'create_invoice',
    description: `Cria uma ${context.label}. O sistema pede confirmação antes de executar. Campos omitidos usam os padrões da documentação. Retorna o registro criado.`,
    inputSchema: {
      type: 'object',
      properties: createSchema.properties,
      required: createSchema.required,
      additionalProperties: false,
    },
    mutates: true,
    statusLabel: `Criando ${context.label}...`,
    summarize(args) {
      const amountField = editables.find((field) => field.type === 'number');
      const amount = amountField ? args[amountField.key] : undefined;
      const amountText = typeof amount === 'number' ? ` — ${formatCurrency(amount)}` : '';
      return `Criar ${context.label} nº ${args.numero ?? '?'} — ${args[context.partyField] ?? 'cliente não informado'}${amountText}.`;
    },
    execute(args) {
      return service.create(args);
    },
  });

  registry.register({
    name: 'update_invoice',
    description: `Altera campos de uma ${context.label} existente. Use o id exato retornado por find_invoice_by_number ou list_invoices; nunca peça um id ao usuário. O sistema pede confirmação antes de executar. Retorna o registro atualizado.`,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: idDescription },
        changes: {
          type: 'object',
          description:
            'Objeto com apenas os campos que serão alterados. Campos omitidos permanecem iguais.',
          properties: createSchema.properties,
          additionalProperties: false,
        },
      },
      required: ['id', 'changes'],
      additionalProperties: false,
    },
    mutates: true,
    statusLabel: `Atualizando ${context.label}...`,
    summarize(args) {
      let record;
      try {
        record = service.getById(args.id);
      } catch {
        return `Alterar ${context.label} de id ${args.id}.`;
      }
      const labels = Object.keys(args.changes ?? {}).map((key) => {
        const field = context.fields.find((item) => item.key === key);
        return field?.label ?? key;
      });
      return `Alterar ${describeRecord(context, record)}: ${labels.join(', ') || 'sem campos'}.`;
    },
    execute(args) {
      return service.update(args.id, args.changes);
    },
  });

  registry.register({
    name: 'delete_invoice',
    description: `Exclui uma ${context.label} pelo id exato retornado por find_invoice_by_number ou list_invoices. Nunca peça um id ao usuário. O sistema pede confirmação antes de executar. Retorna o registro removido.`,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: idDescription },
      },
      required: ['id'],
      additionalProperties: false,
    },
    mutates: true,
    statusLabel: `Excluindo ${context.label}...`,
    summarize(args) {
      try {
        return `Excluir ${describeRecord(context, service.getById(args.id))}.`;
      } catch {
        return `Excluir ${context.label} de id ${args.id}.`;
      }
    },
    execute(args) {
      return service.remove(args.id);
    },
  });

  return registry;
}
