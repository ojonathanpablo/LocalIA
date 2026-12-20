/**
 * @typedef {Object} UsedTool
 * @property {string} name - Nome da tool chamada.
 * @property {boolean} ok - Indica se a execução foi bem-sucedida.
 */

/**
 * @typedef {Object} ToolLoopResult
 * @property {string} text - Texto final produzido pelo modelo.
 * @property {UsedTool[]} toolsUsed - Tools chamadas durante a resposta.
 */

/**
 * Converte a resposta da Prompt API em uma lista de blocos de conteúdo.
 * @param {unknown} response - Resposta de session.prompt().
 * @returns {Array<Record<string, any>>} Blocos de texto ou chamadas de tool.
 */
function normalizeResponse(response) {
  if (typeof response === 'string') return [{ type: 'text', value: response }];
  if (Array.isArray(response)) return response;
  return [];
}

/**
 * Executa o ciclo aberto de tool use: modelo → tool call → resultado → modelo.
 */
export class ToolLoop {
  #registry;
  #adapter;
  #maxRounds;

  /**
   * Cria o executor de tool loops.
   * @param {Object} options - Dependências do loop.
   * @param {import('./tool-registry.js').ToolRegistry} options.registry - Tools do contexto ativo.
   * @param {import('./language-model-adapter.js').LanguageModelAdapter} options.adapter - Adaptador do LanguageModel.
   * @param {number} [options.maxRounds=6] - Limite de rodadas de ferramentas.
   */
  constructor({ registry, adapter, maxRounds = 6 }) {
    this.#registry = registry;
    this.#adapter = adapter;
    this.#maxRounds = maxRounds;
  }

  /**
   * Envia a mensagem e processa chamadas de tool até o modelo responder somente com texto.
   * @param {any} session - Sessão ativa do LanguageModel.
   * @param {string} text - Mensagem do usuário.
   * @param {Object} [options] - Opções de execução.
   * @param {AbortSignal} [options.signal] - Sinal de cancelamento do prompt.
   * @param {(confirmation: { callId: string, name: string, summary: string, arguments: Record<string, any> }) => Promise<boolean>} [options.requestConfirmation] - Pede confirmação antes de tools que alteram dados.
   * @returns {Promise<ToolLoopResult>} Resposta final e tools usadas.
   * @throws {Error} Quando o limite de rodadas é atingido.
   */
  async run(session, text, { signal, requestConfirmation } = {}) {
    /** @type {string | Array<Record<string, any>>} */
    let input = text;
    let answer = '';
    /** @type {UsedTool[]} */
    const toolsUsed = [];

    for (let round = 0; round < this.#maxRounds; round += 1) {
      const response = await this.#prompt(session, input, signal);
      const content = normalizeResponse(response);
      const textBlocks = content
        .filter((item) => item.type === 'text')
        .map((item) => String(item.value ?? '').trim())
        .filter(Boolean);

      if (textBlocks.length > 0) {
        answer += `${answer ? '\n\n' : ''}${textBlocks.join('\n')}`.trim();
      }

      const calls = content
        .filter((item) => item.type === 'tool-call' && item.value)
        .map((item) => item.value);

      if (calls.length === 0) {
        return { text: answer, toolsUsed };
      }

      const toolResponses = [];
      for (const call of calls) {
        const result = await this.#executeToolCall(call, requestConfirmation);
        toolsUsed.push({ name: String(call.name), ok: result.ok });

        const value = result.ok
          ? this.#adapter.createToolSuccess({
              callId: call.callId,
              name: call.name,
              result: [{ type: 'text', value: JSON.stringify({ ok: true, data: result.data }) }],
            })
          : this.#adapter.createToolError({
              callId: call.callId,
              name: call.name,
              errorMessage: result.error ?? 'A ferramenta falhou.',
            });
        toolResponses.push({ type: 'tool-response', value });
      }

      input = [{ role: 'user', content: toolResponses }];
    }

    throw new Error(
      'O assistente atingiu o limite de rodadas de ferramentas sem concluir a resposta.',
    );
  }

  /**
   * Executa uma chamada de tool, validando argumentos e pedindo confirmação quando necessário.
   * @param {any} call - Objeto LanguageModelToolCall retornado pelo modelo.
   * @param {Function | undefined} requestConfirmation - Callback de confirmação.
   * @returns {Promise<import('./tool-registry.js').ToolResult>} Resultado da execução.
   */
  async #executeToolCall(call, requestConfirmation) {
    const name = String(call?.name ?? '');
    const args = call?.arguments ?? {};
    const definition = this.#registry.getDefinition(name);

    if (!definition) return { ok: false, error: `Ferramenta desconhecida: "${name}".` };

    const validationErrors = this.#registry.validateArguments(name, args);
    if (validationErrors.length > 0) {
      return { ok: false, error: validationErrors.join(' ') };
    }

    if (definition.mutates) {
      const summary = definition.summarize?.(args) ?? `${name}(${JSON.stringify(args)})`;
      const approved = requestConfirmation
        ? await requestConfirmation({
            callId: call.callId,
            name,
            summary,
            arguments: args,
          })
        : true;

      if (!approved) return { ok: false, error: 'Ação cancelada pelo usuário.' };
    }

    return this.#registry.execute(name, args);
  }

  /**
   * Chama session.prompt() repassando o sinal de cancelamento quando houver.
   * @param {any} session - Sessão do LanguageModel.
   * @param {any} input - Texto ou array de mensagens.
   * @param {AbortSignal | undefined} signal - Sinal opcional.
   * @returns {Promise<any>} Resposta da sessão.
   */
  async #prompt(session, input, signal) {
    return signal ? session.prompt(input, { signal }) : session.prompt(input);
  }
}
