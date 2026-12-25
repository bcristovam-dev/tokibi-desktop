import type { AreaBody, AreaContext } from "./bar-widgets";
import { APPS_FACES } from "./area-faces-apps";
import { CALENDAR_FACES } from "./area-faces-calendar";
import { CLOCK_FACES } from "./area-faces-clocks";
import { MEDIA_FACES } from "./area-faces-media";
import { SYSTEM_FACES } from "./area-faces-system";
import { cardColor } from "./area-palette";
import { EXTRA_FACES } from "./area-faces-extras";
import { TASK_FACES } from "./area-faces-tasks";
import { TOOL_FACES } from "./area-faces-tools";
import { WEATHER_FACES } from "./area-faces-weather";

/**
 * Desenho de cada widget na área de trabalho, igual ao Catálogo aprovado no mockup.
 *
 * Cada função devolve um `AreaBody`: a chave que diz quando redesenhar, o nome acessível e o desenho em si.
 * Os tamanhos de cartão (`w` × `h`, em células de 116 px com 14 px de espaço) escolhem entre o desenho
 * principal e a versão compacta. As peças comuns ficam em `area-face-kit.ts`; cada grupo do Catálogo tem o seu arquivo.
 */

/** Desenhos prontos, por id do catálogo. */
const FACES: Record<string, (context: AreaContext) => AreaBody> = {
  ...APPS_FACES,
  ...CALENDAR_FACES,
  ...CLOCK_FACES,
  ...MEDIA_FACES,
  ...SYSTEM_FACES,
  ...TASK_FACES,
  ...TOOL_FACES,
  ...EXTRA_FACES,
  ...WEATHER_FACES,
};

/**
 * Desenho do Catálogo para um widget da área.
 * @param id Id do catálogo.
 * @param context Tamanho do cartão, relógio, fontes de dados e configuração.
 * @returns O desenho, ou `undefined` se o widget ainda usa o desenho antigo.
 */
export function areaFace(id: string, context: AreaContext): AreaBody | undefined {
  const body = FACES[id]?.(context);
  // A cor do estilo Colorido vem da paleta, menos nos desenhos que escolhem a própria (Data, Post-it e Clima).
  return body && { ...body, gradient: body.gradient ?? cardColor(id) };
}
