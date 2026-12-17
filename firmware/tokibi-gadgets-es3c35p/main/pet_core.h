#pragma once
// Motor e tela do pet da placa (Succubus). Não depende de ESP-IDF nem de LVGL: roda no PC para teste
// (tools/pet_host_test.cpp) e na placa (pet_screen.cpp). Desenha o quadro inteiro (480x320 RGB565) igual à
// aba ESP32 Deck do app; os textos saem numa lista de rótulos que a tela LVGL põe por cima.

#include <cstddef>
#include <cstdint>

namespace pet {

constexpr int kW = 480, kH = 320;

/// Estado que o PC calcula e envia (pacote 0x07). A placa só mostra.
struct State {
    uint32_t tokens{130000};
    uint8_t hearts{3};   ///< 0 a 4.
    uint8_t joy{70};     ///< 0 a 100.
    uint8_t energy{80};  ///< 0 a 100.
    uint16_t coins{6};
    uint8_t ai{0};       ///< 0 calmo, 1 trabalhando, 2 esperando você, 3 erro.
    uint8_t scene{0};    ///< 0 luar, 1 entardecer, 2 alvorada.
    bool sleep{false};
    uint32_t last_day{0};   ///< Último dia (dias desde 1970) em que ela foi visitada; 0 = ainda sem relógio.
    uint16_t streak{0};     ///< Dias seguidos de visita.
};

/// O que um toque pede à tela de fora (o PC ou a página Enseada).
enum class Command : uint8_t { None, Feed, Play, Sleep, Wake, Pet, GoLake };

/// Texto para a tela LVGL desenhar por cima do quadro. `y` é o centro vertical do texto.
struct Label {
    int16_t x{}, y{}, w{};     ///< `x` é o ponto de alinhamento; `w` a largura da caixa (0 = sem limite).
    uint8_t size{14};          ///< 14, 20 ou 28 (as fontes Montserrat da placa).
    uint8_t align{1};          ///< 0 esquerda, 1 centro, 2 direita.
    uint32_t color{0xFFFFFF};  ///< 0xRRGGBB.
    char text[44]{};
};
constexpr int kMaxLabels = 40;

uint32_t need(int level);            ///< XP total para o nível `level` (nível 1 = 50 mil; cada nível pede 14% a mais). O XP vem de tokens, companhia, cuidados, mini-jogo e sequência diária.
int level_of(uint32_t tokens);
int stage_of(int level);             ///< 0 ovo, 1 humana, 2 humana diaba, 3 morena, 4 roxa, 5 vermelha.
const char *stage_name(int stage);

/// Quadro recortado de uma folha (índices de paleta; 0 é transparente).
struct Frame {
    const uint8_t *px{};
    uint8_t w{}, h{};
    int8_t ox{}, oy{};   ///< Canto do retângulo em relação aos pés da célula.
};

/// Pacote TKPET1 (gerado por tools/export_succubus_board.py), lido no lugar, sem copiar.
class Pack {
public:
    bool open(const uint8_t *data, size_t size);
    int forms() const { return forms_; }
    bool has(int form, int row) const { return frame(form, row, 0).px != nullptr; }   ///< A linha existe nesta forma?
    Frame frame(int form, int row, int col) const;
    void palette(int form, uint16_t out[256]) const;   ///< RGB565 nativo, little-endian.
private:
    const uint8_t *d_{};
    size_t n_{};
    int forms_{}, rows_{}, cols_{};
    uint32_t block_[10]{};
};

/// Pacote de efeitos TKFX1 (tools/export_bloodmoon_board.py): golpes, especiais, vitória, chamas e auras do Bloodmoon.
/// Cada efeito fica comprimido (zlib) na flash e é aberto na RAM só quando toca, com um cache pequeno.
using FxInflate = bool (*)(const uint8_t *src, size_t n, uint8_t *dst, size_t cap);   ///< Abre um bloco zlib: devolve verdadeiro se saíram exatamente `cap` bytes.
using FxAlloc = void *(*)(size_t);
using FxFree = void (*)(void *);
class FxPack {
public:
    FxPack() = default;
    FxPack(const FxPack &) = delete;
    FxPack &operator=(const FxPack &) = delete;
    ~FxPack() { for (Slot &s : slot_) if (s.buf && free_) free_(s.buf); }
    bool open(const uint8_t *data, size_t size, FxInflate inflate, FxAlloc alloc, FxFree release);
    bool ok() const { return d_ != nullptr; }
    int find(const char *name) const;        ///< Índice do efeito, ou -1.
    uint32_t duration(int idx) const;        ///< Uma passada, em ms.
    bool loops(int idx) const;
    int frames(int idx) const;
    const uint8_t *blob(int idx);            ///< Efeito aberto (null se faltar memória ou o bloco estiver estragado).
    /// Quadro do efeito aberto em `b` no instante `t` (ms); -1 depois do fim quando não repete.
    int frame_at(const uint8_t *b, int idx, uint32_t t, bool loop) const;
private:
    const uint8_t *entry(int idx) const { return d_ + 12 + 48 * idx; }
    struct Slot { int idx{-1}; uint8_t *buf{}; uint32_t use{}; };
    const uint8_t *d_{};
    size_t n_{};
    int count_{};
    FxInflate inflate_{};
    FxAlloc alloc_{};
    FxFree free_{};
    Slot slot_[4]{};
    uint32_t tick_{};
};

class Pet {
public:
    /// @param pack pacote da Succubus já mapeado. @param swap_bytes troca os bytes dos pixels (LVGL com LV_COLOR_16_SWAP).
    bool init(const uint8_t *pack, size_t size, bool swap_bytes);
    /// Efeitos do Bloodmoon (bloodmoon.tkfx); sem eles ela patrulha igual, só sem golpes com efeito, especiais e auras.
    void set_fx(const uint8_t *data, size_t size, FxInflate inflate, FxAlloc alloc, FxFree release) { fxp_.open(data, size, inflate, alloc, release); }
    bool fx_ok() const { return fxp_.ok(); }
    /// Ícones e comidas (pet_ui.bin, arte própria); sem eles a tela desenha sem ícones.
    void set_ui_assets(const uint8_t *data, size_t size);
    /// Fundos 480x320 já no formato de pixel do quadro: 0 luar, 1 entardecer, 2 alvorada, 3 luar escurecido (dormindo).
    void set_backgrounds(const uint16_t *const bg[4]);
    void set_state(const State &s);
    /// Com o PC ligado o estado é dele: a placa só anima e pede (sem mexer em moedas, corações etc.).
    void set_remote(bool on) { remote_ = on; }
    /// Versão "Sem sutiã" (só as formas diabas têm folha própria).
    void set_outfit(bool bare) { if (sem_ != bare) { sem_ = bare; form_ = -1; apply_stage(); dirty_ = true; } }
    bool outfit_bare() const { return sem_; }
    void set_ai(uint8_t ai) { if (st_.ai != ai) { st_.ai = ai; dirty_ = true; } }   ///< Atividade dos agentes (0 calmo, 1 trabalhando, 2 esperando, 3 erro).
    const State &state() const { return st_; }
    /// Persistência: grava o estado (XP, corações, moedas, energia, sono, sequência, roupa e acumuladores) em `kSaveBytes` bytes.
    /// Os primeiros `kSaveCore` bytes só mudam quando o estado visível muda (serve para decidir se vale gravar).
    static constexpr size_t kSaveBytes = 48, kSaveCore = 34;
    void save(uint8_t out[kSaveBytes]) const;
    /// Restaura o que `save` gravou. Devolve falso (sem mexer em nada) se o bloco for de outra versão ou estiver estragado.
    bool load(const uint8_t *in, size_t n);
    /// Dia de hoje (dias desde 1970, no fuso local; 0 = sem relógio). Na primeira chamada de cada dia conta a sequência diária e dá o bônus.
    void set_today(uint32_t day);
    int streak() const { return st_.streak; }
    /// Números do perfil (o que ela viveu com você); gravados junto do estado.
    struct Stats { uint32_t minutes{}; uint16_t meals{}, games{}, best{}, best_streak{}; uint8_t max_level{}; };
    const Stats &stats() const { return stats_; }
    /// Quantos dos `kMarks` marcos do perfil já foram conquistados (e se o `i`-ésimo foi).
    static constexpr int kMarks = 10;
    bool mark_done(int i) const;
    int marks_done() const;
    bool minigame_on() const { return game_.on; }
    /// Agentes do PC (para o chip "esperando" e o balão).
    void set_link(uint8_t wait, uint8_t work, uint8_t error)
    {
        if (wait_ != wait || work_ != work || error_ != error) dirty_ = true;
        wait_ = wait; work_ = work; error_ = error;
    }
    /// Verdadeiro quando um painel cobre a cena e nada mudou: dá para pular o quadro (a placa fica leve e o toque responde).
    bool can_skip_render() const { return (panel_ == PanelActions || panel_ == PanelEvo || panel_ == PanelProfile) && !food_.on && !dirty_; }

    void tick(uint32_t now_ms);
    /// Desenha o quadro inteiro e monta a lista de rótulos.
    void render(uint16_t *fb);
    int labels(const Label *&out) const { out = labels_; return nlabels_; }

    Command touch(int x, int y);   ///< Toque na tela, em pixels (usa as zonas do último quadro).
    int command_arg() const { return arg_; }   ///< Comida escolhida quando o comando é Feed.
    /// Com o PC ligado a placa joga o Brincar e só avisa os pontos (o app dá os prêmios). Verdadeiro uma vez por jogo.
    bool take_game_report(int &score) { if (report_score_ < 0) return false; score = report_score_; report_score_ = -1; return true; }

    int level() const { return level_; }
    int stage() const { return stage_; }
    int scene_index() const;       ///< Fundo em uso (3 quando dormindo).
    uint32_t seed{0x9e3779b9u};

private:
    enum Clip : uint8_t { Parado, Andar, Correr, Chicote, Dano, Vitoria, Saborear, Dormir, Acordar, Fraca, Descanso, Chamas, Derruba, Chute, Especial, RowClip, kClips };
    enum Act : uint8_t { ActNone, ActEat, ActVictory, ActWake, ActPlay };
    enum Panel : uint8_t { PanelNone, PanelFood, PanelActions, PanelEvo, PanelProfile };
    enum Zone : uint8_t { ZNone, ZPet, ZChip, ZClose, ZEnseada, ZComer, ZBrincar, ZDormir, ZAcoes, ZEvo, ZAuto, ZOutfit, ZImp, ZProfile, ZTabPerfil, ZTabMarcos, ZFood, ZGroup = ZFood + 6, ZAction = ZGroup + 6, ZFlame = ZAction + 8 };
    /// Um passo da patrulha automática (a rotina da prévia da barra de tarefas, no cais).
    /// `one` > 0: a animação toca uma vez e, passado esse tempo (ms), ela fica parada até o passo acabar (golpes e especiais).
    struct PStep { uint8_t clip, row, lift_kind; int8_t face; uint32_t dur, arc; float x0, x1, alt; uint32_t one{0}; };
    /// Peça de efeito de um passo: `kind` 0 = no alvo à frente dela, 1 = sobre ela, 2 = projétil que voa até o alvo.
    struct FxPart { int16_t idx; uint8_t kind; bool loop; int16_t reach; uint32_t start, dur; };
    struct Patrol { PStep s[5]; int n; uint32_t t0, total; FxPart fx[3]; int nfx; };
    struct ZoneRect { int16_t x, y, w, h; uint8_t id; };

    uint32_t rnd();
    void chat(int cat, uint32_t ms);
    int chat_cat() const;
    uint32_t chat_at_{};
    void talk(const char *m, uint32_t ms, int emo = -1);
    void gain(uint32_t xp);                 ///< Soma XP (só sozinha; com o PC ligado o XP é dele) e avisa nível/forma nova.
    uint32_t care_gain(uint32_t want);       ///< XP de cuidados: sai de uma reserva que enche devagar (evita "fazenda" de XP). Devolve o que entrou.
    void wake_bonus();
    void end_game();
    void draw_game(uint16_t *fb);
    int bubble_emo() const;
    void set_clip(Clip c);
    void apply_stage();
    bool frame_now(Frame &f) const;
    const char *bubble() const;
    Command do_feed(int food);
    Command do_play();
    Command do_sleep();
    Command do_tap();
    void pick_action(int row);   ///< -1 = Automático; senão a linha de demônio da folha.
    bool row_ok(int row) const;  ///< A forma atual tem esta linha?
    void patrol_build();
    bool fx_kind_ok(int kind) const;   ///< A forma atual tem efeitos para este tipo de passo (13 a 17)?
    void draw_fx(uint16_t *fb, bool under);
    void blit_fx(uint16_t *fb, const uint8_t *blob, int frames, int frame, int layer, int ax, int ay, bool flip);
    void patrol_step(Clip &clip, int &row, float &lift);
    void set_row_clip(int row);
    bool blocked();
    void add_label(int x, int y, int w, int size, int align, uint32_t color, const char *text);
    void add_zone(int x, int y, int w, int h, uint8_t id) { if (nz_ < 44) zones_[nz_++] = {int16_t(x), int16_t(y), int16_t(w), int16_t(h), id}; }
    int ai_now() const;
    // desenho (pet_core.cpp)
    void draw_scenery(uint16_t *fb);
    void draw_shadow(uint16_t *fb);
    void draw_pet(uint16_t *fb);
    void draw_egg(uint16_t *fb, int cx, int cy, int s, bool beat, bool dim);
    void draw_profile(uint16_t *fb);
    void draw_imp(uint16_t *fb);
    // Imp: o mascote que voa perto dela, avisa dos agentes, ajuda no Brincar, reage ao toque e provoca.
    struct Imp {
        float x{330}, y{150}, wx{}, wy{}, fx{}, fy{};
        bool right{false}, sticky{false};
        uint8_t taps{};
        uint32_t wander_at{}, react_from{}, react_until{}, fly_until{}, bub_until{}, next_chat{}, tap_t0{};
        char bub[40]{};
    } imp_{};
    void imp_step(uint32_t dt);
    void imp_say(const char *m, uint32_t ms);
    void imp_chat();
    void imp_react(uint32_t ms);
    Command imp_touch();
    void draw_food_flight(uint16_t *fb);
    void draw_ui(uint16_t *fb);

    Pack pack_;
    FxPack fxp_;
    const uint8_t *ui_{};
    size_t ui_n_{};
    State st_{};
    const uint16_t *bg_[4]{};
    bool swap_{};
    uint16_t pal_[2][256]{};     ///< 0 normal, 1 escurecida (dormindo).
    int form_{-1};
    int level_{}, stage_{};
    uint32_t now_{}, last_{};
    float px_{80}, tx_{80};
    int dir_{1};
    uint32_t next_walk_{3000};
    Clip clip_{Parado};
    uint32_t phase_{};
    Act act_{ActNone};
    uint32_t act_until_{};
    int manual_{-1};            ///< Ação manual (linha de demônio) ou -1 = Automático.
    int row_demon_{};           ///< Linha em reprodução quando o clipe é RowClip.
    int group_{};               ///< Grupo aberto no painel Ações.
    bool sem_{};
    int top_y_{102};            ///< Topo do sprite na tela (o balão de fala sobe a partir daqui).
    int face_{1};               ///< Para onde ela olha (difere de dir_ quando anda de costas).
    float lift_{};
    Patrol pat_{};
    bool pat_on_{};
    int pat_last_{-1};
    int mdir_{1};               ///< Sentido da ida e volta das ações de andar/correr.
    Panel panel_{PanelNone};
    uint8_t tab_{0};                         ///< Aba do perfil: 0 Perfil, 1 Marcos.
    Stats stats_{};
    struct Food { bool on; int idx; uint32_t t0; bool ate; } food_{};
    char bubble_[28]{};
    int bubble_emo_{-1};
    uint32_t bubble_until_{};
    uint8_t wait_{}, work_{}, error_{};
    int arg_{};
    int report_score_{-1};                   ///< Pontos do último Brincar ainda não avisados ao PC (-1 = nada).
    bool dirty_{true};
    bool remote_{};
    uint32_t comp_ms_{}, coin_ms_{}, hunger_ms_{};
    float care_{3000.f};                     ///< Reserva de XP de cuidados (máx. 6000; enche 7 por minuto).
    uint8_t sleep_from_{100};
    /// Caça-chamas: até 3 chamas por vez (px na tela de 480x320), cada uma dura ~2 s; acertos seguidos dão combo.
    struct Flame { float x, y; uint32_t born, life; bool on, gold; };
    struct Pop { float x, y; uint32_t t0; uint8_t pts; bool on, gold; };
    struct Game { bool on; uint32_t t0, until, next; int score, combo; Flame fl[3]; Pop pops[4]; } game_{};
    void game_step();
    void game_catch(int k);
    Label labels_[kMaxLabels];
    int nlabels_{};
    ZoneRect zones_[44];
    int nz_{};
    ZoneRect last_zones_[44];
    int last_nz_{};
};

}  // namespace pet
