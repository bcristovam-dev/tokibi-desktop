# SBOM do Tokibi Desktop para Windows x64

O SBOM (Software Bill of Materials) registra os componentes do Tokibi Desktop, suas versões e as relações diretas conhecidas. O gerador usa JSON no formato CycloneDX 1.5. [Referência do formato](https://cyclonedx.org/docs/1.5/json/)

## Geração

Execute em `apps/windows` com Node.js, npm com suporte a `npm sbom`, Cargo com os crates do lockfile em cache e a `.venv` usada para publicar o TokibiAgentHost com PyInstaller. Para preparar os artefatos em um checkout novo, publique os hosts com os comandos abaixo. Após `npm run tauri:package`, com a `.venv` preservada, basta executar `npm run sbom`. [npm sbom](https://docs.npmjs.com/cli/npm-sbom/) · [Inspeção de arquivos PyInstaller](https://pyinstaller.org/en/stable/advanced-topics.html#inspecting-archives)

```powershell
npm run host:publish
npm run agent:publish
npm run sbom
```

O resultado fica em `target/sbom/tokibi-desktop-<versão>-windows-x64.cdx.json`, na raiz do repositório. `npm run sbom` opera offline e substitui o JSON anterior após validar as identidades e as relações entre componentes. Se faltar um crate no cache, prepare as dependências Rust do build Windows x64 antes de tentar novamente.

## Cobertura

| Componente | Evidência usada |
| --- | --- |
| Aplicativo Rust/Tauri | Grafo de `Cargo.lock` resolvido pelo Cargo para `x86_64-pc-windows-msvc`. Inclui dependências de compilação e exclui arestas declaradas apenas para desenvolvimento. |
| Interface TypeScript | Inventário de produção do `package-lock.json` exportado pelo npm. A seleção reflete o lockfile antes do empacotamento pelo Vite. |
| TokibiWallpaperHost | `TokibiWallpaperHost.deps.json` da publicação autocontida `win-x64`, incluindo o SDK do WebView2 e os runtimes .NET. |
| TokibiAgentHost | Metadados `.dist-info` e arquivos de `_internal`, módulos do `PYZ` dentro do executável e registros `RECORD` da `.venv` de publicação. A versão do CPython vem da DLL publicada. O grafo liga as distribuições identificadas ao sidecar que as inclui. |
| Extensão de mídia, DLL da barra e APK do Companion | Versão da extensão obtida de seu `manifest.json`. A DLL e o APK são identificados pelo nome e pelo SHA-256. |
| Microsoft Edge WebView2 Runtime | Pré-requisito externo Evergreen, cuja versão depende do computador. O NSIS usa o bootstrapper quando o runtime está ausente. |

O documento declara `compositions.aggregate: incomplete`. O inventário usa os insumos do build e os hosts já publicados. A inspeção integral do instalador NSIS, as bibliotecas nativas internas dos pacotes Python, as bibliotecas fornecidas pelo Windows e o conteúdo do APK ficam fora dessa cobertura. O APK incorporado está no escopo como arquivo e os builds independentes do Android e do firmware ESP32 estão fora do escopo.

O inspetor lê o sidecar sem executá-lo. Quando o bundle contém o `METADATA` de uma distribuição, ele usa a identidade declarada ali. Para os demais pacotes, relaciona os caminhos do `RECORD` a arquivos presentes e confere o bytecode coletado ou o SHA-256 de um arquivo copiado. Uma distribuição identificada com versão indeterminada fica visível como componente, sem versão nem PURL e com aviso na geração. A versão do CPython da `.venv` deve coincidir com a do bundle para comparar o bytecode. O `uv.lock` continua sendo a fonte de resolução do ambiente Python de build. [Metadados de distribuição](https://docs.python.org/3/library/importlib.metadata.html)

## Integridade e rastreabilidade

- A combinação de lockfiles e artefatos de execuções diferentes pode associar uma lista recente a binários antigos. Gere o SBOM logo após empacotar o instalador que será distribuído. Os hashes do APK, da DLL da barra, da DLL do CPython e dos executáveis dos dois hosts permitem comparar os artefatos locais descritos no documento.
- O gerador usa arquivos explicitamente indicados pelo projeto. A lista de recursos vem do manifesto do bundle e alterações nessa lista exigem revisar a cobertura. O JSON contém identificadores de pacote e nomes relativos das fontes, com referências locais geradas para o grafo. URLs de origem de pacotes e o conteúdo completo dos manifestos ficam fora da saída.
- Para conferir o formato com a [CLI CycloneDX](https://github.com/CycloneDX/cyclonedx-cli), execute na raiz do repositório o comando abaixo com a versão correspondente ao app.

```powershell
cyclonedx validate --input-file target/sbom/tokibi-desktop-0.1.0-windows-x64.cdx.json --input-format json --input-version v1_5 --fail-on-errors
```

## Analisar com Grype

Com o Grype disponível, execute na raiz do repositório. A atualização baixa a base pública da Anchore. A análise compara o SBOM com essa base local e grava os resultados em JSON. [Instalação](https://oss.anchore.com/docs/installation/grype/) · [Base de vulnerabilidades](https://oss.anchore.com/docs/guides/vulnerability/database/) · [Análise de SBOM](https://oss.anchore.com/docs/guides/vulnerability/scan-targets/)

```powershell
grype db update
grype db status
grype sbom:target/sbom/tokibi-desktop-0.1.0-windows-x64.cdx.json -o json --file target/sbom/tokibi-desktop-0.1.0-windows-x64.grype.json
```

O relatório identifica correspondências entre versões de pacotes e avisos públicos. Para aplicar um achado ao instalador, confira o aviso do mantenedor, a versão no pacote distribuído e as condições de uso afetadas. A análise de versões de pacotes depende de identidades que o gerador conseguiu corroborar. [Interpretação dos resultados](https://oss.anchore.com/docs/guides/vulnerability/interpreting-results/)

Para conferir um alerta Python de um inventário gerado pelo `uv.lock`, avalie o marcador da entrada com a versão do CPython carregada pelo sidecar e confirme a distribuição nos arquivos do instalador. O Grype também aceita uma lista de Package URLs das versões verificadas, com `grype purl:caminho-da-lista.txt`. Essa análise cobre as versões da lista. [Marcadores de ambiente Python](https://packaging.python.org/en/latest/specifications/dependency-specifiers/#environment-markers) · [Análise de PURLs](https://oss.anchore.com/docs/guides/vulnerability/scan-targets/)
