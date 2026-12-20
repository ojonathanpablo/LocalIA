import { nfeContext } from './nfe/context.js';
import { nfseContext } from './nfse/context.js';

/** @type {import('../core/invoice-types.js').InvoiceContext[]} */
export const contexts = [nfeContext, nfseContext];

/** @type {Map<string, import('../core/invoice-types.js').InvoiceContext>} */
export const contextsById = new Map(contexts.map((context) => [context.id, context]));
