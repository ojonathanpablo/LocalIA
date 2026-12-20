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

const EMPTY_RESPONSE_NUDGE =
  'Sua resposta anterior veio vazia. Responda agora à minha última pergunta em texto. Se precisar consultar os dados, chame uma ferramenta; não retorne uma resposta vazia.';

const CONFIRMATION_REQUEST_PATTERN =
  /\b(?:confirme|confirma|confirmar|confirmação)\b|\b(?:posso|podemos|deseja|quer)\b[^.!?\n]{0,60}\b(?:alterar|excluir|deletar|mudar|criar|prosseguir)\b/i;

const CONFIRMATION_REQUEST_NUDGE =
  'Você pediu confirmação em texto, mas isso não cria a confirmação do sistema. Não escreva mais pedido de confirmação. Chame agora a tool de escrita adequada (create_invoice, update_invoice ou delete_invoice) com os dados que o usuário já informou. O sistema exibirá o cartão Confirmar ação.';

const MAX_CONFIRMATION_NUDGES = 2;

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
  #maxEmptyRetries;

  /**
   * Cria o executor de tool loops.
   * @param {Object} options - Dependências do loop.
   * @param {import('./tool-registry.js').ToolRegistry} options.registry - Tools do contexto ativo.
   * @param {import('./language-model-adapter.js').LanguageModelAdapter} options.adapter - Adaptador do LanguageModel.
   * @param {number} [options.maxRounds=6] - Limite de rodadas de ferramentas.
   * @param {number} [options.maxEmptyRetries=2] - Quantas vezes repetir uma resposta vazia antes de desistir.
   */
  constructor({ registry, adapter, maxRounds = 6, maxEmptyRetries = 2 }) {
    this.#registry = registry;
    this.#adapter = adapter;
    this.#maxRounds = maxRounds;
    this.#maxEmptyRetries = maxEmptyRetries;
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
    let confirmationNudges = 0;

    for (let round = 0; round < this.#maxRounds; round += 1) {
      const content = await this.#promptUntilContent(session, input, signal);
      const textBlocks = content
        .filter((item) => item.type === 'text')
        .map((item) => String(item.value ?? '').trim())
        .filter(Boolean);
      const calls = content
        .filter((item) => item.type === 'tool-call' && item.value)
        .map((item) => item.value);
      const roundText = textBlocks.join('\n').trim();
      const candidateAnswer = roundText
        ? answer
          ? `${answer}\n\n${roundText}`
          : roundText
        : answer;
      const attemptedMutation = toolsUsed.some(
        (tool) => this.#registry.getDefinition(tool.name)?.mutates === true,
      );

      if (
        calls.length === 0 &&
        roundText &&
        !attemptedMutation &&
        confirmationNudges < MAX_CONFIRMATION_NUDGES &&
        CONFIRMATION_REQUEST_PATTERN.test(roundText)
      ) {
        confirmationNudges += 1;
        input = CONFIRMATION_REQUEST_NUDGE;
        continue;
      }

      if (roundText) answer = candidateAnswer;

      if (calls.length === 0) {
        // Sem texto nesta rodada, não devolva apenas um prefácio antigo como se fosse a resposta final.
        return { text: roundText ? answer : '', toolsUsed };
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
   * Chama o modelo e repete com uma instrução curta quando vier uma resposta sem texto e sem tool.
   * @param {any} session - Sessão do LanguageModel.
   * @param {any} input - Texto ou array de mensagens.
   * @param {AbortSignal | undefined} signal - Sinal opcional.
   * @returns {Promise<Array<Record<string, any>>>} Blocos de conteúdo não vazios.
   */
  async #promptUntilContent(session, input, signal) {
    let currentInput = input;

    for (let attempt = 0; attempt <= this.#maxEmptyRetries; attempt += 1) {
      const response = await this.#prompt(session, currentInput, signal);
      const content = normalizeResponse(response);
      const hasText = content.some(
        (item) => item.type === 'text' && String(item.value ?? '').trim().length > 0,
      );
      const hasToolCall = content.some((item) => item.type === 'tool-call' && item.value);

      if (hasText || hasToolCall) return content;
      if (attempt < this.#maxEmptyRetries) currentInput = EMPTY_RESPONSE_NUDGE;
    }

    console.warn('A Prompt API devolveu uma resposta vazia após as tentativas automáticas.');
    return [];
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
