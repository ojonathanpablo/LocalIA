import nfeDocs from './llms.txt?raw';
import nfeSeed from './seed.json';
import { roundMoney, toIsoDate } from '../../shared/format.js';

/** @type {import('../../core/invoice-types.js').InvoiceContext} */
export const nfeContext = {
  id: 'nfe',
  label: 'NF-e',
  title: 'Notas Fiscais Eletrônicas',
  description: 'Notas fictícias de venda de produtos.',
  storageKey: 'localia-fiscal:nfe:v1',
  conversationStorageKey: 'localia-fiscal:conversation:nfe:v1',
  docs: nfeDocs,
  seed: nfeSeed,
  fields: [
    {
      key: 'numero',
      label: 'Número',
      type: 'text',
      required: true,
      unique: true,
      maxLength: 20,
      placeholder: 'Ex.: 1001',
      help: 'Número da NF-e. Texto obrigatório e único no contexto. Ex.: "1001".',
    },
    {
      key: 'serie',
      label: 'Série',
      type: 'text',
      required: true,
      maxLength: 3,
      placeholder: 'Ex.: 1',
      help: 'Série da NF-e. Texto. Padrão: "1".',
    },
    {
      key: 'emitente',
      label: 'Emitente',
      type: 'text',
      required: true,
      maxLength: 120,
      help: 'Nome do emitente. Padrão: "LocalIA Comércio de Tecnologia Ltda.".',
    },
    {
      key: 'destinatario',
      label: 'Destinatário',
      type: 'text',
      required: true,
      maxLength: 120,
      placeholder: 'Nome do cliente',
      help: 'Nome do destinatário. Texto obrigatório.',
    },
    {
      key: 'dataEmissao',
      label: 'Emissão',
      type: 'date',
      required: true,
      format: 'date',
      help: 'Data de emissão no formato AAAA-MM-DD. Padrão: hoje.',
    },
    {
      key: 'valorProdutos',
      label: 'Valor dos produtos',
      type: 'number',
      required: true,
      min: 0,
      precision: 2,
      format: 'currency',
      help: 'Valor dos produtos em reais. Número maior ou igual a zero. Obrigatório.',
    },
    {
      key: 'valorFrete',
      label: 'Frete',
      type: 'number',
      required: true,
      min: 0,
      precision: 2,
      format: 'currency',
      help: 'Valor do frete em reais. Número maior ou igual a zero. Padrão: 0.',
    },
    {
      key: 'valorDesconto',
      label: 'Desconto',
      type: 'number',
      required: true,
      min: 0,
      precision: 2,
      format: 'currency',
      help: 'Desconto em reais. Padrão: 0. Não pode ser maior que valorProdutos + valorFrete.',
    },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      required: true,
      format: 'status',
      options: [
        { value: 'autorizada', label: 'Autorizada' },
        { value: 'cancelada', label: 'Cancelada' },
        { value: 'rascunho', label: 'Rascunho' },
      ],
      help: 'Status da NF-e. Valores aceitos: "autorizada", "cancelada" ou "rascunho". Padrão: "rascunho".',
    },
    {
      key: 'valorTotal',
      label: 'Valor total',
      type: 'number',
      editable: false,
      precision: 2,
      format: 'currency',
      help: 'Calculado pelo sistema: valorProdutos + valorFrete - valorDesconto. Nunca envie em create/update.',
    },
  ],
  tableColumns: ['numero', 'destinatario', 'dataEmissao', 'valorTotal', 'status'],
  searchFields: ['numero', 'emitente', 'destinatario'],
  dateField: 'dataEmissao',
  amountField: 'valorTotal',
  partyField: 'destinatario',
  partyLabel: 'Destinatário',
  primaryStatus: 'autorizada',
  createRequiredFields: ['numero', 'destinatario', 'valorProdutos'],
  createDefaults(now) {
    return {
      serie: '1',
      emitente: 'LocalIA Comércio de Tecnologia Ltda.',
      dataEmissao: toIsoDate(now),
      valorFrete: 0,
      valorDesconto: 0,
      status: 'rascunho',
    };
  },
  calculate(values) {
    return {
      valorTotal: roundMoney(
        Number(values.valorProdutos ?? 0) +
          Number(values.valorFrete ?? 0) -
          Number(values.valorDesconto ?? 0),
      ),
    };
  },
  businessRules(values) {
    const errors = [];
    if (
      Number(values.valorDesconto ?? 0) >
      Number(values.valorProdutos ?? 0) + Number(values.valorFrete ?? 0)
    ) {
      errors.push('O valor do desconto não pode ser maior que valorProdutos + valorFrete.');
    }
    return errors;
  },
  quickPrompts: [
    'Quais NF-e estão canceladas?',
    'Mostre as NF-e acima de R$ 5.000.',
    'Crie a NF-e 1101 para Ana Paula Souza com produtos de R$ 1.200.',
  ],
};
