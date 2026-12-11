#include "deck_art.h"

#include <cstdlib>
#include <cstring>
#include <initializer_list>

#include "lvgl.h"

namespace {
constexpr int kOffset = 3;  ///< Margem do viewBox: a célula (0,0) do desenho fica em (3,3) do buffer.

struct Cell {
    uint32_t rgb;
    bool set;
};

/// Silhuetas por porte; 16 colunas. O corpo, L barriga, W asa, S ponta da cauda, T cauda, X/H/D coração do ovo.
constexpr const char *kBaby[13] = {"", "", "", "", "", "", "", ".....OOOOOO", "....OOOOOOOO", "...WOOOOOOOOW",
                                   "..WWOOOLLOOOWW", "....OOLLLLOO..T", "....OO....OO.TT."};
constexpr const char *kKid[13] = {"", "", "", "", "", "", "....OOOOOOOO", "...OOOOOOOOOO", ".W.OOOOOOOOOO.W.",
                                  ".WWOOOOOOOOOOWW.", "WWWOOOLLLLOOOWWS", "...OOLLLLLLOO..T", "....OO....OO.TT."};
constexpr const char *kBig[13] = {"", "", "", ".W............W.", ".WW..........WW.", "WWWOOOOOOOOOOWWW",
                                  ".WOOOOOOOOOOOOW.", "..OOOOOOOOOOOO..", ".OOOOOOOOOOOOOO.", "OOOOOOOOOOOOOOOO",
                                  ".OOOOLLLLLLOOOOS", "..OOOLLLLLLOOO.T", "...OO......OO.TT"};
constexpr const char *kHeart[13] = {"", "", "", "", "...XXXX..XXXX...", "..XXXXXXXXXXXX..", "..XHHXXXXXXXXX..",
                                    "..XHXXXDXXXXXX..", "...XXXXXDXXXX...", "....XXXXXXXX....", ".....XXXXXX.....",
                                    "......XXXX......", ".......XX......."};
constexpr uint32_t kHatColor[8] = {0x4fc1b0, 0x6e8fe0, 0xe8bd4d, 0x6cc46a, 0xa98be0, 0xe98fb3, 0xefeae0, 0x5cc7dc};

/// Retângulo de chapéu relativo ao topo da cabeça: x, y, largura, altura.
struct HatRect {
    int8_t x, y, w, h;
};
// cap, beanie, wizard, crown, tophat, phones, chef, prop (a ordem define o resto do hash por 8).
constexpr HatRect kHats[8][5] = {
    {{4, -1, 8, 2}, {5, -2, 6, 1}, {0, 0, 5, 1}, {0, 0, 0, 0}, {0, 0, 0, 0}},
    {{3, 0, 10, 1}, {4, -2, 8, 2}, {7, -3, 2, 1}, {0, 0, 0, 0}, {0, 0, 0, 0}},
    {{2, 0, 12, 1}, {5, -1, 6, 1}, {6, -3, 4, 2}, {8, -4, 2, 1}, {0, 0, 0, 0}},
    {{4, -1, 8, 2}, {4, -3, 2, 2}, {7, -3, 2, 2}, {10, -3, 2, 2}, {0, 0, 0, 0}},
    {{3, 0, 10, 1}, {5, -4, 6, 4}, {0, 0, 0, 0}, {0, 0, 0, 0}, {0, 0, 0, 0}},
    {{3, -1, 10, 1}, {2, 0, 2, 4}, {12, 0, 2, 4}, {0, 0, 0, 0}, {0, 0, 0, 0}},
    {{4, 0, 8, 1}, {3, -3, 10, 3}, {4, -4, 2, 1}, {10, -4, 2, 1}, {0, 0, 0, 0}},
    {{4, -1, 8, 2}, {7, -2, 2, 1}, {3, -3, 4, 1}, {9, -3, 4, 1}, {0, 0, 0, 0}},
};

/// Marcas por pose: pares x,y à direita do mascote, como na tabela FX da prévia.
struct Fx {
    const char *pose;
    const char *points;
};
constexpr Fx kFx[] = {
    {"wait", "14,0 15,0 16,0 16,1 16,2 15,3 15,5"},
    {"err", "16,0 16,1 16,2 16,3 16,5"},
    {"idle", "14,2 15,2 16,2 15,3 14,4 15,4 16,4 17,-1 18,-1 17,0 18,0"},
    {"read", "14,1 15,1 13,2 16,2 13,3 16,3 14,4 15,4 16,5 17,6"},
    {"bash", "13,1 14,2 15,3 14,4 13,5 16,5 17,5"},
    {"think", "14,4 15,2 16,2 17,0 18,0 17,-1 18,-1"},
    {"web", "14,0 15,0 13,1 15,1 17,1 13,2 14,2 15,2 16,2 17,2 13,3 15,3 17,3 14,4 15,4 16,4"},
    {"plan", "13,0 15,0 16,0 17,0 13,2 15,2 16,2 17,2 13,4 15,4 16,4 17,4"},
    {"compact", "14,6 15,6 16,6 17,6 14,8 15,8 16,8 17,8"},
    {"hungry", "15,0 16,0 14,1 15,1 17,1 14,2 16,2 17,2 15,3 16,3"},
    {"run", "14,3 16,3 18,3"},
    {"party", "15,0 15,1 15,2 15,3 15,4 15,5 15,6 16,0 17,1 18,0 16,2 17,2"},
};
constexpr int8_t kAura[][2] = {{-1, 7}, {-1, 8}, {-1, 9}, {0, 5},  {1, 3},   {2, 2},  {2, 3},  {4, 1},  {11, 1},
                               {13, 2}, {13, 3}, {14, 4}, {15, 5}, {16, 7},  {16, 8}, {16, 9}, {0, 12}, {15, 12}};

/// Camada de células 23×18 com a cor de cada uma.
struct Grid {
    Cell cells[kDiabreteRows][kDiabreteCols];
    void put(int x, int y, uint32_t rgb)
    {
        x += kOffset;
        y += kOffset;
        if (x < 0 || y < 0 || x >= kDiabreteCols || y >= kDiabreteRows) return;
        cells[y][x] = {rgb, true};
    }
    bool has(int x, int y) const
    {
        x += kOffset;
        y += kOffset;
        return x >= 0 && y >= 0 && x < kDiabreteCols && y < kDiabreteRows && cells[y][x].set;
    }
};

/// Hash FNV-1a de 32 bits do nome do projeto, igual ao da prévia.
uint32_t fnv(const char *text)
{
    uint32_t h = 2166136261u;
    for (; *text; ++text) h = (h ^ uint8_t(*text)) * 16777619u;
    return h;
}

/// Escurece e dessatura uma cor RGB888 (agente parado: saturate .5, brightness .82).
uint32_t dimmed(uint32_t rgb)
{
    const int r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    const int gray = (r * 30 + g * 59 + b * 11) / 100;
    auto mix = [gray](int c) { return ((gray + (c - gray) / 2) * 82) / 100; };
    return (uint32_t(mix(r)) << 16) | (uint32_t(mix(g)) << 8) | uint32_t(mix(b));
}

/// Pinta um retângulo de células no buffer de pixels.
void paint(uint8_t *out, int scale, int cx, int cy, int cw, int ch, uint32_t rgb)
{
    const int width = kDiabreteCols * scale, height = kDiabreteRows * scale;
    lv_color_t color = lv_color_hex(rgb);
    for (int y = (cy + kOffset) * scale; y < (cy + kOffset + ch) * scale; ++y) {
        if (y < 0 || y >= height) continue;
        for (int x = (cx + kOffset) * scale; x < (cx + kOffset + cw) * scale; ++x) {
            if (x < 0 || x >= width) continue;
            uint8_t *p = out + (size_t(y) * width + x) * 3;
            p[0] = uint8_t(color.full & 0xff);
            p[1] = uint8_t(color.full >> 8);
            p[2] = LV_OPA_COVER;
        }
    }
}
}  // namespace

void draw_diabrete(uint8_t *out, int scale, const char *folder, const char *pose, int level, bool dim)
{
    if (scale < 1) scale = 1;
    if (!folder) folder = "";
    if (!pose) pose = "";
    std::memset(out, 0, diabrete_bytes(scale));
    static Grid grid;  // O LVGL e a tela rodam em uma única tarefa, então o buffer estático é seguro.
    std::memset(&grid, 0, sizeof(grid));
    const int tier = level < 1 ? -1 : level >= 40 ? 4 : level >= 30 ? 3 : level >= 20 ? 2 : level >= 10 ? 1 : 0;
    static constexpr uint32_t kTier[5][3] = {{0xcc8b7e, 0xe9b5a3, 0x7c5b5a}, {0xb99389, 0xe4cbc2, 0x7c5b5a},
                                             {0xa8635a, 0xd19286, 0x765453}, {0x974dad, 0xd664ca, 0x544187},
                                             {0xc93a4b, 0xf5533d, 0x912b2e}};
    const uint32_t *tp = kTier[tier < 0 ? 0 : tier];
    const bool err = std::strcmp(pose, "err") == 0;
    const bool idle = std::strcmp(pose, "idle") == 0;
    const bool pale = err;
    const uint32_t body = err ? 0x9aa3b5 : tp[0];
    int head = 5;
    if (level < 1) {
        // Ovo: coração de sangue, com brilho e uma veia escura.
        for (int y = 0; y < 13; ++y)
            for (int x = 0; kHeart[y][x]; ++x) {
                const char ch = kHeart[y][x];
                if (ch != '.') grid.put(x, y, ch == 'H' ? 0xff7a8a : ch == 'D' ? 0x7a0f2a : 0xc4122f);
            }
    } else {
        const char *const *rows = tier == 0 ? kBaby : tier == 1 ? kKid : kBig;
        for (int y = 0; y < 13; ++y)
            for (int x = 0; rows[y][x]; ++x) {
                const char ch = rows[y][x];
                if (ch == '.') continue;
                if (tier == 0 && (ch == 'W' || ch == 'S' || ch == 'T')) continue;  // filhote sem asas nem cauda
                uint32_t rgb = body;
                if (!pale) rgb = ch == 'L' ? tp[1] : ch == 'W' ? tp[2] : ch == 'S' ? 0xffb347 : body;
                grid.put(x, y, rgb);
            }
        head = tier == 0 ? 7 : tier == 1 ? 6 : 5;
        const uint32_t eye = err ? 0x2a0a0a : idle ? 0x3a0610 : 0xffe27a;
        const int ey = tier == 0 ? 9 : 8;
        for (int x : {5, 10}) {
            if (idle) {
                grid.put(x, ey, eye);
                grid.put(x + (x < 8 ? 1 : -1), ey, eye);
            } else if (err) {
                static constexpr int8_t kCross[5][2] = {{-1, -1}, {1, -1}, {0, 0}, {-1, 1}, {1, 1}};
                for (const auto &d : kCross) grid.put(x + d[0], ey + d[1], eye);
            } else if (std::strcmp(pose, "party") == 0) {
                grid.put(x, ey - 1, eye);
                grid.put(x - 1, ey, eye);
                grid.put(x + 1, ey, eye);
            } else {
                grid.put(x, ey - 1, eye);
                grid.put(x, ey, eye);
            }
        }
        if (std::strcmp(pose, "hungry") == 0) {
            grid.put(7, ey + 1, 0x3a0610);
            grid.put(8, ey + 1, 0x3a0610);
        }
        // Chapéu a partir do nível 10, derivado do nome do projeto.
        if (tier >= 1 && folder[0]) {
            const uint32_t h = fnv(folder);
            const uint32_t col = kHatColor[(h >> 8) % 8];
            for (const HatRect &r : kHats[h % 8]) {
                for (int i = 0; i < r.w; ++i)
                    for (int j = 0; j < r.h; ++j) grid.put(r.x + i, head + r.y + j, col);
            }
        }
        // Chifres: marca própria do Diabrete, visíveis com qualquer chapéu.
        const int l = tier == 0 ? 5 : 4, rt = tier == 0 ? 10 : 11;
        if (tier == 0) {
            grid.put(l, head - 1, 0xf3e3b8);
            grid.put(rt, head - 1, 0xf3e3b8);
        } else {
            grid.put(l, head - 1, 0xf3e3b8);
            grid.put(l, head - 2, 0xf3e3b8);
            grid.put(l - 1, head - 3, 0xfff6dc);
            grid.put(rt, head - 1, 0xf3e3b8);
            grid.put(rt, head - 2, 0xf3e3b8);
            grid.put(rt + 1, head - 3, 0xfff6dc);
        }
    }
    auto tone = [dim](uint32_t rgb) { return dim ? dimmed(rgb) : rgb; };
    // Aura (nível 20 ou mais) atrás de tudo.
    if (level >= 20) {
        const uint32_t c = level >= 40 ? 0xffb81f : level >= 30 ? 0x45a9f5 : 0xffe08a;
        for (const auto &a : kAura) paint(out, scale, a[0], a[1], 1, 2, tone(c));
    }
    // Contorno de uma célula ao redor de tudo que foi pintado.
    for (int y = -kOffset; y < kDiabreteRows - kOffset; ++y)
        for (int x = -kOffset; x < kDiabreteCols - kOffset; ++x) {
            if (grid.has(x, y)) continue;
            if (grid.has(x + 1, y) || grid.has(x - 1, y) || grid.has(x, y + 1) || grid.has(x, y - 1))
                paint(out, scale, x, y, 1, 1, 0x000000);
        }
    for (int y = -kOffset; y < kDiabreteRows - kOffset; ++y)
        for (int x = -kOffset; x < kDiabreteCols - kOffset; ++x)
            if (grid.has(x, y)) paint(out, scale, x, y, 1, 1, tone(grid.cells[y + kOffset][x + kOffset].rgb));
    // Marcas da pose, por cima.
    for (const Fx &fx : kFx) {
        if (std::strcmp(fx.pose, pose) != 0) continue;
        const uint32_t color = std::strcmp(pose, "hungry") == 0 ? 0xe0a25c : err ? 0xff8272 : 0xefeae0;
        const char *p = fx.points;
        while (*p) {
            char *end = nullptr;
            const long x = std::strtol(p, &end, 10);
            if (*end != ',') break;
            const long y = std::strtol(end + 1, &end, 10);
            paint(out, scale, int(x), int(y), 1, 1, tone(color));
            p = end;
            while (*p == ' ') ++p;
        }
        break;
    }
}
