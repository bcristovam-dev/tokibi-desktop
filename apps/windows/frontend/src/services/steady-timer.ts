/**
 * Relógio que mantém o ritmo com a janela escondida.
 *
 * O navegador atrasa os `setInterval` de páginas escondidas para até uma vez por minuto. Um worker não sofre esse
 * atraso: ele só bate o tempo, e o trabalho continua na página. Use apenas no que não pode esperar.
 */

/**
 * Prepara um relógio desligado.
 * @param tick Trabalho feito a cada batida.
 * @param everyMs Intervalo entre as batidas, em ms.
 * @returns Função que liga (`true`) ou desliga (`false`) o relógio; repetir o mesmo valor não faz nada.
 */
export function createSteadyTimer(tick: () => void, everyMs: number): (running: boolean) => void {
  let worker: Worker | undefined;
  return (running) => {
    if (running === (worker !== undefined)) return;
    if (!running) {
      worker?.terminate();
      worker = undefined;
      return;
    }
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${everyMs});`], { type: "text/javascript" }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.addEventListener("message", tick);
  };
}
