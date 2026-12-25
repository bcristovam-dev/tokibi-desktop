import { PET_CLIPS, PET_LEVELS } from "../components/pets-catalog";
import { xpToNext } from "../components/pets-progress";
import type { PetAssets, PetStage } from "../components/pets-stage";
import { desktopPetFormIndex, readDeckPetDisplayState, readPetsState } from "../components/pets-state";

/** Lado, em pixels, do palco lógico do pet (o mesmo da aba Pets). */
const STAGE_PX = 128;
/** Altura do pet em pé e do ovo acima da linha dos pés, em pixels do desenho original. */
const PET_TALL = 50;
const EGG_TALL = 83;
/** Quanto o ovo sobe no cartão, em pixels da tela, para o círculo do chão não encostar no nome. */
const EGG_LIFT = 14;
/** Deitado, o corpo vai para um lado dos pés; o palco compensa para ele ficar no meio do cartão. */
const LYING_SHIFT: Readonly<Record<string, number>> = { dormir: -11, acordar: -11, desmaiar: 13, fraca: 13 };
/** Intervalo entre quadros desenhados, em ms (as folhas usam de 70 a 160 ms por quadro). */
const FRAME_MS = 66;
/** Intervalo entre leituras do estado salvo do pet, em ms. */
const SYNC_MS = 1_000;

/** Área do cartão que o pet ocupa, em pixels da tela. */
export interface CompanionRoom {
  width: number;
  height: number;
  /** Linha onde os pés se apoiam. */
  feet: number;
}

/**
 * Tamanho do palco para o pet preencher a área. A ampliação é sempre inteira, para os pixels do desenho ficarem iguais.
 * @param room Área livre no cartão.
 * @param egg `true` enquanto ele ainda é um ovo, que é mais alto.
 */
function stageFor(room: CompanionRoom, egg: boolean): { scale: number; width: number; height: number; feetX: number; feetY: number } {
  const feet = room.feet - (egg ? EGG_LIFT : 0);
  const scale = Math.max(1, Math.floor(feet / (egg ? EGG_TALL : PET_TALL)));
  const width = Math.ceil(room.width / scale);
  return { scale, width, height: Math.ceil(room.height / scale), feetX: Math.floor(width / 2), feetY: Math.floor(feet / scale) };
}

/** Arte do pet; preparada uma vez por janela e compartilhada por todos os cartões. */
let assetsPromise: Promise<PetAssets> | undefined;

/**
 * Carrega a arte do pet na primeira vez que um cartão pede; o código do palco só entra no pacote então.
 * Falha (arte ausente) não fica guardada, para o próximo cartão tentar de novo.
 */
async function petStageModule(): Promise<{ assets: PetAssets; PetStage: typeof PetStage }> {
  const stageModule = await import("../components/pets-stage");
  assetsPromise ??= stageModule.loadPetAssets(PET_LEVELS[desktopPetFormIndex(readPetsState())]?.form);
  try {
    return { assets: await assetsPromise, PetStage: stageModule.PetStage };
  } catch (error) {
    assetsPromise = undefined;
    throw error;
  }
}

/**
 * Coloca o pet do Tokibi dentro de `root`, vivo: mostra a forma e a animação escolhidas na aba Pets
 * (ou o ovo, antes de nascer) e dorme quando o Deck diz que ele dorme.
 * A animação só corre enquanto o cartão está na tela e a janela visível; sai sozinha quando o cartão é refeito.
 * @param root Contêiner (já vazio) do cartão.
 * @param room Área a preencher; sem ela o palco inteiro da aba Pets é mostrado.
 */
export function mountCompanion(root: HTMLElement, room?: CompanionRoom): void {
  const canvas = document.createElement("canvas");
  const view = room && stageFor(room, desktopPetFormIndex(readPetsState()) < 0);
  canvas.width = view?.width ?? STAGE_PX;
  canvas.height = view?.height ?? STAGE_PX;
  if (view) {
    canvas.style.width = `${view.width * view.scale}px`;
    canvas.style.height = `${view.height * view.scale}px`;
  }
  canvas.className = "dw-companion";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Companion Tokibi");
  root.append(canvas);

  void petStageModule()
    .then(({ assets, PetStage: Stage }) => {
      if (!canvas.isConnected) return;
      const stage: PetStage = new Stage(canvas, assets, undefined, view && { width: view.width, height: view.height, feetX: view.feetX, feetY: view.feetY });
      let signature = "";
      let sinceSync = SYNC_MS;
      let sinceFrame = 0;
      let last = 0;
      let raf = 0;

      /** Relê o estado salvo e só mexe no palco quando forma, animação ou sentido mudaram. */
      const sync = (): void => {
        const state = readPetsState();
        const form = desktopPetFormIndex(state);
        stage.setDim(readDeckPetDisplayState().sleep);
        if (form < 0) {
          // Antes de nascer: o ovo bate mais depressa quanto mais perto do próximo nível.
          if (signature !== "egg") stage.resetEgg();
          stage.setXp(state.xp / Math.max(1, xpToNext(0)));
          signature = "egg";
          return;
        }
        const next = `${form}|${state.clip}|${state.flip}`;
        if (next === signature) return;
        signature = next;
        stage.showForm(form);
        const clip = PET_CLIPS.find((item) => item.id === state.clip);
        // A forma humana não tem todas as animações; nesse caso fica parada.
        stage.setClip(clip && stage.hasClip(clip) ? clip.id : "parado");
        stage.setFlip(state.flip);
        if (view) stage.setFeetX(view.feetX + (LYING_SHIFT[state.clip] ?? 0) * (state.flip ? -1 : 1));
      };

      /** Um passo do laço: avança e desenha no ritmo de `FRAME_MS`; para se o cartão saiu da tela ou a janela ficou oculta. */
      const frame = (time: number): void => {
        raf = 0;
        if (!canvas.isConnected || document.hidden) return;
        const delta = Math.min(100, last === 0 ? FRAME_MS : time - last);
        last = time;
        sinceFrame += delta;
        sinceSync += delta;
        if (sinceSync >= SYNC_MS) {
          sinceSync = 0;
          sync();
        }
        if (sinceFrame >= FRAME_MS) {
          stage.tick(sinceFrame);
          stage.draw();
          sinceFrame = 0;
        }
        raf = window.requestAnimationFrame(frame);
      };

      /** Liga o laço se ele ainda não está correndo. */
      const start = (): void => {
        if (raf === 0 && canvas.isConnected && !document.hidden) {
          last = 0;
          raf = window.requestAnimationFrame(frame);
        }
      };
      /** Retoma o laço quando a janela volta a ficar visível e solta o ouvinte quando o cartão deixa de existir. */
      const onVisible = (): void => {
        if (!canvas.isConnected) {
          document.removeEventListener("visibilitychange", onVisible);
          return;
        }
        start();
      };
      document.addEventListener("visibilitychange", onVisible);
      start();
    })
    .catch(() => {
      // Sem a arte (fora do Git) o cartão mostra só um aviso curto.
      if (canvas.isConnected) {
        const note = document.createElement("p");
        note.className = "dw-body-empty";
        note.textContent = "Arte do Companion indisponível.";
        root.replaceChildren(note);
      }
    });
}
