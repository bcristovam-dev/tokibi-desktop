# Como contribuir com o Tokibi Desktop

Correções, melhorias de acessibilidade, documentação e relatos bem descritos ajudam o Tokibi a evoluir. As contribuições seguem o [Código de conduta](CODE_OF_CONDUCT.md).

## Relatos e propostas

- Procure uma issue existente antes de abrir outra. Ao relatar um bug, informe a versão ou commit, o ambiente, o caminho na interface e o que você esperava ver. Inclua prints ou diagnósticos revisados quando ajudarem a entender o comportamento.
- Para uma funcionalidade maior ou mudança de arquitetura, descreva a proposta à manutenção antes de implementar. Explique o problema, quem é afetado e o resultado esperado.
- Use o canal privado quando a questão envolver uma possível vulnerabilidade. [Política de segurança](SECURITY.md)

## Rodar o aplicativo Windows

O ambiente de desenvolvimento usa Windows 10 ou 11, Node.js e npm, .NET 10 SDK, Rust com toolchain MSVC, Microsoft C++ Build Tools e WebView2. Consulte a instalação e os detalhes do host Windows. [README do aplicativo Windows](apps/windows/README.md#preparar-o-ambiente)

Na raiz do repositório, execute os comandos abaixo no PowerShell.

```powershell
cd apps/windows
npm ci
npm run tauri:dev
```

## Preparar o pull request

1. Use a `main` atualizada como base. Mantenha a mudança focada em uma correção ou melhoria que possa ser revisada de forma independente.
2. Consulte as [orientações do repositório](AGENTS.md). Elas cobrem as convenções de código, o diário de desenvolvimento, o versionamento do Windows e o fluxo de recursos visuais.
3. Rode as verificações pertinentes à mudança. Em `apps/windows`, `npm run check` valida o TypeScript e `npm run build` também gera o frontend. Para mudanças em Rust, rode os testes do crate afetado. Valide na interface do Windows quando a mudança afetar o uso do aplicativo.
4. Descreva a mudança, o motivo e as verificações que você executou. Indique cenários que ficaram por testar e inclua um print quando ele mostrar uma diferença relevante. Vincule a issue relacionada, quando houver.

Use dados fictícios em exemplos e capturas. Mantenha credenciais, configurações pessoais, logs privados e caches de build fora do commit. Confirme a autorização de distribuição de imagens, áudio e outros recursos incorporados à contribuição.
