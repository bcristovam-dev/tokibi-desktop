/* Formulário das opções de um cartão do Notch. O iframe isolado e a tela de ajustes usam o mesmo código, só com nós DOM. */
(() => {
  /** Cidades sugeridas antes de a pessoa digitar e resultados mostrados por busca. */
  const SUGGESTIONS = 6;

  /** Cria um elemento com classe e texto simples.
   * @param {string} tag Elemento HTML.
   * @param {string} name Classe CSS.
   * @param {string} text Texto, nunca interpretado como HTML.
   */
  function el(tag, name = "", text = "") {
    const node = document.createElement(tag);
    if (name) node.className = name;
    node.textContent = text;
    return node;
  }

  /** Cria um botão que não envia o formulário em volta.
   * @param {string} text Texto do botão.
   * @param {string} name Classe CSS.
   * @param {() => void} run Ação do clique.
   */
  function button(text, name, run) {
    const node = el("button", name, text);
    node.type = "button";
    node.addEventListener("click", run);
    return node;
  }

  /** Ignora acentos e caixa ao comparar nomes de cidades.
   * @param {string} text Nome ou termo digitado.
   */
  const plain = (text) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

  /** Nome de um fuso na lista de cidades, ou o fim do identificador quando ele não está nela.
   * @param {[string, string][]} zones Fusos e nomes.
   * @param {string} zone Identificador, como `Asia/Tokyo`.
   */
  function zoneName(zones, zone) {
    return zones.find(([id]) => id === zone)?.[1] ?? zone.split("/").at(-1).replaceAll("_", " ");
  }

  /** Busca de cidade com os resultados em botões. Não usa o seletor do Windows, que ficaria fora do recorte do Notch.
   * @param {[string, string][]} zones Fusos e nomes, com as cidades mais usadas primeiro.
   * @param {(zone: string) => void} pick Cidade escolhida.
   * @param {() => string[]} taken Cidades que não aparecem na lista.
   */
  function zoneSearch(zones, pick, taken) {
    const box = el("div", "notch-card-form-zones");
    const input = el("input", "notch-card-form-input");
    const list = el("div", "notch-card-form-chips");
    input.type = "search";
    input.maxLength = 48;
    input.placeholder = "Buscar outra cidade";
    input.setAttribute("aria-label", "Buscar outra cidade");
    /** Cidades que combinam com o texto, primeiro as que começam por ele. */
    const matches = () => {
      const term = plain(input.value);
      const used = taken();
      const free = zones.filter(([id]) => !used.includes(id));
      if (!term) return free.slice(0, SUGGESTIONS);
      const starts = free.filter(([, name]) => plain(name).startsWith(term));
      const holds = free.filter(([id, name]) => !plain(name).startsWith(term) && plain(name + " " + id.replaceAll("_", " ")).includes(term));
      return [...starts, ...holds].slice(0, SUGGESTIONS);
    };
    /** Escolhe uma cidade e limpa a busca. @param {string} zone Fuso. */
    const choose = (zone) => {
      input.value = "";
      pick(zone);
      draw();
    };
    /** Redesenha os resultados. */
    const draw = () => {
      const found = matches();
      list.replaceChildren(...found.map(([id, name]) => button(name, "notch-card-form-chip", () => choose(id))));
      if (!found.length) list.append(el("small", "notch-card-form-note", "Nenhuma cidade com esse nome."));
    };
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      const [first] = input.value.trim() ? matches() : [];
      if (first) choose(first[0]);
    });
    box.append(input, list);
    draw();
    return { box, draw };
  }

  /** Cidade do clima, que é uma só para o app: mostra a atual, busca pelo nome ou localiza pela internet.
   * @param {{place: () => string, ask: (request: object) => void, follow: (listener: () => void) => void, cities: () => object}} weather Ponte do clima.
   */
  function cityField(weather) {
    const box = el("div", "notch-card-form-field");
    const now = el("span", "notch-card-form-label");
    const line = el("div", "notch-card-form-line");
    const input = el("input", "notch-card-form-input");
    const list = el("div", "notch-card-form-chips");
    const say = el("small", "notch-card-form-note");
    say.setAttribute("role", "status");
    input.type = "search";
    input.maxLength = 64;
    input.placeholder = "Buscar outra cidade";
    input.setAttribute("aria-label", "Buscar outra cidade");
    /** Pede a busca à janela que hospeda o Notch. */
    const search = () => {
      const name = input.value.trim();
      if (name.length < 2) say.textContent = "Digite pelo menos duas letras.";
      else weather.ask({ action: "search", name });
    };
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      search();
    });
    const locate = button("Usar a minha localização aproximada", "notch-card-form-link", () => weather.ask({ action: "locate" }));
    /** Mostra a cidade em vigor e a situação da última busca. */
    const draw = () => {
      const place = weather.place();
      const { phase, cities } = weather.cities();
      now.textContent = place ? "Cidade: " + place : "Cidade do clima";
      const found = phase === "results" && Array.isArray(cities) ? cities.slice(0, SUGGESTIONS) : [];
      list.replaceChildren(...found.map((city, index) => button([city.name, city.region, city.country].filter(Boolean).join(", "),
        "notch-card-form-chip", () => weather.ask({ action: "select", index }))));
      if (phase === "selected") input.value = "";
      say.textContent = phase === "loading" ? "Só um instante…"
        : phase === "results" ? found.length ? "Escolha a cidade." : "Nenhuma cidade com esse nome."
          : phase === "error" ? "Não foi possível agora. Tente de novo."
            : phase === "location-error" ? "Não foi possível localizar. Busque pelo nome."
              : phase === "selected" ? "Pronto. Vale para todo o Tokibi." : "Vale para todo o Tokibi.";
    };
    line.append(input, button("Buscar", "notch-card-form-chip", search));
    box.append(now, line, list, locate, say);
    weather.follow(draw);
    draw();
    return box;
  }

  /**
   * Monta os controles de um cartão. Cada mudança devolve o conjunto completo de opções.
   * @param {object} setup Campos do cartão, cidades, valores atuais, aviso de mudança e, se houver, a ponte do clima.
   * @returns {HTMLElement} Bloco pronto para entrar no Notch ou na tela de ajustes.
   */
  function cardForm({ fields, zones, options, onChange, weather }) {
    const root = el("div", "notch-card-form");
    let values = { ...options };
    /** Guarda um valor e avisa. @param {string} key Opção. @param {unknown} value Valor novo. */
    const set = (key, value) => {
      values = { ...values, [key]: value };
      onChange(values);
    };
    // A busca é um campo de formulário: a mudança dela não pode ser lida como preferência pela tela em volta.
    root.addEventListener("change", (event) => event.stopPropagation());
    // Um controle por opção, na ordem do catálogo.
    for (const field of fields) {
      if (field.kind === "city") {
        if (weather) root.append(cityField(weather));
        continue;
      }
      if (field.kind === "toggle") {
        const toggle = button("", "notch-card-form-toggle", () => {
          const on = values[field.key] !== true;
          toggle.setAttribute("aria-checked", String(on));
          set(field.key, on);
        });
        toggle.setAttribute("role", "switch");
        toggle.setAttribute("aria-checked", String(values[field.key] === true));
        toggle.dataset.option = field.key;
        toggle.append(el("span", "", field.label), el("i"));
        root.append(toggle);
        continue;
      }
      const box = el("div", "notch-card-form-field");
      box.dataset.option = field.key;
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", field.label);
      box.append(el("span", "notch-card-form-label", field.label));
      if (field.kind === "choice") {
        const chips = el("div", "notch-card-form-chips");
        // Uma opção por botão, com a atual marcada.
        for (const [value, label] of field.choices) {
          const chip = button(label, "notch-card-form-chip", () => {
            for (const other of chips.children) other.setAttribute("aria-pressed", String(other === chip));
            set(field.key, value);
          });
          chip.setAttribute("aria-pressed", String(values[field.key] === value));
          chips.append(chip);
        }
        box.append(chips);
      } else if (field.kind === "zone") {
        const chosen = el("div", "notch-card-form-chips");
        /** Mostra a cidade em uso ao lado da volta à hora deste PC. */
        const draw = () => {
          const zone = values[field.key];
          const local = button("Hora deste PC", "notch-card-form-chip", () => {
            set(field.key, "");
            draw();
            search.draw();
          });
          local.setAttribute("aria-pressed", String(!zone));
          chosen.replaceChildren(local);
          if (!zone) return;
          const current = el("span", "notch-card-form-chip", zoneName(zones, zone));
          current.dataset.on = "";
          chosen.append(current);
        };
        const search = zoneSearch(zones, (zone) => {
          set(field.key, zone);
          draw();
        }, () => [values[field.key]].filter(Boolean));
        draw();
        box.append(chosen, search.box);
      } else {
        const chosen = el("div", "notch-card-form-chips");
        const full = el("small", "notch-card-form-note", "Para trocar, tire uma cidade.");
        const search = zoneSearch(zones, (zone) => {
          set(field.key, [...values[field.key], zone]);
          draw();
        }, () => values[field.key]);
        /** Mostra as cidades na ordem do cartão. A última não pode ser tirada, e a busca some quando a lista enche. */
        const draw = () => {
          const list = values[field.key];
          chosen.replaceChildren(...list.map((zone) => {
            const name = zoneName(zones, zone);
            const drop = button(name + " ×", "notch-card-form-chip", () => {
              set(field.key, values[field.key].filter((item) => item !== zone));
              draw();
              search.draw();
            });
            drop.dataset.on = "";
            drop.disabled = list.length < 2;
            drop.setAttribute("aria-label", "Tirar " + name);
            return drop;
          }));
          search.box.hidden = list.length >= field.max;
          full.hidden = !search.box.hidden;
        };
        draw();
        box.append(chosen, full, search.box);
      }
      root.append(box);
    }
    return root;
  }

  globalThis.tokibiNotchCards = { form: cardForm, zoneName };
})();
