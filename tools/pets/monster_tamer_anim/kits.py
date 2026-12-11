# -*- coding: utf-8 -*-
"""Kits de animação por criatura e estilos por par, derivados dos ROTEIROS APROVADOS
(docs/pets/roteiros-monster-tamer/*.md). O roteiro é a fonte: cada linha de animação é lida por
palavras-chave e vira um "tipo" de coreografia (estilos.py). Nada aqui é sorteado: se o roteiro
muda, o kit muda. Variação fina (amplitude/tempo) vem da semente da criatura.
Uso:  python kits.py <pasta_dos_roteiros> <saida.json>
"""
import re, os, sys, json, glob, hashlib

ANIMS = ["parado", "andar", "atacar", "especial", "dano", "desmaiar", "vitoria"]
CHAVE = {"parado": "idle", "andar": "move", "atacar": "attack", "especial": "special",
         "dano": "hurt", "desmaiar": "faint", "vitória": "victory", "vitoria": "victory"}

# (padrão regex, tipo). Primeiro que casar vence; ordem = prioridade.
R = {
 "attack": [
  (r"feixe|laser|raio (?:fino|de|que)|jato de luz|canhão", "beam"),
  (r"cospe|dispara|lança|arremessa|atira|projétil|bola de|agulha|espinho|flecha|orbe|esfera|bomba|disparo|tiro", "projectile"),
  (r"sopro|sopra|baforada|bafo|rajada|jato|assobio|nuvem", "breath"),
  (r"mergulh|rasante|voo picado|pique|despenca|cai do alto|desce em", "dive"),
  (r"pisão|pisa|esmag|martel|socão|soco no chão|salto e pisa|queda|salta alto", "slam"),
  (r"rola|rolagem|bola(?:ndo)?|rodopia|cambalhota|enrola e|gira e", "roll"),
  (r"rabada|cauda|rabo|chicote", "tail"),
  (r"\bcanta|\bgrit|\buiva|\bruge|\bsom\b|\beco\b|\bnotas?\b|ressoa|onda sonora|badalo|\bsino\b|\bberra", "sing"),
  (r"cabeçada|chifre|testada|trombada|ariete|investida|carga|embate|ombro", "headbutt"),
  (r"garra|arranha|patada|golpe|tapa|talho|corta|lâmina|soco|unha|bico|bicada|ferrão|pinça|tesoura", "swipe"),
  (r"mord|dente|presa|abocanha", "bite"),
 ],
 "special": [
  (r"coluna|pilar|torre|geiser|gêiser|jorra do chão|brota do chão|estaca", "pillar"),
  (r"chuva|tempestade|cai do céu|cai do alto|granizo|meteoro|cascata", "rain"),
  (r"feixe|laser|varre|varredura|leque de raios|raios", "beam"),
  (r"notas|canto|canta|coral|melodia|eco|sino|toque|música|musical|harmonia|acorde", "notes"),
  (r"pétala|folhas|esporo|flores|flor|polen|pólen|sementes", "petals"),
  (r"tremor|terremoto|racha o chão|rachaduras|sismo|chão treme|fenda|abalo|solo", "quake"),
  (r"névoa|neblina|bruma|fumaça|gás|vapor|nuvem|cinza|sombra se espalha|breu", "mist"),
  (r"orbes|esferas|órbita|orbitam|bolas|satélites|luas|anéis girando|estrelas giram", "orbit"),
  (r"tornado|ciclone|redemoinho|vento|ventania|vórtice|furacão|areia gira|turbilh", "storm"),
  (r"escudo|barreira|cúpula|domo|casca|muralha|bolha protetora|proteção", "dome"),
  (r"espiral|gira|hélice|giro|rodopia|roda de", "spiral"),
  (r"raios de luz|cruz|estrela|brilho|clarão|nova|explode em luz|halo|aura|raiar", "rays"),
 ],
 "hurt": [
  (r"rola|rolando|cambalhota|gira de lado|capota", "spin"),
  (r"treme|tremor|arrepia|estremece|vibra|chacoalha|balança sem", "shiver"),
  (r"salta|pula|pulinho|sobe e|empina", "hop"),
  (r"achata|amassa|esmaga|encolhe|murcha|afunda", "squash"),
  (r"estala|pedaços|racha|solta|quebra|trinca|lasca|cai.*(?:penas|folhas|pétalas)|esfarela", "crumble"),
  (r"pisca|apaga|some e volta|falha|oscila|tremeluz|fantasma|atravessa|translúcid", "flicker"),
  (r"cambaleia|tropeça|desequilibra|tonto|zonzo|bamboleia|gira a cabeça", "stagger"),
 ],
 "faint": [
  (r"pedra|cinza|estátua|esfria|congela|enferruja|petrific|vira gelo|sólid", "stone"),
  (r"flutua|desce devagar|plana|pena|cai como folha|desliza para baixo|balança até o chão|cai suave", "descend"),
  (r"afunda|derrete|murcha|desmonta|desaba|encolhe|esvazia|desinfla|dobra", "slump"),
  (r"enrola|bola|encolhe-se|recolhe|casca|se fecha|fecha-se|dentro de si", "curl"),
  (r"gira|rodopia|espiral|cambaleia e", "spin_down"),
  (r"quica|saltita|rebate|pula e", "hop_dead"),
 ],
 "victory": [
  (r"ruge|rugido|uiva|grita|canta|assobia|trombeteia|berra|brada", "roar"),
  (r"pisada|pisa|pisão|martela|bate no peito|peito", "stomp"),
  (r"voa|voo|loop|rasante|plana em|círculo no ar|arco no céu|cabriola", "flyloop"),
  (r"dança|dancinha|balança|requebra|samba|rebola|valsa|swing|passinhos", "dance"),
  (r"três|3 saltos|saltinhos|saltita|pula de alegria|pulinhos", "jumps3"),
  (r"gira|rodopia|pirueta|cambalhota|giro|roda|rodinha", "spin"),
  (r"posa|pose|senta|elegante|reverência|aceno|acena|sorri|piscadela|inclina|cumprimenta|brilha", "pose"),
 ],
 "idle": [
  (r"flutua|paira|boia|\bplana|levita", "float"),
  (r"brilha|pulsa|acende|cintila|reluz|aura|incandesce|\bluz\b", "pulse"),
  (r"treme|arrepia|estremece|vibra|tiritando|tirita", "shiver"),
  (r"pulinho|quica|saltita|\bpula", "hop_tiny"),
  (r"estica|espreguiça|boceja|alonga", "stretch"),
  (r"\bolha|vira a cabeça|espia|observa|fareja|escuta|gira a cabeça|vira o rosto", "look"),
  (r"balança|ondula|esvoaça|oscila|chama|juba|rabo|cauda|capa|manto|cabelo|fita|bandeira|folhagem|antena", "sway"),
 ],
 "move": [
  (r"desliza|flutua|plana|voa|paira|boia|rasteja", "glide"),
  (r"pesad|pisada|pisa|tremor|estrondo|bate no chão|marcha", "stomp"),
  (r"furtiv|sorrateir|agachad|baixo|espreita|silêncio|na ponta", "sneak"),
  (r"orgulh|elegante|nobre|altivo|desfila|garboso|majestos|imponente", "proud"),
  (r"trote|saltit|pulinh|pula|quica|saltos|skip", "skip"),
  (r"ondula|balança|bamboleia|requebra|gingado|gira|bambole", "sway"),
 ],
}
# rastro do andar e "quirk" do parado (acontecem no 3º ato)
TRAIL = [
 (r"fagulha|brasa|faísca|chispa|fogo|centelha|ember|incandesc", "ember"),
 (r"poça|gota|respingo|ondas?|marola|molha|pegada molhada|água|bolha", "ripple"),
 (r"folha|pétala|semente|esporo|broto|flor", "leaf"),
 (r"estrela|brilho|purpurina|cintila|brilhante|luz", "spark"),
 (r"fumaça|névoa|neblina|vapor|cinza|sombra", "smoke"),
 (r"nota|som|eco|toque|sino|música", "note"),
 (r"areia|grão|terra|pedrinha|poeira", "dust"),
]
QUIRK = [
 (r"bolha|espuma", "bubble"),
 (r"fagulha|estala|faísca|chispa|centelha|brasa", "spark"),
 (r"boceja|bocejo", "yawn"),
 (r"fumaça|vapor|sopro de|bufa|assopra", "puff"),
 (r"pisca|brilho no olho|olhar|cintila|reluz", "glint"),
]
SIGNATURE_CAT = {  # tipo padrão de alma/fx por categoria já vem de anim.FX; aqui só nada
}


def classificar(chave, texto):
    t = texto.lower()
    for pat, k in R.get(chave, []):
        if re.search(pat, t):
            return k
    return "padrao"


def trilha(texto):
    t = texto.lower()
    for pat, k in TRAIL:
        if re.search(pat, t):
            return k
    return None


def quirk(texto):
    t = texto.lower()
    for pat, k in QUIRK:
        if re.search(pat, t):
            return k
    return None


def estilo_par(ovo, ecl, evo):
    """Estilo por par (ovo/eclosão/evolução) a partir do texto do roteiro."""
    e = (ecl or "").lower(); o = (ovo or "").lower(); v = (evo or "").lower()
    def pick(txt, tabela, padrao):
        for pat, k in tabela:
            if re.search(pat, txt):
                return k
        return padrao
    ecl_t = [
        (r"derrete|esquenta|vermelha|brasa|lava|magma|queima", "derrete"),
        (r"água|espirra|jato|esguicha|onda|mar|gota|poça|bolha", "espirra"),
        (r"broto|raiz|folha|semente|brota|cresce|flor|casulo|caule", "brota"),
        (r"raio|faísca|descarga|eletric|choque|relâmpago|estática", "choque"),
        (r"gelo|congela|estilhaça|geada|cristal|neve|frio", "gelo"),
        (r"atravessa|fantasma|sobe sem quebrar|translúcid|névoa|aparece|etéreo|espectr", "fase"),
        (r"areia|desmorona|desfaz em areia|poeira|pedra|escava|terra|cai em pó", "desmorona"),
        (r"papel|dobra|desdobra|abre como|caixa|mola|brinquedo|fita|pop|laço|presente", "desdobra"),
        (r"nota|som|canta|ecoa|vibra|sino|badalo|música|ressoa", "som"),
        (r"luz|brilho|raios de luz|clarão|estrela|dourad|halo|reluz", "luz"),
        (r"sombra|escuro|escurece|breu|trevas|noite|roxo|vazio", "sombra"),
        (r"vento|redemoinho|pena|asa|sopro|ventania|ar", "vento"),
        (r"garra|fura|arranha|focinho|orelha|bico|chifre|dente", "fura"),
        (r"dragão|escama|fogo e|rugido|bafo|asas", "dragao"),
    ]
    ovo_t = [
        (r"veios|brasa|rachadura de luz|pulsa", "pulsa"),
        (r"gota|bolha|ondula|água|molhado", "ondula"),
        (r"folha|broto|listra|musgo|trepadeira", "folhas"),
        (r"faísca|raio|estática|elétric", "faisca"),
        (r"geada|gelo|cristal|neve|frio", "geada"),
        (r"névoa|fantasma|transparente|aparece e some|olho|flutua", "nevoa"),
        (r"estrela|brilho|dourad|luz|halo", "brilho"),
        (r"nota|som|ressoa|vibra|sino", "vibra"),
    ]
    evo_t = [
        (r"cobre|rocha|armadura|crosta|couraça|placas|escama", "armadura"),
        (r"multiplica|juba|crista|cresce em|ganha|cabelo|chifres|crescem", "cresce"),
        (r"asas|asa|voa|penas", "asas"),
        (r"luz|brilha|dourad|halo|estrela|auréola", "luz"),
        (r"sombra|escurece|noite|breu|olhos", "sombra"),
        (r"água|gelo|onda|maré|cascata", "agua"),
        (r"flor|florescem|folhas|brotos|raiz|galhos", "flora"),
        (r"fogo|chama|brasa|lava|magma", "fogo"),
        (r"raio|elétric|faísca|tempestade|trovão", "raio"),
    ]
    rev_t = [(r"salta|pula|pulo|dá um salto|dispara para fora|quica", "pop"),
             (r"sobe|ergue|levita|flutua|emerge|surge|ergue-se|aparece", "rise")]
    return dict(ovo=pick(o, ovo_t, "pulsa"), eclosao=pick(e, ecl_t, "fura"), evolucao=pick(v, evo_t, "luz"),
                reveal=pick(e, rev_t, "stay"))


def ler(pasta):
    kits, pares = {}, []
    for f in sorted(glob.glob(os.path.join(pasta, "[0-9][0-9]_*.md"))):
        txt = open(f, encoding="utf-8").read()
        par = None; cur = None
        for ln in txt.splitlines():
            m = re.match(r"## Par (\d+) — (.+?) \((\d+)\) → (.+?) \((\d+)\)", ln)
            if m:
                par = dict(par=int(m.group(1)), a=int(m.group(3)), b=int(m.group(5)), nomes=[m.group(2), m.group(4)])
                pares.append(par); cur = None
                continue
            m = re.match(r"\*\*Ovo:\*\*\s*(.+?)\s*\*\*Eclosão:\*\*\s*(.+?)\s*\*\*Evolução:\*\*\s*(.+)", ln)
            if m and par is not None:
                par["ovo"], par["eclosao"], par["evolucao"] = m.groups()
                par["estilo"] = estilo_par(*m.groups())
                continue
            m = re.match(r"### (\d+) (.+?) — (.+?) \((.+?)\)\s*$", ln)
            if m:
                cur = int(m.group(1))
                kits[cur] = dict(id=cur, nome=m.group(2), assinatura=m.group(3), loco_txt=m.group(4), _t={})
                continue
            m = re.match(r"- \*\*(\w+):\*\*\s*(.+)", ln)
            if m and cur is not None:
                ch = CHAVE.get(m.group(1).lower())
                if ch:
                    kits[cur]["_t"][ch] = m.group(2)
    # classificação
    for i, k in kits.items():
        t = k.pop("_t")
        k["txt"] = t
        for ch in ("idle", "move", "attack", "special", "hurt", "faint", "victory"):
            k[ch] = dict(kind=classificar(ch, t.get(ch, "")))
        k["move"]["trail"] = trilha(t.get("move", ""))
        k["idle"]["quirk"] = quirk(t.get("idle", ""))
        k["faint"]["soul"] = trilha(t.get("faint", ""))
        k["victory"]["trail"] = trilha(t.get("victory", ""))
        k["attack"]["fx"] = trilha(t.get("attack", ""))
        k["special"]["fx"] = trilha(t.get("special", ""))
    return kits, pares


def assinatura(k):
    """Assinatura de unicidade: todos os tipos + extras + parâmetros finos."""
    return json.dumps({a: k[a] for a in ("idle", "move", "attack", "special", "hurt", "faint", "victory")}
                      | {"p": k.get("p")}, sort_keys=True)


def variar(kits):
    """Parâmetros finos determinísticos por criatura (amplitude, deslocamento de quadro, formas)."""
    for i, k in kits.items():
        h = hashlib.sha1(f"tokibi-{i}".encode()).digest()
        k["p"] = dict(amp=round(.85 + (h[0] % 9) * .05, 2), sh=h[1] % 3, alt=h[2] % 2, f=h[3] % 4, q=h[4] % 3)
    return kits


if __name__ == "__main__":
    kits, pares = ler(sys.argv[1])
    variar(kits)
    sigs = {}
    for i, k in kits.items():
        sigs.setdefault(assinatura(k), []).append(i)
    rep = [v for v in sigs.values() if len(v) > 1]
    json.dump(dict(criaturas={str(i): k for i, k in kits.items()}, pares=pares), open(sys.argv[2], "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(f"{len(kits)} criaturas, {len(pares)} pares, assinaturas únicas: {len(sigs)}, repetidas: {rep}")
