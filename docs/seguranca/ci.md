# Verificações de segurança nos PRs

O workflow [Segurança do PR](../../.github/workflows/security.yml) executa três checks no GitHub Actions.

| Check | O que verifica |
| --- | --- |
| `npm audit` | Avisos do registro npm para as dependências de `apps/windows/package-lock.json`, incluindo as de desenvolvimento. |
| `cargo audit` | Avisos RustSec para `apps/windows/src-tauri/Cargo.lock` e `crates/tokibi-core/Cargo.lock`. |
| Gitleaks | Segredos reconhecidos nos commits do PR, inclusive em alterações que um commit posterior removeu. Os valores detectados ficam ocultos no log. |

O conteúdo do PR é tratado como entrada não confiável. O token do workflow tem permissão de leitura e o checkout não guarda suas credenciais. O npm lê uma cópia dos manifestos em uma pasta temporária, com scripts desativados. O Cargo Audit recebe os caminhos dos lockfiles a partir de fora do checkout. O workflow confere os hashes dos binários do Cargo Audit e do Gitleaks antes de executá-los.

Cada check reporta falha ao encontrar um problema ou se a ferramenta não conseguir concluir a análise. Os resultados aparecem na aba **Checks** do PR. A cobertura depende dos avisos publicados para cada ecossistema e das regras do Gitleaks. Segredos anteriores à base do PR ficam fora do intervalo analisado.
