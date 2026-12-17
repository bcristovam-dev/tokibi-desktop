/** Configura a navegação local para que trocar de assunto preserve os controles já montados.
 * @param settingsView Região de Ajustes que contém os botões e os painéis apontados por `aria-controls`.
 */
export function setupSettingsNavigation(settingsView: HTMLElement): void {
  const sections = Array.from(settingsView.querySelectorAll<HTMLButtonElement>(".settings-navigation button[aria-controls]"))
    .flatMap((button) => {
      const panelId = button.getAttribute("aria-controls");
      const panel = document.getElementById(panelId ?? "");
      return panel && settingsView.contains(panel) ? [{ button, panel }] : [];
    });

  // Cada botão válido passa a abrir seu painel sem reconstruir os controles.
  for (const { button, panel } of sections) {
    button.addEventListener("click", () => {
      // Deixa visível somente o painel selecionado e comunica a página atual na navegação.
      for (const section of sections) {
        const active = section.panel === panel;
        section.panel.hidden = !active;
        if (active) section.button.setAttribute("aria-current", "page");
        else section.button.removeAttribute("aria-current");
      }
    });
  }
}
