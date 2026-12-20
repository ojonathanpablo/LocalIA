/**
 * Converte um diagnóstico de capacidade da IA em Markdown para o chat.
 * @param {import('./prompt-service.js').AssistantCapability} capability - Diagnóstico produzido por PromptService.getCapability().
 * @returns {string} Mensagem com título, explicação e passos de correção.
 */
export function formatCapabilityAsMarkdown(capability) {
  const lines = [`⚠️ **${capability.title}**`, '', capability.message];

  if (capability.steps?.length > 0) {
    lines.push(
      '',
      '**O que verificar:**',
      ...capability.steps.map((step, index) => `${index + 1}. ${step}`),
    );
  }

  return lines.join('\n');
}
