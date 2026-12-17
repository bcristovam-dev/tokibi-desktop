// Sequências locais de eventos. Cada etapa contém a descrição vista no histórico e os campos que mudam.
const signalSequences = {
  obs: [
    { label: "OBS · Cena mudou para Conversando", scene: 1, recording: true, peak: -18 },
    { label: "OBS · Gravação encerrada", recording: false, peak: -24 },
    { label: "OBS · Gravação iniciada em Tela + Câmera", scene: 0, recording: true, peak: -10 },
  ],
  media: [
    { label: "Player · Próxima faixa", title: "Pelo nevoeiro", subtitle: "Nora Rio · Tocando agora", elapsed: "00:07", duration: "04:12", progress: 3 },
    { label: "Player · Reprodução pausada", paused: true },
    { label: "Player · Reprodução retomada", paused: false, elapsed: "00:22", progress: 9 },
  ],
  weather: [
    { label: "Clima · Chuva começou em São Paulo", title: "23°", pairs: [["Chuva leve", "27° / 19°"]], weather: "🌧" },
    { label: "Clima · Temperatura caiu para 22°", title: "22°", pairs: [["Chuva leve", "26° / 18°"]] },
    { label: "Clima · A chuva passou", title: "24°", pairs: [["Parcialmente nublado", "27° / 19°"]], weather: "⛅" },
  ],
  calendar: [
    { label: "Calendário · Revisão marcada para 14 de dezembro", markedDay: 14, meeting: "Revisão de design · 14:45" },
    { label: "Calendário · Entrega marcada para 16 de dezembro", markedDay: 16, meeting: "Entrega · dia 16" },
    { label: "Calendário · Próximo compromisso em 18 de dezembro", markedDay: 18, meeting: "Acompanhamento · dia 18" },
  ],
  sun: [
    { label: "Clima · Luz do dia restante recalculada", pairs: [["Nascer", "05:13"], ["Luz restante", "4h 11m"]] },
    { label: "Clima · Índice UV em atualização", pairs: [["Nascer", "05:13"], ["Índice UV", "Moderado"]] },
    { label: "Clima · Luz do dia restante recalculada", pairs: [["Nascer", "05:13"], ["Luz restante", "4h 09m"]] },
  ],
  sessions: [
    { label: "Codex · Aguardando aprovação", title: "1 aprovação pendente", pairs: [["Codex · Tokibi", "Aguardando"], ["Claude · Docs", "Ociosa"], ["Cursor · Site", "Trabalhando"]] },
    { label: "Codex · Trabalho retomado", title: "2 sessões trabalhando", pairs: [["Codex · Tokibi", "Trabalhando"], ["Cursor · Site", "Trabalhando"], ["Claude · Docs", "Ociosa"]] },
    { label: "Cursor · Sessão concluída", title: "1 sessão trabalhando", pairs: [["Codex · Tokibi", "Trabalhando"], ["Cursor · Site", "Concluída"], ["Claude · Docs", "Ociosa"]] },
  ],
  docker: [
    { label: "Docker · cache-dev iniciou", title: "3 containers ativos", pairs: [["cache-dev", "Ativo · 1% CPU"], ["tokibi-web", "Ativo · 4% CPU"], ["tokibi-db", "Ativo · 2% CPU"]] },
    { label: "Docker · tokibi-web está reiniciando", title: "1 reinicialização", pairs: [["tokibi-web", "Reiniciando"], ["tokibi-db", "Ativo · 2% CPU"], ["cache-dev", "Ativo · 1% CPU"]] },
    { label: "Docker · tokibi-web voltou a responder", title: "3 containers ativos", pairs: [["tokibi-web", "Ativo · 3% CPU"], ["tokibi-db", "Ativo · 2% CPU"], ["cache-dev", "Ativo · 1% CPU"]] },
  ],
  agenda: [
    { label: "Calendário · Revisão antecipada para 14:45", title: "Hoje, 13 dez", pairs: [["Revisão de design", "14:45"], ["Pausa", "16:30"], ["Sessão de foco", "17:00"]] },
    { label: "Calendário · Retrospectiva adicionada", title: "4 eventos hoje", pairs: [["Revisão de design", "14:45"], ["Retrospectiva", "16:00"], ["Pausa", "16:30"], ["Sessão de foco", "17:00"]] },
  ],
  inbox: [
    { label: "Notificações · Chegou um aviso novo", title: "4 notificações", pairs: [["Exportação concluída", "Agora"], ["Backup finalizado", "2 min"], ["Render concluído", "18 min"]] },
    { label: "Notificações · Aviso mais recente lido", title: "3 notificações", pairs: [["Backup finalizado", "2 min"], ["Render concluído", "18 min"], ["Revisão pendente", "1 h"]] },
  ],
  pomodoro: [
    { label: "Foco · Sessão de trabalho em andamento", title: "24:30", progress: 2 },
    { label: "Foco · Hora da pausa curta", title: "05:00", subtitle: "PAUSA · PRÓXIMA SESSÃO 3 DE 4", pairs: [["Pular pausa"], ["Pausar"]], progress: 0 },
    { label: "Foco · Terceira sessão iniciada", title: "25:00", subtitle: "FOCO · SESSÃO 3 DE 4", pairs: [["Pausar"], ["Recomeçar"]], progress: 0 },
  ],
};

/** Varia o primeiro número de value (leitura com unidade) mantendo a escala e a formatação. offset é a variação aproximada da amostra. */
function varyReading(value, offset) {
  return value.replace(/-?\d+(?:,\d+|\.\d{3})*/u, (number, position) => {
    const parsed = Number(number.replaceAll(".", "").replace(",", "."));
    const decimal = number.includes(",") ? number.split(",")[1].length : 0;
    const varied = Math.max(0, parsed + offset * Math.max(10 ** -decimal, parsed * .025));
    const bounded = value[position + number.length] === "%" ? Math.min(100, varied) : varied;
    return bounded.toLocaleString("pt-BR", { minimumFractionDigits: decimal, maximumFractionDigits: decimal });
  });
}

/**
 * Produz o evento de exemplo para item (registro do catálogo), design (composição inicial) e step (índice sequencial a partir de zero).
 * frame guarda a atualização anterior. now é o instante em segundos no relógio de exemplo, usado para sincronizar os mostradores.
 * Cada evento retorna o rótulo, os valores visíveis e campos de estado opcionais.
 */
function widgetSignal(item, design, step, frame, now) {
  const { title, pairs, layout } = design;
  const sequence = signalSequences[item.type];
  if (sequence) {
    const event = sequence[step % sequence.length];
    return { ...frame, ...event };
  }
  const active = step % 2 === 0;
  const offset = [1, -1, 2, -2][step % 4];
  if (["clock", "analog", "worldclock", "wordclock"].includes(item.type)) {
    const time = hhmmss(now);
    const differences = [3, -2, 12];
    const zones = pairs.map(([place], index) => [place, hhmmss(now + (differences[index] ?? 0) * 3600).slice(0,5)]);
    return { label: `Relógio · ${time}`, title: item.type === "wordclock" ? title : time.slice(0,5),
      pairs: item.type === "worldclock" ? zones : pairs };
  }
  if (layout === "media") {
    return { label: `${item.name} · ${active ? "Em reprodução" : "Pausado"}`, paused: !active, progress: 43 + step % 20 };
  }
  if (["faders", "meters", "quotas", "ring", "chart", "wave", "weather", "forecast"].includes(layout)) {
    const channels = pairs.map(([name, value]) => [name, value && varyReading(value, offset)]);
    const reading = varyReading(title, offset);
    const current = reading !== title ? reading : channels[0]?.join(" · ");
    return { title: reading, pairs: channels, sample: offset, label: `${item.name} · ${current || "Nova amostra"}` };
  }
  if (layout === "timer" && /^\d\d:\d\d$/.test(title)) {
    const [minute, second] = title.split(":").map(Number);
    const count = Math.max(0, minute * 60 + second - (step + 1) * 5);
    const reading = [Math.floor(count / 60), count % 60].map((value) => String(value).padStart(2, "0")).join(":");
    return { label: `${item.name} · ${count ? reading + " restantes" : "Tempo concluído"}`, title: reading };
  }
  if (layout === "list" && pairs.length > 1) {
    const start = (step + 1) % pairs.length;
    return { label: `${item.name} · Atualização de ${pairs[start][0]}`, pairs: [...pairs.slice(start), ...pairs.slice(0, start)] };
  }
  if (layout === "check" && pairs.length > 1) {
    const index = pairs.findIndex(([, value]) => value !== "✓");
    const target = index < 0 ? 0 : index;
    return { label: `${pairs[target][0]} · ${active ? "Concluído" : "Reaberto"}`,
      pairs: pairs.map(([name, value], row) => [name, row === target ? (active ? "✓" : "Pendente") : value]) };
  }
  if (layout === "signal") {
    return { label: `${item.name} · ${active ? "Sinal recebido" : "Sinal encerrado"}`,
      title: active ? title : "Em espera", inactive: !active };
  }
  if (layout === "grid" || layout === "control") {
    const index = pairs.length ? step % pairs.length : 0;
    const choice = pairs[index]?.[0] ?? title;
    return { label: `${item.name} · ${choice} acionado`, activeAction: choice };
  }
  return { label: `${item.name} · ${active ? "Dados recebidos" : "Dados conferidos"}`,
    secondary: active ? "Dados atualizados" : "Dados sincronizados" };
}
