// Teste no PC do motor do pet: g++ -std=c++17 -O2 -Imain tools/pet_host_test.cpp main/pet_core.cpp -o pet_host_test
// Uso: pet_host_test PACOTE.tkpet PET_UI.bin FUNDO.rgb565 SAIDA_PREFIXO
// Gera SAIDA_PREFIXO_<cena>.rgb565 (480x320, pixels nativos) e SAIDA_PREFIXO_<cena>.txt (rótulos),
// para conferir com tools/pet_host_compare.py.
#include <cstdio>
#include <cstdlib>
#include <vector>

#include "pet_core.h"

static std::vector<uint8_t> slurp(const char *path)
{
    std::vector<uint8_t> v;
    if (FILE *f = std::fopen(path, "rb")) {
        uint8_t buf[65536];
        size_t n;
        while ((n = std::fread(buf, 1, sizeof buf, f)) > 0) v.insert(v.end(), buf, buf + n);
        std::fclose(f);
    }
    return v;
}

int main(int argc, char **argv)
{
    if (argc < 5) return 2;
    auto pack = slurp(argv[1]);
    auto ui = slurp(argv[2]);
    auto bg = slurp(argv[3]);
    if (bg.size() != 480u * 320 * 2) { std::fprintf(stderr, "fundo invalido\n"); return 3; }
    pet::Pet p;
    if (!p.init(pack.data(), pack.size(), false)) { std::fprintf(stderr, "pacote invalido\n"); return 4; }
    p.set_ui_assets(ui.data(), ui.size());
    std::vector<uint16_t> dark(480 * 320);
    const uint16_t *b0 = reinterpret_cast<const uint16_t *>(bg.data());
    for (size_t i = 0; i < dark.size(); ++i) {
        const int c = b0[i], r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31;
        dark[i] = uint16_t(((r * 62 + 38) / 100) << 11 | ((g * 62 + 38) / 100) << 5 | ((b * 62 + 114) / 100));
    }
    const uint16_t *bgs[4] = {b0, b0, b0, dark.data()};
    p.set_backgrounds(bgs);
    std::vector<uint16_t> fb(480 * 320);
    uint32_t t = 1000;
    auto run = [&](uint32_t ms) { for (uint32_t e = 0; e <= ms; e += 50) { p.tick(t += 50); p.render(fb.data()); } };
    auto dump = [&](const char *name) {
        char path[512];
        std::snprintf(path, sizeof path, "%s_%s.rgb565", argv[4], name);
        if (FILE *f = std::fopen(path, "wb")) { std::fwrite(fb.data(), 2, fb.size(), f); std::fclose(f); }
        std::snprintf(path, sizeof path, "%s_%s.txt", argv[4], name);
        if (FILE *f = std::fopen(path, "w")) {
            const pet::Label *l;
            const int n = p.labels(l);
            for (int i = 0; i < n; ++i) std::fprintf(f, "%d\t%d\t%d\t%d\t%d\t%06X\t%s\n", l[i].x, l[i].y, l[i].w, l[i].size, l[i].align, unsigned(l[i].color), l[i].text);
            std::fclose(f);
        }
    };
    struct Scene { const char *name; uint32_t tokens; uint8_t hearts; bool sleep; uint8_t ai; uint32_t run_ms; };
    const Scene scenes[] = {
        {"ovo", 1000, 3, false, 0, 600},
        {"parado", 130000, 3, false, 0, 400},
        {"trabalhando", 130000, 3, false, 1, 800},
        {"chamando", 130000, 3, false, 2, 500},
        {"dormindo", 130000, 3, true, 0, 4000},
        {"fraca", 130000, 0, false, 0, 1500},
        {"palida", 600000, 3, false, 0, 400},
    };
    for (const auto &s : scenes) {
        pet::State st;
        st.tokens = s.tokens; st.hearts = s.hearts; st.sleep = s.sleep; st.ai = s.ai;
        p.set_state(st);
        run(s.run_ms);
        dump(s.name);
        std::printf("%s nivel=%d fase=%s\n", s.name, p.level(), pet::stage_name(p.stage()));
    }
    pet::State st;
    p.set_state(st);
    p.set_link(2, 0, 0);
    run(300);
    p.touch(7 + 1 * 78 + 10, 280);   // Comer
    run(100);
    dump("comer");
    auto cmd = p.touch(18 + 2 * 74 + 10, 200);   // comida 2
    std::printf("feed cmd=%d arg=%d\n", int(cmd), p.command_arg());
    run(800);
    dump("comendo");
    run(2000);
    auto tile = [&](int n) { p.touch(22 + (n % 4) * 112 + 10, 100 + (n / 4) * 68 + 10); };
    p.touch(7 + 4 * 78 + 10, 280);   // Ações
    run(100);
    dump("acoes");   // humana: Voar em cinza
    tile(1);   // Correr
    run(1500);
    dump("correr");
    pet::State d;
    d.tokens = 600000; d.hearts = 3;
    p.set_state(d);
    p.set_link(0, 0, 0);
    p.touch(7 + 4 * 78 + 10, 280);
    run(100);
    p.touch(270 + 20, 76);   // Roupa: Sem sutiã
    run(100);
    dump("acoes_sem");
    tile(3);   // Sentada
    run(500);
    dump("voar");
    p.touch(7 + 4 * 78 + 10, 280);
    run(50);
    tile(4);   // Inclinada
    run(500);
    dump("inclinada");
    p.touch(7 + 4 * 78 + 10, 280);
    run(50);
    tile(6);   // Agachada
    run(500);
    dump("agachada");
    p.touch(7 + 4 * 78 + 10, 280);
    run(50);
    p.touch(112 + 10, 64 + 10);   // Automático
    run(50);
    // patrulha: um quadro a cada 1,5 s durante 40 s
    for (int i = 0; i < 24; ++i) {
        run(1500);
        char nm[32];
        std::snprintf(nm, sizeof nm, "pat%02d", i);
        dump(nm);
    }
    return 0;
}
