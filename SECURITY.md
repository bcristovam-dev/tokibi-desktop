# Política de segurança do Tokibi Desktop

## Versões atendidas

| Referência | Atendimento |
| --- | --- |
| Branch `main` | Referência para investigar e corrigir problemas no código atual. |
| Última versão publicada, quando disponível | Referência para avaliar o impacto em instalações distribuídas. |
| Versões anteriores | Correções retroativas avaliadas conforme o impacto e a viabilidade. |

Identifique a origem do build que você usou. Uma tag, um instalador de desenvolvimento e uma versão publicada podem corresponder a estados diferentes do projeto. [Releases do Tokibi Desktop](https://github.com/bcristovam-dev/tokibi-desktop/releases)

## Como reportar uma vulnerabilidade

Envie o relato em particular à manutenção do Tokibi Desktop. Use o canal privado pelo qual você já tem contato com o projeto ou procure os meios de contato indicados no [perfil do mantenedor](https://github.com/bcristovam-dev). Se precisar solicitar um canal pelo repositório, peça apenas um contato privado. Reserve os detalhes técnicos para esse canal.

Em um relato privado, inclua o que estiver disponível.

- Versão ou commit, sistema operacional e componente afetado, como o app Windows, o Companion Android, a extensão do navegador ou o firmware da placa.
- Comportamento observado, resultado esperado e condições em que o problema apareceu.
- Impacto observado ou possível, incluindo dados ou permissões afetados.
- Evidência mínima para análise, com dados fictícios ou trechos de diagnóstico revisados. Uma sugestão de correção é bem-vinda quando houver.

Remova senhas, tokens, chaves, conversas, nomes de arquivos privados e informações pessoais antes de compartilhar evidências. Combine com a manutenção o momento de divulgar os detalhes e a orientação para quem usa a versão afetada. [Divulgação coordenada no GitHub](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/coordinated-disclosure)

## Limites de segurança

O Tokibi Desktop opera no computador do usuário e integra serviços, clientes de IA e dispositivos. Ao investigar um problema, considere o modo de execução escolhido e as permissões de cada integração.

- **Interface e Core.** Cada janela Tauri recebe permissões para comandos específicos. As operações que acessam recursos do Windows são validadas no Core. [Permissões do desktop](apps/windows/src-tauri/permissions/desktop.toml)
- **Dispositivos e Painel.** Pareamento, acesso pela rede e ações sensíveis seguem os controles do Painel. Relate ações indevidas em nome de um dispositivo ou exposição de credenciais. [Segurança do Painel e dos dispositivos](docs/seguranca/gadgets-hub.md)
- **Navegador e Notch.** A extensão envia metadados de mídia ao Tokibi por uma integração local pareada. Relate acesso a comandos ou dados além do escopo da integração. [Segurança do Notch e da extensão](docs/seguranca/notch-preview.md)
- **Windows-Use e clientes de IA.** Indique qual integração estava ativa, o tipo de ação e se a interface apresentou o aviso ou o pedido de aprovação esperado. [Modelo de segurança do Windows-Use](docs/seguranca/windows-use.md)
