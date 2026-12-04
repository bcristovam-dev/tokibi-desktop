---
name: code-comments
description: Mantém comentários PT-BR persistentes que explicam funções, cada parâmetro, tipos e loops do Tokibi.
---

# Comentários de código

Use esta skill ao criar, alterar ou revisar código. Comentários fazem parte do código mantido: ajudam a localizar responsabilidade, motivo, contrato e limites sem exigir que a pessoa reconstrua a intenção lendo cada instrução.

## Regras

1. Escreva comentários novos e revisados em PT-BR, próximos da função, loop ou decisão que explicam.
2. Toda função nova ou alterada que contenha regra, validação, acesso a sistema, callback, concorrência, persistência ou fluxo de teste deve ter uma descrição imediatamente antes da definição. Explique o que faz e por que existe; documente cada parâmetro individualmente, seu papel e como é usado. Registre retorno, erros, efeitos colaterais e invariantes quando forem relevantes. Isso vale para funções privadas e auxiliares, não só para APIs públicas.
3. Toda iteração não trivial recebe comentário imediatamente antes do loop. Explique o que está sendo percorrido, qual resultado o loop produz ou altera e como termina: limite, condição de saída, retry, cancelamento ou falha. Inclua `for`, `while`, `do/while`, polling e varreduras de árvores/coleções.
4. Para cada parâmetro, explique em PT-BR o dado esperado, seu propósito e se é entrada, saída ou ambos. Esclareça unidade, formato, intervalo válido, possibilidade de nulo, quem mantém/libera o dado, por quanto tempo ele precisa continuar válido e se a função pode alterá-lo quando isso não estiver evidente. Não basta traduzir o nome ou repetir o tipo.
5. Em C++, use `@param[in]`, `@param[out]` ou `@param[in,out]` quando essa distinção ajudar a leitura. Explique ponteiros, referências, handles Win32 e códigos de retorno sem supor conhecimento prévio. Em Rust use uma seção `# Parâmetros`; em TypeScript use `@param` do TSDoc. Mantenha a sintaxe adequada à linguagem.
6. Em funções públicas, use doc comments da linguagem (`///`, TSDoc ou equivalente) para registrar contrato, parâmetros, retorno e invariantes. Em callbacks, helpers privados e testes, use comentários próximos da definição; parâmetros ainda devem ter descrição individual quando a função não for trivial.
7. Classes, structs e enums novos ou alterados recebem comentário de propósito. Descreva campos que tenham unidade, propriedade, estado, limite ou relação não óbvia; não repita o nome do campo como explicação.
8. Se um tipo, palavra-chave ou convenção não for familiar a uma pessoa iniciante, explique-o no [glossário técnico do código](../../../docs/conceitos/glossario-tecnico-de-codigo.md) e ligue a explicação ao comportamento real do Tokibi.
9. Preserve os comentários durante refactors. Atualize-os quando o comportamento, a razão ou o contrato mudar; remova-os somente quando a decisão que explicavam deixar de existir.
10. Comente intenção, contrato ou limite que não está evidente pelo nome e pela estrutura. Não narre cada linha nem repita literalmente a operação; prefira nomes claros e extração de funções para substituir comentários que apenas descrevem sintaxe.
11. Antes de concluir uma mudança, revise funções, parâmetros, tipos e loops novos ou modificados e confirme que cada comentário continua fiel ao código. Ausências ou comentários desatualizados são pendências de qualidade.

## Exemplos

```cpp
/// Lê o SID do usuário associado ao processo para validar sua identidade.
/// @param[in] process Handle do processo já aberto; a função consulta seu token e não fecha esse handle.
/// @param[out] buffer Buffer do chamador preenchido com os dados `TOKEN_USER`; o chamador continua dono do vetor.
/// @return `true` se o token e os dados do usuário foram obtidos; `false` se uma consulta falhar.
bool TokenSid(HANDLE process, std::vector<BYTE>& buffer);

// Percorre os elementos pendentes da árvore visual; adiciona os filhos à fila e interrompe a varredura se o limite de segurança for excedido.
while (!pending.empty()) {
    // ...
}
```

```rust
/// Converte o instante salvo para o formato de exibição local.
///
/// # Parâmetros
/// - `saved`: texto persistido que contém o instante a converter; é emprestado somente para leitura.
///
/// # Retorno
/// `None` quando o texto não contém um instante válido.
pub fn display_time(saved: &str) -> Option<String> {
    // ...
}
```

## Limites

- Comentários não substituem documentação de arquitetura, logs de operação, validação nem tratamento de erro.
- Não inclua segredos, dados pessoais, conteúdo de tela ou raciocínio privado nos comentários.
- Ao adaptar código de terceiros, preserve proveniência e licenças conforme a documentação do componente.
