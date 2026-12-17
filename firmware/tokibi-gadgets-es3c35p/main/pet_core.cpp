#include "pet_core.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace pet {
namespace {

// Catálogo de linhas do pacote (mesma ordem de ROWS em tools/export_succubus_board.py). `drow` é a linha da folha
// de demônio, `hrow` a da humana (-1 = só existe nas formas diabas). O índice no pacote é o índice nesta tabela.
struct Cat {
    uint8_t drow;
    int8_t hrow;
    uint8_t grp;    ///< 0 base, 1 mover, 2 no ar, 3 combate, 4 dano/chão, 5 transformar.
    uint16_t ms;
    uint8_t fr;
    const char *l1, *l2;
};
constexpr int kNumRows = 36;
constexpr Cat kCat[kNumRows] = {
    {0, 0, 0, 80, 5, "Parada", "(danca)"},   {1, 1, 0, 80, 5, "Parada", "mao atras"}, {9, 8, 0, 75, 5, "Vem ca", "(provocar)"},
    {5, 4, 1, 80, 8, "Andar", nullptr},      {6, 5, 1, 70, 8, "Correr", nullptr},     {7, 6, 1, 70, 8, "Andar", "para tras"},
    {8, 7, 1, 70, 8, "Andar", "provocar"},   {17, 16, 1, 80, 8, "Andar", "c/ chicote"}, {18, 17, 1, 70, 8, "Correr", "c/ chicote"},
    {2, 2, 2, 80, 4, "Voar", "Pular"},       {3, -1, 2, 80, 8, "Abrir", "asas"},      {4, 3, 2, 60, 4, "Queda", nullptr},
    {23, -1, 2, 60, 8, "Voar", "c/ chicote"},
    {14, 13, 3, 80, 5, "Chicote", "parado"}, {15, 14, 3, 70, 8, "Chicote", "1"},      {16, 15, 3, 70, 6, "Chicote", "2"},
    {24, -1, 3, 70, 8, "Ataque", "em voo 1"}, {25, -1, 3, 70, 6, "Ataque", "em voo 2"},
    {26, 22, 3, 70, 8, "Chute", "pesado 1"}, {27, 23, 3, 70, 2, "Chute", "pesado 2"},
    {10, 9, 4, 100, 8, "Desmaio", "1"},      {11, 10, 4, 100, 6, "Desmaio", "2"},     {12, 11, 4, 80, 8, "Queimar", "1"},
    {13, 12, 4, 100, 3, "Queimar", "2"},     {19, 18, 4, 70, 8, "Recuo", "por golpe"}, {20, 19, 4, 70, 8, "Levantar", nullptr},
    {21, 20, 4, 70, 1, "Queda", "final"},    {22, 21, 4, 80, 5, "Dano", nullptr},     {28, 24, 4, 80, 5, "No chao", nullptr},
    {35, -1, 5, 100, 8, "Virar", "demonio 1"}, {36, -1, 5, 160, 2, "Virar", "demonio 2"},
    {37, -1, 5, 100, 8, "Virar", "humana 1"}, {38, -1, 5, 160, 2, "Virar", "humana 2"},
    {32, -1, 6, 120, 5, "Sentada", nullptr}, {33, -1, 6, 110, 6, "Inclinada", nullptr}, {34, -1, 6, 120, 5, "Agachada", nullptr},
};
struct Fav { uint8_t drow; const char *name; };
constexpr Fav kFav[] = {{15, "Chicote"}, {6, "Correr"}, {2, "Pular"}, {32, "Sentada"}, {33, "Inclinada"}, {9, "Provocar"}, {34, "Agachada"}, {28, "Deitar"}};
constexpr int kNumFav = 8;
constexpr const char *kGroupNames[6] = {"Base", "Mover", "No ar", "Combate", "Chao", "Virar"};

constexpr int pidx(int drow)
{
    for (int i = 0; i < kNumRows; ++i) if (kCat[i].drow == drow) return i;
    return 0;
}

// Linhas usadas pelos clipes fixos (como índices do pacote).
constexpr int RParado = pidx(0), RVitoria = pidx(1), RAndar = pidx(5), RCorrer = pidx(6), RSaborear = pidx(9), RDesmaioA = pidx(10),
              RDesmaioB = pidx(11), RChicoteA = pidx(15), RChicoteB = pidx(16), RDeitada = pidx(20), RDano = pidx(22),
              RDescanso = pidx(28), RChamasA = pidx(12), RChamasB = pidx(13);

struct Seg {
    uint8_t row, frames;
    uint16_t ms;
    const int8_t *order;   ///< Ordem dos quadros; nullptr = 0, 1, 2...
};

constexpr int8_t kSleepIn[] = {0, 1, 2, 3, 4, 5, 6}, kSleepLay[] = {5, 4, 3, 2, 1}, kSleepBreath[] = {0, 1};
constexpr int8_t kWakeLay[] = {1, 2, 3, 4, 5}, kWakeUp[] = {6, 5, 4, 3, 2, 1, 0};

struct ClipDef {
    const Seg *segs;
    uint8_t n;
    bool hold;
    int8_t loop_from;   ///< -1 = repete tudo; k = toca a entrada uma vez e repete só a partir do segmento k.
};

constexpr Seg kParado[] = {{RParado, 5, 80, nullptr}};
constexpr Seg kAndar[] = {{RAndar, 8, 80, nullptr}};
constexpr Seg kCorrer[] = {{RCorrer, 8, 70, nullptr}};
constexpr Seg kChicote[] = {{RChicoteA, 8, 70, nullptr}, {RChicoteB, 6, 70, nullptr}};
constexpr Seg kDano[] = {{RDano, 5, 80, nullptr}};
constexpr Seg kVitoria[] = {{RVitoria, 5, 80, nullptr}};
constexpr Seg kSaborear[] = {{RSaborear, 5, 90, nullptr}};
constexpr Seg kDormir[] = {{RDesmaioA, 7, 110, kSleepIn}, {RDeitada, 5, 160, kSleepLay}, {RDeitada, 2, 900, kSleepBreath}};
constexpr Seg kAcordar[] = {{RDeitada, 5, 160, kWakeLay}, {RDesmaioA, 7, 110, kWakeUp}};
constexpr Seg kFraca[] = {{RDesmaioA, 8, 100, nullptr}, {RDesmaioB, 6, 100, nullptr}};
constexpr Seg kDescanso[] = {{RDescanso, 5, 160, nullptr}};
constexpr Seg kChamas[] = {{RChamasA, 8, 80, nullptr}, {RChamasB, 3, 100, nullptr}};
constexpr Seg kDerruba[] = {{uint8_t(pidx(19)), 8, 70, nullptr}, {uint8_t(pidx(20)), 8, 70, nullptr}, {uint8_t(pidx(21)), 1, 70, nullptr}};
constexpr Seg kChute[] = {{uint8_t(pidx(26)), 8, 70, nullptr}, {uint8_t(pidx(27)), 2, 70, nullptr}};
constexpr Seg kEspecial[] = {{uint8_t(pidx(24)), 8, 70, nullptr}, {uint8_t(pidx(25)), 6, 70, nullptr}};

// Mesma ordem do enum Clip em pet_core.h (RowClip é montado na hora, a partir do catálogo).
constexpr ClipDef kDefs[] = {
    {kParado, 1, false, -1},  {kAndar, 1, false, -1},   {kCorrer, 1, false, -1}, {kChicote, 2, false, -1},
    {kDano, 1, false, -1},    {kVitoria, 1, false, -1}, {kSaborear, 1, false, -1}, {kDormir, 3, false, 2},
    {kAcordar, 2, true, -1},  {kFraca, 2, true, -1},    {kDescanso, 1, false, -1}, {kChamas, 2, false, -1},
    {kDerruba, 3, false, -1}, {kChute, 2, false, -1},   {kEspecial, 2, false, -1}, {kParado, 1, false, -1},
};

// Patrulha: trecho do cais (grade 160) e velocidades em px por ms (as da versão do PC).
constexpr float kPx0 = 36.f, kPx1 = 116.f;
float speed_of(int drow)
{
    switch (drow) {
    case 5: case 17: case 8: return .028f;
    case 7: return .024f;
    case 6: case 18: return .07f;
    default: return 0.f;
    }
}
inline bool backward(int drow) { return drow == 7 || drow == 8; }
inline uint32_t row_dur(int drow, int cycles = 1) { const Cat &c = kCat[pidx(drow)]; return uint32_t(c.fr) * c.ms * uint32_t(cycles); }

struct PKind { uint8_t w; int8_t rows[3]; };   // peso e linhas exigidas (-1 = nenhuma)
constexpr int kNumKinds = 18;                   // 0 a 12 só animação; 13 a 17 com efeito do Bloodmoon (golpe, especial, vitória, chamas, aura)
constexpr PKind kKinds[kNumKinds] = {
    {3, {0, -1, -1}},  {4, {5, -1, -1}},  {2, {17, -1, -1}}, {2, {8, -1, -1}}, {3, {6, -1, -1}}, {1, {18, -1, -1}}, {1, {7, -1, -1}},
    {1, {9, -1, -1}},  {1, {14, -1, -1}}, {2, {2, -1, -1}},  {1, {3, 23, 4}},  {1, {26, -1, -1}}, {1, {28, -1, -1}},
    {3, {15, 16, -1}}, {2, {24, 25, -1}}, {1, {1, -1, -1}}, {1, {12, 13, -1}}, {2, {0, -1, -1}},
};

// Efeitos do Bloodmoon por forma (o mesmo tema da barra de tarefas, taskbar-pet-fx.ts): 0 Humana delicada, 1 Humana Diaba vampira,
// 2 Morena magia de sangue, 3 Roxa necromante, 4 Vermelha inferno. Listas terminadas em nullptr. Alcances na camada de 192 px.
struct SpecialDef { const char *shot, *hit; uint8_t reach; float pico; };
struct FormFx { const char *hits[4]; SpecialDef sp[4]; const char *cel[4]; const char *burn[3]; const char *aura[4][3]; };
constexpr uint8_t kHitReach = 41, kShotReach = 70;
constexpr int kShotFrom = 26, kShotRise = 44, kApexFrame = 5;
constexpr uint32_t kShotMs = 380;
constexpr SpecialDef kOrb{"Blood Orb", "Blood Orb Impact", kShotReach, .08f}, kBats{nullptr, "Bat Swarm Burst", kHitReach, .4f};
constexpr FormFx kFormFx[5] = {
    {{"Crimson Claw Slash"}, {}, {"Rose Petal Tempest"}, {}, {{"Candlelit Requiem"}, {"Phantom Lantern Orbit"}}},
    {{"Phantom Fang Bite", "Crimson Claw Slash"}, {kBats}, {"Rose Petal Tempest", "Crimson Lotus Bloom"}, {"Boiling Blood"},
     {{"Vampiric Aura"}, {"Nightwing Orbit"}}},
    {{"Crimson Claw Slash", "Brimstone Nova"}, {kOrb}, {"Crimson Lotus Bloom", "Sanguine Chalice Overflow"}, {"Boiling Blood"},
     {{"Crimson Shield"}, {"Blood Rain"}, {"Blood Ritual Circle"}}},
    {{"Bone Spear Eruption", "Reaper Scythe Sweep", "Phantom Fang Bite"}, {{"Spectral Skull", "Spectral Skull Impact", kShotReach, .08f}},
     {"Tombstone Ring Rise", "Crimson Lotus Bloom"}, {"Grave Mist Engulf"},
     {{"Soul Wisps"}, {"Phantom Lantern Orbit"}, {"Death Curse"}, {"Sanguine Vortex"}}},
    {{"Brimstone Nova", "Reaper Scythe Sweep", "Crimson Claw Slash"}, {{"Hellfire Bolt", "Brimstone Nova", kShotReach, .08f}, kOrb, kBats},
     {"Sanguine Chalice Overflow", "Crimson Lotus Bloom", "Rose Petal Tempest"}, {"Hellfire Pillar", "Boiling Blood"},
     {{"Sanguine Blade Ring", "Eye of the Abyss"}, {"Infernal Brand"}, {"Cackling Imp Swarm"}}},
};

enum Cat2 : uint8_t { CParado, CAndar, CCorrer, CProv, CChicote, CAr, CChute, CChao, CDormir, CComer, CTrab, CErro };
struct Msg { uint8_t cat; const char *t; int8_t emo; };
constexpr Msg kMsgs[] = {
    {CParado, "Estou so esperando...", 5},
    {CParado, "Me olha dancar!", 0},
    {CParado, "O luar ta lindo hoje", 8},
    {CParado, "Esse cais e meu reino", 2},
    {CParado, "Psiu... ta me olhando?", 5},
    {CParado, "Gosta do que ve?", 0},
    {CParado, "Posso posar mais um pouco", 3},
    {CParado, "Ta ai so olhando, ne?", 4},
    {CParado, "Tudo calmo por aqui...", 8},
    {CAndar, "Dando uma voltinha", 0},
    {CAndar, "Passeio noturno...", 8},
    {CAndar, "Quem me segue ganha doce", 3},
    {CAndar, "Ja volto, nao some!", 0},
    {CAndar, "Rebolando so pra voce", 1},
    {CAndar, "Olha como eu desfilo", 5},
    {CCorrer, "Corre, corre, corre!", 6},
    {CCorrer, "Me pega se for capaz!", 4},
    {CCorrer, "Hora do treino!", 6},
    {CCorrer, "Sem tempo, irmao!", 5},
    {CCorrer, "Corre atras de mim, vai", 0},
    {CProv, "Nao tiro o olho de voce", 5},
    {CProv, "Vem ca... se tiver coragem", 2},
    {CProv, "Gostou do que viu?", 0},
    {CProv, "Eu sei que ta olhando", 5},
    {CProv, "Ate de costas eu ganho", 4},
    {CProv, "Vem ca... eu nao mordo", 2},
    {CProv, "Chega mais perto...", 3},
    {CProv, "Gosto de quem me encara", 1},
    {CProv, "Voce nao resiste, ne?", 5},
    {CProv, "Vai ficar so olhando?", 4},
    {CChicote, "Foco! Chicote na mao!", 6},
    {CChicote, "Quem vai ser o primeiro?", 2},
    {CChicote, "Estalo de chicote!", 6},
    {CChicote, "Cuidado com a cauda!", 2},
    {CChicote, "Ordem na casa!", 5},
    {CChicote, "Quer apanhar? Pede...", 2},
    {CChicote, "Comporte-se ou apanha", 5},
    {CAr, "Hup! Pulei alto!", 0},
    {CAr, "Quem disse que nao voo?", 4},
    {CAr, "Asas ao vento!", 8},
    {CAr, "Que vista la de cima!", 1},
    {CAr, "Segura que eu vou subir", 0},
    {CAr, "Ui! Cai de novo...", 8},
    {CAr, "Olha pra cima, curioso", 5},
    {CChute, "Toma essa!", 6},
    {CChute, "Chute pesado a caminho!", 2},
    {CChute, "Nao mexe comigo!", 5},
    {CChute, "Isso e pra aprender!", 4},
    {CChao, "Ai! Isso doeu...", 8},
    {CChao, "Me ajuda a levantar?", 3},
    {CChao, "Foi so um tropecao!", 4},
    {CChao, "Tonta... vendo estrelas", 8},
    {CChao, "Hoje o chao e meu amigo", 0},
    {CChao, "Quer me ajudar a levantar?", 3},
    {CDormir, "Zzz... mais cinco min...", 8},
    {CDormir, "Sonhando com doces...", 3},
    {CDormir, "Shhh... to dormindo", 8},
    {CDormir, "Boa noite, chefe...", 3},
    {CDormir, "Sonhei com voce...", 1},
    {CComer, "Hum, que delicia!", 7},
    {CComer, "Mais uma, por favor!", 4},
    {CComer, "Estava com fome mesmo!", 7},
    {CComer, "Hmm, quero mais...", 7},
    {CComer, "Voce sabe me agradar", 1},
    {CTrab, "Os agentes estao a mil!", 6},
    {CTrab, "Ta todo mundo ocupado!", 0},
    {CTrab, "Eu cuido da cena, vai la", 5},
    {CErro, "Opa, deu erro por aqui!", 8},
    {CErro, "Nao fui eu... juro!", 4},
    {CErro, "Alguem quebrou algo...", 5},
};

// Emojis em pixel art (9x9) usados no balão de fala: wink, olhos de coração, diabinho, beijo, língua, sacana, fogo, lábios, corado.
constexpr const char *kEmoji[10][9] = {
    {"...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "oykyykyko", "oyyyyyyyo", ".okyyyko.", "..okkko..", "...ooo..."},
    {"...ooo...", "..oyyyo..", ".oyyyyyo.", "oryryryro", "orrryrrro", "oyryyyryo", ".okyyyko.", "..okkko..", "...ooo..."},
    {".r.qqq.r.", ".rqvvvqr.", ".qvvvvvq.", "qvkvvvkvq", "qvvkvkvvq", "qvvvvvvvq", ".qkkkkkq.", "..qwvwq..", "...qqq..."},
    {"...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "okykykyko", "opyyyyypo", ".oyyryyo.", "..oyryo..", "...ooo..."},
    {"...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "oykyykyko", "oyyyyyyyo", ".okkkkko.", "..oyppo..", "...ooo..."},
    {"...ooo...", "..oyyyo..", ".oyyyyyo.", "oykkykkyo", "oyykyykyo", "oyyyyyyko", ".oyyyyko.", "..okkko..", "...ooo..."},
    {"....f....", "....f....", "...ff.f..", "...fff.f.", "..ffffff.", ".fffllff.", ".ffllllf.", ".ffllllf.", "..ffllf.."},
    {".........", "..rr.rr..", ".rrpprrr.", "rrrrrrrrr", "kkkkkkkkk", "rrrrrrrrr", ".rrprrrr.", "..rrrrr..", "........."},
    {"...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "okykykyko", "oppyyyppo", ".okyyyko.", "..okkko..", "...ooo..."},
    {"...ooo...", "..oyyyo..", ".oyyyyyo.", "oykyyykyo", "okykykyko", "oppyyyppo", ".okyyyko.", "..okkko..", "...ooo..."},
};
// Se existir (gerado localmente por tools/gen_emoji_joy.py a partir do pack Joyquest, que não vai ao Git), o balão usa o pack;
// sem ele, cai nos emojis 9x9 próprios acima.
#if __has_include("pet_emoji_joy.inc")
#include "pet_emoji_joy.inc"
constexpr bool kHasJoy = true;
#else
constexpr bool kHasJoy = false;
#endif
uint32_t emoji_rgb(char c)
{
    switch (c) {
    case 'o': return 0x7A4A18; case 'y': return 0xFFCE4A; case 'k': return 0x2A1A14; case 'r': return 0xE0345A; case 'p': return 0xFF9AA8;
    case 'w': return 0xFFFFFF; case 'v': return 0xA05AD0; case 'q': return 0x4A2070; case 'f': return 0xFF7A1A; case 'l': return 0xFFD23A;
    default: return 0;
    }
}

constexpr const char *kStageNames[] = {"Ovo", "Humana", "Humana Diaba", "Humana Diaba (Morena)", "Diaba Roxa", "Diaba Vermelha"};
constexpr int kStageLevels[] = {0, 1, 10, 20, 30, 40};

// Retratos da Succubus (arte comprada, gerada por tools/gen_portraits.py e fora do Git). Sem o arquivo o perfil mostra só a moldura.
#if __has_include("pet_portraits.inc")
#include "pet_portraits.inc"
#define TOKIBI_HAVE_PORTRAITS 1
#endif
// Imp (Hell Asset Pack, arte comprada; gerado por tools/gen_imp.py e fora do Git). Sem o arquivo ele não aparece.
#if __has_include("pet_imp.inc")
#include "pet_imp.inc"
#define TOKIBI_HAVE_IMP 1
#endif
/// Falas do Imp (ASCII, até ~34 letras): sarcástico, leal a ela, chama você de "humano".
constexpr const char *kImpIdle[] = {"Queria so um cantinho quente.", "Ja olhou seus agentes, humano?", "Fiquei de guarda. Nao dormi.",
                                    "Nada de fogo na minha cauda!", "A patroa so finge ser brava.", "Eu cuido dela. Ela nega.", "Isso aqui e territorio meu."};
constexpr const char *kImpHunger[] = {"A patroa ta com fome, humano!", "Comida! Ela esta fraquinha!", "Alimenta ela, senao eu viro lanche."};
constexpr const char *kImpSleep[] = {"Shhh... ela esta dormindo.", "Eu fico de guarda. Zzz...", "Nem respira alto, humano."};
constexpr const char *kImpWork[] = {"Os agentes estao trabalhando!", "Tudo sob controle. Quase.", "Quem tem agente nao tem tedio."};
constexpr const char *kImpEgg[] = {"Esse ovo ta quentinho... eu vigio.", "Nao quebra o ovo, humano!"};
constexpr const char *kImpTouch[] = {"Ei! Mao no chifre nao!", "Cocegas! Ha ha ha!", "Sou mascote, nao brinquedo.", "Quer apanhar, humano?", "De novo? Eu cobro por toque."};
constexpr int kStagePortrait[6] = {-1, 0, 1, 1, 2, 3};   ///< ovo, humana, pálida e morena (diaba), roxa, vermelha.
constexpr const char *kStageShort[6] = {"Ovo", "Humana", "Humana Diaba", "Morena", "Diaba Roxa", "Diaba Vermelha"};
/// Historinha curta por forma (3 linhas de até 34 letras; a fonte da placa não tem acentos).
constexpr const char *kBio[6][3] = {
    {"Um ovo morno pulsa no cais do lago.", "Cuide dele: algo la dentro ja ouve", "a sua voz."},
    {"Acordou no cais sem lembrar de nada.", "Curiosa, observa os diabretes e", "aprende tudo com voce."},
    {"Os primeiros chifres apareceram.", "Ela finge nao ligar, mas ja vigia", "seus agentes como dona da enseada."},
    {"A pele tomou a cor das brasas e a", "lingua ficou afiada. Cuida do cais", "e dos diabretes, do jeito dela."},
    {"A luz do lago a tingiu de violeta.", "Misteriosa, so fala quando quer e", "sabe quando um agente precisa."},
    {"Forma final, carmesim como o lago.", "Dona da enseada, protege seus", "diabretes e lembra de quem cuidou."},
};
constexpr const char *kMarkNames[10] = {"Despertar", "Primeira refeicao", "Hora de brincar", "20 pontos no Brincar", "1 hora juntos",
                                        "10 horas juntos", "Sequencia de 3 dias", "Nivel 10", "Nivel 20", "Nivel 40"};
constexpr int kFoodCost[] = {1, 1, 1, 1, 2, 3}, kFoodHearts[] = {1, 1, 1, 1, 2, 4};

constexpr float kHalf = 26.f;             ///< Meia largura dos pés, em px nativos (sombra).
constexpr int kFeetLy = 101;              ///< Linha dos pés na camada de 192x128 (252 px na tela).
constexpr int kShadowY = 252;             ///< 84 * 3.

// Cores do tema (0xRRGGBB).
constexpr uint32_t G = 0xD9A441, GL = 0xF3D58A, EM = 0x35D07F, IV = 0xF1E3C4, MUTE = 0x9C9176;

inline uint32_t le32(const uint8_t *p) { return p[0] | p[1] << 8 | p[2] << 16 | uint32_t(p[3]) << 24; }
inline uint16_t swap16(uint16_t v) { return uint16_t((v << 8) | (v >> 8)); }
inline uint16_t c565(uint32_t rgb) { return uint16_t(((rgb >> 19) & 31) << 11 | ((rgb >> 10) & 63) << 5 | ((rgb >> 3) & 31)); }

/// Mistura 38 % de um tom azul-escuro (o mesmo "dormir" da prévia).
uint16_t dim565(uint16_t c)
{
    int r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31;
    r = (r * 62 + 1 * 38) / 100;
    g = (g * 62 + 1 * 38) / 100;
    b = (b * 62 + 3 * 38) / 100;
    return uint16_t(r << 11 | g << 5 | b);
}

/// Superfície de desenho: pixels no formato do quadro (bytes trocados quando `swap`).
struct Gfx {
    uint16_t *fb;
    bool swap;
    uint16_t sc(uint32_t rgb) const { const uint16_t v = c565(rgb); return swap ? swap16(v) : v; }
    uint16_t st(uint16_t native) const { return swap ? swap16(native) : native; }
    uint16_t nat(uint16_t stored) const { return swap ? swap16(stored) : stored; }
    void rect(int x, int y, int w, int h, uint16_t s) const
    {
        const int x0 = std::max(0, x), x1 = std::min(kW, x + w), y0 = std::max(0, y), y1 = std::min(kH, y + h);
        for (int j = y0; j < y1; ++j) for (int i = x0; i < x1; ++i) fb[j * kW + i] = s;
    }
    /// Mistura a cor `rgb` com o que já está no quadro; alpha de 0 a 255.
    void tint(int x, int y, int w, int h, uint32_t rgb, int a) const
    {
        const int tr = (rgb >> 19) & 31, tg = (rgb >> 10) & 63, tb = (rgb >> 3) & 31;
        const int x0 = std::max(0, x), x1 = std::min(kW, x + w), y0 = std::max(0, y), y1 = std::min(kH, y + h);
        for (int j = y0; j < y1; ++j)
            for (int i = x0; i < x1; ++i) {
                const uint16_t p = nat(fb[j * kW + i]);
                const int r = (((p >> 11) & 31) * (256 - a) + tr * a) >> 8, g = (((p >> 5) & 63) * (256 - a) + tg * a) >> 8,
                          b = ((p & 31) * (256 - a) + tb * a) >> 8;
                fb[j * kW + i] = st(uint16_t(r << 11 | g << 5 | b));
            }
    }
    void disc(int cx, int cy, int r, uint32_t rgb, int a = 255) const
    {
        for (int j = -r; j <= r; ++j) {
            const int hw = static_cast<int>(std::sqrt(float(r * r - j * j)));
            if (a == 255) rect(cx - hw, cy + j, hw * 2 + 1, 1, sc(rgb));
            else tint(cx - hw, cy + j, hw * 2 + 1, 1, rgb, a);
        }
    }
    /// Quadrado do cenário em grade de 160x107, ampliado 3x.
    void r3(int x, int y, int w, int h, uint32_t rgb) const { rect(x * 3, y * 3, w * 3, h * 3, sc(rgb)); }
    /// Retângulo de borda de 2 px (como strokeRect de linha 2).
    void line_h(int x0, int x1, int y, int t, uint16_t s) const { rect(x0 - t / 2, y - t / 2, x1 - x0 + t, t, s); }
    void line_v(int x, int y0, int y1, int t, uint16_t s) const { rect(x - t / 2, y0 - t / 2, t, y1 - y0 + t, s); }
    /// Caminho de cantos recortados da prévia (`path`), traçado com espessura `t`.
    void stroke_path(int x, int y, int w, int h, int c, int t, uint16_t s) const
    {
        const int hc = c / 2;
        line_h(x + c, x + w - c, y, t, s);
        line_v(x + w - c, y, y + hc, t, s);
        line_h(x + w - c, x + w, y + hc, t, s);
        line_v(x + w, y + hc, y + h - hc, t, s);
        line_h(x + w - c, x + w, y + h - hc, t, s);
        line_v(x + w - c, y + h - hc, y + h, t, s);
        line_h(x + c, x + w - c, y + h, t, s);
        line_v(x + c, y + h - hc, y + h, t, s);
        line_h(x, x + c, y + h - hc, t, s);
        line_v(x, y + hc, y + h - hc, t, s);
        line_h(x, x + c, y + hc, t, s);
        line_v(x + c, y, y + hc, t, s);
    }
    void fill_path(int x, int y, int w, int h, int c, uint32_t rgb, int a) const
    {
        const int hc = c / 2;
        if (a >= 250) {
            rect(x + c, y, w - 2 * c, h, sc(rgb));
            rect(x, y + hc, w, h - 2 * hc, sc(rgb));
        } else {
            tint(x + c, y, w - 2 * c, h, rgb, a);
            tint(x, y + hc, c, h - 2 * hc, rgb, a);
            tint(x + w - c, y + hc, c, h - 2 * hc, rgb, a);
        }
    }
};

/// Painel de cantos recortados: miolo, borda dourada de 2 px e filete interno fino.
void panel(const Gfx &g, int x, int y, int w, int h, bool on, uint32_t fill = 0x0A110D, int alpha = 237)
{
    g.fill_path(x, y, w, h, 8, on ? 0x1C4630 : fill, (on || alpha >= 225) ? 255 : alpha);   // quase opaco = cheio (mais rápido)
    g.stroke_path(x, y, w, h, 8, 2, g.sc(on ? GL : G));
    // filete interno (cor dourada com 25 % de opacidade): quatro lados do retângulo interno
    const uint32_t line = on ? EM : G;
    g.tint(x + 8, y + 4, w - 16, 1, line, 64);
    g.tint(x + 8, y + h - 5, w - 16, 1, line, 64);
    g.tint(x + 4, y + 8, 1, h - 16, line, 64);
    g.tint(x + w - 5, y + 8, 1, h - 16, line, 64);
}

void gem(const Gfx &g, int cx, int cy, int r, bool on)
{
    const uint16_t edge = g.sc(on ? GL : 0x6A5A34), fillc = g.sc(on ? EM : 0x223028);
    for (int j = -r - 1; j <= r + 1; ++j) {
        const float k = 1.f - float(std::abs(j)) / float(r);
        const int hw = static_cast<int>(.75f * r * std::max(0.f, k));
        const float ko = 1.f - float(std::abs(j)) / float(r + 1);
        const int ho = static_cast<int>(.75f * (r + 1) * std::max(0.f, ko)) + 1;
        g.rect(cx - ho, cy + j, ho * 2 + 1, 1, edge);
        if (std::abs(j) < r) g.rect(cx - std::max(0, hw - 1), cy + j, std::max(0, hw - 1) * 2 + 1, 1, fillc);
    }
    if (on) g.rect(cx - 1, cy - r / 2, 2, std::max(1, r * 4 / 10), g.sc(0xD8FFD0));
}

void heart_px(const Gfx &g, int x, int y, bool on, int scale_x2, uint32_t col = EM, uint32_t hi = 0xB8FFD0)   // scale_x2: 5 = 2,5 px por pixel
{
    static const char *kHeart[] = {".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."};
    for (int j = 0; j < 6; ++j)
        for (int i = 0; i < 7; ++i) {
            if (kHeart[j][i] != '#') continue;
            const int x0 = x + i * scale_x2 / 2, x1 = x + (i + 1) * scale_x2 / 2, y0 = y + j * scale_x2 / 2, y1 = y + (j + 1) * scale_x2 / 2;
            if (on) g.rect(x0, y0, x1 - x0, y1 - y0, g.sc(j < 2 && i < 3 ? hi : col));
            else g.tint(x0, y0, x1 - x0, y1 - y0, 0xFFFFFF, 36);
        }
}

/// Imagem RGBA de 8 bits por canal desenhada com escala inteira.
void blit_rgba(const Gfx &g, const uint8_t *img, int w, int h, int ox, int oy, int scale, bool dim = false)
{
    for (int j = 0; j < h; ++j)
        for (int i = 0; i < w; ++i) {
            const uint8_t *p = img + 4 * (j * w + i);
            if (p[3] < 8) continue;
            const uint32_t rgb = dim ? 0x383838 : uint32_t(p[0]) << 16 | uint32_t(p[1]) << 8 | p[2];
            if (p[3] > 247) g.rect(ox + i * scale, oy + j * scale, scale, scale, g.sc(rgb));
            else g.tint(ox + i * scale, oy + j * scale, scale, scale, rgb, p[3]);
        }
}

/// Emoji do balão: 16x16 do pack Joyquest (se houver) ou 9x9 próprio ampliado `s` vezes. Ocupa uma caixa de 18x18 em (x, y).
void draw_emoji(const Gfx &g, int id, int x, int y, int s)
{
    if (id < 0 || id > 9) return;
#if __has_include("pet_emoji_joy.inc")
    if (kHasJoy && id < kEmojiJoyCount) {
        for (int j = 0; j < 16; ++j)
            for (int i = 0; i < 16; ++i) {
                const uint32_t v = kEmojiJoy[id][j * 16 + i];
                if (v >> 24) g.rect(x + 1 + i, y + 1 + j, 1, 1, g.sc(v & 0xFFFFFF));
            }
        return;
    }
#endif
    for (int j = 0; j < 9; ++j)
        for (int i = 0; i < 9; ++i) {
            const char c = kEmoji[id][j][i];
            if (c != '.') g.rect(x + i * s, y + j * s, s, s, g.sc(emoji_rgb(c)));
        }
}

/// Chama do cenário (esmeralda ou, no braseiro, brasa carmesim), na grade de 160x107.
void flame(const Gfx &g, uint32_t now, int x, int y, int seed)
{
    const int f = static_cast<int>(now / 110) + seed;
    g.disc(x * 3, (y - 4) * 3, 27, 0xE0345A, 36);
    g.disc(x * 3, (y - 4) * 3, 18, 0xE0345A, 36);
    static const uint32_t col[3] = {0x8A1B3A, 0xE0345A, 0xFFD9B0};
    static const int hh[3] = {10, 8, 4}, ww0[3] = {4, 3, 2};
    for (int n = 0; n < 3; ++n)
        for (int i = 0; i < hh[n]; ++i) {
            const int ww = static_cast<int>(std::lround(ww0[n] * std::sin((i + 1.5f) / (hh[n] + 1.5f) * 3.14f) * (1.f - float(i) / hh[n] * .35f)));
            const int dx = static_cast<int>(std::lround(std::sin(f + i * .8f + n) * (float(i) / hh[n]) * 1.8f));
            g.r3(x - ww + dx, y - i, ww * 2 + 1, 1, col[n]);
        }
}
}  // namespace

// ------------------------------------------------------------------ níveis

uint32_t need(int level)
{
    if (level <= 0) return 0;
    return static_cast<uint32_t>(std::min(4.0e9, std::ceil(50000.0 * std::pow(1.14, level - 1))));   // satura antes de estourar 32 bits
}

int level_of(uint32_t tokens)
{
    int l = 0;
    while (l < 99 && tokens >= need(l + 1)) ++l;
    return l;
}

int stage_of(int level)
{
    int s = 0;
    for (int i = 0; i < 6; ++i) if (level >= kStageLevels[i]) s = i;
    return s;
}

const char *stage_name(int stage) { return kStageNames[std::clamp(stage, 0, 5)]; }

// ------------------------------------------------------------------ pacote

bool Pack::open(const uint8_t *data, size_t size)
{
    if (!data || size < 16 || std::memcmp(data, "TKPET1\0\0", 8) != 0) return false;
    forms_ = data[8] | data[9] << 8;
    rows_ = data[10] | data[11] << 8;
    cols_ = data[12] | data[13] << 8;
    if (forms_ < 1 || forms_ > 10 || rows_ < 1 || cols_ < 1 || size < 16 + 4u * forms_) return false;
    if (rows_ < kNumRows || forms_ < 9) return false;   // pacote antigo: gere de novo com tools/export_succubus_board.py
    for (int i = 0; i < forms_; ++i) {
        block_[i] = le32(data + 16 + 4 * i);
        if (block_[i] + 512u + 8u * rows_ * cols_ > size) return false;
    }
    d_ = data;
    n_ = size;
    return true;
}

// ------------------------------------------------------------------ pacote de efeitos

bool FxPack::open(const uint8_t *data, size_t size, FxInflate inflate, FxAlloc alloc, FxFree release)
{
    d_ = nullptr;
    if (!data || !inflate || !alloc || !release || size < 12 || std::memcmp(data, "TKFX1\0\0\0", 8) != 0) return false;
    const int n = data[8] | data[9] << 8;
    if (n < 1 || size < 12u + 48u * n) return false;
    for (int i = 0; i < n; ++i) {
        const uint8_t *e = data + 12 + 48 * i;
        if (uint64_t(le32(e + 28)) + le32(e + 32) > size) return false;   // deslocamento + tamanho gravado
    }
    d_ = data;
    n_ = size;
    count_ = n;
    inflate_ = inflate;
    alloc_ = alloc;
    free_ = release;
    return true;
}

int FxPack::find(const char *name) const
{
    if (!d_) return -1;
    for (int i = 0; i < count_; ++i)
        if (std::strncmp(reinterpret_cast<const char *>(entry(i)), name, 28) == 0) return i;
    return -1;
}

uint32_t FxPack::duration(int idx) const { return d_ && idx >= 0 && idx < count_ ? le32(entry(idx) + 40) : 0; }
bool FxPack::loops(int idx) const { return d_ && idx >= 0 && idx < count_ && entry(idx)[45] != 0; }
int FxPack::frames(int idx) const { return d_ && idx >= 0 && idx < count_ ? entry(idx)[44] : 0; }

const uint8_t *FxPack::blob(int idx)
{
    if (!d_ || idx < 0 || idx >= count_) return nullptr;
    ++tick_;
    for (Slot &s : slot_)
        if (s.idx == idx && s.buf) { s.use = tick_; return s.buf; }
    const uint8_t *e = entry(idx);
    const uint32_t off = le32(e + 28), packed = le32(e + 32), raw = le32(e + 32 + 4);
    if (raw < 2u * e[44] + 1536u + 24u * e[44]) return nullptr;
    // Espaço livre ou o efeito menos usado ultimamente.
    Slot *use = nullptr;
    for (Slot &s : slot_) if (!s.buf) { use = &s; break; }
    if (!use) {
        use = &slot_[0];
        for (Slot &s : slot_) if (s.use < use->use) use = &s;
        free_(use->buf);
        use->buf = nullptr;
        use->idx = -1;
    }
    uint8_t *buf = static_cast<uint8_t *>(alloc_(raw));
    if (!buf) return nullptr;
    bool ok;
    if (packed == raw) { std::memcpy(buf, d_ + off, raw); ok = true; }
    else ok = inflate_(d_ + off, packed, buf, raw);
    if (!ok) { free_(buf); return nullptr; }
    use->idx = idx;
    use->buf = buf;
    use->use = tick_;
    return buf;
}

int FxPack::frame_at(const uint8_t *b, int idx, uint32_t t, bool loop) const
{
    const int n = frames(idx);
    const uint32_t total = duration(idx);
    if (!b || n < 1 || total == 0) return -1;
    if (t >= total && !loop) return -1;
    uint32_t left = t % total;
    for (int i = 0; i < n; ++i) {
        const uint32_t ms = b[2 * i] | b[2 * i + 1] << 8;
        if (left < ms) return i;
        left -= ms;
    }
    return n - 1;
}

Frame Pack::frame(int form, int row, int col) const
{
    Frame f{};
    if (!d_ || form < 0 || form >= forms_ || row < 0 || row >= rows_ || col < 0 || col >= cols_) return f;
    const uint8_t *e = d_ + block_[form] + 512 + 8 * (row * cols_ + col);
    const uint32_t off = le32(e);
    f.w = e[4];
    f.h = e[5];
    f.ox = static_cast<int8_t>(e[6]);
    f.oy = static_cast<int8_t>(e[7]);
    if (!f.w || !f.h || off + size_t(f.w) * f.h > n_) return Frame{};
    f.px = d_ + off;
    return f;
}

void Pack::palette(int form, uint16_t out[256]) const
{
    std::memset(out, 0, 512);
    if (!d_ || form < 0 || form >= forms_) return;
    const uint8_t *p = d_ + block_[form];
    for (int i = 0; i < 256; ++i) out[i] = uint16_t(p[2 * i] | p[2 * i + 1] << 8);
}

// ------------------------------------------------------------------ estado e lógica

bool Pet::init(const uint8_t *pack, size_t size, bool swap_bytes)
{
    swap_ = swap_bytes;
    form_ = -1;
    return pack_.open(pack, size);
}

void Pet::set_ui_assets(const uint8_t *data, size_t size)
{
    if (data && size >= 8 + 6 * 4096 + 36 * 1024 && std::memcmp(data, "TKPUI1\0\0", 8) == 0) { ui_ = data + 8; ui_n_ = size - 8; }
}

void Pet::set_backgrounds(const uint16_t *const bg[4])
{
    for (int i = 0; i < 4; ++i) bg_[i] = bg[i];
}

uint32_t Pet::rnd()
{
    seed ^= seed << 13;
    seed ^= seed >> 17;
    seed ^= seed << 5;
    return seed;
}

void Pet::talk(const char *m, uint32_t ms, int emo)
{
    bubble_emo_ = emo;
    std::snprintf(bubble_, sizeof(bubble_), "%s", m);
    bubble_until_ = now_ + ms;
}

const char *Pet::bubble() const
{
    if (st_.hearts == 0) return "Estou fraca... comida?";
    if (bubble_[0] && now_ < bubble_until_) return bubble_;
    return nullptr;
}

int Pet::ai_now() const { return st_.ai; }

/// Emoji do balão atual: o da frase sorteada; as mensagens fixas têm o seu (-1 = coração).
int Pet::bubble_emo() const
{
    if (st_.hearts == 0) return 9;
    if (bubble_[0] && now_ < bubble_until_) return bubble_emo_;
    if (!st_.sleep && ai_now() == 2) return 0;
    return -1;
}

int Pet::scene_index() const { return st_.sleep ? 3 : std::clamp<int>(st_.scene, 0, 2); }

void Pet::set_state(const State &s)
{
    dirty_ = true;
    st_ = s;
    level_ = level_of(st_.tokens);
    stage_ = stage_of(level_);
    apply_stage();
}

namespace {
void put16(uint8_t *p, uint32_t v) { p[0] = uint8_t(v); p[1] = uint8_t(v >> 8); }
void put32(uint8_t *p, uint32_t v) { put16(p, v); put16(p + 2, v >> 16); }
uint32_t get16(const uint8_t *p) { return uint32_t(p[0] | p[1] << 8); }
uint32_t get32(const uint8_t *p) { return get16(p) | get16(p + 2) << 16; }
}  // namespace

bool Pet::mark_done(int i) const
{
    switch (i) {
    case 0: return stats_.max_level >= 1;
    case 1: return stats_.meals >= 1;
    case 2: return stats_.games >= 1;
    case 3: return stats_.best >= 20;
    case 4: return stats_.minutes >= 60;
    case 5: return stats_.minutes >= 600;
    case 6: return stats_.best_streak >= 3;
    case 7: return stats_.max_level >= 10;
    case 8: return stats_.max_level >= 20;
    case 9: return stats_.max_level >= 40;
    default: return false;
    }
}

int Pet::marks_done() const
{
    int n = 0;
    for (int i = 0; i < kMarks; ++i) n += mark_done(i) ? 1 : 0;
    return n;
}

void Pet::save(uint8_t out[kSaveBytes]) const
{
    out[0] = 'T'; out[1] = 'K'; out[2] = 'S'; out[3] = 3;
    put32(out + 4, st_.tokens);
    out[8] = st_.hearts; out[9] = st_.joy; out[10] = st_.energy;
    put16(out + 11, st_.coins);
    out[13] = st_.sleep ? 1 : 0;
    out[14] = sem_ ? 1 : 0;
    put16(out + 15, st_.streak);
    put32(out + 17, st_.last_day);
    put32(out + 21, stats_.minutes);
    put16(out + 25, stats_.meals);
    put16(out + 27, stats_.games);
    put16(out + 29, stats_.best);
    put16(out + 31, stats_.best_streak);
    out[33] = stats_.max_level;
    put32(out + 34, comp_ms_);
    put32(out + 38, coin_ms_);
    put32(out + 42, hunger_ms_);
    put16(out + 46, uint32_t(std::min(6000.f, std::max(0.f, care_))));
}

bool Pet::load(const uint8_t *in, size_t n)
{
    // Versão 2 = save antigo, antes do bônus; versão 3 = atual (mesmo formato de bytes).
    if (!in || n != kSaveBytes || in[0] != 'T' || in[1] != 'K' || in[2] != 'S' || (in[3] != 2 && in[3] != 3)) return false;
    if (in[8] > 4 || in[9] > 100 || in[10] > 100 || get16(in + 11) > 999 || in[13] > 1 || in[14] > 1) return false;
    State s = st_;
    s.tokens = get32(in + 4);
    // Bônus único (pedido do Bryan, 2026-12-10): um save antigo sobe para no mínimo o nível 10 (Humana Diaba).
    // O próximo save sai como versão 3, então o bônus não se repete.
    if (in[3] == 2 && s.tokens < need(10)) s.tokens = need(10);
    s.hearts = in[8]; s.joy = in[9]; s.energy = in[10];
    s.coins = uint16_t(get16(in + 11));
    s.sleep = in[13] != 0;
    s.streak = uint16_t(get16(in + 15));
    s.last_day = get32(in + 17);
    s.ai = 0;
    set_state(s);
    set_outfit(in[14] != 0);
    stats_.minutes = get32(in + 21);
    stats_.meals = uint16_t(get16(in + 25));
    stats_.games = uint16_t(get16(in + 27));
    stats_.best = uint16_t(get16(in + 29));
    stats_.best_streak = uint16_t(get16(in + 31));
    stats_.max_level = in[33];
    comp_ms_ = std::min<uint32_t>(get32(in + 34), 59999);
    coin_ms_ = std::min<uint32_t>(get32(in + 38), 899999);
    hunger_ms_ = std::min<uint32_t>(get32(in + 42), 12u * 3600000u);
    care_ = float(std::min<uint32_t>(get16(in + 46), 6000));
    sleep_from_ = s.energy;
    return true;
}

void Pet::apply_stage()
{
    if (stage_ < 1) return;
    // blocos do pacote: 0 humana, 1-4 diabas cobertas, 5-8 diabas "Sem sutiã" (a humana só tem uma versão)
    const int form = stage_ == 1 ? 0 : (sem_ ? stage_ + 3 : stage_ - 1);
    if (form == form_) return;
    form_ = form;
    pack_.palette(form, pal_[0]);
    for (int i = 0; i < 256; ++i) {
        pal_[1][i] = dim565(pal_[0][i]);
        if (swap_) { pal_[0][i] = swap16(pal_[0][i]); pal_[1][i] = swap16(pal_[1][i]); }
    }
}

void Pet::set_clip(Clip c)
{
    if (c == clip_) return;
    clip_ = c;
    phase_ = 0;
}

/// Fala uma frase sorteada da categoria (o que ela está fazendo).
void Pet::chat(int cat, uint32_t ms)
{
    int n = 0;
    for (const Msg &m : kMsgs) if (m.cat == cat) ++n;
    if (!n) return;
    int k = int(rnd() % uint32_t(n));
    for (const Msg &m : kMsgs) if (m.cat == cat && k-- == 0) { talk(m.t, ms, m.emo); return; }
}

int Pet::chat_cat() const
{
    if (st_.sleep) return CDormir;
    switch (clip_) {
    case Derruba: return CChao;
    case Chute: return CChute;
    case Especial: return CChicote;
    case Andar: return CAndar;
    case Correr: return CCorrer;
    case Chicote: return ai_now() == 1 ? CTrab : CChicote;
    case Dano: return ai_now() == 3 ? CErro : CChao;
    case RowClip:
        switch (row_demon_) {
        case 5: case 17: return CAndar;
        case 6: case 18: return CCorrer;
        case 7: case 8: case 9: case 32: case 33: case 34: return CProv;
        case 14: case 15: case 16: case 24: case 25: return CChicote;
        case 2: case 3: case 4: case 23: return CAr;
        case 26: case 27: return CChute;
        case 10: case 11: case 12: case 13: case 19: case 20: case 21: case 22: case 28: return CChao;
        default: return CParado;
        }
    default: return ai_now() == 3 ? CErro : CParado;
    }
}

void Pet::set_row_clip(int row)
{
    if (clip_ == RowClip && row_demon_ == row) return;
    clip_ = RowClip;
    row_demon_ = row;
    phase_ = 0;
}

bool Pet::row_ok(int row) const { return form_ >= 0 && pack_.has(form_, pidx(row)); }

void Pet::tick(uint32_t now_ms)
{
    last_ = now_ ? now_ : now_ms;
    now_ = now_ms;
    const uint32_t dt = std::min<uint32_t>(100, now_ - last_);
    phase_ += dt;
    if (!remote_) {
        // XP sem tokens: companhia (20 por minuto acordada), moeda a cada 15 min, fome (-1 coração a cada 12 h acordada) e reserva de cuidados.
        care_ = std::min(6000.f, care_ + float(dt) * (7.f / 60000.f));
        if (!st_.sleep && (stage_ == 0 || st_.hearts > 0)) {
            comp_ms_ += dt;
            coin_ms_ += dt;
            if (comp_ms_ >= 60000) { comp_ms_ -= 60000; gain(20); ++stats_.minutes; }
            if (coin_ms_ >= 900000) { coin_ms_ -= 900000; if (st_.coins < 999) { ++st_.coins; dirty_ = true; } }
        }
        if (!st_.sleep && stage_ > 0) {
            hunger_ms_ += dt;
            if (hunger_ms_ >= 43200000u) { hunger_ms_ -= 43200000u; if (st_.hearts > 0) { --st_.hearts; dirty_ = true; } }
        }
    }
    imp_step(dt);
    if (level_ > stats_.max_level) stats_.max_level = uint8_t(std::min(level_, 255));
    if (stage_ == 0) return;
    if (game_.on) game_step();
    if (act_ != ActNone && now_ > act_until_) act_ = ActNone;
    // Comida: voa, ela saboreia e, ao fim, volta a sorrir.
    if (food_.on) {
        const uint32_t e = now_ - food_.t0;
        if (!food_.ate && e >= 700) { food_.ate = true; act_ = ActEat; act_until_ = now_ + 1300; }
        if (e > 1900) {
            food_.on = false;
            if (!remote_) {
                st_.hearts = uint8_t(std::min(4, st_.hearts + kFoodHearts[food_.idx]));
                st_.joy = uint8_t(std::min(100, st_.joy + 8));
                care_gain(300 + 150 * kFoodHearts[food_.idx]);
            }
            chat(CComer, 2600);
            act_ = ActVictory;
            act_until_ = now_ + 1100;
        }
    }
    int man = (st_.sleep || st_.hearts == 0) ? -1 : manual_;
    if (man >= 0 && !row_ok(man)) man = -1;
    const bool busy = act_ != ActNone || food_.on || game_.on || st_.sleep || ai_now() != 0 || st_.hearts == 0 || man >= 0;
    Clip c = Parado;
    int crow = -1;        // >= 0: toca essa linha da folha (clipe RowClip)
    float lift = 0.f;
    if (!busy) {
        patrol_step(c, crow, lift);
    } else {
        pat_on_ = false;
        if (!game_.on) tx_ = food_.on ? 80.f : px_;
        const float spd = man >= 0 ? speed_of(man) : 0.f;
        if (spd > 0.f) {   // vai e volta no cais
            if (px_ >= kPx1) mdir_ = -1;
            else if (px_ <= kPx0) mdir_ = 1;
            tx_ = mdir_ > 0 ? kPx1 : kPx0;
        }
        bool walking = false;
        if (std::fabs(tx_ - px_) > 1.f) {
            dir_ = tx_ > px_ ? 1 : -1;
            px_ += dir_ * (game_.on ? 0.05f : spd > 0.f ? spd : 0.016f) * float(dt);
            walking = true;
            if ((tx_ - px_) * dir_ < 0) px_ = tx_;
        }
        face_ = dir_;
        if (st_.hearts == 0) c = Fraca;
        else if (act_ == ActEat) c = Saborear;
        else if (act_ == ActVictory) c = Vitoria;
        else if (act_ == ActWake) c = Acordar;
        else if (act_ == ActPlay) c = Chicote;
        else if (game_.on) c = walking ? Correr : Parado;
        else if (man >= 0) {
            crow = man;
            if (backward(man)) face_ = -dir_;
            if (man == 2) lift = std::sin(3.14159f * float(now_ % 320) / 320.f) * 24.f;
            else if (man == 23) lift = 26.f + std::sin(float(now_) / 260.f) * 4.f;
        }
        else if (st_.sleep) c = Dormir;
        else if (walking) c = Andar;
        else if (ai_now() == 1) c = Chicote;
        else if (ai_now() == 2) c = Vitoria;
        else if (ai_now() == 3) c = Dano;
    }
    lift_ = lift;
    if (crow >= 0) set_row_clip(crow);
    else set_clip(c);
    // conversa espontânea: uma frase a cada 18-35 s, de acordo com o que ela está fazendo
    if (now_ >= chat_at_) {
        const bool talking = bubble_[0] && now_ < bubble_until_;
        if (chat_at_ != 0 && panel_ == PanelNone && !food_.on && !game_.on && !talking && st_.hearts > 0 && ai_now() != 2) chat(chat_cat(), 3600);
        chat_at_ = now_ + 8000 + rnd() % 16001;
    }
}

// ------------------------------------------------------------------ Imp

void Pet::imp_say(const char *m, uint32_t ms)
{
    std::snprintf(imp_.bub, sizeof imp_.bub, "%s", m);
    imp_.bub_until = now_ + ms;
    imp_.sticky = false;
    chat_at_ = std::max(chat_at_, now_ + ms + 1000);   // ela espera ele terminar
}

void Pet::imp_react(uint32_t ms)
{
    imp_.react_from = now_;
    imp_.react_until = now_ + ms;
}

void Pet::imp_chat()
{
    const char *const *list;
    size_t n;
    if (st_.sleep) { list = kImpSleep; n = sizeof kImpSleep / sizeof *kImpSleep; }
    else if (stage_ == 0) { list = kImpEgg; n = sizeof kImpEgg / sizeof *kImpEgg; }
    else if (st_.hearts <= 1 && rnd() % 2) { list = kImpHunger; n = sizeof kImpHunger / sizeof *kImpHunger; }
    else if (ai_now() == 1 && rnd() % 2) { list = kImpWork; n = sizeof kImpWork / sizeof *kImpWork; }
    else { list = kImpIdle; n = sizeof kImpIdle / sizeof *kImpIdle; }
    imp_say(list[rnd() % n], 3400);
}

Command Pet::imp_touch()
{
    if (imp_.sticky) return Command::GoLake;   // o aviso dele abre os agentes
    if (now_ - imp_.tap_t0 > 6000) imp_.taps = 0;
    if (imp_.taps == 0) imp_.tap_t0 = now_;
    ++imp_.taps;
    imp_react(950);
    if (imp_.taps >= 5) { imp_say("Para! Eu mordo... acho.", 2200); imp_.taps = 0; }
    else imp_say(kImpTouch[rnd() % (sizeof kImpTouch / sizeof *kImpTouch)], 2200);
    return Command::None;
}

void Pet::imp_step(uint32_t dt)
{
    const float her = px_ * 3.f, side = her < 240.f ? 1.f : -1.f;
    const bool alert = !game_.on && !st_.sleep && (ai_now() == 2 || ai_now() == 3);
    float tx = 0, ty = 0;
    if (game_.on) {
        if (now_ < imp_.fly_until) { tx = imp_.fx; ty = imp_.fy; } else { tx = 410.f; ty = 128.f; }   // fora do painel de pontos
    } else if (st_.sleep) {
        tx = her + (dir_ > 0 ? 1.f : -1.f) * 100.f; ty = 195.f;   // do lado oposto ao dos Zzz
    } else if (alert) {
        tx = her + side * 120.f; ty = 118.f;
    } else {
        if (now_ >= imp_.wander_at) {
            imp_.wx = float(int(rnd() % 61) - 30);
            imp_.wy = float(int(rnd() % 41) - 20);
            imp_.wander_at = now_ + 3000 + rnd() % 3000;
        }
        tx = her + side * 125.f + imp_.wx; ty = 140.f + imp_.wy;
    }
    tx = std::clamp(tx, 54.f, 426.f);
    const float k = 1.f - std::exp(-float(dt) / 260.f), dx = tx - imp_.x;
    imp_.x += dx * k;
    imp_.y += (ty - imp_.y) * k;
    if (std::fabs(dx) > 12.f) imp_.right = dx > 0;      // olha para onde voa
    else imp_.right = her > imp_.x;                     // parado, olha para ela
    // aviso fixo dos agentes (é ele quem chama); fora disso a fala é temporária
    if (alert) {
        std::snprintf(imp_.bub, sizeof imp_.bub, "%s", ai_now() == 2 ? "Tem agente chamando!" : "Agente com erro!");
        imp_.bub_until = now_ + 100000;
        imp_.sticky = true;
    } else if (imp_.sticky) {
        imp_.sticky = false;
        imp_.bub[0] = 0;
    }
    if (imp_.bub[0] && !imp_.sticky && now_ >= imp_.bub_until) imp_.bub[0] = 0;
    // conversa espontânea: uma fala a cada 20-50 s, sem pisar na dela
    if (now_ >= imp_.next_chat) {
        const bool she_talks = bubble_[0] && now_ < bubble_until_;
        if (imp_.next_chat == 0) imp_.next_chat = now_ + 10000 + rnd() % 15001;
        else if (she_talks || panel_ != PanelNone || food_.on || game_.on || imp_.bub[0]) imp_.next_chat = now_ + 2500;
        else { imp_chat(); imp_.next_chat = now_ + 20000 + rnd() % 30001; }
    }
}

void Pet::draw_imp(uint16_t *fb)
{
#ifdef TOKIBI_HAVE_IMP
    const Gfx g{fb, swap_};
    const bool react = now_ < imp_.react_until, alert = imp_.sticky;
    const int strip = react ? 1 : alert ? 2 : 0;
    const int w = kImpW[strip], h = kImpH[strip], n = kImpN[strip];
    int fr;
    if (react) fr = int((now_ - imp_.react_from) / 80) % n;
    else if (alert) fr = int(now_ / 110) % n;
    else fr = int(now_ / (st_.sleep ? 220 : 90)) % n;
    const uint8_t *px = (strip == 0 ? kImpHover : strip == 1 ? kImpTaunt : kImpAlert) + size_t(fr) * w * h;
    constexpr int S = 3;
    const float bob = std::sin(float(now_) / 420.f) * (alert ? 6.f : 4.f);
    const int ox = int(imp_.x) - w * S / 2, oy = int(imp_.y + bob) - h * S / 2;
    for (int j = 0; j < h; ++j)
        for (int i = 0; i < w; ++i) {
            const uint8_t v = px[j * w + (imp_.right ? w - 1 - i : i)];   // a folha olha para a esquerda
            if (!v) continue;
            uint32_t c = kImpPal[v];
            if (st_.sleep) {   // mesmo tom escurecido do cenário dormindo
                const uint32_t r = (c >> 16 & 255) * 62 / 100 + 10, gg = (c >> 8 & 255) * 62 / 100 + 10, b = (c & 255) * 62 / 100 + 30;
                c = r << 16 | gg << 8 | b;
            }
            g.rect(ox + i * S, oy + j * S, S, S, g.sc(c));
        }
    if (!game_.on) add_zone(ox - 6, oy - 6, w * S + 12, h * S + 12, ZImp);
    if (imp_.bub[0]) {
        const int tw = static_cast<int>(std::strlen(imp_.bub)) * 8, bw = tw + 24, bh = 28;
        const int bx = std::clamp(int(imp_.x) - bw / 2, 6, 474 - bw);
        const int by = game_.on ? std::min(oy + h * S + 8, 280) : std::clamp(oy - 40, 58, 250);   // no jogo fica embaixo, longe do painel de pontos
        const int tx = std::clamp(int(imp_.x), bx + 14, bx + bw - 14);
        g.tint(bx + 3, by + 4, bw, bh, 0x000000, 90);
        panel(g, bx, by, bw, bh, false, 0x2A1014, 255);
        const uint16_t edge = g.sc(0xB4263A), fillc = g.sc(0x2A1014);
        for (int k = 0; k < (game_.on ? 0 : 9); ++k) {
            const int half = 9 - k, y = by + bh - 2 + k;
            g.rect(tx - half, y, half * 2 + 1, 1, edge);
            if (half > 2) g.rect(tx - half + 2, y, half * 2 - 3, 1, fillc);
        }
        add_label(bx + bw / 2, by + 15, tw + 8, 14, 1, 0xFFD9B0, imp_.bub);
        if (imp_.sticky) add_zone(bx, by - 6, bw, bh + 16, ZChip);
    }
#else
    (void)fb;
#endif
}

// ------------------------------------------------------------------ patrulha

bool Pet::fx_kind_ok(int kind) const
{
    if (!fxp_.ok() || stage_ < 1) return false;
    const FormFx &F = kFormFx[std::clamp(stage_ - 1, 0, 4)];
    auto any = [&](const char *const *list, int cap) {
        for (int i = 0; i < cap && list[i]; ++i) if (fxp_.find(list[i]) >= 0) return true;
        return false;
    };
    switch (kind) {
    case 13: return any(F.hits, 4);
    case 14:
        for (const SpecialDef &s : F.sp) if (s.hit && fxp_.find(s.hit) >= 0 && (!s.shot || fxp_.find(s.shot) >= 0)) return true;
        return false;
    case 15: return any(F.cel, 4);
    case 16: return any(F.burn, 3);
    case 17:
        for (int i = 0; i < 4; ++i) if (any(F.aura[i], 3)) return true;
        return false;
    default: return true;
    }
}

/// Sorteia e monta a próxima rotina do cais (a da prévia da barra de tarefas; passos em `pat_`).
void Pet::patrol_build()
{
    int w[kNumKinds], tot = 0;
    for (int k = 0; k < kNumKinds; ++k) {
        bool ok = !(k == pat_last_ && k != 1) && (k < 13 || fx_kind_ok(k));   // não repete a mesma, exceto andar
        for (int r : kKinds[k].rows) if (r >= 0 && !row_ok(r)) ok = false;
        w[k] = ok ? kKinds[k].w : 0;
        tot += w[k];
    }
    int kind = 0;
    if (tot > 0) {
        int x = int(rnd() % uint32_t(tot));
        for (int k = 0; k < kNumKinds; ++k) if ((x -= w[k]) < 0) { kind = k; break; }
    }
    pat_last_ = kind;
    Patrol &P = pat_;
    P.n = 0;
    P.nfx = 0;
    float x = px_;
    int d = dir_;
    auto room = [&](float dist, bool back) {
        float to = x + float(back ? -d : d) * dist;
        if (to < kPx0 || to > kPx1) { d = -d; to = x + float(back ? -d : d) * dist; }
        return std::clamp(to, kPx0, kPx1);
    };
    auto add = [&](const PStep &st) { if (P.n < 5) P.s[P.n++] = st; };
    auto hold = [&](int row, int cycles) { add({RowClip, uint8_t(row), 0, int8_t(d), row_dur(row, cycles), 0, x, x, 0.f}); };
    auto move = [&](int row, float dist, bool back) {
        const float to = room(dist, back);
        add({RowClip, uint8_t(row), 0, int8_t(d), std::max<uint32_t>(500, uint32_t(std::fabs(to - x) / speed_of(row))), 0, x, to, 0.f});
        x = to;
    };
    auto frac = [&]() { return float(rnd() % 1000) / 1000.f; };
    switch (kind) {
    case 0: hold(0, 3); break;
    case 1: move(5, 18.f + frac() * 28.f, false); break;
    case 2: move(17, 18.f + frac() * 28.f, false); break;
    case 3: move(8, 16.f + frac() * 24.f, true); break;
    case 4: move(6, 34.f + frac() * 34.f, false); break;
    case 5: move(18, 34.f + frac() * 34.f, false); break;
    case 6: move(7, 10.f + frac() * 12.f, true); break;
    case 7: hold(9, 3); break;
    case 8: hold(14, 3); break;
    case 9: {   // pular: arco de 24 px a cada ciclo
        const float to = room(12.f, false);
        add({RowClip, 2, 1, int8_t(d), row_dur(2, 2), row_dur(2, 1), x, to, 24.f});
        x = to;
        break;
    }
    case 10: {  // voo: abre as asas e sobe, paira, cai e é derrubada
        add({RowClip, 3, 2, int8_t(d), row_dur(3), 0, x, x, 28.f});
        const float to = room(44.f, false);
        add({RowClip, 23, 3, int8_t(d), row_dur(23, 3), 0, x, to, 28.f});
        x = to;
        add({RowClip, 4, 4, int8_t(d), row_dur(4) + 60, 0, x, x, 28.f});
        add({Derruba, 0, 0, int8_t(d), row_dur(19) + row_dur(20) + row_dur(21), 0, x, x, 0.f});
        break;
    }
    case 11: add({Chute, 0, 0, int8_t(d), row_dur(26) + row_dur(27), 0, x, x, 0.f}); break;
    case 12: hold(28, 5); break;
    case 13: case 14: case 15: case 16: case 17: {   // com efeito do Bloodmoon, da forma atual
        const FormFx &F = kFormFx[std::clamp(stage_ - 1, 0, 4)];
        // Sorteia entre os nomes que o pacote tem; devolve o índice do efeito (ou -1).
        auto pick = [&](const char *const *list, int cap) {
            int cand[4], n = 0;
            for (int i = 0; i < cap && list[i]; ++i) { const int id = fxp_.find(list[i]); if (id >= 0) cand[n++] = id; }
            return n ? cand[rnd() % uint32_t(n)] : -1;
        };
        // Vira para o lado com espaço para o alvo (a camada tem 192 px; os pés ficam em x*1,2).
        auto face_for = [&](int reach) {
            const float feet = x * 3.f / 2.5f;
            const bool r = feet + float(reach) + 20.f <= 192.f, l = feet - float(reach) - 20.f >= 0.f;
            if (r && l) return (rnd() & 1) ? 1 : -1;
            return r ? 1 : l ? -1 : (feet < 96.f ? 1 : -1);
        };
        auto part = [&](int idx, uint8_t k, bool loop, int reach, uint32_t start, uint32_t dur) {
            if (P.nfx < 3) P.fx[P.nfx++] = {int16_t(idx), k, loop, int16_t(reach), start, dur};
        };
        if (kind == 13) {
            const int id = pick(F.hits, 4);
            d = face_for(kHitReach);
            const uint32_t dur = fxp_.duration(id), clip_len = row_dur(15) + row_dur(16), apex = 70u * kApexFrame;
            const uint32_t start = apex > dur / 5 ? apex - dur / 5 : 0;
            add({Chicote, 0, 0, int8_t(d), std::max(clip_len, start + dur) + 250, 0, x, x, 0.f, clip_len});
            part(id, 0, false, kHitReach, start, dur);
        } else if (kind == 14) {
            const SpecialDef *cand[4];
            int n = 0;
            for (const SpecialDef &s : F.sp)
                if (s.hit && fxp_.find(s.hit) >= 0 && (!s.shot || fxp_.find(s.shot) >= 0)) cand[n++] = &s;
            const SpecialDef &sp = *cand[rnd() % uint32_t(n)];
            d = face_for(sp.reach);
            const uint32_t clip_len = row_dur(24) + row_dur(25), apex = 70u * kApexFrame;
            uint32_t hit_from = apex;
            if (sp.shot) { part(fxp_.find(sp.shot), 2, true, sp.reach, apex, kShotMs); hit_from = apex + kShotMs; }
            const int hit = fxp_.find(sp.hit);
            const uint32_t dur = fxp_.duration(hit), back = uint32_t(sp.pico * float(dur));
            const uint32_t start = hit_from > back ? hit_from - back : 0;
            part(hit, 0, false, sp.reach, start, dur);
            add({Especial, 0, 0, int8_t(d), std::max(clip_len, start + dur) + 250, 0, x, x, 0.f, clip_len});
        } else if (kind == 15) {
            const int id = pick(F.cel, 4);
            const uint32_t dur = fxp_.duration(id);
            add({Vitoria, 0, 0, int8_t(d), dur + 150, 0, x, x, 0.f});
            part(id, 1, false, 0, 0, dur);
        } else if (kind == 16) {
            const int id = pick(F.burn, 3);
            const uint32_t dur = fxp_.duration(id);
            add({Chamas, 0, 0, int8_t(d), dur + 200, 0, x, x, 0.f});
            part(id, 1, true, 0, 0, dur);
        } else {
            int sets[4], n = 0;
            for (int i = 0; i < 4; ++i)
                for (int j = 0; j < 3 && F.aura[i][j]; ++j) if (fxp_.find(F.aura[i][j]) >= 0) { sets[n++] = i; break; }
            const int s = sets[rnd() % uint32_t(n)];
            const uint32_t ms = 4500 + rnd() % 2500;
            add({Parado, 0, 0, int8_t(d), ms, 0, x, x, 0.f});
            for (int j = 0; j < 3 && F.aura[s][j]; ++j) { const int id = fxp_.find(F.aura[s][j]); if (id >= 0) part(id, 1, true, 0, 0, ms); }
        }
        break;
    }
    }
    dir_ = d;
    P.t0 = now_;
    P.total = 0;
    for (int i = 0; i < P.n; ++i) P.total += P.s[i].dur;
    pat_on_ = true;
}

void Pet::patrol_step(Clip &clip, int &row, float &lift)
{
    if (!pat_on_ || now_ - pat_.t0 >= pat_.total) patrol_build();
    const uint32_t t = now_ - pat_.t0;
    const PStep *s = &pat_.s[pat_.n - 1];
    uint32_t acc = 0;
    for (int i = 0; i < pat_.n; ++i) {
        if (t < acc + pat_.s[i].dur) { s = &pat_.s[i]; break; }
        acc += pat_.s[i].dur;
    }
    const uint32_t lt = t > acc ? t - acc : 0;
    const float p = std::min(1.f, float(lt) / float(std::max<uint32_t>(1, s->dur))), e = p * p * (3.f - 2.f * p);
    px_ = s->x0 + (s->x1 - s->x0) * p;
    dir_ = face_ = s->face;   // de costas: olha para s->face e anda para o lado oposto (x0 -> x1 já aponta para lá)
    lift = 0.f;
    switch (s->lift_kind) {
    case 1: lift = std::sin(3.14159f * float(lt % std::max<uint32_t>(1, s->arc)) / float(std::max<uint32_t>(1, s->arc))) * s->alt; break;
    case 2: lift = s->alt * e; break;
    case 3: lift = s->alt + std::sin(float(lt) / 260.f) * 4.f; break;
    case 4: lift = s->alt * (1.f - p * p); break;
    default: break;
    }
    if (s->one && lt >= s->one) { clip = Parado; row = -1; }   // golpe ou especial já tocou: fica parada até o efeito acabar
    else if (s->clip == RowClip) { clip = RowClip; row = s->row; }
    else { clip = Clip(s->clip); row = -1; }
}

// ------------------------------------------------------------------ XP

void Pet::gain(uint32_t xp)
{
    if (remote_ || xp == 0) return;
    const int l0 = level_, s0 = stage_;
    st_.tokens = st_.tokens > 0xFFFFFFFFu - xp ? 0xFFFFFFFFu : st_.tokens + xp;
    level_ = level_of(st_.tokens);
    stage_ = stage_of(level_);
    if (stage_ != s0) apply_stage();
    dirty_ = true;
    if (stage_ > s0) talk(s0 == 0 ? "Ela chocou!" : "Evolui! Olha so!", 3000, 1);
    else if (level_ > l0) {
        char b[28];
        std::snprintf(b, sizeof b, "Nivel %d!", level_);
        talk(b, 2200);
    }
}

uint32_t Pet::care_gain(uint32_t want)
{
    if (remote_) return 0;
    const uint32_t take = std::min<uint32_t>(want, static_cast<uint32_t>(care_));
    if (take == 0) return 0;
    care_ -= float(take);
    // A reserva está em "pontos de cuidado"; o XP real escala com o nível (span/20000, minimo 1).
    const int l = std::min(60, level_);
    const double f = std::max(1.0, (double(need(l + 1)) - double(need(l))) / 20000.0);
    const uint32_t xp = uint32_t(std::min(4.0e9, std::floor(double(take) * f + 0.5)));
    gain(xp);
    return xp;
}

void Pet::wake_bonus()
{
    if (remote_ || sleep_from_ >= 60 || st_.energy < 90) return;
    sleep_from_ = 100;
    const uint32_t xp = care_gain(800);
    if (xp) {
        char b[28];
        std::snprintf(b, sizeof b, "Descansei! +%u XP", unsigned(xp));
        talk(b, 2400);
    }
}

void Pet::end_game()
{
    game_.on = false;
    const int sc = game_.score;
    if (stats_.games < 65535) ++stats_.games;
    stats_.best = uint16_t(std::max<int>(stats_.best, std::min(sc, 65535)));
    if (remote_) {   // com o PC ligado os prêmios (moedas, alegria, XP) são dele: a placa só avisa os pontos
        report_score_ = sc;
        char b[28];
        std::snprintf(b, sizeof b, "%d pontos!", sc);
        talk(b, 2800, 1);
        imp_say(sc < 8 ? "So isso? Ate eu faria melhor." : sc < 25 ? "Nada mal, humano." : "A patroa vai se orgulhar!", 2800);
        act_ = ActVictory;
        act_until_ = now_ + 1400;
        dirty_ = true;
        return;
    }
    st_.coins = uint16_t(std::min(999, st_.coins + sc / 4));
    st_.joy = uint8_t(std::min(100, st_.joy + std::min(40, sc * 3)));
    st_.energy = uint8_t(st_.energy >= 12 ? st_.energy - 12 : 0);
    const uint32_t xp = care_gain(300u + 60u * unsigned(sc));
    char b[28];
    if (xp) std::snprintf(b, sizeof b, "%d pontos! +%u XP", sc, unsigned(xp));
    else std::snprintf(b, sizeof b, "%d pontos! Sem XP: cansada", sc);
    talk(b, 2800, 1);
    imp_say(sc < 8 ? "So isso? Ate eu faria melhor." : sc < 25 ? "Nada mal, humano." : "A patroa vai se orgulhar!", 2800);
    act_ = ActVictory;
    act_until_ = now_ + 1400;
    dirty_ = true;
}

/// Um passo do jogo: fim, nascimento de chamas (mais rápido até o fim) e chamas que apagam (zeram o combo).
void Pet::game_step()
{
    if (now_ >= game_.until) { end_game(); return; }
    const float prog = float(now_ - game_.t0) / 12000.f;
    for (Flame &f : game_.fl)
        if (f.on && now_ - f.born >= f.life) { f.on = false; game_.combo = 0; }
    if (now_ >= game_.next) {
        int slot = -1;
        for (int i = 0; i < 3; ++i) if (!game_.fl[i].on) { slot = i; break; }
        if (slot >= 0) {
            float X = 0, Y = 0;
            for (int t = 0; t < 8; ++t) {
                X = 50.f + float(rnd() % 380); Y = 100.f + float(rnd() % 130);
                bool ok = true;
                for (const Flame &o : game_.fl) if (o.on && std::hypot(o.x - X, o.y - Y) <= 95.f) ok = false;
                if (ok) break;
            }
            const bool gold = rnd() % 100 < 14;
            game_.fl[slot] = {X, Y, now_, gold ? 1300u : uint32_t(2100.f - prog * 600.f), true, gold};
            imp_.fx = X + (X < 240.f ? 70.f : -70.f); imp_.fy = std::clamp(Y - 30.f, 128.f, 215.f); imp_.fly_until = now_ + 650;   // o Imp voa até lá e "acende"
            if (gold) imp_say("Dourada! Pega!", 1200);
        }
        game_.next = now_ + uint32_t(780.f - 330.f * prog) + rnd() % 140;
    }
    for (Pop &p : game_.pops) if (p.on && now_ - p.t0 >= 700) p.on = false;
}

/// Toque numa chama: ponto (dourada vale 3) vezes o combo (x2 a cada 4 acertos seguidos, até x3); ela corre até lá e dá uma chicotada.
void Pet::game_catch(int k)
{
    Flame &f = game_.fl[k];
    const int m = 1 + std::min(2, game_.combo / 4), pts = (f.gold ? 3 : 1) * m;
    game_.score += pts;
    ++game_.combo;
    for (Pop &p : game_.pops) if (!p.on) { p = {f.x, f.y, now_, uint8_t(pts), true, f.gold}; break; }
    tx_ = std::clamp(f.x / 3.f, 40.f, 116.f);
    act_ = ActPlay;
    act_until_ = now_ + 380;
    imp_react(420);
    f.on = false;
    dirty_ = true;
}

void Pet::set_today(uint32_t day)
{
    if (remote_ || day == 0 || day == st_.last_day) return;
    const bool seq = st_.last_day != 0 && day == st_.last_day + 1;
    st_.streak = seq ? uint16_t(std::min(9999, st_.streak + 1)) : uint16_t(1);
    st_.last_day = day;
    stats_.best_streak = std::max(stats_.best_streak, st_.streak);
    const unsigned k = std::min<unsigned>(st_.streak, 7);
    st_.coins = uint16_t(std::min<unsigned>(999, st_.coins + std::min(k, 5u)));
    gain(1000u * k);
    char b[28];
    std::snprintf(b, sizeof b, "Dia %d seguido! +%u XP", int(st_.streak), 1000u * k);
    talk(b, 3200, 1);
    dirty_ = true;
}

// ------------------------------------------------------------------ ações

bool Pet::blocked()
{
    if (stage_ == 0) { talk("Desperta com 50 mil de XP.", 2400); return true; }
    return false;
}

Command Pet::do_tap()
{
    if (stage_ == 0) {
        if (!remote_) care_gain(10);
        talk("Quentinho... 50 mil de XP.", 2400);
        return Command::None;
    }
    if (food_.on || game_.on || st_.hearts == 0) return Command::None;
    if (st_.sleep) {
        if (!remote_) st_.sleep = false;
        act_ = ActWake; act_until_ = now_ + 1650; talk("Bom dia!", 2000);
        wake_bonus();
        return Command::Wake;
    }
    act_ = ActVictory;
    act_until_ = now_ + 900;
    if (!remote_) { st_.joy = uint8_t(std::min(100, st_.joy + 4)); care_gain(10); }
    return Command::Pet;
}

Command Pet::do_feed(int food)
{
    if (food_.on || blocked()) return Command::None;
    panel_ = PanelNone;
    if (st_.hearts >= 4) { talk("Estou cheia!", 2000); return Command::None; }
    if (st_.coins < kFoodCost[food]) { talk("Sem moedas...", 2000); return Command::None; }
    if (!remote_) st_.coins = uint16_t(st_.coins - kFoodCost[food]);
    if (stats_.meals < 65535) ++stats_.meals;
    if (!remote_) st_.sleep = false;
    manual_ = -1;
    food_ = {true, food, now_, false};
    arg_ = food;
    return Command::Feed;
}

Command Pet::do_play()
{
    if (blocked()) return Command::None;
    panel_ = PanelNone;
    if (st_.hearts == 0) { talk("Alimente antes...", 2000); return Command::None; }
    if (st_.energy < 12) { talk("To com sono...", 2000); return Command::None; }
    if (game_.on) return Command::None;
    if (remote_ && st_.sleep) { talk("Acorda ela antes...", 2000); return Command::None; }   // o sono é do PC
    {   // mini-jogo "pegue as chamas" (12 s), igual ao do app; com o PC ligado só os pontos vão para ele
        if (!remote_) st_.sleep = false;
        manual_ = -1;
        game_ = {};
        game_.on = true;
        game_.t0 = now_;
        game_.until = now_ + 12000;
        game_.next = now_ + 400;
        imp_say("Eu acendo, voce pega!", 2000);
        bubble_[0] = 0;
        return Command::Play;
    }
}

Command Pet::do_sleep()
{
    if (blocked()) return Command::None;
    panel_ = PanelNone;
    const bool sleeping = !st_.sleep;
    if (!remote_ && sleeping) sleep_from_ = st_.energy;
    if (!remote_) st_.sleep = sleeping;
    bubble_[0] = 0;
    food_.on = false;
    act_ = ActNone;
    if (sleeping) manual_ = -1;
    else { act_ = ActWake; act_until_ = now_ + 1650; wake_bonus(); }
    return sleeping ? Command::Sleep : Command::Wake;
}

void Pet::pick_action(int row)
{
    if (blocked()) return;
    if (row < 0) { manual_ = -1; panel_ = PanelNone; talk("Automatico!", 1500); return; }
    if (!row_ok(row)) { talk("So na Humana Diaba.", 2000); panel_ = PanelNone; return; }
    panel_ = PanelNone;
    if (st_.hearts == 0) { talk("Estou fraca... comida?", 2000); return; }
    manual_ = row;
    if (!remote_) st_.sleep = false;
    food_.on = false;
    act_ = ActNone;
    bubble_[0] = 0;
    clip_ = kClips;   // reinicia a animação
}

Command Pet::touch(int x, int y)
{
    arg_ = 0;
    dirty_ = true;
    for (int i = last_nz_ - 1; i >= 0; --i) {
        const ZoneRect &z = last_zones_[i];
        if (x < z.x || x >= z.x + z.w || y < z.y || y >= z.y + z.h) continue;
        if (z.id >= ZFlame && z.id < ZFlame + 3) {
            const int k = int(z.id) - int(ZFlame);
            if (game_.on && game_.fl[k].on) game_catch(k);
            return Command::None;
        }
        if (game_.on && ((z.id >= ZEnseada && z.id <= ZEvo && z.id != ZBrincar) || z.id == ZProfile)) game_.on = false;   // outro botão cancela a brincadeira
        switch (z.id) {
        case ZPet: return do_tap();
        case ZChip: return Command::GoLake;
        case ZClose: panel_ = PanelNone; return Command::None;
        case ZEnseada: return Command::GoLake;
        case ZComer: if (!blocked()) panel_ = panel_ == PanelFood ? PanelNone : PanelFood; return Command::None;
        case ZBrincar: return do_play();
        case ZDormir: return do_sleep();
        case ZAcoes: if (!blocked()) panel_ = panel_ == PanelActions ? PanelNone : PanelActions; return Command::None;
        case ZEvo: panel_ = panel_ == PanelEvo ? PanelNone : PanelEvo; return Command::None;
        case ZImp: return imp_touch();
        case ZProfile: tab_ = 0; panel_ = panel_ == PanelProfile ? PanelNone : PanelProfile; food_.on = false; return Command::None;
        case ZTabPerfil: tab_ = 0; return Command::None;
        case ZTabMarcos: tab_ = 1; return Command::None;
        case ZAuto: pick_action(-1); return Command::None;
        case ZOutfit:
            set_outfit(!sem_);
            // A humana (nv 1 a 9) só tem uma folha: avisa que a troca aparece a partir da Humana Diaba, como no app.
            talk(stage_ <= 1 ? "Roupa vale do nv 10!" : sem_ ? "Sem sutia!" : "Coberta!", 2000);
            return Command::None;
        default:
            if (z.id >= ZFood && z.id < ZFood + 6) return do_feed(int(z.id) - int(ZFood));
            if (z.id >= ZAction && z.id < ZAction + kNumFav) { pick_action(kFav[int(z.id) - int(ZAction)].drow); return Command::None; }
            return Command::None;
        }
    }
    panel_ = PanelNone;
    return Command::None;
}

// ------------------------------------------------------------------ desenho

bool Pet::frame_now(Frame &out) const
{
    if (form_ < 0) return false;
    Seg rseg{};
    ClipDef rdef{};
    const ClipDef *dp = &kDefs[clip_ < kClips ? clip_ : Parado];
    if (clip_ == RowClip) {
        const int pi = pidx(row_demon_);
        rseg = {uint8_t(pi), kCat[pi].fr, kCat[pi].ms, nullptr};
        rdef = {&rseg, 1, false, -1};
        dp = &rdef;
    }
    const ClipDef &def = *dp;
    uint32_t cycle = 0;
    for (int i = 0; i < def.n; ++i) cycle += def.segs[i].frames * def.segs[i].ms;
    uint32_t pos = def.hold ? std::min(phase_, cycle - 1) : phase_ % cycle;
    if (def.loop_from >= 0) {
        uint32_t lead = 0;
        for (int i = 0; i < def.loop_from; ++i) lead += def.segs[i].frames * def.segs[i].ms;
        pos = phase_ < lead ? phase_ : lead + (phase_ - lead) % (cycle - lead);
    }
    for (int i = 0; i < def.n; ++i) {
        const Seg &s = def.segs[i];
        const uint32_t span = s.frames * s.ms;
        if (pos < span) {
            const int step = static_cast<int>(pos / s.ms);
            out = pack_.frame(form_, s.row, s.order ? s.order[step] : step);
            return true;
        }
        pos -= span;
    }
    return false;
}

void Pet::draw_shadow(uint16_t *fb)
{
    const Gfx g{fb, swap_};
    const int cx = static_cast<int>(px_ * 3.f), rx = static_cast<int>(kHalf * 2.5f), ry = 8;
    for (int dy = -ry; dy <= ry; ++dy) {
        const float k = 1.f - float(dy * dy) / float(ry * ry);
        const int hw = static_cast<int>(rx * std::sqrt(k));
        g.tint(cx - hw, kShadowY + dy, hw * 2 + 1, 1, 0x000000, 85);
    }
}

void Pet::draw_pet(uint16_t *fb)
{
    Frame f;
    if (!frame_now(f) || !f.px) return;
    // Camada de 192x128 ampliada 2,5x (cada pixel da arte vale 2,5 px de tela), como na prévia v14.
    const uint16_t *pal = pal_[st_.sleep ? 1 : 0];
    const int feet_lx = static_cast<int>(std::lround(px_ * 3.f / 2.5f));
    top_y_ = static_cast<int>((kFeetLy + f.oy - std::lround(lift_)) * 5 / 2);   // topo do sprite na tela (o balão fica acima)
    const bool mirror = face_ > 0;
    const int lift = static_cast<int>(std::lround(lift_));
    for (int j = 0; j < f.h; ++j) {
        const int ly = kFeetLy + f.oy + j - lift;
        const int y0 = std::max(0, ly * 5 / 2), y1 = std::min(kH, (ly + 1) * 5 / 2);
        if (y1 <= y0) continue;
        const uint8_t *row = f.px + j * f.w;
        for (int i = 0; i < f.w; ++i) {
            const uint8_t idx = row[i];
            if (!idx) continue;
            const int rx = mirror ? -(f.ox + i) - 1 : f.ox + i;
            const int lx = feet_lx + rx;
            const int x0 = std::max(0, lx * 5 / 2), x1 = std::min(kW, (lx + 1) * 5 / 2);
            const uint16_t c = pal[idx];
            for (int y = y0; y < y1; ++y)
                for (int x = x0; x < x1; ++x) fb[y * kW + x] = c;
        }
    }
}

void Pet::blit_fx(uint16_t *fb, const uint8_t *blob, int frames, int frame, int layer, int ax, int ay, bool flip)
{
    const uint8_t *pal = blob + 2 * frames + layer * 512;
    const uint8_t *e = blob + 2 * frames + 1536 + (layer * frames + frame) * 8;
    const uint32_t off = le32(e);
    const int w = e[4], h = e[5], ox = static_cast<int8_t>(e[6]), oy = static_cast<int8_t>(e[7]);
    if (!off || !w || !h) return;
    uint16_t lut[256];
    for (int i = 1; i < 256; ++i) { const uint16_t v = uint16_t(pal[2 * i] | pal[2 * i + 1] << 8); lut[i] = swap_ ? swap16(v) : v; }
    const Gfx g{fb, swap_};
    for (int j = 0; j < h; ++j) {
        const int ly = ay + oy + j;
        const int y0 = std::max(0, ly * 5 / 2), y1 = std::min(kH, (ly + 1) * 5 / 2);
        if (y1 <= y0) continue;
        const uint8_t *row = blob + off + j * w;
        for (int i = 0; i < w; ++i) {
            const uint8_t idx = row[i];
            if (!idx) continue;
            const int lx = ax + (flip ? -(ox + i) - 1 : ox + i);
            const int x0 = std::max(0, lx * 5 / 2), x1 = std::min(kW, (lx + 1) * 5 / 2);
            if (x1 <= x0) continue;
            if (layer < 2) {
                for (int y = y0; y < y1; ++y) for (int x = x0; x < x1; ++x) fb[y * kW + x] = lut[idx];
            } else {   // brilho: soma luz (cor premultiplicada), saturando em cada canal
                const int sr = (pal[2 * idx + 1] >> 3) & 31, sg = ((pal[2 * idx + 1] & 7) << 3 | pal[2 * idx] >> 5) & 63, sb = pal[2 * idx] & 31;
                for (int y = y0; y < y1; ++y)
                    for (int x = x0; x < x1; ++x) {
                        const uint16_t p = g.nat(fb[y * kW + x]);
                        const int r = std::min(31, ((p >> 11) & 31) + sr), gg = std::min(63, ((p >> 5) & 63) + sg), b = std::min(31, (p & 31) + sb);
                        fb[y * kW + x] = g.st(uint16_t(r << 11 | gg << 5 | b));
                    }
            }
        }
    }
}

/// Efeitos do passo da patrulha em curso: `under` = camada de baixo (antes dela); senão a de cima e o brilho (depois).
void Pet::draw_fx(uint16_t *fb, bool under)
{
    if (!pat_on_ || pat_.nfx == 0 || !fxp_.ok() || stage_ < 1) return;
    const uint32_t t = now_ - pat_.t0;
    if (t >= pat_.total) return;
    const int dirn = face_ > 0 ? 1 : -1, feet = static_cast<int>(std::lround(px_ * 3.f / 2.5f));
    for (int p = 0; p < pat_.nfx; ++p) {
        const FxPart &f = pat_.fx[p];
        const int64_t pt = int64_t(t) - int64_t(f.start);
        if (pt < 0) continue;
        int ax = feet, ay = kFeetLy;
        bool flip = face_ > 0;
        if (f.kind == 2) {   // projétil: sai de perto dela e voa até o alvo
            if (uint32_t(pt) >= f.dur) continue;
            ax = feet + dirn * static_cast<int>(std::lround(kShotFrom + float(f.reach - kShotFrom) * float(pt) / float(f.dur)));
            ay = kFeetLy - kShotRise;
            flip = face_ <= 0;
        } else if (f.kind == 0) {
            ax = feet + dirn * f.reach;
        }
        const uint8_t *b = fxp_.blob(f.idx);
        if (!b) continue;
        const int frame = fxp_.frame_at(b, f.idx, uint32_t(pt), f.kind == 2 ? true : f.loop);
        if (frame < 0) continue;
        const int n = fxp_.frames(f.idx);
        if (under) blit_fx(fb, b, n, frame, 0, ax, ay, flip);
        else { blit_fx(fb, b, n, frame, 1, ax, ay, flip); blit_fx(fb, b, n, frame, 2, ax, ay, flip); }
    }
}

void Pet::draw_egg(uint16_t *fb, int cx, int cy, int s, bool beat, bool dim)
{
    // Coração pulsante em pixel art (arte própria). O ovo animado do Bloodmoon fica para a etapa 2B.
    static const char *kHeart[] = {".##...##.", "####.####", "#########", "#########", ".#######.", "..#####..", "...###...", "....#...."};
    const Gfx g{fb, swap_};
    const int sz = beat ? s + 2 : s;
    for (int j = 0; j < 8; ++j)
        for (int i = 0; i < 9; ++i) {
            if (kHeart[j][i] != '#') continue;
            const bool hi = j < 2 && i < 4;
            g.rect(cx + (i - 4) * sz - sz / 2, cy + (j - 4) * sz, sz, sz, g.sc(dim ? 0x383838 : hi ? 0xFF8A9A : 0xC4223E));
        }
}

void Pet::draw_scenery(uint16_t *fb)
{
    const Gfx g{fb, swap_};
    const int k = st_.sleep ? 0 : std::clamp<int>(st_.scene, 0, 2);
    static const uint32_t kRefl[3] = {0xD9DCF0, 0xFFD9A0, 0xFFF0CC}, kMist[3] = {0x322D63, 0x8E2B4D, 0xD9A9A2};
    const float t = float(now_);
    if (k == 0)
        for (int i = 0; i < 30; ++i)
            if (std::sin(t / 600.f + i * 7) > -.3f) g.r3((i * 47) % 160, (i * 29) % 30 + 2, 1, 1, i % 5 ? 0xE9E4FF : 0xF3D58A);
    for (int i = 0; i < 9; ++i) {
        const int y = static_cast<int>(43 + i * 3.6f), half = static_cast<int>(3 + i * 1.5f);
        const int x = 118 + static_cast<int>(std::lround(std::sin(t / 700.f + i * 2.3f) * half));
        if (std::sin(t / 310.f + i * 1.7f) > -.2f) g.r3(x, y, 2 + (i >> 1), 1, kRefl[k]);
    }
    for (int i = 0; i < 2; ++i) {
        const int x = static_cast<int>(std::fmod(t / (420.f + i * 90) + i * 80, 220.f) - 40);
        g.tint(x * 3, (25 + i * 6) * 3, 90, 3, kMist[k], 85);
        g.tint((x + 8) * 3, (24 + i * 6) * 3, 42, 3, kMist[k], 85);
    }
    // braseiro de brasa carmesim, em cima do cais
    const int fx = 142, fy = 80;
    g.r3(fx - 6, fy, 13, 3, 0x8A6420); g.r3(fx - 5, fy, 11, 1, 0xF3D58A); g.r3(fx - 2, fy + 3, 5, 5, 0x5A4116); g.r3(fx - 5, fy + 8, 11, 2, 0x8A6420);
    flame(g, now_, fx, fy - 1, 0);
    for (int i = 0; i < 8; ++i) {
        const int x = static_cast<int>(24 + i * 17 + 9 * std::sin(t / 900.f + i * 2)), y = static_cast<int>(46 + 12 * std::sin(t / 700.f + i * 5));
        if (std::sin(t / 260.f + i * 3) > 0) g.r3(x, y, 1, 1, 0xFF9AA8);
    }
}

void Pet::draw_food_flight(uint16_t *fb)
{
    if (!food_.on || !ui_) return;
    const Gfx g{fb, swap_};
    const uint32_t e = now_ - food_.t0;
    const float k = std::min(1.f, e / 600.f);
    const int mouth = static_cast<int>(px_ - std::lround(kHalf * 2.5f / 3.f) - 8);
    const float x = 34 + (mouth - 34) * k, y = 60 - std::sin(k * 3.14f) * 24 + 6 * k;
    const int fr = e < 800 ? 0 : std::min<int>(5, 1 + (e - 800) / 250);
    const uint8_t *img = ui_ + 6 * 4096 + (food_.idx * 6 + fr) * 1024;
    blit_rgba(g, img, 16, 16, static_cast<int>(std::lround(x)) * 3, static_cast<int>(std::lround(y)) * 3, 3);
}

/// Mini-jogo: chamas (o emoji de fogo 9x9 ampliado 5x; douradas valem 3) com anel de tempo, piscando antes de apagar; "+N" ao acertar.
void Pet::draw_game(uint16_t *fb)
{
    if (!game_.on) return;
    const Gfx g{fb, swap_};
    for (int i = 0; i < 3; ++i) {
        const Flame &f = game_.fl[i];
        if (!f.on) continue;
        const uint32_t age = now_ - f.born, left = f.life > age ? f.life - age : 0;
        add_zone(static_cast<int>(f.x) - 42, static_cast<int>(f.y) - 42, 84, 84, uint8_t(ZFlame + i));
        if (left < 450 && (now_ / 80) % 2) continue;   // pisca antes de apagar
        const int s = age < 80 ? 3 : age < 160 ? 4 : 5, w = 9 * s, cx = static_cast<int>(f.x), cy = static_cast<int>(f.y);
        const int fl = static_cast<int>((now_ / 120 + i) % 3) - 1;   // tremor da chama
        for (int j = 0; j < 9; ++j)
            for (int k = 0; k < 9; ++k) {
                const char ch = kEmoji[6][j][k];
                if (ch == '.') continue;
                uint32_t col = emoji_rgb(ch);
                if (f.gold) col = ch == 'f' ? 0xFFC83A : 0xFFF6C0;
                g.rect(cx - w / 2 + k * s + (j < 3 ? fl : 0), cy - w / 2 + j * s, s, s, g.sc(col));
            }
        // anel do tempo que resta
        const int n = 28, on = static_cast<int>(n * left / f.life);
        for (int a = 0; a < on; ++a) {
            const float ang = -1.5708f + 6.2832f * float(a) / n;
            g.rect(cx + static_cast<int>(std::lround(std::cos(ang) * 33.f)) - 1, cy + static_cast<int>(std::lround(std::sin(ang) * 33.f)) - 1, 3, 3, g.sc(f.gold ? 0xFFE27A : 0xFFD2AA));
        }
    }
    for (const Pop &p : game_.pops) {
        if (!p.on) continue;
        const float u = float(now_ - p.t0) / 700.f;
        // faíscas que se abrem em volta da chama apanhada
        if (u < 0.5f)
            for (int a = 0; a < 8; ++a) {
                const float ang = 6.2832f * float(a) / 8.f + 0.4f, r = 14.f + u * 60.f;
                g.rect(static_cast<int>(p.x + std::cos(ang) * r) - 2, static_cast<int>(p.y + std::sin(ang) * r) - 2, 4, 4, g.sc(p.gold ? 0xFFE27A : 0xFF9AA8));
            }
        char b[8];
        std::snprintf(b, sizeof b, "+%d", int(p.pts));
        add_label(static_cast<int>(p.x), static_cast<int>(p.y - 26.f - u * 30.f), 0, 20, 1, p.gold ? 0xFFE27A : 0xFFF0D0, b);
    }
}

void Pet::add_label(int x, int y, int w, int size, int align, uint32_t color, const char *text)
{
    if (nlabels_ >= kMaxLabels) return;
    Label &l = labels_[nlabels_++];
    l.x = int16_t(x); l.y = int16_t(y); l.w = int16_t(w); l.size = uint8_t(size); l.align = uint8_t(align); l.color = color;
    std::snprintf(l.text, sizeof(l.text), "%.43s", text);
}

/// Perfil da Succubus: retrato da forma atual, números, historinha e (na segunda aba) os marcos.
void Pet::draw_profile(uint16_t *fb)
{
    const Gfx g{fb, swap_};
    char buf[48];
    add_zone(0, 0, 480, 320, ZClose);
    panel(g, 10, 56, 460, 204, false, 0x080E0A, 248);
    panel(g, 22, 62, 92, 24, tab_ == 0);
    panel(g, 120, 62, 92, 24, tab_ == 1);
    add_zone(22, 62, 92, 24, ZTabPerfil);
    add_zone(120, 62, 92, 24, ZTabMarcos);
    add_label(68, 74, 80, 14, 1, tab_ == 0 ? GL : IV, "Perfil");
    add_label(166, 74, 80, 14, 1, tab_ == 1 ? GL : IV, "Marcos");
    add_label(452, 74, 0, 14, 1, MUTE, "X");
    if (tab_ == 1) {
        std::snprintf(buf, sizeof buf, "%d/%d", marks_done(), kMarks);
        add_label(430, 74, 70, 14, 2, GL, buf);
        for (int i = 0; i < kMarks; ++i) {
            const int x = 22 + (i / 5) * 226, y = 94 + (i % 5) * 32;
            const bool ok = mark_done(i);
            panel(g, x, y, 216, 28, ok, 0x0E1812, 230);
            gem(g, x + 16, y + 14, 6, ok);
            add_label(x + 32, y + 15, 176, 14, 0, ok ? GL : MUTE, kMarkNames[i]);
        }
        return;
    }
    const int st = stage_;
    panel(g, 22, 94, 136, 136, false, 0x0E1812, 240);
    if (st == 0) {
        draw_egg(fb, 90, 162, 9, false, false);
    } else {
#ifdef TOKIBI_HAVE_PORTRAITS
        const uint32_t *p = kPortraits[kStagePortrait[st]];
        for (int j = 0; j < 64; ++j)
            for (int i = 0; i < 64; ++i) {
                const uint32_t c = p[j * 64 + i];
                if (c) g.rect(26 + i * 2, 98 + j * 2, 2, 2, g.sc(c & 0xFFFFFF));
            }
#endif
    }
    add_label(90, 244, 140, 14, 1, IV, kStageShort[st]);
    add_label(176, 102, 150, 20, 0, GL, "Succubus");
    if (level_ > 0) std::snprintf(buf, sizeof buf, "nivel %d", level_);
    else std::snprintf(buf, sizeof buf, "ainda no ovo");
    add_label(458, 102, 130, 14, 2, IV, buf);
    const uint32_t lo = level_ ? need(level_) : 0, hi = need(level_ + 1);
    g.tint(176, 120, 282, 6, 0xFFFFFF, 30);
    {
        const int w = hi > lo ? static_cast<int>(282.0 * (st_.tokens - lo) / (hi - lo)) : 282;
        g.rect(176, 120, std::clamp(w, 3, 282), 6, g.sc(EM));
    }
    std::snprintf(buf, sizeof buf, "%u XP - faltam %u", unsigned(st_.tokens), unsigned(hi > st_.tokens ? hi - st_.tokens : 0));
    add_label(176, 136, 284, 14, 0, IV, buf);
    const unsigned mins = stats_.minutes;
    std::snprintf(buf, sizeof buf, "Coracoes: %d/4", int(st_.hearts));
    add_label(176, 154, 142, 14, 0, IV, buf);
    std::snprintf(buf, sizeof buf, "Moedas: %u", unsigned(st_.coins));
    add_label(176, 172, 142, 14, 0, IV, buf);
    std::snprintf(buf, sizeof buf, "Juntos: %uh %02um", mins / 60, mins % 60);
    add_label(176, 190, 142, 14, 0, IV, buf);
    if (st_.streak > 0) std::snprintf(buf, sizeof buf, "Sequencia: %u", unsigned(st_.streak));
    else std::snprintf(buf, sizeof buf, "Sequencia: -");
    add_label(322, 154, 138, 14, 0, IV, buf);
    std::snprintf(buf, sizeof buf, "Recorde: %u pts", unsigned(stats_.best));
    add_label(322, 172, 138, 14, 0, IV, buf);
    std::snprintf(buf, sizeof buf, "Refeicoes: %u", unsigned(stats_.meals));
    add_label(322, 190, 138, 14, 0, IV, buf);
    g.rect(176, 202, 282, 1, g.sc(G));
    for (int i = 0; i < 3; ++i) add_label(176, 213 + i * 15, 284, 14, 0, MUTE, kBio[st][i]);
}

void Pet::draw_ui(uint16_t *fb)
{
    const Gfx g{fb, swap_};
    const uint32_t kDark = 0x14201A;
    char buf[48];
    add_zone(static_cast<int>(px_ * 3) - 80, 100, 170, 160, ZPet);

    // moldura da tela: filete dourado e ornamentos nos cantos
    const uint16_t gold = g.sc(G), gl = g.sc(GL);
    g.rect(2, 2, 476, 2, gold); g.rect(2, 316, 476, 2, gold); g.rect(2, 2, 2, 316, gold); g.rect(476, 2, 2, 316, gold);
    for (int cx = 0; cx < 2; ++cx)
        for (int cy = 0; cy < 2; ++cy) {
            const int sx = cx ? -1 : 1, sy = cy ? -1 : 1, x = cx ? 477 : 3, y = cy ? 317 : 3;
            g.rect(x - 1 + (sx < 0 ? -16 : 0), y - 1 + (sy < 0 ? -3 : 0), 18, 4, gl);
            g.rect(x - 1 + (sx < 0 ? -3 : 0), y - 1 + (sy < 0 ? -16 : 0), 4, 18, gl);
            g.rect(x + 7 * sx - 2, y + 7 * sy - 2, 4, 4, gl);
        }

    // topo (notch): contorno dourado e miolo escuro, com cantos inferiores arredondados
    const int L = level_, st = stage_;
    {
        const uint16_t dark = g.sc(0x060706);
        for (int y = 0; y <= 53; ++y) {
            int lb;
            if (y < 8) lb = 132 + y;
            else if (y < 38) lb = 140;
            else { const float t = float(y - 38) / 14.f; lb = static_cast<int>(140 + 16 * (1 - (1 - t) * (1 - t))); }
            if (y > 38) lb = std::min(lb + (y - 38) / 3, 156);
            g.rect(lb - 1, y, 480 - 2 * (lb - 1), 1, gold);
        }
        for (int y = 0; y <= 51; ++y) {
            int lb;
            if (y < 8) lb = 132 + y + (y ? 1 : 0);
            else if (y < 38) lb = 141;
            else { const float t = float(y - 38) / 14.f; lb = static_cast<int>(141 + 15 * (1 - (1 - t) * (1 - t))); }
            if (y > 38) lb = std::min(lb + (y - 38) / 3, 157);
            g.rect(lb, y, 480 - 2 * lb, 1, dark);
        }
    }
    add_zone(132, 0, 216, 52, ZProfile);   // tocar no nome abre o perfil
    add_label(240, 15, 0, 20, 1, GL, "TOKIBI");
    gem(g, 188, 15, 5, true);
    gem(g, 292, 15, 5, true);
    const uint32_t lo = L ? need(L) : 0, hi = need(L + 1);
    std::snprintf(buf, sizeof buf, L ? "%s - nivel %d" : "%s", stage_name(st), L);
    add_label(240, 33, 150, 14, 1, IV, buf);
    g.tint(176, 41, 128, 4, 0xFFFFFF, 30);
    {
        const int w = hi > lo ? static_cast<int>(128.0 * (st_.tokens - lo) / (hi - lo)) : 128;
        g.rect(176, 41, std::clamp(w, 3, 128), 4, g.sc(EM));
    }

    // corações, Alegria, Energia
    panel(g, 10, 10, 108, 28, false);
    for (int i = 0; i < 4; ++i) heart_px(g, 21 + i * 22, 17, i < st_.hearts, 5);
    for (int n = 0; n < 2; ++n) {
        const int by = 42 + n * 18, v = n ? st_.energy : st_.joy;
        g.tint(12, by, 122, 15, 0x0A110D, 217);
        if (!(n == 1 && (panel_ == PanelActions || panel_ == PanelEvo || panel_ == PanelProfile))) add_label(17, by + 8, 0, 14, 0, IV, n ? "Energia" : "Alegria");
        for (int i = 0; i < 5; ++i) g.rect(12 + 70 + i * 10, by + 4, 8, 7, v > i * 20 + 5 ? g.sc(EM) : g.sc(0x2A3730));
    }
    panel(g, 392, 10, 78, 28, false);
    g.disc(408, 24, 7, GL);
    g.rect(406, 20, 4, 8, g.sc(0x8A6420));
    std::snprintf(buf, sizeof buf, "%u", unsigned(st_.coins));
    add_label(458, 25, 40, 14, 2, GL, buf);

    // chip dos agentes
    {
        add_zone(344, 38, 132, 32, ZChip);
        g.tint(352, 42, 118, 18, 0x0A110D, 217);
        uint32_t col = EM;
        const char *txt = "Conectado";
        if (wait_) { col = GL; std::snprintf(buf, sizeof buf, "%u esperando", unsigned(wait_)); txt = buf; }
        else if (work_) { col = EM; std::snprintf(buf, sizeof buf, "%u em acao", unsigned(work_)); txt = buf; }
        else if (error_) { col = 0xFF7B6B; std::snprintf(buf, sizeof buf, "%u com erro", unsigned(error_)); txt = buf; }
        g.disc(362, 51, 3, col);
        add_label(371, 52, 98, 14, 0, wait_ || work_ || error_ ? col : IV, txt);
    }

    if (game_.on) {
        const int m = 1 + std::min(2, game_.combo / 4);
        panel(g, 150, 58, 180, 34, false);
        if (m > 1) std::snprintf(buf, sizeof buf, "Pontos %d  x%d", game_.score, m);
        else std::snprintf(buf, sizeof buf, "Pontos %d", game_.score);
        add_label(240, 70, 0, 14, 1, GL, buf);
        g.tint(160, 82, 160, 5, 0xFFFFFF, 30);
        const int w = static_cast<int>(160.f * float(game_.until > now_ ? game_.until - now_ : 0) / 12000.f);
        g.rect(160, 82, std::clamp(w, 3, 160), 5, g.sc(m > 1 ? 0xFFD45C : EM));
    }

    // barra de botões
    static const char *kLabels[6] = {"Enseada", "Comer", "Brincar", "Dormir", "Acoes", "Evolucao"};
    static const uint8_t kIds[6] = {ZEnseada, ZComer, ZBrincar, ZDormir, ZAcoes, ZEvo};
    for (int i = 0; i < 6; ++i) {
        const int x = 7 + i * 78;
        const bool on = (i == 1 && panel_ == PanelFood) || (i == 5 && panel_ == PanelEvo) || (i == 4 && (panel_ == PanelActions || manual_ >= 0)) ||
                        (i == 2 && act_ == ActPlay) || (i == 3 && st_.sleep);
        panel(g, x, 264, 76, 47, on);
        if (ui_) blit_rgba(g, ui_ + i * 4096, 32, 32, x + 38 - 16, 282 - 16, 1);
        add_label(x + 38, 303, 72, 14, 1, on ? GL : IV, i == 3 && st_.sleep ? "Acordar" : kLabels[i]);
        add_zone(x, 264, 76, 47, kIds[i]);
        if (i == 0 && wait_) {
            g.disc(x + 68, 267, 9, GL);
            std::snprintf(buf, sizeof buf, "%u", unsigned(wait_));
            add_label(x + 68, 268, 20, 14, 1, kDark, buf);
        }
    }

    if (panel_ == PanelFood) {
        panel(g, 10, 160, 460, 98, false);
        for (int i = 0; i < 6; ++i) {
            const int x = 18 + i * 74, y = 168;
            const bool can = st_.coins >= kFoodCost[i];
            panel(g, x, y, 70, 82, false, 0x162819, 242);
            g.tint(x + 9, y + 4, 52, 50, 0x000000, 80);   // base escura atrás da comida
            if (ui_) blit_rgba(g, ui_ + 6 * 4096 + (i * 6) * 1024, 16, 16, x + 11, y + 5, 3);
            const int hx = x + 35 - (kFoodHearts[i] * 12 - 2) / 2;
            for (int h = 0; h < kFoodHearts[i]; ++h) heart_px(g, hx + h * 12, y + 56, true, 3);
            g.tint(x + 13, y + 65, 44, 15, 0x000000, 120);   // etiqueta do preço
            g.disc(x + 23, y + 72, 4, can ? GL : 0x6F6550);
            std::snprintf(buf, sizeof buf, "%d", kFoodCost[i]);
            add_label(x + 31, y + 73, 20, 14, 0, can ? GL : 0x8A5A5A, buf);
            if (!can) g.tint(x + 3, y + 3, 64, 76, 0x000000, 100);
            add_zone(x, y, 70, 82, ZFood + i);
        }
    }
    if (panel_ == PanelActions) {
        add_zone(0, 0, 480, 320, ZClose);
        panel(g, 10, 56, 460, 204, false, 0x080E0A, 248);
        add_label(26, 76, 0, 20, 0, GL, "Acoes");
        add_label(452, 76, 0, 14, 1, MUTE, "X");
        panel(g, 112, 64, 150, 24, manual_ < 0, 0x162819, 230);
        add_label(187, 76, 140, 14, 1, manual_ < 0 ? GL : IV, "Automatico");
        add_zone(112, 64, 150, 24, ZAuto);
        panel(g, 270, 64, 150, 24, false, 0x162819, 230);
        add_label(345, 76, 140, 14, 1, IV, sem_ ? "Roupa: Sem sutia" : "Roupa: Coberta");
        add_zone(270, 64, 150, 24, ZOutfit);
        for (int i = 0; i < kNumFav; ++i) {
            const int x = 22 + (i % 4) * 112, y = 100 + (i / 4) * 68;
            const bool on = manual_ == kFav[i].drow, na = !row_ok(kFav[i].drow);
            panel(g, x, y, 104, 60, on, 0x162819, 230);
            add_label(x + 52, y + 30, 100, 14, 1, na ? 0x6F6550 : on ? GL : IV, kFav[i].name);
            add_zone(x, y, 104, 60, ZAction + i);
        }
        if (manual_ >= 0) add_label(240, 246, 440, 14, 1, MUTE, "Repete ate voltar ao Automatico.");
    }
    if (panel_ == PanelEvo) {
        add_zone(0, 0, 480, 320, ZClose);
        panel(g, 10, 56, 460, 204, false, 0x080E0A, 248);
        add_label(240, 76, 0, 20, 1, GL, "Caminho da Evolucao");
        add_label(452, 76, 0, 14, 1, MUTE, "X");
        for (int i = 0; i < 6; ++i) {
            const int x = 18 + i * 74;
            const bool cur = i == st, seen = i <= st;
            panel(g, x, 92, 72, 112, cur, 0x162819, 230);
            if (i == 0) draw_egg(fb, x + 36, 142, 5, false, !seen);
            else {
                static uint16_t tmp[256];
                pack_.palette(i - 1, tmp);
                const Frame f = pack_.frame(i - 1, RParado, 0);
                for (int j = 0; j < f.h && f.px; ++j)
                    for (int ii = 0; ii < f.w; ++ii) {
                        const uint8_t idx = f.px[j * f.w + ii];
                        if (!idx) continue;
                        const uint16_t c = seen ? g.st(tmp[idx]) : g.sc(0x383838);
                        g.rect(x + 36 + f.ox + ii, 168 + f.oy + j, 1, 1, c);
                    }
            }
            static const char *kShort[6] = {"Ovo", "Humana", "H. Diaba", "Morena", "D. Roxa", "D. Verm."};
            add_label(x + 36, 192, 70, 14, 1, seen ? IV : MUTE, kShort[i]);
            gem(g, x + 36, 214, 5, seen);
            if (kStageLevels[i]) std::snprintf(buf, sizeof buf, "nv %d", kStageLevels[i]);
            else std::snprintf(buf, sizeof buf, "inicio");
            add_label(x + 36, 232, 70, 14, 1, MUTE, buf);
        }
        static const char *kNext[6] = {"Ovo", "Humana", "H. Diaba", "Morena", "D. Roxa", "D. Verm."};
        if (st < 5) {
            const uint32_t goal = need(kStageLevels[st + 1]);
            std::snprintf(buf, sizeof buf, "faltam %u XP p/ %s (nv %d)", unsigned(goal > st_.tokens ? goal - st_.tokens : 0),
                          kNext[st + 1], kStageLevels[st + 1]);
        } else {
            std::snprintf(buf, sizeof buf, "%u XP - forma final", unsigned(st_.tokens));
        }
        add_label(240, 248, 440, 14, 1, IV, buf);
        if (st_.streak > 0) {
            std::snprintf(buf, sizeof buf, "Sequencia: %u dia(s)", unsigned(st_.streak));
            add_label(24, 76, 0, 14, 0, GL, buf);
        }
    }

    if (panel_ == PanelProfile) draw_profile(fb);
    if (panel_ == PanelNone) draw_imp(fb);

    // balão de fala e sono
    const char *msg = bubble();
    if (msg && panel_ == PanelNone && !game_.on) {
        // balão da Succubus: caixa de marfim com borda dourada, sombra, coração carmesim e cauda apontando para ela
        const int tw = static_cast<int>(std::strlen(msg)) * 8, w = tw + 50, h = 28;
        const int bx = std::max(6, std::min(474 - w, static_cast<int>(px_ * 3) - w / 2));
        const int by = std::clamp(top_y_ - 42, 70, 205) + static_cast<int>(std::lround(std::sin(float(now_) / 320.f) * 1.5f));
        const int tx = std::clamp(static_cast<int>(px_ * 3), bx + 18, bx + w - 18);
        g.tint(bx + 3, by + 4, w, h, 0x000000, 90);   // sombra
        panel(g, bx, by, w, h, false, 0xF1E3C4, 255);
        const int emo = bubble_emo();
        if (emo >= 0) draw_emoji(g, emo, bx + 8, by + 5, 2);
        else heart_px(g, bx + 9, by + 10, true, 3, 0xC4223E, 0xFF8A9A);
        // cauda: triângulo dourado com miolo de marfim, emendado na borda de baixo
        const uint16_t gold = g.sc(G), ivory = g.sc(0xF1E3C4);
        for (int k = 0; k < 10; ++k) {
            const int half = 10 - k, y = by + h - 2 + k;
            g.rect(tx - half, y, half * 2 + 1, 1, gold);
            if (half > 2) g.rect(tx - half + 2, y, half * 2 - 3, 1, ivory);
        }
        add_label(bx + 30 + (w - 38) / 2, by + 15, tw + 8, 14, 1, kDark, msg);
    }
    // Zzz: só depois de deitada (o clipe Dormir leva 1570 ms até o respiro) e no ritmo da respiração (a cada 1800 ms).
    // Em cada respiro sai uma sequência z-Z-Z da cabeça: cresce, sobe, balança e some devagar (a cor se mistura com a noite).
    if (st_.sleep && panel_ == PanelNone && clip_ == Dormir && phase_ > 1570) {
        const uint32_t t = phase_ - 1570;
        const int sd = dir_ > 0 ? -1 : 1, hx = static_cast<int>(px_ * 3) + sd * 66;
        struct ZZ { uint16_t off; const char *ch; uint8_t size; };
        static const ZZ kZ[3] = {{0, "z", 14}, {450, "Z", 20}, {900, "Z", 28}};
        for (const ZZ &z : kZ) {
            if (t < z.off) continue;
            const uint32_t m = (t - z.off) % 1800;
            if (m >= 1500) continue;
            const float u = float(m) / 1500.f, a = std::pow(std::sin(3.14159f * u), 0.7f);
            if (a < 0.12f) continue;
            const int r = static_cast<int>(0x3A + (0xDD - 0x3A) * a), gg = static_cast<int>(0x4A + (0xF0 - 0x4A) * a), bb = static_cast<int>(0x78 + (0xFF - 0x78) * a);
            const int x = hx + sd * static_cast<int>(u * 30.f + std::sin(u * 6.3f + float(z.off) / 300.f) * 5.f);
            add_label(x, 222 - static_cast<int>(u * 54.f), 0, z.size, 1, uint32_t(r << 16 | gg << 8 | bb), z.ch);
        }
    }
}

void Pet::render(uint16_t *fb)
{
    dirty_ = false;
    const int si = scene_index();
    if (!bg_[si]) return;
    std::memcpy(fb, bg_[si], size_t(kW) * kH * 2);
    nlabels_ = 0;
    nz_ = 0;
    draw_scenery(fb);
    if (stage_ == 0) {
        draw_egg(fb, 240, 214, 9, (phase_ / 90) % 12 < 2, false);
    } else {
        draw_shadow(fb);
        draw_fx(fb, true);
        draw_pet(fb);
        draw_fx(fb, false);
    }
    draw_food_flight(fb);
    draw_ui(fb);
    draw_game(fb);   // por último: as zonas das chamas ficam por cima dos botões
    std::memcpy(last_zones_, zones_, sizeof(zones_));
    last_nz_ = nz_;
}

}  // namespace pet
