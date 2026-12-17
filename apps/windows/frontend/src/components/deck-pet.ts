// @ts-nocheck
/**
 * Pet do ESP32 Deck: palco da Succubus (GandalfHardcore) com os efeitos Bloodmoon (NogitsuneGurl), portado do preview v14
 * (e de pets-*.ts do app). A arte comprada NÃO vai para o Git: as folhas e os efeitos são lidos em tempo de execução de
 * `public/pets/succubus/` (pasta ignorada pelo Git), igual à aba Pets. Sem os arquivos, o quadro fica sem o pet.
 * O laço de desenho só roda enquanto a aba está ativa (`PetDeck.setActive`).
 */
import { drawFx, FORM_FX, fxDuration, fxFrame, HIT_REACH, loadFxLibrary, SHOT_REACH, type FxLibrary, type FxRow } from "../taskbar-pet-fx";
import { deckPetXpForLevel } from "./pets-progress";
import { DECK_PET_STORAGE_KEY } from "./pets-state";

/** Cria o pet (canvas 480x320) e devolve a API usada pela aba. */
export function createPetDeck() {
/* ===================== Palco da Succubus (de apps/windows/frontend/src/components/pets-*.ts, compilado) ===================== */
(()=>{
/**
 * Catálogo estático dos pets da aba "Pets": formas por nível da Succubus, animações por linha da folha
 * e efeitos do ovo (Bloodmoon Grimoire FX Pack). Não lê disco nem rede; só descreve onde cada quadro está.
 */
/** Pasta (relativa à página) onde as folhas e os efeitos embutidos da Succubus são servidos pelo Vite/Tauri. */
const PETS_ASSET_BASE = "./pets/succubus/";
/** Largura de uma célula da folha da Succubus, em pixels nativos. */
const CELL_W = 156;
/** Altura de uma célula da folha da Succubus, em pixels nativos. */
const CELL_H = 72;
/** Coluna da célula onde ficam os pés da personagem. */
const FEET_X = 78;
/** Linha da célula onde ficam os pés da personagem. */
const FEET_Y = 71;
/** Lado do palco lógico (quadrado) em pixels nativos; os efeitos do Bloodmoon usam células de 128 x 128. */
const STAGE_SIZE = 128;
/** Coluna do palco onde os pés da personagem ficam ancorados (centro do efeito). */
const STAGE_FEET_X = 64;
/** Linha do palco onde os pés da personagem ficam ancorados (âncora `target_feet` do Bloodmoon). */
const STAGE_FEET_Y = 104;
/** Formas por nível decididas pelo Bryan em 9/12/2026 (nível 0 é o ovo). */
const PET_LEVELS = [
    { level: 1, form: "humana", name: "Humana" },
    { level: 10, form: "palida", name: "Humana Diaba" },
    { level: 20, form: "padrao", name: "Humana Diaba (Morena)" },
    { level: 30, form: "roxa", name: "Diaba Roxa" },
    { level: 40, form: "vermelha", name: "Diaba Vermelha" },
];
/** As animações principais da Succubus (linhas conferidas na folha completa; tempos propostos, não do pack). */
const PET_CLIPS = [
    { id: "parado", label: "Parado", rows: [{ demonRow: 0, humanRow: 0, frames: 5, ms: 80 }] },
    { id: "andar", label: "Andar", rows: [{ demonRow: 5, humanRow: 4, frames: 8, ms: 80 }] },
    { id: "correr", label: "Correr", rows: [{ demonRow: 6, humanRow: 5, frames: 8, ms: 70 }] },
    {
        id: "chicote",
        label: "Atacar (chicote)",
        rows: [
            { demonRow: 15, humanRow: 14, frames: 8, ms: 70 },
            { demonRow: 16, humanRow: 15, frames: 6, ms: 70 },
        ],
    },
    {
        id: "especial",
        label: "Especial (voo e chicote)",
        rows: [
            { demonRow: 24, humanRow: null, frames: 8, ms: 70 },
            { demonRow: 25, humanRow: null, frames: 6, ms: 70 },
        ],
    },
    { id: "dano", label: "Dano", rows: [{ demonRow: 22, humanRow: 21, frames: 5, ms: 80 }] },
    {
        id: "desmaiar",
        label: "Desmaiar",
        rows: [
            { demonRow: 10, humanRow: 9, frames: 8, ms: 100 },
            { demonRow: 11, humanRow: 10, frames: 6, ms: 100 },
        ],
    },
    { id: "vitoria", label: "Vitória", rows: [{ demonRow: 1, humanRow: 1, frames: 5, ms: 80 }] },
    /** Pose provocante, usada pelo deck quando ela "saboreia" a comida. */
    { id: "saborear", label: "Saborear", rows: [{ demonRow: 9, humanRow: 8, frames: 5, ms: 90 }] },
    /** Sentada e apoiada num braço (linha 28 da folha de demônio, 24 da humana). */
    { id: "descanso", label: "Descanso", rows: [{ demonRow: 28, humanRow: 24, frames: 5, ms: 160 }], hold: false },
    /** Dormir: em pé, ajoelha, senta, apoia e deita (o despertar do boot ao contrário); depois fica deitada respirando (`loopFrom` repete só as linhas a partir da 3ª). */
    {
        id: "dormir",
        label: "Dormir (deitada)",
        loopFrom: 2,
        rows: [
            { demonRow: 10, humanRow: 9, frames: 7, ms: 110, order: [0, 1, 2, 3, 4, 5, 6] },
            { demonRow: 20, humanRow: 19, frames: 5, ms: 160, order: [5, 4, 3, 2, 1] },
            { demonRow: 20, humanRow: 19, frames: 2, ms: 900, order: [0, 1] },
        ],
    },
    /** Acordar: deitada, apoia, senta, ajoelha e levanta (o despertar do boot); o deck toca uma vez e volta ao parado. */
    {
        id: "acordar",
        label: "Acordar",
        hold: true,
        rows: [
            { demonRow: 20, humanRow: 19, frames: 5, ms: 160, order: [1, 2, 3, 4, 5] },
            { demonRow: 10, humanRow: 9, frames: 7, ms: 110, order: [6, 5, 4, 3, 2, 1, 0] },
        ],
    },
    /** Desmaio que fica deitada (último quadro da linha 11); o deck usa para "sem corações". */
    {
        id: "fraca",
        label: "Fraca (deitada)",
        hold: true,
        rows: [
            { demonRow: 10, humanRow: 9, frames: 8, ms: 100 },
            { demonRow: 11, humanRow: 10, frames: 6, ms: 100 },
        ],
    },
    {
        id: "chamas",
        label: "Em chamas",
        rows: [
            { demonRow: 12, humanRow: 11, frames: 8, ms: 80 },
            { demonRow: 13, humanRow: 12, frames: 3, ms: 100 },
        ],
    },
];

/** Catálogo da folha completa da Succubus (as cenas D–F, linhas 32–34, entram só como ações; A–C ficam de fora): [linha de demônio, rótulo em duas linhas, grupo, ms por quadro, quadros, linha humana]. */
const CATALOGO = [
    [0, "Parada|(dança)", "base", 80, 5, 0], [1, "Parada|mão atrás", "base", 80, 5, 1], [9, "Vem cá|(provocar)", "base", 75, 5, 8],
    [5, "Andar", "mover", 80, 8, 4], [6, "Correr", "mover", 70, 8, 5], [7, "Andar|para trás", "mover", 70, 8, 6],
    [8, "Andar|provocando", "mover", 70, 8, 7], [17, "Andar com|chicote", "mover", 80, 8, 16], [18, "Correr com|chicote", "mover", 70, 8, 17],
    [2, "Voar|Pular", "ar", 80, 4, 2], [3, "Abrir|asas", "ar", 80, 8, null], [4, "Queda", "ar", 60, 4, 3], [23, "Voar com|chicote", "ar", 60, 8, null],
    [14, "Chicote|parado", "combate", 80, 5, 13], [15, "Chicote|1", "combate", 70, 8, 14], [16, "Chicote|2", "combate", 70, 6, 15],
    [24, "Ataque|em voo 1", "combate", 70, 8, null], [25, "Ataque|em voo 2", "combate", 70, 6, null],
    [26, "Chute|pesado 1", "combate", 70, 8, 22], [27, "Chute|pesado 2", "combate", 70, 2, 23],
    [10, "Desmaio|1", "chao", 100, 8, 9], [11, "Desmaio|2", "chao", 100, 6, 10], [12, "Queimar|1", "chao", 80, 8, 11], [13, "Queimar|2", "chao", 100, 3, 12],
    [19, "Recuo|por golpe", "chao", 70, 8, 18], [20, "Levantar", "chao", 70, 8, 19], [21, "Queda|final", "chao", 70, 1, 20], [22, "Dano", "chao", 80, 5, 21], [28, "No chão", "chao", 80, 5, 24],
    [35, "Virar|demônio 1", "transf", 100, 8, null], [36, "Virar|demônio 2", "transf", 160, 2, null],
    [37, "Virar|humana 1", "transf", 100, 8, null], [38, "Virar|humana 2", "transf", 160, 2, null],
    [32, "Sentada|de lado", "cena", 120, 5, null], [33, "Inclinada|mão atrás", "cena", 110, 6, null], [34, "Agachada|olhando", "cena", 120, 5, null],
];
for (const [row, label, , ms, frames, human] of CATALOGO)
    PET_CLIPS.push({ id: `r${row}`, label: label.replace("|", " "), rows: [{ demonRow: row, humanRow: human, frames, ms }] });
/** Sequências compostas usadas pela patrulha automática. */
PET_CLIPS.push({ id: "derruba", label: "Cair e levantar", rows: [
    { demonRow: 19, humanRow: 18, frames: 8, ms: 70 }, { demonRow: 20, humanRow: 19, frames: 8, ms: 70 }, { demonRow: 21, humanRow: 20, frames: 1, ms: 70 } ] });
PET_CLIPS.push({ id: "chute", label: "Chute pesado", rows: [
    { demonRow: 26, humanRow: 22, frames: 8, ms: 70 }, { demonRow: 27, humanRow: 23, frames: 2, ms: 70 } ] });
/** Camadas de cada efeito do Bloodmoon, na ordem de desenho (o `glow` é aditivo). */
const FX_LAYERS = ["ground", "behind", "front", "glow"];
/** Tiras copiadas do Bloodmoon Grimoire FX Pack (células de 128 x 128; as tiras com 32 quadros ou mais quebram em 16 colunas). */
const FX_INFO = {
    heartbeat: { frames: 32, columns: 32 },
    orb: { frames: 18, columns: 18 },
    coffin: { frames: 34, columns: 16 },
    /** Demonic Summoning Sigil (evolução 1). */
    sigil: { frames: 32, columns: 16 },
    /** Demon Wings Burst (evolução 1). */
    wings: { frames: 30, columns: 16 },
    /** Crimson Eclipse (evolução 2). */
    eclipse: { frames: 36, columns: 16 },
    /** Hellgate Rift (evolução 3). */
    rift: { frames: 36, columns: 16 },
    /** Hellfire Pillar (evolução 4). */
    pillar: { frames: 32, columns: 16 },
    /** Blood Ritual Circle (evolução 4). */
    circle: { frames: 32, columns: 16 },
};
/** Tempos e marcos do ciclo do ovo (ms e quadros). */
const EGG = {
    /** Duração de cada quadro do coração por fase de sinais: calmo, agitado, prestes a nascer. */
    beatMs: [80, 62, 45],
    /** Quadros de clarão antes da ruptura e duração de cada um. */
    flashFrames: 2,
    flashMs: 60,
    /** Quadros da ruptura (coração se desfazendo + orbe de sangue) e duração de cada um. */
    burstFrames: 10,
    burstMs: 70,
    /** Duração de cada quadro do caixão. */
    coffinMs: 70,
    /** Primeiro quadro do caixão em que a humana começa a surgir (a lib esconde a personagem até o 20). */
    revealStart: 21,
    /** Quadros que a humana leva para aparecer de baixo para cima. */
    revealFrames: 4,
    /** Quadros iniciais do caixão que ainda mostram o restante da orbe de sangue (poça). */
    orbOverlap: 8,
    /** Quadro do coração congelado na ruptura e no clarão (batida cheia). */
    heartPeak: 5,
    /** Pausa, em ms, da "batida que falha" na fase final de sinais. */
    skipBeatMs: 250,
};

/** Linhas usadas das folhas demoníacas (índice na folha de 39 linhas). */
const ROW = {
    parada: 0,
    vitoria: 1,
    voar: 2,
    asas: 3,
    queda: 4,
    chicoteParado: 14,
    ataque1: 15,
    ataque2: 16,
    transf1: 35,
    transf2: 36,
};
/** Limites dos atos em ms numa cena de 4 s (A1 0-1,0 s, A2 1,0-2,2 s, A3 2,2-3,2 s, A4 3,2-4,0 s). */
const ACT = { a2: 1000, a3: 2200, a4: 3200, end: 4000 };
/** Instante (ms) em que cada evolução troca a folha; sempre escondido por silhueta, clarão ou efeito. */
const SWAP_AT = { eclipse: 2650, rift: 2350, pillar: 2650 };
/** Limita um valor ao intervalo [0, 1]. */
function clamp01(value) {
    return Math.min(1, Math.max(0, value));
}
/** Índice de quadro de um ciclo curto.
 * @param t Tempo em ms desde o início do ciclo.
 * @param ms Duração de cada quadro.
 * @param count Quantidade de quadros.
 */
function cycle(t, ms, count) {
    return Math.floor(Math.max(0, t) / ms) % count;
}
/** Tramado escuro: sobe até `peak` no fim do A1, segura e desce no A4.
 * @param peak Cobertura máxima (0 a 1).
 */
function trama(peak) {
    return (t) => {
        const up = clamp01(t / ACT.a2);
        const down = clamp01((t - ACT.a4) / (ACT.end - ACT.a4));
        return peak * Math.min(up, 1 - down);
    };
}
/** Instantes em que a humana alterna o pisca em branco; o intervalo encurta de 320 ms até 80 ms. */
const BLINK_TOGGLES = (() => {
    const toggles = [];
    let at = ACT.a2;
    let half = 320;
    // Gera os instantes de alternância enquanto o A2 não chega à silhueta (2,0 s); termina ao passar do limite.
    while (at < 2000) {
        toggles.push(at);
        at += half;
        half = Math.max(80, half * 0.8);
    }
    return toggles;
})();
/** Indica se o pisca em branco está aceso no instante `t` (ms). */
function isBlinking(t) {
    let count = 0;
    // Conta quantas alternâncias já passaram; número ímpar significa aceso.
    for (const toggle of BLINK_TOGGLES)
        if (t >= toggle)
            count += 1;
    return count % 2 === 1;
}
/** Quadros 6 a 10 da transformação (asas abrindo): linha, quadro e duração (ms) de cada um. */
const WINGS_FRAMES = [
    { row: ROW.transf1, frame: 5, ms: 100 },
    { row: ROW.transf1, frame: 6, ms: 100 },
    { row: ROW.transf1, frame: 7, ms: 100 },
    { row: ROW.transf2, frame: 0, ms: 160 },
    { row: ROW.transf2, frame: 1, ms: 160 },
];
/** Evolução 1 (nível 1 para 10): Despertar do selo. Humana vira silhueta e abre as asas da pálida. */
const SELO = {
    id: "selo",
    label: "Despertar do selo",
    fromForm: 0,
    toForm: 1,
    duration: ACT.end,
    fx: [
        { fx: "sigil", start: 0, end: 3900, loop: false, fadeIn: 0, fadeOut: 0 },
        { fx: "wings", start: 2290, end: 3700, loop: false, fadeIn: 0, fadeOut: 0 },
    ],
    flashes: [{ start: 2200, end: 2380 }],
    darkness: trama(0.55),
    sprite(t) {
        // A1 e A2: humana em Parada; no A2 levita 2 px e pisca em branco cada vez mais rápido.
        if (t < 2000) {
            const dy = t < ACT.a2 ? 0 : t < 1200 ? -1 : -2;
            return { form: "humana", row: ROW.parada, frame: cycle(t, 80, 5), dy, tint: t >= ACT.a2 && isBlinking(t) ? "white" : null };
        }
        // Silhueta escura (quadro 5 da transformação) esconde a troca de folha.
        if (t < 2290)
            return { form: "palida", row: ROW.transf1, frame: 4, dy: -2, tint: null };
        // A3: asas abrem (quadros 6 a 10) e a última pose segura até o A4.
        let at = t - 2290;
        // Procura o quadro das asas que corresponde ao instante; sai ao achar ou ao esgotar a lista (segura o último).
        for (const step of WINGS_FRAMES) {
            if (at < step.ms)
                return { form: "palida", row: step.row, frame: step.frame, dy: -2, tint: null };
            at -= step.ms;
        }
        if (t < ACT.a4)
            return { form: "palida", row: ROW.transf2, frame: 1, dy: -2, tint: null };
        // A4: pousa os 2 px e respira.
        return { form: "palida", row: ROW.parada, frame: cycle(t - ACT.a4, 80, 5), dy: t < 3300 ? -1 : 0, tint: null };
    },
};
/** Evolução 2 (nível 10 para 20): Eclipse. Pálida abre as asas e vira Morena na totalidade. */
const ECLIPSE = {
    id: "eclipse",
    label: "Eclipse",
    fromForm: 1,
    toForm: 2,
    duration: ACT.end,
    fx: [{ fx: "eclipse", start: 200, end: 3800, loop: false, fadeIn: 0, fadeOut: 0 }],
    flashes: [],
    darkness: trama(0.5),
    sprite(t) {
        const form = t < SWAP_AT.eclipse ? "palida" : "padrao";
        if (t < ACT.a2)
            return { form, row: ROW.parada, frame: cycle(t, 80, 5), dy: 0, tint: null };
        // A3: silhueta escura durante a totalidade (quadros 21 a 27 do eclipse).
        const tint = t >= 2300 && t < 3000 ? "dark" : null;
        // A2: abrir asas (8 quadros de 150 ms) e segura o último.
        if (t < ACT.a4)
            return { form, row: ROW.asas, frame: Math.min(7, Math.floor((t - ACT.a2) / 150)), dy: 0, tint };
        // A4: asas fecham (linha tocada de trás para a frente) e depois respira.
        if (t < 3800)
            return { form, row: ROW.asas, frame: Math.max(0, 7 - Math.floor((t - ACT.a4) / 75)), dy: 0, tint: null };
        return { form, row: ROW.parada, frame: cycle(t - 3800, 80, 5), dy: 0, tint: null };
    },
};
/** Evolução 3 (nível 20 para 30): Fenda do inferno. O estalo do chicote abre a fenda que engole e troca a folha. */
const FENDA = {
    id: "fenda",
    label: "Fenda do inferno",
    fromForm: 2,
    toForm: 3,
    duration: ACT.end,
    fx: [{ fx: "rift", start: 600, end: 3600, loop: false, fadeIn: 0, fadeOut: 0 }],
    flashes: [{ start: 2260, end: 2440 }],
    sparks: { start: 1500, end: 2300, count: 10, y: 98 },
    darkness: trama(0.5),
    sprite(t) {
        const form = t < SWAP_AT.rift ? "padrao" : "roxa";
        if (t < ACT.a2)
            return { form, row: ROW.chicoteParado, frame: cycle(t, 80, 5), dy: 0, tint: null };
        // A2: ataque de chicote, linhas 15 (8 quadros) e 16 (6 quadros) a 70 ms.
        const strike = Math.floor((t - ACT.a2) / 70);
        if (strike < 8)
            return { form, row: ROW.ataque1, frame: strike, dy: 0, tint: null };
        if (strike < 14)
            return { form, row: ROW.ataque2, frame: strike - 8, dy: 0, tint: null };
        // Depois do estalo volta ao chicote parado e, no fim, a Parada.
        if (t < 3700)
            return { form, row: ROW.chicoteParado, frame: cycle(t, 80, 5), dy: 0, tint: null };
        return { form, row: ROW.parada, frame: cycle(t - 3700, 80, 5), dy: 0, tint: null };
    },
};
/** Evolução 4 (nível 30 para 40): Pilar de fogo. Ela voa sobre o círculo e o pilar cobre a troca para a vermelha. */
const PILAR = {
    id: "pilar",
    label: "Pilar de fogo",
    fromForm: 3,
    toForm: 4,
    duration: ACT.end,
    fx: [
        { fx: "circle", start: 0, end: ACT.end, loop: true, fadeIn: 400, fadeOut: 500 },
        { fx: "pillar", start: ACT.a2, end: 3600, loop: true, fadeIn: 400, fadeOut: 400 },
    ],
    flashes: [{ start: 2560, end: 2740 }],
    darkness: trama(0.5),
    sprite(t) {
        const form = t < SWAP_AT.pillar ? "roxa" : "vermelha";
        // A1: voar e subir 4 px em 0,6 s.
        if (t < ACT.a2)
            return { form, row: ROW.voar, frame: cycle(t, 80, 4), dy: -Math.round(4 * clamp01(t / 600)), tint: null };
        // A2 e A3: abrir asas no ar (8 quadros de 150 ms) e segura o último.
        if (t < ACT.a4)
            return { form, row: ROW.asas, frame: Math.min(7, Math.floor((t - ACT.a2) / 150)), dy: -4, tint: null };
        // A4: queda (4 quadros de 60 ms) descendo 4 px, quique de 1 px, vitória e Parada.
        if (t < 3440)
            return { form, row: ROW.queda, frame: Math.min(3, Math.floor((t - ACT.a4) / 60)), dy: -4 + Math.round(4 * clamp01((t - ACT.a4) / 240)), tint: null };
        if (t < 3520)
            return { form, row: ROW.queda, frame: 3, dy: -1, tint: null };
        if (t < 3920)
            return { form, row: ROW.vitoria, frame: cycle(t - 3520, 80, 5), dy: 0, tint: null };
        return { form, row: ROW.parada, frame: cycle(t - 3920, 80, 5), dy: 0, tint: null };
    },
};
/** As 4 evoluções, na ordem dos níveis 10, 20, 30 e 40. */
const EVOLUTIONS = [SELO, ECLIPSE, FENDA, PILAR];



/** Carrega uma imagem e rejeita se o arquivo estiver ausente ou corrompido.
 * @param file Nome do arquivo dentro de `PETS_ASSET_BASE`.
 * @returns Imagem decodificada, pronta para `drawImage`.
 */
function loadImage(file) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Falha ao carregar " + file));
        image.src = PETS_ASSET_BASE + file;
    });
}
/** Carrega todas as folhas e camadas necessárias; falha inteira se qualquer arquivo faltar.
 * @returns Conjunto de imagens usado pelo `PetStage`.
 */
async function loadPetAssets() {
    const forms = ["humana", "palida", "padrao", "roxa", "vermelha"];
    const effects = ["heartbeat", "orb", "coffin", "sigil", "wings", "eclipse", "rift", "pillar", "circle"];
    const sheetImages = await Promise.all(forms.map((form) => loadImage(`sheet-${form}.png`)));
    const sheets = {};
    // Associa cada folha carregada ao identificador da forma, na mesma ordem da lista.
    forms.forEach((form, index) => { sheets[form] = sheetImages[index]; });
    const fx = {};
    // Carrega as 4 camadas de cada efeito em paralelo e monta o mapa efeito -> camada -> imagem.
    for (const effect of effects) {
        const layerImages = await Promise.all(FX_LAYERS.map((layer) => loadImage(`fx-${effect}-${layer}.png`)));
        const layers = {};
        FX_LAYERS.forEach((layer, index) => { layers[layer] = layerImages[index]; });
        fx[effect] = layers;
    }
    return { sheets, fx };
}
/** Gerador pseudoaleatório determinístico (mulberry32) para o ruído da dissolução do coração.
 * @param seed Semente inteira; a mesma semente sempre produz a mesma sequência.
 * @returns Função que devolve o próximo número em [0, 1).
 */
function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}
/** Ruído fixo (128 x 128) que decide, pixel a pixel, quando o coração some na ruptura. */
const DISSOLVE_NOISE = (() => {
    const random = seededRandom(7);
    const noise = new Float32Array(STAGE_SIZE * STAGE_SIZE);
    // Preenche cada pixel do palco com um valor fixo; termina ao cobrir toda a área.
    for (let index = 0; index < noise.length; index += 1)
        noise[index] = random();
    return noise;
})();
/** Limita um valor ao intervalo [min, max].
 * @param value Valor de entrada.
 * @param min Limite inferior.
 * @param max Limite superior.
 */
function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}
/** Hash estável usado para espalhar as brasas sem depender de `Math.random` (mesmo quadro, mesmo resultado).
 * @param seed Número de entrada (índice da brasa multiplicado por um fator).
 * @returns Valor em [0, 1).
 */
function hash(seed) {
    const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
}
/** Cria um canvas 2D sem suavização, usado como área temporária.
 * @param width Largura em pixels.
 * @param height Altura em pixels.
 */
function createLayer(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx)
        throw new Error("Canvas 2D indisponível");
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx };
}
/** Matriz de Bayer 4 x 4 (valores 0 a 15) que decide quais pixels entram no tramado. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/**
 * Palco de um pet: guarda o estado (ovo, ruptura, caixão, forma e animação) e desenha tudo em pixels inteiros
 * num canvas lógico de 128 x 128. Não agenda timers: quem usa chama `tick(dt)` e `draw()`.
 */
class PetStage {
    canvas;
    assets;
    onPhase;
    ctx;
    dissolved = new Map();
    /** Altura (px nativos) em que a personagem fica acima do chão: pulos e voos da patrulha. */
    lift = 0;
    phase = "ovo";
    /** Tempo, em ms, dentro da fase atual (ou, no ovo, acumulado para escolher o quadro do coração). */
    phaseTime = 0;
    /** Tempo global acumulado, usado pelas brasas. */
    globalTime = 0;
    heartFrame = 0;
    beats = 0;
    holdMs = 0;
    xp = 0;
    formIndex = 0;
    clipId = "parado";
    flip = false;
    showPet = true;
    evoIndex = -1;
    tramas = new Map();
    /** Escurece só o pet (dormindo), sem mexer nos efeitos. */
    dim = false;
    tintArea = null;
    /** Se `true` o palco desenha direto em `target` e não limpa o quadro nem mexe no CSS do canvas. */
    direct;
    width;
    height;
    feetX;
    feetY;
    /**
     * @param canvas Canvas de 128 x 128 do palco; o chamador define o tamanho exibido por CSS. Pode ser `null` com `options.target`.
     * @param assets Imagens já carregadas por `loadPetAssets`; são somente leitura.
     * @param onPhase Chamada quando a fase muda (ex.: caixão terminou e o pet nasceu); pode ser `undefined`.
     * @param options Geometria e destino; os padrões servem à aba Pets.
     */
    constructor(canvas, assets, onPhase, options = {}) {
        this.canvas = canvas;
        this.assets = assets;
        this.onPhase = onPhase;
        const context = options.target ?? canvas?.getContext("2d") ?? null;
        if (!context)
            throw new Error("Canvas 2D indisponível");
        context.imageSmoothingEnabled = false;
        this.ctx = context;
        this.direct = options.target !== undefined;
        this.width = options.width ?? STAGE_SIZE;
        this.height = options.height ?? STAGE_SIZE;
        this.feetX = options.feetX ?? STAGE_FEET_X;
        this.feetY = options.feetY ?? STAGE_FEET_Y;
    }
    /** Move os pés da personagem na horizontal (o deck anda com ela pelo cenário).
     * @param x Coluna dos pés em pixels inteiros do palco.
     */
    setFeetX(x) {
        this.feetX = Math.round(x);
    }
    /** Escurece o pet (dormindo ou sem energia); os efeitos continuam com a cor própria.
     * @param value `true` aplica a sombra azulada.
     */
    setDim(value) {
        this.dim = value;
    }
    /** Tempo, em ms, dentro da fase atual (o deck usa para saber quando uma animação única termina). */
    elapsed() {
        return this.phaseTime;
    }
    /** Progresso de XP do ovo (0 a 1); ao mudar de fase de sinais o ritmo da batida muda na hora.
     * @param value Valor de 0 a 1 (fora da faixa é limitado).
     */
    setXp(value) {
        this.xp = Math.min(1, Math.max(0, value));
    }
    /** Mostra uma forma já nascida (por índice de `PET_LEVELS`) e cancela qualquer fase do ovo.
     * @param index Índice em `PET_LEVELS` (0 é a Humana, nível 1).
     */
    showForm(index) {
        this.formIndex = Math.min(PET_LEVELS.length - 1, Math.max(0, index));
        this.enter("forma");
    }
    /** Volta ao ovo em espera, preservando o XP atual. */
    resetEgg() {
        this.heartFrame = 0;
        this.beats = 0;
        this.holdMs = 0;
        this.enter("ovo");
    }
    /** Dispara o nascimento (clarão, ruptura e caixão); ignora se não estiver no ovo. */
    hatch() {
        if (this.phase !== "ovo")
            return;
        this.enter("flash");
    }
    /** Toca a cena de evolução da forma atual para a seguinte; ignora se não estiver numa forma com próxima.
     * @returns `true` quando a cena começou.
     */
    evolve() {
        const index = EVOLUTIONS.findIndex((scene) => scene.fromForm === this.formIndex);
        if (this.phase !== "forma" || index < 0)
            return false;
        this.evoIndex = index;
        this.enter("evolucao");
        return true;
    }
    /** Escolhe a animação da forma nascida.
     * @param clipId Identificador em `PET_CLIPS`; ids desconhecidos são ignorados.
     */
    setClip(clipId) {
        if (!PET_CLIPS.some((clip) => clip.id === clipId))
            return;
        this.clipId = clipId;
        this.phaseTime = 0;
    }
    /** Espelha o sprite (a arte original olha para a esquerda).
     * @param value `true` para virar o pet para a direita.
     */
    setFlip(value) {
        this.flip = value;
    }
    /** Ergue a personagem acima do chão.
     * @param value Altura em pixels nativos (0 = no chão).
     */
    setLift(value) {
        this.lift = Math.round(value);
    }
    /** Esconde ou mostra só o pet, deixando os efeitos do ovo visíveis.
     * @param value `false` mostra apenas o efeito.
     */
    setShowPet(value) {
        this.showPet = value;
    }
    /** Indica se a forma atual tem a animação (a humana não tem todas as linhas).
     * @param clip Animação a conferir.
     */
    hasClip(clip) {
        const human = this.currentForm() === "humana";
        return clip.rows.every((row) => !human || row.humanRow !== null);
    }
    /** Foto do estado para a interface. */
    info() {
        let act = 0;
        if (this.phase === "flash" || this.phase === "burst")
            act = 1;
        else if (this.phase === "caixao") {
            const frame = Math.min(FX_INFO.coffin.frames - 1, Math.floor(this.phaseTime / EGG.coffinMs));
            act = (frame < 6 ? 1 : frame < 16 ? 2 : 3) + 1;
        }
        else if (this.phase === "forma")
            act = 5;
        else if (this.phase === "evolucao") {
            const progress = this.phaseTime / (EVOLUTIONS[this.evoIndex]?.duration ?? 1);
            act = progress < 0.25 ? 2 : progress < 0.55 ? 3 : progress < 0.8 ? 4 : 5;
        }
        return { phase: this.phase, eggSigns: this.eggSigns(), act, evolution: this.phase === "evolucao" ? this.evoIndex : -1 };
    }
    /** Avança o relógio do palco.
     * @param dt Milissegundos desde a última chamada (o chamador limita picos).
     */
    tick(dt) {
        this.phaseTime += dt;
        this.globalTime += dt;
        if (this.phase === "ovo")
            this.advanceEgg(dt);
        else if (this.phase === "flash" && this.phaseTime >= EGG.flashFrames * EGG.flashMs)
            this.enter("burst");
        else if (this.phase === "burst" && this.phaseTime >= EGG.burstFrames * EGG.burstMs)
            this.enter("caixao");
        else if (this.phase === "caixao" && this.phaseTime >= FX_INFO.coffin.frames * EGG.coffinMs) {
            this.formIndex = 0;
            this.enter("forma");
        }
        else if (this.phase === "evolucao") {
            const scene = EVOLUTIONS[this.evoIndex];
            // Ao fim da cena o pet passa a valer como a forma seguinte, em Parada.
            if (!scene || this.phaseTime >= scene.duration) {
                this.formIndex = scene ? scene.toForm : this.formIndex;
                this.clipId = "parado";
                this.enter("forma");
            }
        }
    }
    /** Desenha o quadro atual; chame depois de `tick`. */
    draw() {
        const ctx = this.ctx;
        ctx.globalCompositeOperation = "source-over";
        if (!this.direct)
            ctx.clearRect(0, 0, this.width, this.height);
        if (this.phase === "ovo") {
            if (this.canvas && !this.direct)
                this.canvas.style.filter = `brightness(${(1 + 0.5 * this.xp).toFixed(2)})`;
            const shake = this.eggSigns() === 2 ? this.shakeOffset() : 0;
            ctx.save();
            ctx.translate(shake, 0);
            this.drawEntries([{ fx: "heartbeat", frame: this.heartFrame }], null);
            ctx.restore();
            this.drawEmbers();
            return;
        }
        if (this.canvas && this.canvas.style.filter)
            this.canvas.style.filter = "";
        if (this.phase === "evolucao") {
            this.drawEvolution();
            return;
        }
        if (this.phase === "flash") {
            const step = Math.min(EGG.flashFrames - 1, Math.floor(this.phaseTime / EGG.flashMs));
            this.drawEntries([{ fx: "heartbeat", frame: EGG.heartPeak, lighten: step === 0 ? 0.35 : 0.7 }], null);
        }
        else if (this.phase === "burst") {
            const step = Math.min(EGG.burstFrames - 1, Math.floor(this.phaseTime / EGG.burstMs));
            this.drawEntries([
                { fx: "heartbeat", frame: EGG.heartPeak, dissolve: step + 1 },
                { fx: "orb", frame: step },
            ], null);
        }
        else if (this.phase === "caixao") {
            const frame = Math.min(FX_INFO.coffin.frames - 1, Math.floor(this.phaseTime / EGG.coffinMs));
            const entries = [{ fx: "coffin", frame }];
            // Nos primeiros quadros o caixão sobe ainda sobre a poça da orbe de sangue.
            if (frame < EGG.orbOverlap)
                entries.unshift({ fx: "orb", frame: EGG.burstFrames + frame });
            this.drawEntries(entries, frame >= EGG.revealStart ? this.revealTop(frame) : null);
        }
        else {
            this.drawFormFrame();
        }
    }
    /** Muda de fase e zera o relógio da fase; avisa a interface.
     * @param phase Nova fase.
     */
    enter(phase) {
        this.phase = phase;
        this.phaseTime = 0;
        this.onPhase?.(this.info());
    }
    /** Forma atual (folha) conforme o índice em `PET_LEVELS`. */
    currentForm() {
        return (PET_LEVELS[this.formIndex] ?? PET_LEVELS[0]).form;
    }
    /** Fase de sinais do ovo conforme o XP: 0 até 33 %, 1 até 66 %, 2 acima. */
    eggSigns() {
        return this.xp < 1 / 3 ? 0 : this.xp < 2 / 3 ? 1 : 2;
    }
    /** Avança o coração: ritmo da fase de sinais e a "batida que falha" na fase final.
     * @param dt Milissegundos desde o último passo.
     */
    advanceEgg(dt) {
        if (this.holdMs > 0) {
            this.holdMs -= dt;
            return;
        }
        const signs = this.eggSigns();
        const beatMs = EGG.beatMs[signs];
        const next = Math.floor(this.phaseTime / beatMs) % FX_INFO.heartbeat.frames;
        // Quando o quadro "dá a volta" uma batida terminou; na fase final, a cada 3 batidas o coração segura aberto.
        if (next < this.heartFrame) {
            this.beats += 1;
            if (signs === 2 && this.beats % 3 === 0) {
                this.holdMs = EGG.skipBeatMs;
                this.heartFrame = 0;
                this.phaseTime = 0;
                return;
            }
        }
        this.heartFrame = next;
    }
    /** Tremor horizontal de 1 px na fase final de sinais (alterna entre -1, 0 e 1). */
    shakeOffset() {
        const step = Math.floor(this.globalTime / 40);
        if (step % 3 === 0)
            return 0;
        return step % 2 === 0 ? 1 : -1;
    }
    /** Brasas de 1 a 2 px sobem do círculo; a quantidade cresce com a fase de sinais (0, 6 ou 14). */
    drawEmbers() {
        const signs = this.eggSigns();
        const count = signs === 0 ? 0 : signs === 1 ? 6 : 14;
        const ctx = this.ctx;
        const offX = this.feetX - STAGE_FEET_X;
        const offY = this.feetY - STAGE_FEET_Y;
        // Percorre cada brasa e calcula, a partir do tempo global, sua altura e cor; termina ao desenhar todas.
        for (let index = 0; index < count; index += 1) {
            const period = 900 + hash(index * 3.1) * 700;
            const phase = (this.globalTime + hash(index) * period) % period;
            const life = phase / period;
            const x = Math.round(36 + hash(index * 7.7) * 56 + Math.sin(life * 6 + index) * 2) + offX;
            const y = Math.round(100 - life * 62) + offY;
            const warm = hash(index) < 0.5;
            ctx.fillStyle = life < 0.5 ? (warm ? "#ff9a3c" : "#ffd070") : warm ? "#e0345a" : "#8a1b3a";
            const size = index % 3 === 0 ? 2 : 1;
            ctx.fillRect(x, y, size, size);
        }
    }
    /** Linha (em y) a partir da qual a humana já aparece durante o nascimento.
     * @param frame Quadro atual do caixão (>= `revealStart`).
     */
    revealTop(frame) {
        const progress = Math.min(1, (frame - EGG.revealStart + 1) / EGG.revealFrames);
        return Math.round(STAGE_FEET_Y - (STAGE_FEET_Y - 30) * progress);
    }
    /** Desenha as camadas de um ou mais efeitos na ordem do pack: chão, atrás, personagem, frente e brilho aditivo.
     * @param entries Efeitos e quadros a compor, de baixo para cima.
     * @param revealTop Linha a partir da qual a humana é mostrada; `null` esconde a personagem.
     */
    drawEntries(entries, revealTop) {
        const ctx = this.ctx;
        // Camadas abaixo da personagem, uma passada por efeito.
        for (const entry of entries) {
            this.drawLayer(entry, "ground");
            this.drawLayer(entry, "behind");
        }
        if (revealTop !== null && this.showPet) {
            ctx.save();
            ctx.beginPath();
            // `revealTop` vem em linhas do palco de 128; o recorte cobre toda a largura e vai até o fim do palco.
            const top = revealTop + (this.feetY - STAGE_FEET_Y);
            ctx.rect(-STAGE_SIZE * 4, top, STAGE_SIZE * 8 + this.width, Math.max(0, this.height - top));
            ctx.clip();
            this.drawSprite("humana", 0, 0, false);
            ctx.restore();
        }
        for (const entry of entries)
            this.drawLayer(entry, "front");
        for (const entry of entries)
            this.drawLayer(entry, "glow");
        ctx.globalCompositeOperation = "source-over";
    }
    /** Desenha uma camada de um efeito (com dissolução e clareamento opcionais).
     * @param entry Efeito, quadro e ajustes.
     * @param layer Camada a desenhar; `glow` usa mistura aditiva.
     */
    drawLayer(entry, layer) {
        const info = FX_INFO[entry.fx];
        const sx = (entry.frame % info.columns) * STAGE_SIZE;
        const sy = Math.floor(entry.frame / info.columns) * STAGE_SIZE;
        const ctx = this.ctx;
        ctx.globalCompositeOperation = layer === "glow" ? "lighter" : "source-over";
        const source = this.assets.fx[entry.fx][layer];
        // As células de 128 x 128 do efeito ficam com os pés em (64, 104) alinhados aos da personagem.
        const dx = this.feetX - STAGE_FEET_X;
        const dy = this.feetY - STAGE_FEET_Y;
        if (entry.fade !== undefined && entry.fade < 1) {
            const { canvas, ctx: layerCtx } = createLayer(STAGE_SIZE, STAGE_SIZE);
            layerCtx.drawImage(source, sx, sy, STAGE_SIZE, STAGE_SIZE, 0, 0, STAGE_SIZE, STAGE_SIZE);
            // `destination-out` apaga os pixels que o tramado não mantém (alfa continua 0 ou 255).
            layerCtx.globalCompositeOperation = "destination-out";
            layerCtx.drawImage(this.trama(1 - entry.fade, "#000000", true, STAGE_SIZE, STAGE_SIZE), 0, 0);
            ctx.drawImage(canvas, dx, dy);
        }
        else if (entry.dissolve !== undefined) {
            ctx.drawImage(this.dissolvedLayer(entry.fx, layer, entry.frame, entry.dissolve), dx, dy);
        }
        else if (entry.lighten !== undefined) {
            const { canvas, ctx: layerCtx } = createLayer(STAGE_SIZE, STAGE_SIZE);
            layerCtx.drawImage(source, sx, sy, STAGE_SIZE, STAGE_SIZE, 0, 0, STAGE_SIZE, STAGE_SIZE);
            // `source-atop` pinta só onde já há pixel, clareando o efeito sem desenhar fundo.
            layerCtx.globalCompositeOperation = "source-atop";
            layerCtx.fillStyle = `rgba(255, 140, 140, ${entry.lighten})`;
            layerCtx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);
            ctx.drawImage(canvas, dx, dy);
        }
        else {
            ctx.drawImage(source, sx, sy, STAGE_SIZE, STAGE_SIZE, dx, dy, STAGE_SIZE, STAGE_SIZE);
        }
    }
    /** Versão da camada com pixels removidos (alfa 0/255, de cima para baixo); guarda em cache por quadro e passo.
     * @param fx Efeito de origem.
     * @param layer Camada de origem.
     * @param frame Quadro de origem.
     * @param step Passo da dissolução (1 a `burstFrames`).
     */
    dissolvedLayer(fx, layer, frame, step) {
        const key = `${fx}:${layer}:${frame}:${step}`;
        const cached = this.dissolved.get(key);
        if (cached)
            return cached;
        const info = FX_INFO[fx];
        const { canvas, ctx } = createLayer(STAGE_SIZE, STAGE_SIZE);
        ctx.drawImage(this.assets.fx[fx][layer], (frame % info.columns) * STAGE_SIZE, Math.floor(frame / info.columns) * STAGE_SIZE, STAGE_SIZE, STAGE_SIZE, 0, 0, STAGE_SIZE, STAGE_SIZE);
        const image = ctx.getImageData(0, 0, STAGE_SIZE, STAGE_SIZE);
        const progress = (step / EGG.burstFrames) * 1.5;
        // Varre cada pixel e apaga os que o ruído marca como "já dissolvidos"; o topo some primeiro. Termina em 128 x 128 pixels.
        for (let y = 0; y < STAGE_SIZE; y += 1) {
            const threshold = progress - (1 - y / (STAGE_SIZE - 1)) * 0.5;
            for (let x = 0; x < STAGE_SIZE; x += 1) {
                const index = y * STAGE_SIZE + x;
                if (DISSOLVE_NOISE[index] <= threshold)
                    image.data[index * 4 + 3] = 0;
            }
        }
        ctx.putImageData(image, 0, 0);
        this.dissolved.set(key, canvas);
        return canvas;
    }
    /** Desenha o pet nascido na animação atual. */
    drawFormFrame() {
        if (!this.showPet)
            return;
        const clip = PET_CLIPS.find((candidate) => candidate.id === this.clipId) ?? PET_CLIPS[0];
        const form = this.currentForm();
        const human = form === "humana";
        const usable = this.hasClip(clip) ? clip : PET_CLIPS[0];
        let cycle = 0;
        // Soma a duração de todas as linhas da animação para saber o tamanho do ciclo (termina nas linhas da lista).
        for (const row of usable.rows)
            cycle += row.frames * row.ms;
        // Animação com `hold` toca uma vez e fica no último quadro; com `loopFrom` toca a entrada uma vez e repete só as linhas seguintes; as demais repetem.
        let position = usable.hold ? Math.min(this.phaseTime, cycle - 1) : this.phaseTime % cycle;
        if (usable.loopFrom !== undefined) {
            let lead = 0;
            for (const row of usable.rows.slice(0, usable.loopFrom))
                lead += row.frames * row.ms;
            position = this.phaseTime < lead ? this.phaseTime : lead + ((this.phaseTime - lead) % (cycle - lead));
        }
        // Procura a linha e o quadro que correspondem ao instante atual; sai ao achar a linha cujo intervalo contém o instante.
        for (const row of usable.rows) {
            const span = row.frames * row.ms;
            if (position < span) {
                const sheetRow = human ? row.humanRow : row.demonRow;
                const step = Math.floor(position / row.ms);
                const frame = row.order ? row.order[step] : step;
                if (this.dim)
                    this.drawTinted({ form, row: sheetRow, frame, dy: -this.lift, tint: "dim" });
                else
                    this.drawSprite(form, sheetRow, frame, this.flip, -this.lift);
                return;
            }
            position -= span;
        }
    }
    /** Copia um quadro da folha para o palco, com os pés ancorados em (64, 104).
     * @param form Folha a usar.
     * @param row Linha da folha.
     * @param frame Coluna (quadro) dentro da linha.
     * @param mirror `true` espelha em torno do centro do palco.
     * @param dy Deslocamento vertical em pixels inteiros (negativo sobe).
     * @param target Contexto de destino; o palco por padrão.
     */
    drawSprite(form, row, frame, mirror, dy = 0, target = this.ctx) {
        const ctx = target;
        ctx.save();
        if (mirror) {
            // Espelha em torno da coluna dos pés, para a personagem continuar no mesmo lugar.
            ctx.translate(this.feetX * 2, 0);
            ctx.scale(-1, 1);
        }
        ctx.drawImage(this.assets.sheets[form], frame * CELL_W, row * CELL_H, CELL_W, CELL_H, this.feetX - FEET_X, this.feetY - FEET_Y + dy, CELL_W, CELL_H);
        ctx.restore();
    }
    /** Tramado de pixels inteiros (alfa 0 ou 255) com a cobertura pedida; guardado em cache por nível e cor.
     * @param coverage Fração (0 a 1) dos pixels que entram.
     * @param color Cor `#rrggbb` dos pixels do tramado.
     * @param erase `true` devolve os pixels que NÃO entram (máscara para `destination-out`).
     * @param width Largura do tramado; o padrão cobre o palco todo.
     * @param height Altura do tramado; o padrão cobre o palco todo.
     */
    trama(coverage, color, erase = false, width = this.width, height = this.height) {
        const level = Math.round(clamp(coverage, 0, 1) * 16);
        const key = `${color}:${level}:${erase ? 1 : 0}:${width}x${height}`;
        const cached = this.tramas.get(key);
        if (cached)
            return cached;
        const { canvas, ctx } = createLayer(width, height);
        const image = ctx.createImageData(width, height);
        const red = parseInt(color.slice(1, 3), 16);
        const green = parseInt(color.slice(3, 5), 16);
        const blue = parseInt(color.slice(5, 7), 16);
        // Pinta cada pixel conforme a matriz de Bayer: entra quando o valor é menor que o nível (ou o contrário na máscara).
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                const inside = BAYER[(y % 4) * 4 + (x % 4)] < level;
                if (inside === erase)
                    continue;
                const at = (y * width + x) * 4;
                image.data[at] = red;
                image.data[at + 1] = green;
                image.data[at + 2] = blue;
                image.data[at + 3] = 255;
            }
        }
        ctx.putImageData(image, 0, 0);
        this.tramas.set(key, canvas);
        return canvas;
    }
    /** Desenha o quadro atual da cena de evolução: escurecimento, efeitos, pet, faíscas e clarão. */
    drawEvolution() {
        const scene = EVOLUTIONS[this.evoIndex];
        if (!scene)
            return;
        const ctx = this.ctx;
        const t = Math.min(this.phaseTime, scene.duration - 1);
        const dark = scene.darkness(t);
        if (dark > 0)
            ctx.drawImage(this.trama(dark, "#05030a"), 0, 0);
        const entries = [];
        // Escolhe o quadro e o tramado de entrada e saída de cada efeito ativo neste instante.
        for (const play of scene.fx) {
            if (t < play.start || t >= play.end)
                continue;
            const count = FX_INFO[play.fx].frames;
            const frame = play.loop
                ? Math.floor((t - play.start) / 80) % count
                : Math.min(count - 1, Math.floor(((t - play.start) / (play.end - play.start)) * count));
            const fadeIn = play.fadeIn > 0 ? clamp((t - play.start) / play.fadeIn, 0, 1) : 1;
            const fadeOut = play.fadeOut > 0 ? clamp((play.end - t) / play.fadeOut, 0, 1) : 1;
            entries.push({ fx: play.fx, frame, fade: Math.min(fadeIn, fadeOut) });
        }
        // Chão e atrás, depois o pet, depois frente e brilho aditivo.
        for (const entry of entries) {
            this.drawLayer(entry, "ground");
            this.drawLayer(entry, "behind");
        }
        ctx.globalCompositeOperation = "source-over";
        if (this.showPet)
            this.drawEvoSprite(scene.sprite(t));
        for (const entry of entries)
            this.drawLayer(entry, "front");
        for (const entry of entries)
            this.drawLayer(entry, "glow");
        ctx.globalCompositeOperation = "source-over";
        if (scene.sparks && t >= scene.sparks.start && t < scene.sparks.end)
            this.drawSparks(scene.sparks, t);
        // Clarão em tramado: metade, tudo, metade (a troca de folha acontece no terço do meio).
        for (const flash of scene.flashes) {
            if (t < flash.start || t >= flash.end)
                continue;
            const third = (flash.end - flash.start) / 3;
            const coverage = t >= flash.start + third && t < flash.start + 2 * third ? 1 : 0.5;
            ctx.drawImage(this.trama(coverage, "#ffe9c8"), 0, 0);
        }
    }
    /** Desenha o pet de uma cena, com a tinta (branco ou silhueta escura) aplicada só aos pixels opacos.
     * @param sprite Quadro, deslocamento e tinta do instante.
     */
    drawEvoSprite(sprite) {
        if (!sprite.tint && !this.dim) {
            this.drawSprite(sprite.form, sprite.row, sprite.frame, this.flip, sprite.dy);
            return;
        }
        this.drawTinted(sprite.tint ? sprite : { ...sprite, tint: "dim" });
    }
    /** Desenha o pet com uma tinta aplicada só aos pixels opacos (branco, silhueta escura ou sombra de sono).
     * @param sprite Quadro, deslocamento e tinta.
     */
    drawTinted(sprite) {
        const { canvas, ctx } = this.tintLayer();
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, this.width, this.height);
        this.drawSprite(sprite.form, sprite.row, sprite.frame, this.flip, sprite.dy, ctx);
        // `source-atop` pinta só onde já há pixel do pet, mantendo a silhueta.
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = sprite.tint === "white" ? "#ffffff" : sprite.tint === "dim" ? "rgba(8, 6, 28, 0.38)" : "#140a1c";
        ctx.fillRect(0, 0, this.width, this.height);
        this.ctx.drawImage(canvas, 0, 0);
    }
    /** Área temporária reaproveitada para as tintas (evita criar um canvas por quadro). */
    tintLayer() {
        if (!this.tintArea)
            this.tintArea = createLayer(this.width, this.height);
        return this.tintArea;
    }
    /** Faíscas de 1 a 2 px que sobem da linha dada; a posição depende só do tempo e do índice.
     * @param sparks Janela, quantidade e altura de saída.
     * @param t Instante da cena em ms.
     */
    drawSparks(sparks, t) {
        const ctx = this.ctx;
        const offX = this.feetX - STAGE_FEET_X;
        const offY = this.feetY - STAGE_FEET_Y;
        // Percorre cada faísca e calcula sua subida a partir do tempo; termina ao desenhar todas.
        for (let index = 0; index < sparks.count; index += 1) {
            const period = 380 + hash(index * 2.3) * 260;
            const life = ((t - sparks.start + hash(index) * period) % period) / period;
            const x = Math.round(44 + hash(index * 5.9) * 40 + Math.sin(life * 5 + index) * 2) + offX;
            const y = Math.round(sparks.y - life * 46) + offY;
            ctx.fillStyle = life < 0.5 ? "#ffd070" : "#ff7a3c";
            const size = index % 3 === 0 ? 2 : 1;
            ctx.fillRect(x, y, size, size);
        }
    }
}

window.SuccubusKit={PetStage,PET_LEVELS,EVOLUTIONS,FX_INFO,PET_CLIPS,CATALOGO};
})();

/* ===================== Pet (Succubus) ===================== */
(()=>{
const {PetStage,PET_LEVELS,EVOLUTIONS,FX_INFO,PET_CLIPS,CATALOGO}=window.SuccubusKit;
const host={say(){},agents(){},agent(){},changed(){}};
const c=document.createElement('canvas');c.width=480;c.height=320;c.tabIndex=0;c.className='petcv';c.setAttribute('aria-label','Tela do pet. Teclas: 1 comer, 2 brincar, 3 dormir, 4 evolução.');
let link={wait:0,work:0,error:0},pending=null,bankC=0,bankH=0;
const img=src=>{const i=new Image();i.src=src;return i};
const SERIF="Georgia,'Palatino Linotype',serif";

/* ---------- Succubus (GandalfHardcore) + efeitos Bloodmoon Grimoire (NogitsuneGurl) ---------- */
// Imagens embutidas em PETA: 5 folhas (156x72 por quadro) e 9 efeitos x 4 camadas (128x128 por quadro).
const assets={sheets:{},fx:{}};
const PETDIR="./pets/succubus/";
const url=f=>new URL(PETDIR+f,document.baseURI).href;
const cobSheets={},semSheets={};
["humana","palida","padrao","roxa","vermelha"].forEach(k=>{cobSheets[k]=img(url("sheet-"+k+".png"));assets.sheets[k]=cobSheets[k]});
// Versão "Sem sutiã": só as quatro formas diabas têm folha própria (a humana é uma só). Arquivos locais, fora do Git.
["palida","padrao","roxa","vermelha"].forEach(k=>{semSheets[k]=img(url("sheet-"+k+"-sem.png"))});
// Retratos do perfil (64x64, gerados por tools/gen_portraits.py em public/pets/portraits; arte comprada, fora do Git).
const PORT:Record<string,HTMLImageElement>={};
["humana","diaba","roxa","vermelha"].forEach(k=>{PORT[k]=img(new URL("./pets/portraits/portrait-"+k+".png",document.baseURI).href)});
["heartbeat","orb","coffin","sigil","wings","eclipse","rift","pillar","circle"].forEach(k=>{assets.fx[k]={};["ground","behind","front","glow"].forEach(l=>{assets.fx[k][l]=img(url("fx-"+k+"-"+l+".png"))})});

// A cena usa uma grade de 160x107 ampliada 3x: cenário, pet, efeitos e comida no mesmo tamanho de pixel.
const g=c.getContext('2d'), B=document.createElement('canvas'); B.width=160; B.height=107;
const BF=document.createElement('canvas'); BF.width=160; BF.height=107;      // primeiro plano (comida, chamas, partículas), por cima do pet
// A Succubus tem camada própria de 192x128 ampliada 2,5x (480x320 exatos): cada pixel da arte vale 2,5 px de tela,
// entre os 2 px do boot e os 3 px do cenário. Os pés ficam na coluna px*3/2,5 e na linha 101 (252,5 px na tela).
const PETK=2.5, PL=document.createElement('canvas'); PL.width=192; PL.height=128;
const b0=B.getContext('2d'), bf=BF.getContext('2d'), pl=PL.getContext('2d');
let b=b0; [b0,bf,pl,g].forEach(x=>{x.imageSmoothingEnabled=false});
const FEET_Y=84;                                  // linha dos pés no chão do cenário (252 px na tela)
const ps=new PetStage(null,assets,undefined,{target:pl,width:192,height:128,feetX:96,feetY:101});
const setFX=x=>ps.setFeetX(x*3/PETK);
// Efeitos do Bloodmoon por forma (golpe, especial, vitória, chamas e auras): mesma tabela da barra de tarefas, em outra escala.
// A camada do pet tem 192 px de largura, então o alvo fica mais perto dela que na barra (0,64 do alcance de lá).
let fxLib:FxLibrary|null=null;
// Só carrega quando a aba aparece pela primeira vez: são 32 folhas grandes e o app não deve pagar isso ao abrir.
let fxAsked=false;
const fxLoad=()=>{if(fxAsked)return;fxAsked=true;loadFxLibrary().then(l=>{fxLib=l}).catch(()=>{})};
const FX_K=.64, FX_SHOT_FROM=26, FX_SHOT_RISE=44, FX_SHOT_MS=380, FX_APEX=5;
const fxForm=()=>FORM_FX[Math.max(0,(shown<0?stageOf(levelOf(S.tokens)):shown)-1)]||null;
const fxHas=n=>!!fxLib&&!!fxLib.meta[n];
const fxPresent=list=>list.filter(fxHas);
/** Efeitos do passo atual da patrulha (ou null): peças {name,kind,start,dur,loop,reach}. */
let patCur=null;
          // coluna dos pés da grade do cenário (160) para a da Succubus (192)

// Fases do pet: [nome, nível mínimo]. O ovo é o nível 0; as demais seguem PET_LEVELS (1, 10, 20, 30 e 40).
const STAGES=[['Ovo',0],...PET_LEVELS.map(l=>[l.name,l.level])];
const need=deckPetXpForLevel;                               // XP total do nível L (tokens, companhia, cuidados, mini-jogo e sequência diária)
const levelOf=n=>{let L=0;while(n>=need(L+1))L++;return L};
const stageOf=L=>STAGES.reduce((a,s,i)=>L>=s[1]?i:a,0);
const LAST=STAGES.length-1;

const S={tokens:130000,hearts:3,joy:70,energy:80,coins:6,ai:'idle',sleep:false,panel:null,scene:0,manual:null,outfit:'cob',grp:'base',tab:0,stats:{min:0,meals:0,games:0,best:0,bestStreak:0,maxLevel:0}};
let now=0,last=0,act=null,food=null,game=null,evo=null,bubble=null,parts=[],px=80,tx=80,dir=1,nextWalk=3000,wob=0,shown=-1,clipNow='';

const say=m=>host.say(m);
/** Troca a versão da Succubus (Coberta ou Sem sutiã); sem a folha própria carregada, fica a coberta. */
function setOutfit(v){
  S.outfit=v==='sem'?'sem':'cob';
  ["palida","padrao","roxa","vermelha"].forEach(k=>{const im=semSheets[k];assets.sheets[k]=S.outfit==='sem'&&im.complete&&im.naturalWidth?im:cobSheets[k]});
  try{localStorage.setItem('tokibi.deck.outfit',S.outfit)}catch(e){}
}
try{if(localStorage.getItem('tokibi.deck.outfit')==='sem')setTimeout(()=>setOutfit('sem'),400)}catch(e){}
/** Emojis em pixel art 9x9 do balão: wink, olhos de coração, diabinho, beijo, língua, sacana, fogo, lábios, corado. */
const EMO_PAL:Record<string,string>={"o": "#7A4A18", "y": "#FFCE4A", "k": "#2A1A14", "r": "#E0345A", "p": "#FF9AA8", "w": "#FFFFFF", "v": "#A05AD0", "q": "#4A2070", "f": "#FF7A1A", "l": "#FFD23A"};
const EMO:string[][]=[["...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "oykyykyko", "oyyyyyyyo", ".okyyyko.", "..okkko..", "...ooo..."], ["...ooo...", "..oyyyo..", ".oyyyyyo.", "oryryryro", "orrryrrro", "oyryyyryo", ".okyyyko.", "..okkko..", "...ooo..."], [".r.qqq.r.", ".rqvvvqr.", ".qvvvvvq.", "qvkvvvkvq", "qvvkvkvvq", "qvvvvvvvq", ".qkkkkkq.", "..qwvwq..", "...qqq..."], ["...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "okykykyko", "opyyyyypo", ".oyyryyo.", "..oyryo..", "...ooo..."], ["...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "oykyykyko", "oyyyyyyyo", ".okkkkko.", "..oyppo..", "...ooo..."], ["...ooo...", "..oyyyo..", ".oyyyyyo.", "oykkykkyo", "oyykyykyo", "oyyyyyyko", ".oyyyyko.", "..okkko..", "...ooo..."], ["....f....", "....f....", "...ff.f..", "...fff.f.", "..ffffff.", ".fffllff.", ".ffllllf.", ".ffllllf.", "..ffllf.."], [".........", "..rr.rr..", ".rrpprrr.", "rrrrrrrrr", "kkkkkkkkk", "rrrrrrrrr", ".rrprrrr.", "..rrrrr..", "........."], ["...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "okykykyko", "oppyyyppo", ".okyyyko.", "..okkko..", "...ooo..."],["...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "okykykyko", "oppyyyppo", ".okyyyko.", "..okkko..", "...ooo..."]];
// Emojis do pack Joyquest (tira 16x16 gerada por tools/gen_emoji_joy.py em public/pets, ignorada pelo Git); sem ela cai nos 9x9 próprios acima.
const JOY=new Image();let joyOk=false;JOY.onload=()=>{joyOk=true};JOY.src='./pets/emojis-joy.png';
const CHAT:Record<string,[string,number][]>={
  parado:[["Estou só esperando…", 5], ["Me olha dançar!", 0], ["O luar tá lindo hoje", 8], ["Esse cais é meu reino", 2], ["Psiu… tá me olhando?", 5], ["Gosta do que vê?", 0], ["Posso posar mais um pouco", 3], ["Tá aí só olhando, né?", 4], ["Tudo calmo por aqui…", 8]],
  andar:[["Dando uma voltinha", 0], ["Passeio noturno…", 8], ["Quem me segue ganha doce", 3], ["Já volto, não some!", 0], ["Rebolando só pra você", 1], ["Olha como eu desfilo", 5]],
  correr:[["Corre, corre, corre!", 6], ["Me pega se for capaz!", 4], ["Hora do treino!", 6], ["Sem tempo, irmão!", 5], ["Corre atrás de mim, vai", 0]],
  prov:[["Não tiro o olho de você", 5], ["Vem cá… se tiver coragem", 2], ["Gostou do que viu?", 0], ["Eu sei que tá olhando", 5], ["Até de costas eu ganho", 4], ["Vem cá… eu não mordo", 2], ["Chega mais perto…", 3], ["Gosto de quem me encara", 1], ["Você não resiste, né?", 5], ["Vai ficar só olhando?", 4]],
  chicote:[["Foco! Chicote na mão!", 6], ["Quem vai ser o primeiro?", 2], ["Estalo de chicote!", 6], ["Cuidado com a cauda!", 2], ["Ordem na casa!", 5], ["Quer apanhar? Pede…", 2], ["Comporte-se ou apanha", 5]],
  ar:[["Hup! Pulei alto!", 0], ["Quem disse que não voo?", 4], ["Asas ao vento!", 8], ["Que vista lá de cima!", 1], ["Segura que eu vou subir", 0], ["Ui! Caí de novo…", 8], ["Olha pra cima, curioso", 5]],
  chute:[["Toma essa!", 6], ["Chute pesado a caminho!", 2], ["Não mexe comigo!", 5], ["Isso é pra aprender!", 4]],
  chao:[["Ai! Isso doeu…", 8], ["Me ajuda a levantar?", 3], ["Foi só um tropeção!", 4], ["Tonta… vendo estrelas", 8], ["Hoje o chão é meu amigo", 0], ["Quer me ajudar a levantar?", 3]],
  dormir:[["Zzz… mais cinco min…", 8], ["Sonhando com doces…", 3], ["Shhh… tô dormindo", 8], ["Boa noite, chefe…", 3], ["Sonhei com você…", 1]],
  comer:[["Hum, que delícia!", 7], ["Mais uma, por favor!", 4], ["Estava com fome mesmo!", 7], ["Hmm, quero mais…", 7], ["Você sabe me agradar", 1]],
  trab:[["Os agentes estão a mil!", 6], ["Tá todo mundo ocupado!", 0], ["Eu cuido da cena, vai lá", 5]],
  erro:[["Opa, deu erro por aqui!", 8], ["Não fui eu… juro!", 4], ["Alguém quebrou algo…", 5]]
};
const dizer=(cat:string,ms=3600)=>{const L=CHAT[cat];if(L){const [t,e]=L[Math.floor(Math.random()*L.length)];talk(t,ms,e)}};
let chatAt=0;
/** Categoria de fala conforme o que ela está fazendo (id do clipe em tela). */
function chatCat(id:string){
  if(S.sleep)return'dormir';
  if(id==='derruba')return'chao';if(id==='chute')return'chute';if(id==='andar')return'andar';if(id==='correr')return'correr';
  if(id==='chicote')return S.ai==='work'?'trab':'chicote';
  if(id==='dano')return S.ai==='error'?'erro':'chao';
  const m=/^r(\d+)$/.exec(id);
  if(m){const r=+m[1];
    if(r===5||r===17)return'andar';if(r===6||r===18)return'correr';if(r===7||r===8||r===9||r===32||r===33||r===34)return'prov';
    if([14,15,16,24,25].includes(r))return'chicote';if([2,3,4,23].includes(r))return'ar';if(r===26||r===27)return'chute';
    if([10,11,12,13,19,20,21,22,28].includes(r))return'chao';return'parado'}
  return S.ai==='error'?'erro':'parado';
}
const talk=(m,ms=2200,e=-1)=>{bubble={m,until:now+ms,e}};
const play=(name,ms)=>{act={name,t0:now,until:now+ms}};
const burst=(x,y,color,n=10,up=1)=>{for(let i=0;i<n;i++)parts.push({x,y,vx:(Math.random()-.5)*.05,vy:-Math.random()*.05*up,life:700+Math.random()*500,color})};

/** Soma XP (qualquer fonte) e agenda a cena de evolução ou o aviso de nível. */
function xpUp(n){
  const before=stageOf(levelOf(S.tokens)), lvBefore=levelOf(S.tokens);
  S.tokens+=n;
  const after=stageOf(levelOf(S.tokens));
  if(after!==before)pending={from:pending?pending.from:before,to:after};
  else if(levelOf(S.tokens)>lvBefore){talk('Nível '+levelOf(S.tokens)+'!');burst(px,52,'#ffd45c',16)}
}
/** Tokens do agente: viram XP e também moedas (1 a cada 10 mil) e corações (1 a cada 20 mil). */
function addTokens(n){
  bankC+=n; bankH+=n;
  S.coins=Math.min(999,S.coins+Math.floor(bankC/10000)); bankC%=10000;
  S.hearts=Math.min(4,S.hearts+Math.floor(bankH/20000)); bankH%=20000;
  xpUp(n);
}
/* XP sem tokens (vale também para o pet do ESP32-C3 sozinho): companhia 20/min acordada, cuidados e mini-jogo
   (saem de uma reserva de até 6000 que enche 7/min, contra "fazenda" de XP) e bônus da sequência diária. */
let care=3000,compMs=0,coinMs=0,sleepFrom=100,sleepT0=0;
/* A reserva está em "pontos de cuidado" (0..6000); o XP real escala com o nível (span/20000, mínimo 1),
   senão uma brincadeira de ~1000 XP não move a barra de um nível que pede ~100 mil. */
function careGain(want){const take=Math.min(want,Math.floor(care));care-=take;if(take<=0)return 0;
  const L=Math.min(60,levelOf(S.tokens)),f=Math.max(1,(need(L+1)-need(L))/20000),xp=Math.round(take*f);xpUp(xp);return xp}
const dayNow=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/86400000);
function streakCheck(){
  try{
    const day=dayNow(),st=JSON.parse(localStorage.getItem('tokibi.deck.streak')||'{}'),last=st.day|0;
    if(last===day)return;
    const streak=last&&last===day-1?(st.streak|0)+1:1,k=Math.min(streak,7);
    localStorage.setItem('tokibi.deck.streak',JSON.stringify({day,streak}));
    S.streak=streak;S.stats.bestStreak=Math.max(S.stats.bestStreak,streak);S.coins=Math.min(999,S.coins+Math.min(k,5));xpUp(1000*k);
    talk('Dia '+streak+' seguido! +'+1000*k+' XP',3200,1);say('Sequência diária: '+streak+' dia(s), +'+1000*k+' XP.');
  }catch(e){}
}
try{S.streak=JSON.parse(localStorage.getItem('tokibi.deck.streak')||'{}').streak|0}catch(e){S.streak=0}
setTimeout(streakCheck,1500);
/* Persistência: o estado dela (XP, corações, moedas, energia, sono e acumuladores) fica no localStorage do app e volta ao abrir. */
const SAVE_KEY=DECK_PET_STORAGE_KEY;
function loadSaved(){
  try{
    const d=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(!d||d.v!==1)return;
    const n=(v:any,lo:number,hi:number,def:number)=>typeof v==='number'&&isFinite(v)?Math.min(hi,Math.max(lo,v)):def;
    S.tokens=Math.floor(n(d.tokens,0,1e12,S.tokens));S.hearts=Math.round(n(d.hearts,0,4,S.hearts));S.joy=n(d.joy,0,100,S.joy);
    S.energy=n(d.energy,0,100,S.energy);S.coins=Math.round(n(d.coins,0,999,S.coins));S.sleep=d.sleep===true;
    care=n(d.care,0,6000,care);compMs=n(d.compMs,0,59999,0);coinMs=n(d.coinMs,0,899999,0);bankC=n(d.bankC,0,9999,0);bankH=n(d.bankH,0,19999,0);
    const t=d.stats||{},m=(v:any,hi:number)=>n(v,0,hi,0);
    S.stats={min:Math.floor(m(t.min,1e9)),meals:Math.floor(m(t.meals,65535)),games:Math.floor(m(t.games,65535)),best:Math.floor(m(t.best,65535)),bestStreak:Math.floor(m(t.bestStreak,9999)),maxLevel:Math.floor(m(t.maxLevel,255))};
    sleepFrom=S.energy;
  }catch(e){}
}
let savedJson='',saveAt=0;
const maxLv=()=>Math.max(S.stats.maxLevel,levelOf(S.tokens));
function persist(force=false){
  try{
    const j=JSON.stringify({v:1,tokens:S.tokens,hearts:S.hearts,joy:Math.round(S.joy),energy:Math.round(S.energy),coins:S.coins,sleep:S.sleep,
      care:Math.round(care),compMs:Math.round(compMs),coinMs:Math.round(coinMs),bankC,bankH,stats:{...S.stats,maxLevel:maxLv()}});
    if(j===savedJson&&!force)return;
    savedJson=j;localStorage.setItem(SAVE_KEY,j);
  }catch(e){}
}
loadSaved();
addEventListener('pagehide',()=>persist(true));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')persist(true)});

/* ---------- cenário ---------- */
const SKY=[ // luar, entardecer, alvorada
  {sky:['#080a14','#10152a','#1e2748','#364470'],far:'#252e52',city:'#0b0d18',moon:'#f2d492',mark:'#d9b270',stone:'#222820',stone2:'#2d3529',moss:'#3f5c32'},
  {sky:['#150d1f','#331a33','#6a2f3c','#b9603c'],far:'#46223a',city:'#190d1b',moon:'#ffd9a0',mark:'#e6ae74',stone:'#33261f',stone2:'#433228',moss:'#5c5a2c'},
  {sky:['#33486a','#5d6f8c','#a5948c','#e6bd8a'],far:'#6a6470','city':'#2c2a38',moon:'#fff0cc',mark:'#f0d8a6',stone:'#4a4a3c',stone2:'#5d5c49',moss:'#6c8a44'}];
const R=(x,y,w,h,col)=>{b.fillStyle=col;b.fillRect(x|0,y|0,w,h)};
const disc=(cx,cy,r,col)=>{for(let y=-r;y<=r;y++){const w=Math.floor(Math.sqrt(r*r-y*y));R(cx-w,cy+y,w*2+1,1,col)}};
const tower=(x,w,top,col,lit)=>{R(x,top,w,72-top,col);for(let y=0;y<w;y++){const k=Math.max(0,Math.round(w/2-y/2));R(x+k,top-w+y,w-k*2,1,col)}R(x+(w>>1),top-w-3,1,3,col);
  if(lit)for(let y=top+4;y<66;y+=8)if((x+y)%3)R(x+(w>>1),y,1,2,Math.sin(now/900+x+y)>-.7?'#f2b450':'#8a5a22')};
const arch=(x,y,w,h,col,broken)=>{R(x,y,3,h,col);R(x+w-3,broken?y+5:y,3,broken?h-5:h,col);const m=broken?w*.6:w;
  for(let i=0;i<m;i++){const dy=Math.round(Math.sqrt(Math.max(0,1-Math.pow(i/(w/2)-1,2)))*6);R(x+i,y-dy,1,3,col)}R(x-1,y+h-2,5,2,col)};
function flame(x,y,k,seed=0,warm=false,gold=false){ // chama esmeralda (ou brasa carmesim, no braseiro da Succubus)
  const f=Math.floor(now/110)+seed;
  const P=gold?[['rgba(255,214,90,.2)'],['#b36b00','#ffc83a','#fff6c0']]:warm?[['rgba(224,52,90,.14)'],['#8a1b3a','#e0345a','#ffd9b0']]:[['rgba(53,208,127,.13)'],['#12894f','#35d07f','#d8ffd0']];
  b.fillStyle=P[0][0];[9,6].forEach(r=>{b.beginPath();b.arc(x,y-4*k,r*k,0,7);b.fill()});
  [[P[1][0],10,4],[P[1][1],8,3],[P[1][2],4,2]].forEach(([col,h,w],n)=>{h=Math.round(h*k);w=w*k;
    for(let i=0;i<h;i++){const ww=Math.round(w*Math.sin((i+1.5)/(h+1.5)*3.14)*(1-i/h*.35));R(x-ww+Math.round(Math.sin(f+i*.8+n)*(i/h)*1.8),y-i,ww*2+1,1,col)}})}
/* Lago Carmesim em 160x107 (gerado por tools/gen_lago_carmesim_pet.py): luar, entardecer e alvorada. O cais de pedra começa na linha 76 e os pés ficam na 84. */
const LAGO=[0,1,2].map(k=>{const i=new Image();i.src=new URL('./deck/pet-lago-'+k+'.png',document.baseURI).href;return i});
const LAGO_FX=[{refl:'#d9dcf0',mist:'#322d63'},{refl:'#ffd9a0',mist:'#8e2b4d'},{refl:'#fff0cc',mist:'#d9a9a2'}];
function scene(){
  const k=S.sleep?0:S.scene,im=LAGO[k],p=LAGO_FX[k];
  if(im.complete&&im.naturalWidth)b.drawImage(im,0,0);else R(0,0,160,107,'#0c1226');
  if(k===0)for(let i=0;i<30;i++)if(Math.sin(now/600+i*7)>-.3)R((i*47)%160,(i*29)%30+2,1,1,i%5?'#e9e4ff':'#f3d58a');
  // brilho que pisca na água sob a lua
  for(let i=0;i<9;i++){const y=43+i*3.6|0,half=3+i*1.5,x=118+Math.round(Math.sin(now/700+i*2.3)*half);if(Math.sin(now/310+i*1.7)>-.2)R(x,y,2+(i>>1),1,p.refl)}
  // faixas de bruma que passam devagar
  for(let i=0;i<2;i++){const x=((now/(420+i*90)+i*80)%220)-40;b.fillStyle=p.mist+'55';b.fillRect(x|0,25+i*6,30,1);b.fillRect((x|0)+8,24+i*6,14,1)}
  // braseiro de brasa carmesim, em cima do cais
  const fx=142,fy=80;R(fx-6,fy,13,3,'#8a6420');R(fx-5,fy,11,1,'#f3d58a');R(fx-2,fy+3,5,5,'#5a4116');R(fx-5,fy+8,11,2,'#8a6420');
  flame(fx,fy-1,1,0,true);
  if(Math.random()<.09)parts.push({x:fx,y:fy-11,vx:(Math.random()-.5)*.01,vy:-.014,life:900,color:'#ff7a8c'});
  for(let i=0;i<8;i++){const x=24+i*17+9*Math.sin(now/900+i*2),y=46+12*Math.sin(now/700+i*5);if(Math.sin(now/260+i*3)>0)R(x,y,1,1,'#ff9aa8')}
  if(S.sleep){b.fillStyle='rgba(4,5,18,.4)';b.fillRect(0,0,160,107)}
}

/* ---------- comidas (pixel art própria, 16x16; as mordidas são pixels apagados) ---------- */
const FOODS=[
  {name:'maçã negra',cost:1,hearts:1,row:0},{name:'cereja',cost:1,hearts:1,row:1},{name:'poção roxa',cost:1,hearts:1,row:2},
  {name:'cálice',cost:1,hearts:1,row:3},{name:'bolo vermelho',cost:2,hearts:2,row:4},{name:'coração',cost:3,hearts:4,row:5}];
const fruits=FOODS;
const foodImg=(()=>{
  const cv=document.createElement('canvas');cv.width=96;cv.height=96;const x=cv.getContext('2d');x.imageSmoothingEnabled=false;
  const px1=(f,col,X,Y,w=1,h=1)=>{f.fillStyle=col;f.fillRect(X,Y,w,h)};
  const ell=(f,cx,cy,rx,ry,col)=>{for(let y=-ry;y<=ry;y++)for(let X=-rx;X<=rx;X++)if(X*X/(rx*rx+.5)+y*y/(ry*ry+.5)<=1)px1(f,col,cx+X,cy+y)};
  const items=[
    f=>{ell(f,8,9,6,5,'#2b1b24');ell(f,8,9,5,4,'#7a1424');ell(f,7,8,4,3,'#b4263a');px1(f,'#e8566a',5,7,2,1);px1(f,'#e8566a',5,8);px1(f,'#2b1b24',8,3,1,2);px1(f,'#3f7a3a',9,3,3,1);px1(f,'#5aa04f',10,2,2,1)},
    f=>{px1(f,'#3f7a3a',8,2,1,5);px1(f,'#3f7a3a',9,2,1,1);px1(f,'#3f7a3a',4,4,1,3);px1(f,'#3f7a3a',5,3);px1(f,'#3f7a3a',6,2,2,1);
        ell(f,5,10,3,3,'#2b1b24');ell(f,5,10,2,2,'#c4223e');px1(f,'#ff8a9a',4,9);ell(f,11,11,3,3,'#2b1b24');ell(f,11,11,2,2,'#b4263a');px1(f,'#ff8a9a',10,10)},
    f=>{px1(f,'#2b1b24',6,1,4,1);px1(f,'#8a5a2a',7,2,2,1);px1(f,'#2b1b24',6,3,4,3);px1(f,'#cbb8ff',7,3,2,3);
        ell(f,8,10,5,4,'#2b1b24');ell(f,8,10,4,3,'#6a3fb8');px1(f,'#8b5cd6',5,9,6,2);px1(f,'#c8a8ff',6,8,2,1);px1(f,'#c8a8ff',5,10)},
    f=>{px1(f,'#2b1b24',2,2,12,1);for(let y=0;y<4;y++)px1(f,'#2b1b24',2+y,3+y,12-y*2,1);px1(f,'#d9a441',3,3,10,1);px1(f,'#b4263a',4,4,8,2);px1(f,'#e8566a',5,4,2,1);
        px1(f,'#d9a441',4,6,8,1);px1(f,'#2b1b24',7,7,2,4);px1(f,'#d9a441',7,7,2,4);px1(f,'#2b1b24',4,11,8,1);px1(f,'#d9a441',5,11,6,2);px1(f,'#2b1b24',4,13,8,1)},
    f=>{for(let y=0;y<9;y++){const w=14-Math.floor(y*.2);px1(f,'#2b1b24',1,5+y,w,1)}px1(f,'#2b1b24',1,4,14,1);
        px1(f,'#f1e3c4',2,5,12,2);px1(f,'#b4263a',2,7,12,2);px1(f,'#f1e3c4',2,9,12,1);px1(f,'#8a1b2e',2,10,12,2);px1(f,'#5a3a2a',2,12,12,1);
        px1(f,'#fff6e0',3,5,3,1);ell(f,8,3,2,2,'#2b1b24');ell(f,8,3,1,1,'#e0345a');px1(f,'#ffb0bb',8,3)},
    f=>{const M=['..###..###....','.#hhR##RRR#...','#hhRRRRRRRR#..','#hRRRRRRRRRR#.','#RRRRRRRRRRR#.','.#RRRRRRRRR#..','..#RRRRRRR#...','...#RRRRR#....','....#RRR#.....','.....#R#......','......#.......'];
        M.forEach((row,j)=>[...row].forEach((ch,i)=>{if(ch==='.')return;px1(f,ch==='#'?'#2b1b24':ch==='h'?'#ff8a9a':'#c4223e',1+i,2+j)}))}];
  const bites=[[2,6,3],[3,11,3],[6,8,4],[9,6,5],[12,10,8]];
  items.forEach((draw,r)=>{for(let k=0;k<6;k++){
    const t=document.createElement('canvas');t.width=16;t.height=16;const f=t.getContext('2d');draw(f);
    f.globalCompositeOperation='destination-out';f.fillStyle='#000';
    for(let n=0;n<k;n++){const [cx,cy,rr]=bites[n];for(let Y=0;Y<16;Y++)for(let X=0;X<16;X++)if((X-cx)**2+(Y-cy)**2<=rr*rr)f.fillRect(X,Y,1,1)}
    x.drawImage(t,k*16,r*16)}});
  return cv})();

/* ---------- pet ---------- */
// Pés da Succubus: 49 px de altura nativa e cerca de 51 de largura; a grade da cena é a mesma dos sprites (escala 1).
const HEIGHT=49, HALF=26;
const ACTIONS={eat:'saborear',victory:'vitoria',wake:'acordar',chicote:'chicote'};
const FAVORITAS:[number,string][]=[[15,'Chicote'],[6,'Correr'],[2,'Pular'],[32,'Sentada'],[33,'Inclinada'],[9,'Provocar'],[34,'Agachada'],[28,'Deitar']];
const SPEED={r5:.028,r17:.028,r8:.028,r7:.024,r6:.07,r18:.07};   // grade/ms; as demais animações andam no lugar
const BACK=new Set([7,8]);                                       // andam de costas (olham para um lado e vão para o outro)
const humanForm=()=>(shown<0?stageOf(levelOf(S.tokens)):shown)===1;
const rowOk=row=>{const c=CATALOGO.find(a=>a[0]===row);return !!c&&(!humanForm()||c[5]!==null)};
/** Troca a animação do palco só quando muda (setClip reinicia o relógio da animação). @param {string} id Animação em PET_CLIPS. */
const clip=id=>{if(id!==clipNow){clipNow=id;ps.setClip(id)}};
function shadow(x,r){b.fillStyle='#0005';b.beginPath();b.ellipse(x,FEET_Y,r*PETK/3,2.5,0,0,7);b.fill()}
/** Mantém o palco na fase do pet quando nada está sendo animado (ovo, ou a forma do nível atual). */
function applyStage(){
  const st=stageOf(levelOf(S.tokens));
  if(evo||pending||st===shown)return;
  shown=st;clipNow='';
  if(st===0)ps.resetEgg();else ps.showForm(st-1);
}
/* ---------- patrulha automática (a rotina da prévia da barra de tarefas, no cais) ---------- */
const PX0=36,PX1=116;                       // trecho do cais onde ela passeia (grade 160)
const cdur=(id,cycles=1)=>PET_CLIPS.find(k=>k.id===id).rows.reduce((t,r)=>t+r.frames*r.ms,0)*cycles;
let pat=null,patLast='',face=1,mdir=1,lastId='parado',lastLift=0;
const PESOS=[['parado',3,[0]],['andar',4,[5]],['andarchic',2,[17]],['andarprov',2,[8]],['correr',3,[6]],['correrchic',1,[18]],['recuar',1,[7]],
  ['pose',1,[9]],['alerta',1,[14]],['pular',2,[2]],['voo',1,[3,23,4]],['chute',1,[26]],['chao',1,[28]],
  ['golpe',3,[15,16]],['especial',2,[24,25]],['vitoria',1,[1]],['chamas',1,[12,13]],['aura',2,[0]]];
/** Os passos com efeito só valem se a forma tem efeitos do tipo e a biblioteca carregou. */
const fxKindOk=k=>{const f=fxForm();if(!f||!fxLib)return k!=='golpe'&&k!=='especial'&&k!=='vitoria'&&k!=='chamas'&&k!=='aura';
  switch(k){case 'golpe':return fxPresent(f.hits).length>0;case 'especial':return f.specials.some(s=>fxHas(s.hit)&&(!s.shot||fxHas(s.shot)));
    case 'vitoria':return fxPresent(f.celebrate).length>0;case 'chamas':return fxPresent(f.burn).length>0;case 'aura':return f.auras.some(a=>fxPresent(a).length>0);default:return true}};
function patPick(){
  const ok=PESOS.filter(p=>p[2].every(rowOk)&&fxKindOk(p[0])&&(p[0]===patLast?p[0]==='andar':true));
  let x=Math.random()*ok.reduce((t,p)=>t+p[1],0);
  for(const p of ok){if((x-=p[1])<0)return p[0]}
  return 'parado';
}
function patBuild(kind){
  const steps=[];let x=px,d=dir;
  const room=(dist,back)=>{let to=x+(back?-d:d)*dist;if(to<PX0||to>PX1){d=-d;to=x+(back?-d:d)*dist}return Math.max(PX0,Math.min(PX1,to))};
  const hold=(clip,cycles)=>steps.push({clip,dur:cdur(clip,cycles),x0:x,x1:x,face:d});
  const move=(row,dist,back)=>{const clip='r'+row,to=room(dist,back);steps.push({clip,dur:Math.max(500,Math.abs(to-x)/SPEED[clip]),x0:x,x1:to,face:d});x=to};
  switch(kind){
    case 'parado':hold('r0',3);break;
    case 'alerta':hold('r14',3);break;
    case 'pose':hold('r9',3);break;
    case 'chao':hold('r28',5);break;
    case 'andar':move(5,18+Math.random()*28);break;
    case 'andarchic':move(17,18+Math.random()*28);break;
    case 'andarprov':move(8,16+Math.random()*24,true);break;
    case 'recuar':move(7,10+Math.random()*12,true);break;
    case 'correr':move(6,34+Math.random()*34);break;
    case 'correrchic':move(18,34+Math.random()*34);break;
    case 'pular':{const to=room(12);steps.push({clip:'r2',dur:cdur('r2',2),x0:x,x1:to,face:d,arc:cdur('r2'),alt:24});x=to;break}
    case 'voo':{
      steps.push({clip:'r3',dur:cdur('r3'),x0:x,x1:x,face:d,rise:28});
      const to=room(44);steps.push({clip:'r23',dur:cdur('r23',3),x0:x,x1:to,face:d,hover:28});x=to;
      steps.push({clip:'r4',dur:cdur('r4')+60,x0:x,x1:x,face:d,fall:28});
      steps.push({clip:'derruba',dur:cdur('derruba'),x0:x,x1:x,face:d});break}
    case 'chute':hold('chute',1);break;
    case 'golpe':case 'especial':case 'vitoria':case 'chamas':case 'aura':{
      const f=fxForm(),pick=l=>l[Math.floor(Math.random()*l.length)];
      // Vira para o lado com espaço para o alvo (a camada tem 192 px; os pés ficam em x*1,2).
      const face=reach=>{const feet=x*3/PETK,r=feet+reach+20<=192,l=feet-reach-20>=0;return r&&l?(Math.random()<.5?1:-1):r?1:l?-1:(feet<96?1:-1)};
      const one=(id,ms,fx,extra)=>{steps.push({clip:id,dur:ms,x0:x,x1:x,face:d,fx,clipMs:extra&&extra.clipMs||0,loopClip:!!(extra&&extra.loopClip)})};
      if(kind==='golpe'){
        const name=pick(fxPresent(f.hits)),dur=fxDuration(fxLib.meta[name]),clipLen=cdur('chicote'),reach=Math.round(HIT_REACH*FX_K);
        d=face(reach);const start=Math.max(0,PET_CLIPS.find(k=>k.id==='chicote').rows[0].ms*FX_APEX-.2*dur);
        one('chicote',Math.max(clipLen,start+dur)+250,[{name,kind:'alvo',start,dur,loop:false,reach}],{clipMs:clipLen});
      }else if(kind==='especial'){
        const combo=pick(f.specials.filter(s=>fxHas(s.hit)&&(!s.shot||fxHas(s.shot)))),clipLen=cdur('especial'),reach=Math.round(combo.reach*FX_K);
        d=face(reach);const apex=PET_CLIPS.find(k=>k.id==='especial').rows[0].ms*FX_APEX,parts=[];let hitFrom=apex;
        if(combo.shot){parts.push({name:combo.shot,kind:'proj',start:apex,dur:FX_SHOT_MS,loop:true,reach});hitFrom=apex+FX_SHOT_MS}
        const dur=fxDuration(fxLib.meta[combo.hit]),start=Math.max(0,hitFrom-combo.pico*dur);
        parts.push({name:combo.hit,kind:'alvo',start,dur,loop:false,reach});
        one('especial',Math.max(clipLen,start+dur)+250,parts,{clipMs:clipLen});
      }else if(kind==='vitoria'){
        const name=pick(fxPresent(f.celebrate)),dur=fxDuration(fxLib.meta[name]);
        one('vitoria',dur+150,[{name,kind:'ela',start:0,dur,loop:false,reach:0}],{loopClip:true});
      }else if(kind==='chamas'){
        const name=pick(fxPresent(f.burn)),dur=fxDuration(fxLib.meta[name]);
        one('chamas',dur+200,[{name,kind:'ela',start:0,dur,loop:true,reach:0}],{loopClip:true});
      }else{
        const names=pick(f.auras.map(a=>fxPresent(a)).filter(a=>a.length>0)),ms=4500+Math.random()*2500;
        one('parado',ms,names.map(name=>({name,kind:'ela',start:0,dur:ms,loop:true,reach:0})),{loopClip:true});
      }
      break}
  }
  dir=d;
  return {steps,t0:now,total:steps.reduce((t,q)=>t+q.dur,0)};
}
/** Avança a patrulha: devolve [animação, altura] e move o pet; a lista de passos vem de patBuild. */
function patrol(){
  if(!pat||now-pat.t0>=pat.total){const kind=patPick();patLast=kind;pat=patBuild(kind)}
  const t=now-pat.t0;let s=pat.steps[pat.steps.length-1],acc=0;
  for(const q of pat.steps){if(t<acc+q.dur){s=q;break}acc+=q.dur}
  const lt=Math.max(0,t-acc),p=Math.min(1,lt/s.dur),e=p*p*(3-2*p);
  px=s.x0+(s.x1-s.x0)*p;dir=face=s.face;
  let lift=0;
  if(s.arc)lift=Math.sin(Math.PI*((lt%s.arc)/s.arc))*s.alt;
  else if(s.rise)lift=s.rise*e;
  else if(s.hover)lift=s.hover+Math.sin(lt/260)*4;
  else if(s.fall)lift=s.fall*(1-p*p);
  // de costas (prévia): olha para s.face e anda para o lado oposto; x0→x1 já aponta para o lado oposto
  patCur=s.fx&&s.fx.length?{s,lt}:null;
  // golpes e especiais tocam uma vez; depois ela fica parada enquanto o efeito acaba
  if(s.clipMs&&!s.loopClip&&lt>=s.clipMs)return ['parado',lift];
  return [s.clip,lift];
}
/** Desenha as camadas dos efeitos do passo atual na camada do pet (pés dela em px*1,2, linha 101). */
function fxDraw(rows){
  if(!patCur||!fxLib)return;
  const {s,lt}=patCur,dirn=s.face>0?1:-1,fx0=px*3/PETK,fy=101;
  for(const part of s.fx){
    const meta=fxLib.meta[part.name];if(!meta)continue;
    const t=lt-part.start;
    if(part.kind==='proj'){
      if(t<0||t>=part.dur)continue;
      const k=t/part.dur;
      drawFx(pl,fxLib,part.name,fxFrame(meta,t,true),rows,fx0+dirn*(FX_SHOT_FROM+(part.reach-FX_SHOT_FROM)*k),fy-FX_SHOT_RISE,s.face<=0);
      continue;
    }
    drawFx(pl,fxLib,part.name,fxFrame(meta,t,part.loop),rows,part.kind==='alvo'?fx0+dirn*part.reach:fx0,fy,s.face>0);
  }
}
function pet(dt){
  const st=shown<0?stageOf(levelOf(S.tokens)):shown;
  if(evo){return}
  setFX(px);
  if(st===0){ps.setXp(Math.min(1,S.tokens/need(1)));ps.setFlip(false);ps.setLift(0);setFX(80);ps.tick(dt);ps.draw();return}
  if(act&&now>act.until)act=null;
  const man=S.manual!==null&&!S.sleep&&S.hearts>0?S.manual:null;
  const busy=act||food||game||S.sleep||S.ai!=='idle'||S.hearts===0||man!==null;
  let id='parado',lift=0;
  if(!busy){[id,lift]=patrol()}
  else{
    pat=null;patCur=null;face=dir;
    if(busy&&!game)tx=food?80:px;
    const mover=man!==null&&SPEED['r'+man];
    if(mover){if(px>=PX1)mdir=-1;else if(px<=PX0)mdir=1;tx=mdir>0?PX1:PX0}   // vai e volta no cais
    let walking=false;
    if(Math.abs(tx-px)>1){dir=tx>px?1:-1;px+=dir*(game?.05:mover?SPEED['r'+man]:.016)*(now-last);walking=true;if((tx-px)*dir<0)px=tx}
    face=dir;
    if(S.hearts===0)id='fraca';
    else if(act)id=ACTIONS[act.name]||'parado';
    else if(man!==null){id='r'+man;if(BACK.has(man))face=-dir;if(man===2)lift=Math.sin(Math.PI*((now%320)/320))*24;else if(man===23)lift=26+Math.sin(now/260)*4}
    else if(S.sleep)id='dormir';
    else if(walking)id=game?'correr':'andar';
    else if(S.ai==='work')id='chicote';
    else if(S.ai==='ask')id='vitoria';
    else if(S.ai==='error')id='dano';
  }
  setFX(px);ps.setFlip(face>0);ps.setLift(lift);ps.setDim(S.sleep);clip(id);
  lastId=id;lastLift=lift;
  if(now>=chatAt){if(chatAt>0&&!S.panel&&!food&&!game&&!act&&!(bubble&&now<bubble.until)&&S.hearts>0&&S.ai!=='ask')dizer(chatCat(id));chatAt=now+8000+Math.random()*16000}
  shadow(px,HALF);
  ps.tick(dt);fxDraw(['ground','behind']);ps.draw();fxDraw(['front','glow']);
}

/* ---------- cenas de nascimento e evolução (4 s cada; o nascimento dura 3,2 s) ---------- */
// intro: barras e texto (0,7 s) · cena: palco tocando · fim: faixa "NASCEU!" / "EVOLUÇÃO!" até tocar
const T_INTRO=700;
const clamp=v=>Math.max(0,Math.min(1,v));
const startEvo=(from,to)=>{evo={t0:now,from,to,step:'intro',tEnd:0};S.sleep=false;S.panel=null;food=game=act=bubble=null;parts=[];px=tx=80;clipNow='';ps.setDim(false);setFX(80);
  if(from===0)ps.resetEgg();else{ps.showForm(from-1);ps.setClip('parado')}
  say(from===0?'O ovo está chamando… toque para pular.':'Evoluindo para '+STAGES[to][0]+'… toque para pular.')};
function beginScene(){
  evo.step='cena';evo.tScene=now;
  if(evo.from===0){ps.setXp(1);ps.hatch()}else ps.evolve();
  clipNow='';
}
function stepEvo(dt){
  const e=now-evo.t0;
  if(evo.step==='intro'){ if(e>=T_INTRO)beginScene(); return }
  if(evo.step==='cena'){
    setFX(80);ps.setFlip(false);ps.tick(dt);
    if(ps.info().phase==='forma'){evo.step='fim';evo.tEnd=now;ps.setClip('parado')}
    return }
  if(evo.step==='fim'){ps.tick(dt);if(now-evo.tEnd>6000)endEvo()}
}
function skipEvo(){
  if(!evo)return;
  if(evo.step==='intro')beginScene();
  else if(evo.step==='cena'){ps.showForm(evo.to-1);evo.step='fim';evo.tEnd=now}
  else if(now-evo.tEnd>900)endEvo();
}
function endEvo(){const n=STAGES[evo.to][0];shown=evo.to;evo=null;px=tx=80;clipNow='';talk('Agora sou '+n+'!',2600);say('Evoluiu para '+n+'.')}

/* ---------- comida e minijogo ---------- */
function drawFood(){
  if(!food)return; const e=now-food.t0, k=Math.min(1,e/600);
  const mouth=px-Math.round(HALF*PETK/3)-8, x=34+(mouth-34)*k, y=60-Math.sin(k*3.14)*24+6*k;
  // quadros da comida: inteira durante o voo, depois uma mordida a cada 250 ms
  const fr=e<800?0:Math.min(5,1+Math.floor((e-800)/250));
  b.drawImage(foodImg,fr*16,food.f.row*16,16,16,Math.round(x),Math.round(y),16,16);
  if(!food.ate&&e>=700){food.ate=true;play('eat',1300)}
  if(fr>food.bites){food.bites=fr;if(fr>1)burst(mouth+12,68,'#ff9aa8',7)}
  if(e>1900){S.hearts=Math.min(4,S.hearts+food.f.hearts);S.joy=Math.min(100,S.joy+8);careGain(300+150*food.f.hearts);dizer('comer',2600);burst(px,48,'#ff5d6c',8);play('victory',1100);say('Comeu '+food.f.name+'.');food=null;host.changed()}
}
const gameMult=()=>1+Math.min(2,Math.floor(game.combo/4));
function drawGame(){
  if(!game)return;
  if(now>game.until){const sc=game.score,coins=Math.floor(sc/4);S.coins=Math.min(999,S.coins+coins);S.joy=Math.min(100,S.joy+Math.min(40,sc*3));S.energy=Math.max(0,S.energy-12);
    S.stats.games++;S.stats.best=Math.max(S.stats.best,sc);const xp=careGain(300+60*sc);talk(xp?sc+' pontos! +'+xp+' XP':sc+' pontos! Sem XP: descansando',2800,1);say('Brincadeira: '+sc+' pontos, +'+coins+' moeda(s), +'+xp+' XP.');play('victory',1400);impSay(sc<8?'Só isso? Até eu faria melhor.':sc<25?'Nada mal, humano.':'A patroa vai se orgulhar!',2800);game=null;host.changed();return}
  const prog=(now-game.t0)/GAME_MS;
  if(now>=game.next){
    if(game.fl.length<3){
      for(let t=0;t<8;t++){const X=50+Math.random()*380,Y=100+Math.random()*130;
        if(game.fl.every(f=>Math.hypot(f.x-X,f.y-Y)>95)||t===7){const gold=Math.random()<.14;game.fl.push({x:X,y:Y,born:now,life:gold?1300:2100-prog*600,gold});imp.fx=X+(X<240?70:-70);imp.fy=Math.max(128,Math.min(215,Y-30));imp.flyUntil=now+650;if(gold)impSay('Dourada! Pega!',1200);break}}}
    game.next=now+780-330*prog+Math.random()*140}
  game.fl=game.fl.filter(f=>{if(now-f.born>=f.life){game.combo=0;return false}return true});
  game.fl.forEach((f,i)=>{
    const age=now-f.born,left=f.life-age,k=1.4*Math.min(1,.35+age/230);
    if(left<450&&Math.floor(now/80)%2)return;   // pisca antes de apagar
    flame(Math.round(f.x/3),Math.round(f.y/3)+6,k,i*3,true,f.gold);
    b.strokeStyle=f.gold?'#ffe27a':'rgba(255,210,170,.8)';b.lineWidth=1;b.beginPath();b.arc(f.x/3,f.y/3-3,13,-Math.PI/2,-Math.PI/2+Math.PI*2*(left/f.life));b.stroke()});
  game.pops=game.pops.filter(p=>now-p.t0<700);
}
/** Toque na chama mais perto (raio de 42 px na tela de 480x320). */
function gameTap(x,y){
  let bi=-1,bd=42;game.fl.forEach((f,i)=>{const d=Math.hypot(f.x-x,f.y-y);if(d<bd){bd=d;bi=i}});
  if(bi<0)return;
  const f=game.fl.splice(bi,1)[0],m=gameMult(),pts=(f.gold?3:1)*m;
  game.score+=pts;game.combo++;
  burst(f.x/3,f.y/3,f.gold?'#ffe27a':'#ff9aa8',f.gold?20:12);
  game.pops.push({x:f.x,y:f.y,t0:now,txt:'+'+pts,gold:f.gold});
  tx=Math.max(40,Math.min(116,f.x/3));play('chicote',380);impReact(420);
}

/* ---------- Imp: o mascote que voa perto dela (Hell Asset Pack; imp.png gerado por tools/gen_imp.py, fora do Git) ---------- */
const IMP=img(new URL('./pets/imp.png',document.baseURI).href);
const IMPS=[{w:36,h:24,n:10,y:0},{w:36,h:24,n:5,y:24},{w:39,h:31,n:5,y:48}];   // voo, zombar, alerta
const imp={x:330,y:150,wx:0,wy:0,fx:0,fy:0,right:false,sticky:false,taps:0,wanderAt:0,reactFrom:0,reactUntil:0,flyUntil:0,bubUntil:0,nextChat:0,tapT0:0,bub:''};
const IMP_IDLE=['Queria só um cantinho quente.','Já olhou seus agentes, humano?','Fiquei de guarda. Não dormi.','Nada de fogo na minha cauda!','A patroa só finge ser brava.','Eu cuido dela. Ela nega.','Isso aqui é território meu.'];
const IMP_HUNGER=['A patroa tá com fome, humano!','Comida! Ela está fraquinha!','Alimenta ela, senão eu viro lanche.'];
const IMP_SLEEP=['Shhh… ela está dormindo.','Eu fico de guarda. Zzz…','Nem respira alto, humano.'];
const IMP_WORK=['Os agentes estão trabalhando!','Tudo sob controle. Quase.','Quem tem agente não tem tédio.'];
const IMP_EGG=['Esse ovo tá quentinho… eu vigio.','Não quebra o ovo, humano!'];
const IMP_TOUCH=['Ei! Mão no chifre não!','Cócegas! Ha ha ha!','Sou mascote, não brinquedo.','Quer apanhar, humano?','De novo? Eu cobro por toque.'];
const pick=(a:string[])=>a[Math.floor(Math.random()*a.length)];
function impSay(m:string,ms:number){imp.bub=m;imp.bubUntil=now+ms;imp.sticky=false;chatAt=Math.max(chatAt,now+ms+1000)}
function impReact(ms:number){imp.reactFrom=now;imp.reactUntil=now+ms}
function impChat(){
  impSay(S.sleep?pick(IMP_SLEEP):isEgg()?pick(IMP_EGG):S.hearts<=1&&Math.random()<.5?pick(IMP_HUNGER):S.ai==='work'&&Math.random()<.5?pick(IMP_WORK):pick(IMP_IDLE),3400)}
function impTouch(){
  if(imp.sticky){host.agent();return}
  if(now-imp.tapT0>6000)imp.taps=0;
  if(imp.taps===0)imp.tapT0=now;
  imp.taps++;impReact(950);
  if(imp.taps>=5){impSay('Para! Eu mordo… acho.',2200);imp.taps=0}else impSay(pick(IMP_TOUCH),2200);
}
function impStep(dt:number){
  const her=px*3,side=her<240?1:-1,alert=!game&&!S.sleep&&(S.ai==='ask'||S.ai==='error');
  let tx2,ty2;
  if(game){if(now<imp.flyUntil){tx2=imp.fx;ty2=imp.fy}else{tx2=410;ty2=128}}
  else if(S.sleep){tx2=her+(dir>0?1:-1)*100;ty2=195}
  else if(alert){tx2=her+side*120;ty2=118}
  else{
    if(now>=imp.wanderAt){imp.wx=Math.floor(Math.random()*61)-30;imp.wy=Math.floor(Math.random()*41)-20;imp.wanderAt=now+3000+Math.random()*3000}
    tx2=her+side*125+imp.wx;ty2=140+imp.wy;
  }
  tx2=Math.max(54,Math.min(426,tx2));
  const k=1-Math.exp(-dt/260),dx=tx2-imp.x;
  imp.x+=dx*k;imp.y+=(ty2-imp.y)*k;
  imp.right=Math.abs(dx)>12?dx>0:her>imp.x;
  if(alert){imp.bub=S.ai==='ask'?'Tem agente chamando!':'Agente com erro!';imp.bubUntil=now+1e8;imp.sticky=true}
  else if(imp.sticky){imp.sticky=false;imp.bub=''}
  if(imp.bub&&!imp.sticky&&now>=imp.bubUntil)imp.bub='';
  if(now>=imp.nextChat){
    const sheTalks=!!bubble&&now<bubble.until;
    if(imp.nextChat===0)imp.nextChat=now+10000+Math.random()*15000;
    else if(sheTalks||S.panel||food||game||imp.bub)imp.nextChat=now+2500;
    else{impChat();imp.nextChat=now+20000+Math.random()*30000}
  }
}
function drawImp(){
  const react=now<imp.reactUntil,alert=imp.sticky,si=react?1:alert?2:0,d=IMPS[si];
  const fr=react?Math.floor((now-imp.reactFrom)/80)%d.n:alert?Math.floor(now/110)%d.n:Math.floor(now/(S.sleep?220:90))%d.n;
  const bob=Math.sin(now/420)*(alert?6:4),cx=Math.round(imp.x),cy=Math.round(imp.y+bob),W=d.w*3,H=d.h*3;
  if(IMP.complete&&IMP.naturalWidth){
    const sm=g.imageSmoothingEnabled;g.imageSmoothingEnabled=false;g.save();g.translate(cx,cy);if(imp.right)g.scale(-1,1);   // a folha olha para a esquerda
    if(S.sleep)g.filter='brightness(.68) saturate(.9)';
    g.drawImage(IMP,fr*d.w,d.y,d.w,d.h,-W/2,-H/2,W,H);g.restore();g.imageSmoothingEnabled=sm}
  if(!game)zone(cx-W/2-6,cy-H/2-6,W+12,H+12,impTouch,'Imp');
  if(imp.bub){
    g.font='700 12px '+SERIF;const tw=g.measureText(imp.bub).width,bw=tw+30,bh=28;
    const bx=Math.max(6,Math.min(474-bw,cx-bw/2)),by=game?Math.min(cy+H/2+8,280):Math.max(58,Math.min(250,cy-H/2-40)),tx3=Math.max(bx+14,Math.min(bx+bw-14,cx));
    g.fillStyle='rgba(0,0,0,.35)';g.fillRect(bx+3,by+4,bw,bh);
    panel(bx,by,bw,bh,false,'#2a1014');
    if(!game){    g.fillStyle=G;g.beginPath();g.moveTo(tx3-9,by+bh-2);g.lineTo(tx3+9,by+bh-2);g.lineTo(tx3,by+bh+9);g.closePath();g.fill();
    g.fillStyle='#2a1014';g.beginPath();g.moveTo(tx3-7,by+bh-2);g.lineTo(tx3+7,by+bh-2);g.lineTo(tx3,by+bh+6);g.closePath();g.fill();}
    text(imp.bub,bx+bw/2,by+bh/2+1,12,'#ffd9b0','center',true);
    if(imp.sticky)zone(bx,by-6,bw,bh+16,()=>host.agent(),imp.bub);
  }
}

/* ---------- interface (480x320) ---------- */
let zones=[];
const zone=(x,y,w,h,fn,label)=>zones.push({x,y,w,h,fn,label});
const G='#d9a441',GL='#f3d58a',EM='#35d07f',IV='#f1e3c4',MUTE='#9c9176';
const path=(x,y,w,h,c)=>{g.beginPath();g.moveTo(x+c,y);g.lineTo(x+w-c,y);g.lineTo(x+w-c,y+c/2);g.lineTo(x+w,y+c/2);g.lineTo(x+w,y+h-c/2);g.lineTo(x+w-c,y+h-c/2);g.lineTo(x+w-c,y+h);g.lineTo(x+c,y+h);g.lineTo(x+c,y+h-c/2);g.lineTo(x,y+h-c/2);g.lineTo(x,y+c/2);g.lineTo(x+c,y+c/2);g.closePath()};
// moldura de cantos recortados, como no conceito
const panel=(x,y,w,h,on=false,fill='rgba(10,17,13,.93)')=>{path(x,y,w,h,8);g.fillStyle=on?'rgba(28,70,48,.97)':fill;g.fill();g.lineWidth=2;g.strokeStyle=on?GL:G;g.stroke();
  path(x+4,y+4,w-8,h-8,5);g.lineWidth=1;g.strokeStyle=on?'#35d07f77':'#d9a44140';g.stroke()};
const box=(x,y,w,h,r,fill)=>{g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill()};
const text=(m,x,y,size=13,col=IV,align='center',serif=false)=>{g.font='700 '+size+'px '+(serif?SERIF:'system-ui,sans-serif');g.fillStyle=col;g.textAlign=align;g.textBaseline='middle';g.fillText(m,x,y)};
const gem=(x,y,r,on=true)=>{g.beginPath();g.moveTo(x,y-r);g.lineTo(x+r*.75,y);g.lineTo(x,y+r);g.lineTo(x-r*.75,y);g.closePath();g.fillStyle=on?EM:'#223028';g.fill();g.lineWidth=1.5;g.strokeStyle=on?GL:'#6a5a34';g.stroke();if(on){g.fillStyle='#d8ffd0';g.fillRect(x-1,y-r*.5,2,r*.45)}};
const heart=(x,y,on)=>{const M=['.##.##.','#######','#######','.#####.','..###..','...#...'];M.forEach((r,j)=>[...r].forEach((v,i)=>{if(v==='#'){g.fillStyle=on?(j<2&&i<3?'#b8ffd0':EM):'#ffffff24';g.fillRect(x+i*2.5,y+j*2.5,2.5,2.5)}}))};
function icon(kind,x,y,k=1){g.save();g.translate(x,y);g.scale(k,k);icon0(kind,0,0);g.restore()}
function icon0(kind,x,y){
  g.fillStyle=GL;g.strokeStyle=GL;g.lineWidth=2;
  if(kind==='enseada'){g.beginPath();g.moveTo(x-12,y+2);g.lineTo(x+12,y+2);g.quadraticCurveTo(x,y+16,x-12,y+2);g.fill();g.fillStyle=EM;g.beginPath();g.moveTo(x,y-11);g.quadraticCurveTo(x+7,y-3,x,y);g.quadraticCurveTo(x-7,y-3,x,y-11);g.fill()}
  else if(kind==='comer'){g.drawImage(foodImg,0,0,16,16,x-16,y-16,32,32)}
  else if(kind==='brincar'){g.fillStyle='#e0345a';g.beginPath();g.moveTo(x,y-11);g.quadraticCurveTo(x+10,y+1,x+6,y+8);g.quadraticCurveTo(x,y+13,x-6,y+8);g.quadraticCurveTo(x-10,y+1,x,y-11);g.fill();g.fillStyle='#ffd9b0';g.fillRect(x-2,y+1,4,6)}
  else if(kind==='acoes'){g.fillStyle=GL;g.beginPath();g.moveTo(x,y-12);g.quadraticCurveTo(x+2,y-2,x+12,y);g.quadraticCurveTo(x+2,y+2,x,y+12);g.quadraticCurveTo(x-2,y+2,x-12,y);g.quadraticCurveTo(x-2,y-2,x,y-12);g.fill();g.fillStyle=EM;g.fillRect(x+7,y-11,3,3);g.fillRect(x-10,y+8,3,3)}
  else if(kind==='dormir'){g.beginPath();g.arc(x,y,9,.6,4.9);g.quadraticCurveTo(x-1,y,x+8,y+5);g.fill()}
  else gem(x,y,12);
}
function bar(x,y,label,v){box(x,y,104,15,3,'rgba(10,17,13,.85)');text(label,x+7,y+8,10,IV,'left');for(let i=0;i<5;i++){g.fillStyle=v>i*20+5?EM:'#ffffff20';g.fillRect(x+52+i*10,y+4,8,7)}}
function frameScreen(){
  g.strokeStyle=G;g.lineWidth=2;g.strokeRect(3,3,474,314);
  [[3,3,1,1],[477,3,-1,1],[3,317,1,-1],[477,317,-1,-1]].forEach(([x,y,sx,sy])=>{g.fillStyle=GL;g.fillRect(x-1+(sx<0?-16:0),y-1+(sy<0?-3:0),18,4);g.fillRect(x-1+(sx<0?-3:0),y-1+(sy<0?-16:0),4,18);g.fillRect(x+7*sx-2,y+7*sy-2,4,4)});
}
function notch(){
  const L=levelOf(S.tokens), st=stageOf(L), lo=L?need(L):0, hi=need(L+1);
  g.beginPath();g.moveTo(132,0);g.lineTo(140,8);g.lineTo(140,38);g.quadraticCurveTo(140,52,156,52);g.lineTo(324,52);g.quadraticCurveTo(340,52,340,38);g.lineTo(340,8);g.lineTo(348,0);g.closePath();
  g.fillStyle='#060706';g.fill();g.strokeStyle=G;g.lineWidth=2;g.stroke();
  text('TOKIBI',240,15,18,GL,'center',true);
  gem(188,15,5);gem(292,15,5);
  text(STAGES[st][0]+(L?'  ·  nível '+L:''),240,32,11,IV);
  box(176,41,128,4,2,'#ffffff1e');box(176,41,Math.max(3,128*(S.tokens-lo)/(hi-lo)),4,2,EM);
}
function cinematicUi(){
  const e=now-evo.t0, h=clamp(e/600)*34, hatch=evo.from===0;
  g.fillStyle='#030403';g.fillRect(0,0,480,h);g.fillRect(0,320-h,480,h);g.fillStyle=G;g.fillRect(0,h,480,2);g.fillRect(0,318-h,480,2);
  if(evo.step!=='fim'){
    const msg=evo.step==='intro'?(hatch?'O ovo está chamando…':'Algo está mudando…'):hatch?'O coração desperta':'A evolução desperta';
    text(msg,240,304,15,GL,'center',true);text('toque para pular',466,17,10,MUTE,'right');
  }else{
    const t=now-evo.tEnd, k=clamp((t-150)/450), pop=1+(1-k)*.9;
    if(k>0){g.save();g.globalAlpha=k;g.translate(240,62);g.scale(pop,pop);g.shadowColor='#e0345a';g.shadowBlur=16;text(hatch?'NASCEU!':'EVOLUÇÃO!',0,0,32,GL,'center',true);g.restore()}
    if(t>700){panel(96,262,288,52,false,'rgba(8,14,10,.96)');
      text(STAGES[evo.from][0]+'  ➜  '+STAGES[evo.to][0],240,278,15,IV,'center',true);
      for(let i=0;i<STAGES.length;i++){const on=i<=evo.to,late=i===evo.to?clamp((t-1200)/300):1;gem(180+i*24,298,i===evo.to?6+3*(1-late)+1:6,on&&late>0)}}
    if(t>1500)text('toque para continuar',466,17,10,MUTE,'right');
  }
  zones=[];zone(0,0,480,320,skipEvo,'pular');
}
function ui(){
  zones=[];
  if(evo){cinematicUi();frameScreen();return}
  const L=levelOf(S.tokens), st=stageOf(L), lo=L?need(L):0, hi=need(L+1);
  zone(px*3-80,100,170,160,tapPet,'pet');
  frameScreen();notch();
  zone(132,0,216,52,()=>{S.tab=0;toggle('perfil')},'perfil');
  panel(10,10,108,28);for(let i=0;i<4;i++)heart(21+i*22,17,i<S.hearts);
  bar(12,42,'Alegria',S.joy);bar(12,60,'Energia',S.energy);
  panel(392,10,78,28);g.fillStyle=GL;g.beginPath();g.arc(408,24,7,0,7);g.fill();g.fillStyle='#8a6420';g.fillRect(406,20,4,8);text(S.coins,458,25,14,GL,'right');
  const chip={work:[link.work+' trabalhando',EM],ask:[link.wait+' esperando você',GL],error:[link.error+' com erro','#ff7b6b']}[S.ai];
  zone(344,38,132,32,()=>host.agent(),'agentes');
  box(352,42,118,18,3,'rgba(10,17,13,.85)');g.fillStyle=chip?chip[1]:EM;g.beginPath();g.arc(362,51,3.5,0,7);g.fill();text(chip?chip[0]:'Conectado',371,52,10,chip?chip[1]:IV,'left');
  const items=[['enseada','Enseada',()=>host.agents()],['comer','Comer',()=>toggle('food')],['brincar','Brincar',startGame],['dormir',S.sleep?'Acordar':'Dormir',toggleSleep],['acoes','Ações',()=>toggle('acoes')],['evo','Evolução',()=>toggle('evo')]];
  items.forEach(([k,label,fn],i)=>{const x=7+i*78,on=(k==='comer'&&S.panel==='food')||(k==='evo'&&S.panel==='evo')||(k==='acoes'&&(S.panel==='acoes'||S.manual!==null))||(k==='brincar'&&!!game)||(k==='dormir'&&S.sleep);
    panel(x,264,76,47,on);icon(k,x+38,282,.78);text(label,x+38,303,11,on?GL:IV,'center',true);zone(x,264,76,47,fn,label);
    if(k==='enseada'&&link.wait){g.fillStyle=GL;g.beginPath();g.arc(x+68,267,9,0,7);g.fill();text(link.wait,x+68,268,11,'#14201a')}});
  if(S.panel==='food'){
    panel(10,160,460,98);
    fruits.forEach((f,i)=>{const x=18+i*74,y=168,can=S.coins>=f.cost;
      panel(x,y,70,82,false,'rgba(22,40,29,.95)');
      g.fillStyle='rgba(0,0,0,.31)';g.fillRect(x+9,y+4,52,50);
      g.drawImage(foodImg,0,f.row*16,16,16,x+11,y+5,48,48);
      text('♥'.repeat(f.hearts),x+35,y+60,10,'#35d07f');
      g.fillStyle='rgba(0,0,0,.47)';g.fillRect(x+13,y+65,44,15);
      g.fillStyle=can?GL:'#6f6550';g.beginPath();g.arc(x+23,y+72,4,0,Math.PI*2);g.fill();
      text(String(f.cost),x+37,y+73,11,can?GL:'#8a5a5a');
      if(!can){g.fillStyle='rgba(0,0,0,.39)';g.fillRect(x+3,y+3,64,76)}
      zone(x,y,70,82,()=>feed(f),f.name)});
  }
  if(S.panel==='acoes'){
    zone(0,0,480,320,()=>S.panel=null,'fechar');
    panel(10,56,460,204,false,'rgba(8,14,10,.97)');text('Ações',26,76,18,GL,'left',true);text('✕',452,76,15,MUTE);
    panel(112,64,150,24,S.manual===null);text('Automático',187,76,11,S.manual===null?GL:IV,'center',true);zone(112,64,150,24,()=>pickAcao('auto'),'Automático');
    panel(270,64,150,24,false);text('Roupa: '+(S.outfit==='sem'?'Sem sutiã':'Coberta'),345,76,11,IV,'center',true);
    zone(270,64,150,24,()=>{setOutfit(S.outfit==='sem'?'cob':'sem');say('Versão: '+(S.outfit==='sem'?'Sem sutiã':'Coberta')+(humanForm()?' (vale a partir da Humana Diaba).':'.'))},'Versão');
    FAVORITAS.forEach(([row,label],i)=>{const x=22+(i%4)*112,y=100+Math.floor(i/4)*68,on=S.manual===row,na=!rowOk(row);
      panel(x,y,104,60,on,'rgba(22,40,29,.9)');text(label,x+52,y+31,13,na?'#6f6550':on?GL:IV,'center',true);
      zone(x,y,104,60,()=>pickAcao(row),label)});
    if(S.manual!==null)text('Repete até você voltar ao Automático.',240,246,10.5,MUTE);
  }
  if(S.panel==='evo'){
    zone(0,0,480,320,()=>S.panel=null,'fechar');
    panel(10,56,460,204,false,'rgba(8,14,10,.97)');text('Caminho da Evolução',240,76,18,GL,'center',true);if(S.streak)text('Sequência: '+S.streak+' dia(s)',24,76,11,GL,'left');text('✕',452,76,15,MUTE);
    STAGES.forEach(([n,lv],i)=>{const x=18+i*74,cur=i===st,seen=i<=st;
      panel(x,92,72,114,cur,'rgba(22,40,29,.9)');
      g.save();if(!seen)g.filter='brightness(0) invert(.22)';
      if(i===0){ // ovo: o coração pulsante do Bloodmoon (quadro de batida cheia)
        const hb=assets.fx.heartbeat.behind;if(hb.complete)g.drawImage(hb,5*128+30,23,68,78,x+2,98,68,78)}
      else{const sh=assets.sheets[PET_LEVELS[i-1].form];if(sh.complete)g.drawImage(sh,0,0,156,72,x+36-78,166-71,156,72)}
      g.restore();
      text(n.length>14?'Humana Diaba':n,x+36,180,n.length>8?9:11,seen?IV:MUTE,'center',true);
      if(n.length>14)text('(Morena)',x+36,191,8.5,seen?IV:MUTE,'center',true);
      text(lv?'nível '+lv:'início',x+36,n.length>14?200:193,9.5,MUTE);
      gem(x+36,n.length>14?214:210,5,seen)});
    const nxt=st<LAST?STAGES[st+1]:null;
    text(S.tokens.toLocaleString('pt-BR')+' XP  ·  '+(nxt?'faltam '+(need(nxt[1])-S.tokens).toLocaleString('pt-BR')+' para '+nxt[0]+' (nível '+nxt[1]+')':'forma final'),240,235,11.5);
    text('toque para fechar',240,250,9.5,MUTE);
  }
  if(S.panel==='perfil'){
    zone(0,0,480,320,()=>S.panel=null,'fechar');
    panel(10,56,460,204,false,'rgba(8,14,10,.97)');
    panel(22,62,92,24,S.tab===0);panel(120,62,92,24,S.tab===1);
    zone(22,62,92,24,()=>{S.tab=0},'Perfil');zone(120,62,92,24,()=>{S.tab=1},'Marcos');
    text('Perfil',68,74,13,S.tab===0?GL:IV,'center',true);text('Marcos',166,74,13,S.tab===1?GL:IV,'center',true);text('✕',452,74,15,MUTE);
    const done=MARKS.map(m=>m[1]());
    if(S.tab===1){
      text(done.filter(Boolean).length+'/'+MARKS.length,440,74,13,GL,'right',true);
      MARKS.forEach(([n],i)=>{const x=22+Math.floor(i/5)*226,y=94+(i%5)*32;
        panel(x,y,216,28,done[i],'rgba(14,24,18,.9)');gem(x+16,y+14,6,done[i]);text(n,x+32,y+15,13,done[i]?GL:MUTE,'left',true)});
    }else{
      panel(22,94,136,136,false,'rgba(14,24,18,.94)');
      if(st===0){const hb=assets.fx.heartbeat.behind;if(hb.complete)g.drawImage(hb,5*128+30,23,68,78,36,102,108,125)}
      else{const im=PORT[['','humana','diaba','diaba','roxa','vermelha'][st]];
        if(im&&im.complete&&im.naturalWidth){const sm=g.imageSmoothingEnabled;g.imageSmoothingEnabled=false;g.drawImage(im,26,98,128,128);g.imageSmoothingEnabled=sm}}
      text(['Ovo','Humana','Humana Diaba','Morena','Diaba Roxa','Diaba Vermelha'][st],90,244,13,IV,'center',true);
      text('Succubus',176,102,20,GL,'left',true);text(L?'nível '+L:'ainda no ovo',458,102,14,IV,'right',true);
      box(176,120,282,6,3,'#ffffff1e');box(176,120,Math.max(3,282*(S.tokens-lo)/(hi-lo)),6,3,EM);
      text(S.tokens.toLocaleString('pt-BR')+' XP  ·  faltam '+Math.max(0,hi-S.tokens).toLocaleString('pt-BR'),176,136,12,IV,'left');
      const m=S.stats.min,ST=S.stats;
      [['Corações: '+S.hearts+'/4',176,154],['Moedas: '+S.coins,176,172],['Juntos: '+Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m',176,190],
       ['Sequência: '+(S.streak||'-'),322,154],['Recorde: '+ST.best+' pts',322,172],['Refeições: '+ST.meals,322,190]].forEach(([t,x,y])=>text(t as string,x as number,y as number,12,IV,'left'));
      box(176,202,282,1,0,G);
      BIO[st].forEach((l,i)=>text(l,176,213+i*15,12,MUTE,'left'));
    }
  }
  if(!S.panel)drawImp();
  const msg=S.hearts===0?'Estou fraca… comida?':bubble&&now<bubble.until?bubble.m:S.sleep?null:null;
  if(msg&&!S.panel&&!game){
    // balão da Succubus: marfim com borda dourada, sombra, coração carmesim e cauda apontando para ela
    g.font='700 12px '+SERIF;const tw=g.measureText(msg).width,w=tw+50,bx=Math.max(6,Math.min(474-w,px*3-w/2));
    const deitada=S.sleep||/^(fraca|derruba|r1[0-3]|r19|r2[0-2]|r28)$/.test(lastId);
    const top=deitada?FEET_Y*3-46:FEET_Y*3-HEIGHT*PETK-lastLift*PETK;
    const by=Math.max(70,Math.min(205,top-42))+Math.round(Math.sin(now/320)*1.5),tx=Math.max(bx+18,Math.min(bx+w-18,px*3));
    g.fillStyle='rgba(0,0,0,.35)';g.fillRect(bx+3,by+4,w,28);
    panel(bx,by,w,28,false,'rgba(241,227,196,1)');
    // cauda: triângulo dourado com miolo de marfim, emendado na borda de baixo
    g.fillStyle=G;g.beginPath();g.moveTo(tx-10,by+26);g.lineTo(tx+10,by+26);g.lineTo(tx,by+37);g.closePath();g.fill();
    g.fillStyle='rgba(241,227,196,1)';g.beginPath();g.moveTo(tx-8,by+26);g.lineTo(tx+8,by+26);g.lineTo(tx,by+34);g.closePath();g.fill();
    const emo=S.hearts===0?9:bubble&&now<bubble.until?bubble.e:S.ai==='ask'?0:-1;
    if(emo>=0&&joyOk){const sm=g.imageSmoothingEnabled;g.imageSmoothingEnabled=false;g.drawImage(JOY,emo*16,0,16,16,bx+9,by+6,16,16);g.imageSmoothingEnabled=sm}
    else if(emo>=0)EMO[emo].forEach((r,j)=>{for(let i=0;i<9;i++){const c=r[i];if(c!=='.'){g.fillStyle=EMO_PAL[c];g.fillRect(bx+8+i*2,by+5+j*2,2,2)}}});
    else text('♥',bx+17,by+15,11,'#c4223e','center',true);
    text(msg,bx+30+(w-38)/2,by+15,12,'#14201a','center',true);
  }
  // Zzz: só depois de deitada (o clipe leva 1570 ms até o respiro) e no ritmo da respiração (a cada 1800 ms): em cada respiro
  // sai uma sequência z-Z-Z da cabeça, que cresce, sobe, balança e some devagar.
  if(!S.sleep)sleepT0=0;else if(!sleepT0)sleepT0=now;
  if(S.sleep&&sleepT0&&!S.panel){const t=now-sleepT0-1570;
    if(t>0){const sd=dir>0?-1:1,hx=px*3+sd*66;
      [[0,'z',14],[450,'Z',20],[900,'Z',28]].forEach(([off,ch,sz])=>{
        if(t<off)return;const m=(t-off)%1800;if(m>=1500)return;
        const u=m/1500,a=Math.pow(Math.sin(Math.PI*u),.7);if(a<.12)return;
        g.globalAlpha=a;text(ch,hx+sd*(u*30+Math.sin(u*6.3+off/300)*5),222-u*54,sz,'#ddf0ff','center',true);g.globalAlpha=1})}}
  if(game){panel(150,58,180,34);const m=gameMult();text('Pontos '+game.score+(m>1?'  x'+m:''),240,70,12,GL);
    box(160,82,160,5,2,'#ffffff1e');box(160,82,Math.max(3,160*Math.max(0,(game.until-now)/GAME_MS)),5,2,m>1?'#ffd45c':EM);
    game.pops.forEach(p=>{const u=(now-p.t0)/700;g.globalAlpha=1-u*u;text(p.txt,p.x,p.y-24-u*30,p.gold?20:16,p.gold?'#ffe27a':'#fff0d0','center',true);g.globalAlpha=1})}
}

/* ---------- perfil: historinha e marcos ---------- */
const BIO=[
  ['Um ovo morno pulsa no cais do lago.','Cuide dele: algo lá dentro já ouve','a sua voz.'],
  ['Acordou no cais sem lembrar de nada.','Curiosa, observa os diabretes e','aprende tudo com você.'],
  ['Os primeiros chifres apareceram.','Ela finge não ligar, mas já vigia','seus agentes como dona da enseada.'],
  ['A pele tomou a cor das brasas e a','língua ficou afiada. Cuida do cais','e dos diabretes, do jeito dela.'],
  ['A luz do lago a tingiu de violeta.','Misteriosa, só fala quando quer e','sabe quando um agente precisa.'],
  ['Forma final, carmesim como o lago.','Dona da enseada, protege seus','diabretes e lembra de quem cuidou.']];
const MARKS:[string,()=>boolean][]=[
  ['Despertar',()=>maxLv()>=1],['Primeira refeição',()=>S.stats.meals>=1],['Hora de brincar',()=>S.stats.games>=1],
  ['20 pontos no Brincar',()=>S.stats.best>=20],['1 hora juntos',()=>S.stats.min>=60],['10 horas juntos',()=>S.stats.min>=600],
  ['Sequência de 3 dias',()=>S.stats.bestStreak>=3],['Nível 10',()=>maxLv()>=10],['Nível 20',()=>maxLv()>=20],['Nível 40',()=>maxLv()>=40]];

/* ---------- ações ---------- */
const isEgg=()=>levelOf(S.tokens)===0;
const blocked=()=>{if(evo)return true;if(isEgg()){say('O coração desperta com 50 mil de XP.');wob=now+500;return true}return false};
function toggle(p){if(p==='food'&&blocked())return;S.panel=S.panel===p?null:p;if(p==='food')S.sleep=false}
function feed(f){
  if(food||blocked())return;
  if(S.hearts>=4){talk('Estou cheia!');S.panel=null;return}
  if(S.coins<f.cost){say('Moedas insuficientes. Elas vêm do tempo, dos jogos e dos tokens.');talk('Sem moedas…');return}
  S.coins-=f.cost;S.stats.meals++;S.panel=null;S.sleep=false;S.manual=null;game=null;food={f,t0:now,bites:0};
}
const GAME_MS=12000;
/* Caça-chamas: chamas aparecem (uma a três por vez), ficam ~2 s e somem; tocar rende ponto (dourada = 3). Acertos seguidos
   dão combo (x2 a cada 4, até x3); deixar uma chama apagar zera o combo. Fica mais rápido até o fim. */
function startGame(){
  if(blocked())return;
  if(S.hearts===0){say('Alimente antes de brincar.');return}
  if(S.energy<12){talk('Tô com sono…');return}
  S.panel=null;S.sleep=false;S.manual=null;food=null;bubble=null;game={t0:now,until:now+GAME_MS,score:0,combo:0,next:now+400,fl:[],pops:[]};impSay('Eu acendo, você pega!',2000);
}
function pickAcao(k){
  if(blocked())return;
  if(k==='auto'){S.manual=null;S.panel=null;say('Automático: ela patrulha o cais sozinha.');return}
  const a=CATALOGO.find(c=>c[0]===k);
  if(!rowOk(k)){say('Essa ação só existe nas formas diabas.');talk('Ainda não consigo…');return}
  S.panel=null;
  if(S.hearts===0){say('Alimente antes de pedir ações.');talk('Estou fraca…');return}
  S.manual=k;S.sleep=false;food=game=act=null;bubble=null;clipNow='';
  say('Ação: '+a[1].replace('|',' ')+'. Volte ao Automático em Ações.');
}
function wakeBonus(){if(sleepFrom<60&&S.energy>=90){sleepFrom=100;const xp=careGain(800);if(xp)talk('Descansei! +'+xp+' XP')}}
function toggleSleep(){if(blocked())return;S.sleep=!S.sleep;if(S.sleep){S.manual=null;sleepFrom=S.energy}else setTimeout(wakeBonus,0);S.panel=null;bubble=null;food=game=act=null;if(!S.sleep&&!isEgg())play('wake',1650);say(S.sleep?'Dormindo: a energia volta aos poucos.':'Acordou.')}
function tapPet(){
  if(isEgg()){wob=now+600;careGain(10);say('O coração pulsa. Desperta com 50 mil de XP.');return}
  if(evo||food||S.hearts===0)return;
  if(S.sleep){S.sleep=false;play('wake',1650);talk('Bom dia!');wakeBonus();return}
  play('victory',900);S.joy=Math.min(100,S.joy+4);careGain(10);burst(px,46,'#ff5d6c',8);
}
c.addEventListener('click',e=>{
  const r=c.getBoundingClientRect(),x=(e.clientX-r.left)*480/r.width,y=(e.clientY-r.top)*320/r.height;
  if(game){gameTap(x,y);return}
  for(let i=zones.length-1;i>=0;i--){const z=zones[i];if(x>=z.x&&x<=z.x+z.w&&y>=z.y&&y<=z.y+z.h){z.fn();host.changed();return}}
  S.panel=null;
});
c.addEventListener('keydown',e=>{if(evo){skipEvo();return}({1:()=>toggle('food'),2:startGame,3:toggleSleep,4:()=>toggle('acoes'),5:()=>toggle('evo')}[e.key]||(()=>{}))()});

const SIM={
  tokens:()=>addTokens(20000),
  fed:()=>{S.hearts=Math.max(0,S.hearts-1);S.joy=Math.max(0,S.joy-20);say('12 horas sem uso: o pet perdeu 1 coração.')},
  // O atalho só avança fases; na última, conserva o XP e o estado sincronizados com a placa.
  next:()=>{const st=stageOf(levelOf(S.tokens));if(st===LAST){say('A Succubus já está na última forma.');return}addTokens(need(STAGES[st+1][1])-S.tokens)},
  replay:()=>{const st=stageOf(levelOf(S.tokens));if(st)startEvo(st-1,st);else say('Ainda é um ovo.')},
  sky:()=>{S.scene=(S.scene+1)%3;say(['Luar','Entardecer','Alvorada'][S.scene])}
};
window.PetDeck={canvas:c,host,
  sim:k=>{if(!evo)SIM[k]()},
  feed:n=>{if(n>0)addTokens(n)},
  sync:v=>{link=v;S.ai=v.wait?'ask':v.work?'work':v.error?'error':'idle'},
  info:()=>{const L=levelOf(S.tokens);return{name:'Succubus',level:L,stage:STAGES[stageOf(L)][0],hearts:S.hearts,joy:Math.round(S.joy),energy:Math.round(S.energy),coins:S.coins,tokens:S.tokens,next:need(L+1),base:L?need(L):0}},
  /** Gancho de teste: estado interno legível pelo Playwright. */
  debug:()=>({imp:{x:imp.x,y:imp.y,bub:imp.bub,sticky:imp.sticky},evo:evo&&{from:evo.from,to:evo.to,step:evo.step},phase:ps.info().phase,shown,clip:clipNow,tokens:S.tokens,px,game:game&&{score:game.score,combo:game.combo,fl:game.fl.map(f=>[f.x,f.y,f.gold])}})
};

let on=false;
function loop(time){
  last=now||time;now=time;const dt=Math.min(100,now-last);
  if(now-saveAt>5000){saveAt=now;persist()}
  if(S.sleep)S.energy=Math.min(100,S.energy+dt*.006);
  care=Math.min(6000,care+dt*7/60000);impStep(dt);
  if(!S.sleep&&(isEgg()||S.hearts>0)){compMs+=dt;coinMs+=dt;
    if(compMs>=60000){compMs-=60000;S.stats.min++;xpUp(20);streakCheck()}
    if(coinMs>=900000){coinMs-=900000;S.coins=Math.min(999,S.coins+1)}}
  if(pending&&!evo&&!game&&!food&&c.isConnected){const p=pending,next=p.from+1;pending=next<p.to?{from:next,to:p.to}:null;startEvo(p.from,next)}
  applyStage();
  if(evo)stepEvo(dt);
  b=b0; scene(); pl.clearRect(0,0,192,128);
  if(evo){setFX(80);if(evo.from>0&&ps.info().phase!=='evolucao')shadow(80,HALF);ps.draw()}
  else pet(dt);
  b=bf; bf.clearRect(0,0,160,107);
  drawFood();drawGame();
  parts=parts.filter(p=>(p.life-=dt)>0);parts.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.big)p.vy+=dt*.00008;const z=p.big?3:1+(p.life>500);R(p.x,p.y,z,z,p.color)});
  g.drawImage(B,0,0,480,321);g.drawImage(PL,0,0,480,320);g.drawImage(BF,0,0,480,321);
  ui();
  if(on)requestAnimationFrame(loop);
}
window.PetDeck.setActive=v=>{if(v)fxLoad();if(v&&!on){on=true;last=0;requestAnimationFrame(loop)}else if(!v)on=false};

/* ---------- ponte com a placa (ESP32 Deck conectado): o app manda no estado e a placa mostra e pede ---------- */
const sceneNow=()=>{const h=new Date().getHours();return h>=19||h<5?0:h>=17?1:2};
/** Estado que vai à placa (inteiros, já dentro das faixas dela). */
window.PetDeck.bridgeState=()=>({tokens:Math.max(0,Math.min(4e9,Math.floor(S.tokens))),hearts:Math.max(0,Math.min(4,S.hearts|0)),joy:Math.max(0,Math.min(100,Math.round(S.joy))),
  energy:Math.max(0,Math.min(100,Math.round(S.energy))),coins:Math.max(0,Math.min(999,S.coins|0)),ai:S.ai==='ask'?2:S.ai==='error'?3:S.ai==='work'?1:0,scene:sceneNow(),sleep:!!S.sleep});
/** Com a aba parada (sem desenho) o tempo dela continua: energia no sono, companhia, moedas e a reserva de cuidados. */
let idleAt=0;
window.PetDeck.idleStep=()=>{
  const t=Date.now(),dt=idleAt?Math.min(5000,t-idleAt):0;idleAt=t;
  if(on||!dt)return;
  if(S.sleep)S.energy=Math.min(100,S.energy+dt*.006);
  care=Math.min(6000,care+dt*7/60000);
  if(!S.sleep&&(isEgg()||S.hearts>0)){compMs+=dt;coinMs+=dt;
    if(compMs>=60000){compMs-=60000;S.stats.min++;xpUp(20);streakCheck()}
    if(coinMs>=900000){coinMs-=900000;S.coins=Math.min(999,S.coins+1)}}
  persist();
};
/** Aplica o que a placa pediu. Devolve verdadeiro se o estado mudou (o app então reenvia na hora). */
window.PetDeck.fromBoard=e=>{
  if(evo||!e)return false;
  const h=e.board;
  switch(e.cmd){
  case 'hello': // a placa ainda sozinha: vale a Succubus de mais XP
    if(h&&h.tokens>S.tokens){S.tokens=h.tokens;S.hearts=h.hearts;S.joy=h.joy;S.energy=h.energy;S.coins=h.coins;S.sleep=!!h.sleep;sleepFrom=S.energy;persist(true);return true}
    return false;
  case 'feed':{
    const f=FOODS[e.arg|0];
    if(!f||isEgg()||S.hearts>=4||S.coins<f.cost)return false;
    S.coins-=f.cost;S.stats.meals++;S.sleep=false;S.manual=null;S.hearts=Math.min(4,S.hearts+f.hearts);S.joy=Math.min(100,S.joy+8);careGain(300+150*f.hearts);return true}
  case 'play':
    if(isEgg()||S.hearts===0||S.energy<12)return false;
    S.sleep=false;S.joy=Math.min(100,S.joy+15);S.energy-=12;S.stats.games++;careGain(500);return true;
  case 'game':{ // fim do Brincar na placa: ela joga e o app dá os prêmios
    const sc=Math.max(0,Math.min(999,e.arg|0));
    S.stats.games++;S.stats.best=Math.max(S.stats.best,sc);S.coins=Math.min(999,S.coins+Math.floor(sc/4));S.joy=Math.min(100,S.joy+Math.min(40,sc*3));
    S.energy=S.energy>=12?S.energy-12:0;careGain(300+60*sc);return true}
  case 'sleep':
    if(isEgg())return false;
    S.sleep=true;S.manual=null;sleepFrom=S.energy;return true;
  case 'wake':
    if(!S.sleep)return false;
    S.sleep=false;setTimeout(wakeBonus,0);return true;
  case 'pet':
    if(isEgg()){careGain(10);return true}
    if(S.hearts===0)return false;
    if(S.sleep){S.sleep=false;setTimeout(wakeBonus,0);return true}
    S.joy=Math.min(100,S.joy+4);careGain(10);return true;
  }
  return false;
};

})();
return window.PetDeck;
}
