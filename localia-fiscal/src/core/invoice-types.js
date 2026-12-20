/**
 * @typedef {'text' | 'textarea' | 'number' | 'date' | 'month' | 'select'} InvoiceFieldType
 */

/**
 * Descreve um campo de uma nota fiscal.
 * @typedef {Object} InvoiceField
 * @property {string} key - Nome da propriedade no registro.
 * @property {string} label - Nome exibido na interface.
 * @property {InvoiceFieldType} type - Tipo do controle de formulário.
 * @property {string} [help] - Orientação curta exibida no formulário e na documentação da tool.
 * @property {boolean} [required] - Indica se o campo é obrigatório no registro final.
 * @property {boolean} [editable] - Indica se o campo pode ser informado pelo usuário; padrão: true.
 * @property {boolean} [unique] - Indica que o valor não pode se repetir no contexto.
 * @property {string | number} [defaultValue] - Valor usado quando o campo não é informado.
 * @property {number} [min] - Menor valor numérico permitido.
 * @property {number} [max] - Maior valor numérico permitido.
 * @property {number} [precision] - Quantidade de casas decimais de um campo numérico.
 * @property {number} [maxLength] - Tamanho máximo de um campo de texto.
 * @property {Array<{ value: string, label: string }>} [options] - Opções de um campo de seleção.
 * @property {'currency' | 'date' | 'month' | 'status'} [format] - Formato de exibição na tabela.
 * @property {string} [placeholder] - Texto de apoio exibido no campo.
 */

/**
 * Descreve um filtro aplicado à tabela e à tool de listagem.
 * @typedef {Object} InvoiceFilters
 * @property {string} [query] - Busca textual em campos pesquisáveis.
 * @property {string} [status] - Status exato.
 * @property {string} [dateFrom] - Data inicial inclusive, em YYYY-MM-DD.
 * @property {string} [dateTo] - Data final inclusive, em YYYY-MM-DD.
 * @property {number | string} [minAmount] - Valor mínimo do campo de total do contexto.
 * @property {number | string} [maxAmount] - Valor máximo do campo de total do contexto.
 */

/**
 * Configuração de um contexto fiscal e de sua tabela.
 * @typedef {Object} InvoiceContext
 * @property {'nfe' | 'nfse'} id - Identificador usado em rotas, storage e sessões.
 * @property {string} label - Sigla exibida nas abas.
 * @property {string} title - Título completo da tela.
 * @property {string} description - Explicação curta do contexto.
 * @property {string} storageKey - Chave dos registros no localStorage.
 * @property {string} conversationStorageKey - Chave do histórico de conversa.
 * @property {string} docs - Conteúdo do llms.txt deste contexto.
 * @property {InvoiceField[]} fields - Campos do registro.
 * @property {string[]} tableColumns - Chaves exibidas na tabela, na ordem.
 * @property {string[]} searchFields - Campos considerados pela busca textual.
 * @property {string} dateField - Campo usado pelos filtros de período.
 * @property {string} amountField - Campo usado pelos filtros de valor.
 * @property {string} partyField - Campo que representa a outra parte da nota.
 * @property {string} partyLabel - Nome exibido para a outra parte da nota.
 * @property {string} primaryStatus - Status considerado principal para o resumo da tela.
 * @property {string[]} createRequiredFields - Campos obrigatórios na criação via tool.
 * @property {(now: Date) => Record<string, unknown>} createDefaults - Valores padrão para novos registros.
 * @property {(values: Record<string, any>) => Record<string, number>} calculate - Campos derivados.
 * @property {(values: Record<string, any>) => string[]} [businessRules] - Validações extras do contexto.
 * @property {Record<string, any>[]} seed - Dados fictícios iniciais.
 * @property {string[]} quickPrompts - Sugestões exibidas no chat vazio.
 */

/**
 * Interface de persistência dos registros de um contexto.
 * @typedef {Object} InvoiceRepository
 * @property {() => Record<string, any>[]} getAll - Retorna todos os registros.
 * @property {(records: Record<string, any>[]) => void} replaceAll - Substitui todos os registros.
 * @property {() => void} reset - Restaura os dados iniciais do contexto.
 */

export {};
