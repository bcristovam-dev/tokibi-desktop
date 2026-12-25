import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  chooseWeatherPlace, listenWeatherPlace, locateWeatherPlace, readWeatherPlace, type WeatherPlaceCandidate,
} from "../services/weather";
import type { NotchCardCity } from "./notch-card-options";

let bridge: NotchCardCity | undefined;
let reread = (): void => undefined;

/** Ponte da cidade do clima para as opções abertas na tela de ajustes. A cidade é uma só para o app; o Notch usa a ponte dele. */
export function notchCardCity(): NotchCardCity | undefined {
  if (!isTauri()) return;
  if (bridge) {
    reread();
    return bridge;
  }
  let place = "";
  let state: { phase?: string; cities?: WeatherPlaceCandidate[] } = {};
  let busy = false;
  let listener = (): void => undefined;
  /** Mostra uma etapa da busca. @param next Situação e, se houver, as cidades encontradas. */
  const show = (next: typeof state): void => {
    state = next;
    listener();
  };
  /** Relê a cidade em vigor. */
  const read = async (): Promise<void> => {
    place = (await readWeatherPlace())?.name ?? "";
    listener();
  };
  /** Atende um pedido do formulário, um de cada vez. @param request Busca, escolha pelo índice da lista ou localização. */
  const ask: NotchCardCity["ask"] = async (request) => {
    if (busy) return;
    busy = true;
    const picked = request.action === "select" ? state.cities?.[request.index] : undefined;
    show({ phase: "loading" });
    try {
      if (request.action === "search") {
        const reply = await invoke<{ kind: string; data: WeatherPlaceCandidate[] }>("top_notch_weather", { query: { action: "search", name: request.name } });
        show({ phase: "results", cities: reply.kind === "cities" ? reply.data : [] });
      } else {
        const next = picked ? await chooseWeatherPlace(picked) : request.action === "locate" ? await locateWeatherPlace() : null;
        place = next?.name ?? place;
        show({ phase: "selected" });
      }
    } catch {
      show({ phase: request.action === "locate" ? "location-error" : "error" });
    } finally {
      busy = false;
    }
  };
  reread = () => void read().catch(() => undefined);
  reread();
  void listenWeatherPlace(reread).catch(() => undefined);
  bridge = { place: () => place, cities: () => state, ask, follow: (next) => { listener = next; } };
  return bridge;
}
