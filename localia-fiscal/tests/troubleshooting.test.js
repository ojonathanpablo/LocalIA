import { describe, expect, it } from 'vitest';
import troubleshootingContent from '../src/content/troubleshooting.md?raw';

describe('guia de solução de problemas', () => {
  it('explica o erro de extensão do QuillBot e como tratá-lo', () => {
    expect(troubleshootingContent).toContain('quillbot-content.js');
    expect(troubleshootingContent).toContain('chrome-extension://invalid/');
    expect(troubleshootingContent).toContain('opera://extensions');
    expect(troubleshootingContent).toContain('chrome://extensions');
    expect(troubleshootingContent).toContain('não é um erro do LocalIA Fiscal');
  });

  it('também documenta os principais erros da Prompt API', () => {
    expect(troubleshootingContent).toContain('chrome://flags/#prompt-api-tool-use');
    expect(troubleshootingContent).toContain('chrome://settings/ai');
    expect(troubleshootingContent).toContain('NotAllowedError');
    expect(troubleshootingContent).toContain('QuotaExceededError');
  });
});
