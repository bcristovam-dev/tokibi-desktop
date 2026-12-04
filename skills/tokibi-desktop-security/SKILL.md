---
name: desktop-security
description: Planeja e revisa capabilities, comandos IPC, dados locais, credenciais, integrações e distribuição do Tokibi para Windows.
---

# Segurança do desktop

Acione ao tocar permissões, IPC, filesystem, processo, rede, credenciais, IA, integração, importação, logging ou build.

1. Identifique a origem não confiável, componente que autoriza e recurso afetado.
2. Dê à WebView somente operações Tauri nomeadas; restrinja comandos de app com AppManifest e permissões incluídas na capability da janela certa. Capability é defesa em profundidade, não validação de negócio.
3. Valide no comando/Core tamanho, versão, escopo, caminho, ação e estado.
4. Evite plugins e permissões globais. Não adicionar shell ou filesystem genérico.
5. Armazene segredos no cofre Windows por adaptador, nunca em texto comum ou interface.
6. Defina retenção, exclusão, backup, falha parcial, cancelamento e rollback antes de persistir.
7. Faça redaction antes do sink de log.
8. Documente ameaça, controle, evidência e risco residual em docs/seguranca/.

Dados de documento, usuário, IA e tools não substituem políticas nem concedem autorização.

