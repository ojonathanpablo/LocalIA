import { describe, expect, it, vi } from 'vitest';
import { contextsById } from '../src/contexts/index.js';
import { NotFoundError, ValidationError } from '../src/core/errors.js';
import { createTestService } from './helpers.js';

const nfe = contextsById.get('nfe');
const nfse = contextsById.get('nfse');

describe('InvoiceService — NF-e', () => {
  it('carrega o seed e calcula os valores de todas as notas', () => {
    const { service } = createTestService(nfe);
    const records = service.list();

    expect(records).toHaveLength(8);
    for (const record of records) {
      expect(record.valorTotal).toBe(nfe.calculate(record).valorTotal);
    }
  });

  it('cria com defaults, calcula o total e gera o id', () => {
    const { service } = createTestService(nfe);
    const created = service.create({
      numero: '1101',
      destinatario: 'Cliente Teste',
      valorProdutos: 1000,
      valorFrete: 50,
      valorDesconto: 100,
      status: 'autorizada',
    });

    expect(created).toMatchObject({
      id: 'nfe-test-1',
      numero: '1101',
      serie: '1',
      emitente: 'LocalIA Comércio de Tecnologia Ltda.',
      dataEmissao: '2026-12-19',
      valorProdutos: 1000,
      valorFrete: 50,
      valorDesconto: 100,
      valorTotal: 950,
      status: 'autorizada',
    });
    expect(service.list()).toHaveLength(9);
  });

  it('rejeita desconto maior que produtos + frete', () => {
    const { service } = createTestService(nfe);
    expect(() =>
      service.create({
        numero: '1102',
        destinatario: 'Cliente Teste',
        valorProdutos: 100,
        valorFrete: 10,
        valorDesconto: 111,
      }),
    ).toThrow(ValidationError);
  });

  it('rejeita número duplicado e campo calculado na entrada', () => {
    const { service } = createTestService(nfe);

    expect(() =>
      service.create({
        numero: '1001',
        destinatario: 'Outro cliente',
        valorProdutos: 10,
      }),
    ).toThrow(/Já existe uma NF-e com o número 1001/);

    expect(() =>
      service.create({
        numero: '1103',
        destinatario: 'Outro cliente',
        valorProdutos: 10,
        valorTotal: 999,
      }),
    ).toThrow(ValidationError);
  });

  it('rejeita campos obrigatórios ausentes e tipos inválidos', () => {
    const { service } = createTestService(nfe);
    expect(() => service.create({ numero: '1104', valorProdutos: 10 })).toThrow(
      /O campo Destinatário é obrigatório/,
    );
    expect(() =>
      service.create({
        numero: '1105',
        destinatario: 'Cliente',
        valorProdutos: 'abc',
      }),
    ).toThrow(/Valor dos produtos deve ser um número válido/);
    expect(() =>
      service.create({
        numero: '1106',
        destinatario: 'Cliente',
        valorProdutos: 10,
        status: 'desconhecido',
      }),
    ).toThrow(ValidationError);
  });

  it('edita parcialmente, recalcula e preserva o id', () => {
    const { service } = createTestService(nfe);
    const original = service.getById('nfe-001');
    const updated = service.update('nfe-001', {
      valorDesconto: 200,
      status: 'cancelada',
    });

    expect(updated.id).toBe(original.id);
    expect(updated.destinatario).toBe(original.destinatario);
    expect(updated.valorDesconto).toBe(200);
    expect(updated.status).toBe('cancelada');
    expect(updated.valorTotal).toBe(original.valorTotal - 200);
    expect(service.getById('nfe-001').valorTotal).toBe(updated.valorTotal);
  });

  it('permite editar o próprio número, mas não duplicar o de outra nota', () => {
    const { service } = createTestService(nfe);
    expect(service.update('nfe-001', { numero: '1001', valorProdutos: 4500 }).numero).toBe('1001');
    expect(() => service.update('nfe-001', { numero: '1002' })).toThrow(
      /Já existe uma NF-e com o número 1002/,
    );
  });

  it('remove pelo id, registra evento de mudança e lança NotFoundError', () => {
    const { service } = createTestService(nfe);
    const listener = vi.fn();
    service.addEventListener('change', listener);

    const removed = service.remove('nfe-003');
    expect(removed.numero).toBe('1003');
    expect(service.list().some((record) => record.id === 'nfe-003')).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    expect(() => service.getById('nao-existe')).toThrow(NotFoundError);
    expect(() => service.remove('nao-existe')).toThrow(NotFoundError);
  });

  it('filtra por status, busca, período e faixa de valor', () => {
    const { service } = createTestService(nfe);

    expect(service.list({ status: 'cancelada' }).map((record) => record.numero)).toEqual([
      '1008',
      '1004',
    ]);
    expect(service.list({ query: 'beta' }).map((record) => record.numero)).toEqual(['1002']);
    expect(
      service.list({ dateFrom: '2026-11-10', dateTo: '2026-11-20' }).map((record) => record.numero),
    ).toEqual(['1006', '1005', '1004']);
    expect(
      service.list({ minAmount: 5000, maxAmount: 8000 }).map((record) => record.numero),
    ).toEqual(['1005', '1002']);
  });

  it('restaura os dados iniciais sem apagar o seed original', () => {
    const { service } = createTestService(nfe);
    service.create({
      numero: '1999',
      destinatario: 'Registro temporário',
      valorProdutos: 1,
    });
    expect(service.list()).toHaveLength(9);

    service.reset();
    expect(service.list()).toHaveLength(8);
    expect(service.getById('nfe-001').valorTotal).toBe(4620);
    expect(service.list().some((record) => record.numero === '1999')).toBe(false);
  });
});

describe('InvoiceService — NFS-e', () => {
  it('carrega o seed e bate os valores calculados', () => {
    const { service } = createTestService(nfse);
    const records = service.list();
    expect(records).toHaveLength(8);
    for (const record of records) {
      expect(record.valorIss).toBe(nfse.calculate(record).valorIss);
      expect(record.valorLiquido).toBe(nfse.calculate(record).valorLiquido);
    }
  });

  it('cria com defaults, competência atual e cálculo do ISS', () => {
    const { service } = createTestService(nfse);
    const created = service.create({
      numero: '6001',
      tomador: 'Cliente Serviço',
      descricaoServico: 'Consultoria',
      codigoServico: '0107',
      municipioIncidencia: 'Fortaleza',
      baseCalculo: 2500,
      aliquotaIss: 4,
    });

    expect(created).toMatchObject({
      id: 'nfse-test-1',
      competencia: '2026-12',
      prestador: 'LocalIA Serviços Digitais Ltda.',
      dataEmissao: '2026-12-19',
      status: 'emitida',
      aliquotaIss: 4,
      valorIss: 100,
      valorLiquido: 2400,
    });
  });

  it('recalcula ISS e líquido ao editar base ou alíquota', () => {
    const { service } = createTestService(nfse);
    const updated = service.update('nfse-001', { baseCalculo: 7000, aliquotaIss: 2 });
    expect(updated.valorIss).toBe(140);
    expect(updated.valorLiquido).toBe(6860);
  });

  it('valida alíquota e campos obrigatórios', () => {
    const { service } = createTestService(nfse);
    const base = {
      numero: '6002',
      tomador: 'Cliente',
      descricaoServico: 'Serviço',
      codigoServico: '0107',
      municipioIncidencia: 'Fortaleza',
      baseCalculo: 100,
    };
    expect(() => service.create({ ...base, aliquotaIss: 101 })).toThrow(
      /entre 0 e 100|menor ou igual a 100|maior ou igual/,
    );
    expect(() => service.create({ ...base, descricaoServico: '   ' })).toThrow(
      /O campo Descrição do serviço é obrigatório/,
    );
    expect(() => service.create({ ...base, competencia: '2026-13' })).toThrow(
      /mês no formato AAAA-MM/,
    );
  });
});
