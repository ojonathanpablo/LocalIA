import { describe, expect, it } from 'vitest';
import { contextsById } from '../src/contexts/index.js';
import { createInvoiceToolRegistry } from '../src/ai/invoice-tools.js';
import { createTestService } from './helpers.js';

const nfe = contextsById.get('nfe');
const nfse = contextsById.get('nfse');

describe('tools de NF-e', () => {
  function setup() {
    const { service } = createTestService(nfe);
    return { service, registry: createInvoiceToolRegistry({ context: nfe, service }) };
  }

  it('registra as seis tools e não expõe propriedades internas ao modelo', () => {
    const { registry } = setup();
    expect(registry.getModelTools().map((tool) => tool.name)).toEqual([
      'list_invoices',
      'find_invoice_by_number',
      'get_invoice',
      'create_invoice',
      'update_invoice',
      'delete_invoice',
    ]);
    for (const tool of registry.getModelTools()) {
      expect(Object.keys(tool).sort()).toEqual(['description', 'inputSchema', 'name']);
      expect(tool.description.length).toBeGreaterThan(10);
    }
  });

  it('lista, filtra e pagina sem alterar o estado', async () => {
    const { registry, service } = setup();
    const cancelled = await registry.execute('list_invoices', { status: 'cancelada' });
    expect(cancelled.ok).toBe(true);
    expect(cancelled.data.total).toBe(2);
    expect(cancelled.data.items.map((item) => item.numero)).toEqual(['1008', '1004']);

    const page = await registry.execute('list_invoices', { limit: 2, offset: 1 });
    expect(page.data.total).toBe(8);
    expect(page.data.items).toHaveLength(2);
    expect(page.data.limit).toBe(2);
    expect(page.data.offset).toBe(1);
    expect(service.list()).toHaveLength(8);
  });

  it('consulta pelo id e devolve erro quando não encontra', async () => {
    const { registry } = setup();
    const found = await registry.execute('get_invoice', { id: 'nfe-001' });
    expect(found.ok).toBe(true);
    expect(found.data.numero).toBe('1001');
    expect((await registry.execute('get_invoice', { id: 'sem-id' })).ok).toBe(false);
  });

  it('localiza pelo número exato e devolve o id para as próximas tools', async () => {
    const { registry } = setup();
    const found = await registry.execute('find_invoice_by_number', { numero: '1004' });
    expect(found.ok).toBe(true);
    expect(found.data.total).toBe(1);
    expect(found.data.items[0]).toMatchObject({
      id: 'nfe-004',
      numero: '1004',
      status: 'cancelada',
    });

    const missing = await registry.execute('find_invoice_by_number', { numero: '9999' });
    expect(missing).toEqual({ ok: true, data: { total: 0, items: [] } });
    expect(registry.validateArguments('find_invoice_by_number', { numero: 1004 })).toContain(
      'arguments.numero deve ser texto.',
    );
  });

  it('cria, edita e exclui através das tools', async () => {
    const { registry, service } = setup();
    const created = await registry.execute('create_invoice', {
      numero: '1101',
      destinatario: 'Cliente Tool',
      valorProdutos: 1000,
    });
    expect(created.ok).toBe(true);
    expect(created.data.valorTotal).toBe(1000);
    expect(service.list()).toHaveLength(9);

    const updated = await registry.execute('update_invoice', {
      id: created.data.id,
      changes: { valorDesconto: 100, status: 'cancelada' },
    });
    expect(updated.ok).toBe(true);
    expect(updated.data.valorTotal).toBe(900);
    expect(updated.data.status).toBe('cancelada');

    const removed = await registry.execute('delete_invoice', { id: created.data.id });
    expect(removed.ok).toBe(true);
    expect(service.list()).toHaveLength(8);
  });

  it('rejeita argumentos inválidos e campos calculados antes de executar', async () => {
    const { registry } = setup();
    const invalid = await registry.execute('create_invoice', {
      numero: '1102',
      destinatario: 'Cliente',
      valorProdutos: 10,
      valorTotal: 999,
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.error).toMatch(/valorTotal não é um argumento permitido/);

    expect((await registry.execute('update_invoice', { id: 'nfe-001', changes: {} })).ok).toBe(
      false,
    );
  });

  it('marca as tools de escrita e gera resumos legíveis para confirmação', () => {
    const { registry } = setup();
    expect(registry.getDefinition('list_invoices')?.mutates).toBe(false);
    expect(registry.getDefinition('create_invoice')?.mutates).toBe(true);
    expect(registry.getDefinition('update_invoice')?.mutates).toBe(true);
    expect(registry.getDefinition('delete_invoice')?.mutates).toBe(true);

    expect(
      registry.getDefinition('create_invoice')?.summarize?.({
        numero: '1101',
        destinatario: 'Ana',
        valorProdutos: 1200,
      }),
    ).toContain('Criar NF-e nº 1101 — Ana');
    expect(registry.getDefinition('delete_invoice')?.summarize?.({ id: 'nfe-001' })).toBe(
      'Excluir NF-e nº 1001 — Ana Paula Souza.',
    );
  });
});

describe('tools de NFS-e', () => {
  it('expõe campos específicos de serviços e recalcula os valores', async () => {
    const { service } = createTestService(nfse);
    const registry = createInvoiceToolRegistry({ context: nfse, service });
    const created = await registry.execute('create_invoice', {
      numero: '6001',
      tomador: 'Cliente Serviço',
      descricaoServico: 'Consultoria',
      codigoServico: '0107',
      municipioIncidencia: 'Fortaleza',
      baseCalculo: 2500,
    });
    expect(created.ok).toBe(true);
    expect(created.data.valorIss).toBe(125);
    expect(created.data.valorLiquido).toBe(2375);

    const list = registry.getModelTools().find((tool) => tool.name === 'list_invoices');
    expect(list.inputSchema.properties.status.enum).toEqual([
      'emitida',
      'cancelada',
      'substituida',
    ]);
    expect(registry.validateArguments('create_invoice', { numero: 6002 })).toContain(
      'arguments.numero deve ser texto.',
    );

    const found = await registry.execute('find_invoice_by_number', { numero: '5005' });
    expect(found.ok).toBe(true);
    expect(found.data.total).toBe(1);
    expect(found.data.items[0]).toMatchObject({
      id: 'nfse-005',
      numero: '5005',
      tomador: 'Gama Distribuidora Ltda.',
    });
  });
});
