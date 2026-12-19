# Releases do Tokibi Desktop para Windows

## Primeira release

Use `v0.1.0` para o instalador Windows x64 já gerado. A versão `0.1.0` identifica o build e aparece no SBOM. O prefixo `v` identifica a tag Git. [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

Na [página de nova release](https://github.com/bcristovam-dev/tokibi-desktop/releases/new), crie a tag `v0.1.0` e use o título `Tokibi Desktop v0.1.0 — Windows x64`. A `main` verificada para esse instalador está no commit `f845679262065375ed7d9145be801fab21c6b80f`, que tem a mesma árvore commitada do `348c760` usado como base do build. Se a `main` avançar, use uma tag que aponte para o commit correspondente ao instalador que será anexado. [Como escolher o destino da tag](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository#creating-a-release)

Cole o texto de `target/release-prep/v0.1.0/RELEASE_NOTES.md` em **Release notes**. Use **Save draft** para revisar. Anexe o instalador `Tokibi-Desktop_0.1.0_x64-setup.exe`, o SBOM `tokibi-desktop-0.1.0-windows-x64.cdx.json` e `SHA256SUMS.txt` da mesma pasta. Se a publicação for para testes iniciais, selecione **Pre-release**. Depois da revisão, **Publish release** disponibiliza a versão às pessoas com acesso ao repositório. [Sobre releases e visibilidade](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)

## Versões seguintes

Usamos `MAJOR.MINOR.PATCH`. A convenção do Tokibi durante `0.x` mantém números crescentes e distingue correções de funcionalidades. [Semantic Versioning 2.0.0](https://semver.org/)

| Entrega | Exemplo |
| --- | --- |
| Correção, melhoria de desempenho, segurança ou ajuste compatível | `0.1.0` → `0.1.1` |
| Funcionalidade ou mudança relevante de contrato durante o desenvolvimento | `0.1.1` → `0.2.0` |
| Estabilização dos contratos públicos, quando o projeto estiver pronto | `0.x.y` → `1.0.0` |
| Quebra de compatibilidade depois da estabilização | `1.x.y` → `2.0.0` |

Em `apps/windows`, o comando abaixo atualiza a versão da entrega e abre uma seção no changelog. Troque `patch` por `minor` ou `major` conforme a mudança. O empacotamento NSIS executa a conferência de versões antes dos builds. [Skill de versionamento](../skills/tokibi-versionamento/SKILL.md)

```powershell
npm run version:bump -- patch "Corrige o carregamento das preferências do wallpaper."
npm run version:check
```

Para distribuir a nova versão, gere o instalador e o SBOM no mesmo estado do código. Faça a [análise do SBOM](seguranca/sbom.md) e prepare as notas a partir das mudanças desde a última release. Se o instalador for autocontido, o runtime .NET do WallpaperHost é o que estiver efetivamente na publicação desse host. Confirme a versão em `TokibiWallpaperHost.runtimeconfig.json` e republique o host quando atualizar o runtime. [Atualização do runtime .NET autocontido](https://learn.microsoft.com/en-us/dotnet/core/deploying/runtime-patch-selection)

```powershell
npm run tauri:package
npm run sbom
```

Cada tag publicada identifica um commit e seus artefatos. Uma substituição que muda o conteúdo distribuído recebe uma nova versão. Confira o SHA-256 do instalador e do SBOM antes de anexá-los e registre a data real da release no `CHANGELOG.md` depois de confirmar a publicação. [Releases imutáveis](https://docs.github.com/en/repositories/releasing-projects-on-github/immutable-releases)
