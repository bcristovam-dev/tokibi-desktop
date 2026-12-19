/**
 * Ajustes de `Aparência & Tela` aplicados à marcação dos widgets, compartilhados entre a prévia do
 * Desktop e o companheiro móvel.
 */

/** Converte o controle `Tamanho da fonte` em multiplicador dos textos.
 * @param fontSize Valor `10..24`, ou `null` para herdar (entrada).
 * @returns `1` ao herdar; `14 px` é a referência e cada px vale `4%`.
 */
export function fontScale(fontSize: number | null | undefined): number {
  if (typeof fontSize !== "number" || !Number.isFinite(fontSize)) return 1;
  return Math.round((1 + (Math.max(10, Math.min(24, fontSize)) - 14) * 0.04) * 100) / 100;
}

/** Troca o verde padrão escrito direto na marcação pela cor de destaque escolhida.
 * @param html Marcação de um widget (entrada).
 * @param accent Cor `#RRGGBB` configurada (entrada).
 * @returns Marcação com a cor aplicada; inalterada quando é o verde padrão ou inválida.
 */
export function applyAccentToMarkup(html: string, accent: string | undefined): string {
  const hex = String(accent || "").toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(hex) || hex === "#2ee0b6") return html;
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
  return html
    .replace(/#2ee0b6/gi, hex)
    .replace(/rgba\(\s*46\s*,\s*224\s*,\s*182\s*,/g, `rgba(${rgb},`);
}

/** Faz os tamanhos escritos em `style="font-size:…"` acompanharem a variável `--lp-fs`.
 * @param html Marcação de um widget (entrada).
 * @returns Marcação com `calc(… * var(--lp-fs, 1))`.
 */
export function scaleInlineFontSizes(html: string): string {
  return html.replace(
    /(style="[^"]*?)font-size:\s*(clamp\([^;"]*\)|[\d.]+(?:px|cqh|cqw))/g,
    "$1font-size:calc($2 * var(--lp-fs, 1))",
  );
}
