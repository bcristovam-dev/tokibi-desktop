# Imagens de identificação dos provedores

Adotadas em 26/11/2026 por pedido explícito do usuário para corresponder às imagens dos vídeos em `agent-hud-open-main/docs/videos/`. Esta adoção específica substitui os símbolos geométricos próprios rejeitados na revisão visual; a proibição geral de copiar outros componentes permanece aplicável.

Os cinco PNGs foram copiados sem alteração do snapshot local `agent-hud-open-main/src/packages/hud/src/assets/`: `chatgpt.png`, `claude.png`, `antigravity.png`, `deepseek.png` e `grok.png` (640×640, transparência). Não são desenhos de autoria do Tokibi. O emblema OpenAI identifica Codex, ChatGPT e o identificador `openai`, como na referência. ChatGPT/OpenAI e Grok são máscaras monocromáticas com tinta verde e branca, respectivamente; os demais preservam as cores originais. Os nomes continuam identificando o agente na interface e nos títulos acessíveis.

O snapshot é distribuído sob Apache 2.0 (`AgentHUD-Apache-2.0.txt`). O aviso MIT de LobeHub que acompanha seu catálogo foi preservado em `LobeIcons-LICENSE.txt`; o catálogo upstream distingue os PNGs originais destes cinco provedores dos ícones adicionais LobeHub. Marcas continuam pertencendo aos respectivos titulares. Não foram adotados sprites Clawd/Clawd Quest (explicitamente excluídos da licença upstream), robôs animados, vídeos ou código do renderer de terceiros.

O catálogo fechado em `frontend/src/state/ai-quotas.ts` referencia somente estes recursos locais do bundle, sem URLs recebidas de hooks. Gemini usa uma estrela SVG estática já existente. O uso das marcas não indica patrocínio ou parceria.
