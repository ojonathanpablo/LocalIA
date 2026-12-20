import { describe, expect, it } from 'vitest';
import { contextsById } from '../src/contexts/index.js';
import { filterInvoices } from '../src/core/invoice-filter.js';
import { ValidationError } from '../src/core/errors.js';
import { prepareCreate } from '../src/core/invoice-validation.js';

const nfe = contextsById.get('nfe');

describe('filtros', () => {
  it('ignora acentos e maiúsculas na busca textual', () => {
    const records = [
      {
        numero: '1',
        emitente: 'Serviços Ágeis',
        destinatario: 'João',
        status: 'autorizada',
        dataEmissao: '2026-01-01',
        valorTotal: 10,
      },
      {
        numero: '2',
        emitente: 'Outra',
        destinatario: 'Maria',
        status: 'cancelada',
        dataEmissao: '2026-01-02',
        valorTotal: 20,
      },
    ];
    expect(filterInvoices(records, nfe, { query: 'servicos ageis' })).toHaveLength(1);
    expect(filterInvoices(records, nfe, { query: 'JOAO' })).toHaveLength(1);
  });

  it('mantém a lista original intacta e ordena por data decrescente', () => {
    const records = [
      {
        numero: '1',
        dataEmissao: '2026-01-01',
        valorTotal: 10,
        status: 'autorizada',
        emitente: '',
        destinatario: '',
      },
      {
        numero: '2',
        dataEmissao: '2026-01-03',
        valorTotal: 20,
        status: 'autorizada',
        emitente: '',
        destinatario: '',
      },
    ];
    const result = filterInvoices(records, nfe, {});
    expect(result.map((record) => record.numero)).toEqual(['2', '1']);
    expect(records.map((record) => record.numero)).toEqual(['1', '2']);
  });
});

describe('validação de campos', () => {
  it('aceita número como string e arredonda para duas casas', () => {
    const prepared = prepareCreate(
      nfe,
      { numero: ' 9 ', destinatario: ' Cliente ', valorProdutos: '10.555' },
      new Date('2026-02-02T12:00:00'),
    );
    expect(prepared.numero).toBe('9');
    expect(prepared.destinatario).toBe('Cliente');
    expect(prepared.valorProdutos).toBe(10.56);
    expect(prepared.valorTotal).toBe(10.56);
  });

  it('rejeita datas e meses inválidos', () => {
    const base = { numero: '9', destinatario: 'Cliente', valorProdutos: 10 };
    expect(() => prepareCreate(nfe, { ...base, dataEmissao: '2026-02-30' })).toThrow(
      ValidationError,
    );
  });

  it('dá erro quando o objeto tem campo desconhecido', () => {
    expect(() =>
      prepareCreate(nfe, { numero: '9', destinatario: 'Cliente', valorProdutos: 10, foo: 1 }),
    ).toThrow(/não pode ser informado/);
  });
});
