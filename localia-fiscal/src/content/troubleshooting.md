# Solução de problemas

## Erros de extensão no console

Se aparecer algo como:

```text
quillbot-content.js:27 HEAD chrome-extension://invalid/ net::ERR_FAILED
```

ou qualquer erro com `chrome-extension://...` ou arquivos `*-content.js`, a origem é uma extensão do navegador — por exemplo, o QuillBot. **Isso não é um erro do LocalIA Fiscal** e não altera os dados nem as validações do app.

Como tratar:

1. No Opera, abra `opera://extensions`. No Chrome, abra `chrome://extensions`.
2. Desative temporariamente a extensão citada (como o QuillBot) e recarregue a página.
3. Se precisar continuar usando a extensão, atualize-a ou reinstale-a.
4. Para confirmar, abra o app em uma janela privada com extensões desativadas.
5. Se o erro continuar depois de desativar as extensões, reinicie o navegador.

Esses erros de extensão não habilitam a IA no Opera. O assistente deste projeto usa a Prompt API nativa do Google Chrome.

## A IA local não aparece no Opera

O LocalIA Fiscal foi feito para o Google Chrome para desktop. O Opera pode exibir as tabelas e o CRUD, mas não oferece a `LanguageModel` usada pelo assistente. Para a IA, abra `http://127.0.0.1:5173/` no Chrome.

## Prompt API indisponível no Chrome

1. Use o Google Chrome atualizado para desktop (148 ou mais recente).
2. Abra `chrome://settings/ai` e ative **On-device AI** (IA no dispositivo); depois reinicie o Chrome.
3. Abra `chrome://flags/#prompt-api` e confirme que **Prompt API** está habilitada. Se mudar, clique em **Relaunch**.
4. Em navegador gerenciado, confira `chrome://policy`.
5. Confira os requisitos: mais de 4 GB de VRAM ou 16 GB de RAM com 4 núcleos, e 22 GB livres no volume do perfil.

## Habilite o suporte a tools no Chrome

1. Abra `chrome://flags/#prompt-api-tool-use`.
2. Selecione **Enabled** e clique em **Relaunch**.
3. Volte à página e clique em **Verificar novamente**.
4. Se a opção não aparecer, atualize o Chrome e verifique `chrome://policy`.

## O modelo local está indisponível

1. Ative On-device AI em `chrome://settings/ai` e reinicie o Chrome.
2. Confirme as flags Prompt API e Prompt API Tool Use em `chrome://flags/`.
3. Abra `chrome://on-device-internals` e veja **Broker State** e o estado do modelo. Se a página estiver bloqueada, habilite as páginas internas em `chrome://chrome-urls`.
4. Confira `chrome://policy` (políticas como `BuiltInAIAPIsEnabled` e `GenAILocalFoundationalModelSettings`).

## O modelo está em download

O primeiro uso pode baixar componentes do modelo. O painel mostra o percentual e volta a consultar a disponibilidade. Aguarde; quando terminar, o aviso desaparece e o campo é liberado.

## Erros durante uma resposta

- **NotAllowedError:** o Chrome exige uma interação do usuário. Envie a mensagem novamente.
- **NotSupportedError de idioma:** o Chrome ainda não lista português entre os idiomas oficiais do modelo de fundação. Use inglês, espanhol, francês, alemão ou japonês nos prompts.
- **NotSupportedError de execução:** ative On-device AI e confira as flags e políticas indicadas acima.
- **NetworkError:** falhou o download do modelo. Verifique a conexão e tente novamente; se precisar, reinicie o Chrome.
- **QuotaExceededError:** a conversa atingiu o limite de contexto. Clique em **Nova conversa**; os dados das tabelas são preservados.
- **Erro de validação de uma tool:** a ação não foi executada. Confira os dados pedidos pelo assistente (por exemplo, o número da nota) antes de tentar de novo.
