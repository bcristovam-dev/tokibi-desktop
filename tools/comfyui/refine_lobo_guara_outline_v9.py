"""Aplica somente o acabamento do contorno ao Lobo v8 aprovado, com núcleo protegido."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# Importa os compositores locais no Python portátil sem alterar a configuração do ambiente.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_lobo_guara_style_v8 as v8

ART = v8.showcase.ART / 'lobo-guara-contorno-v9'
TARGET = v8.ROOT / 'target/lobo-guara-contorno-v9'
SHOWCASE = v8.showcase.ART / 'hd-showcase/elenco-mata-v4'


def old_keys(state: str) -> list[Image.Image]:
    """Lê os 16 cels corporais aprovados de `state` (conjuracao/vigilia).

    Retorna RGBA novos, sem alterar as fontes; na conjuração usa as exposições pares.
    Erros de leitura/imagem são propagados.
    """
    step = 2 if state == 'conjuracao' else 1
    folder = v8.ART / state / 'corpo/quadros'
    # Cada desenho corporal é lido uma vez; a sustentação em 32 exposições ocorre na composição.
    return [Image.open(folder / f'Q{i*step:02d}.png').convert('RGBA') for i in range(16)]


def align_guides(state: str, originals: list[Image.Image], source_root: Path | None = None) -> list[Image.Image]:
    """Alinha a proposta ImageGen de `state` às 16 imagens `originals` somente lidas.

    Retorna guias RGBA independentes. Escala única por estado e apoio dos pés evitam
    deslocar a referência de borda; a guia nunca substitui o interior aprovado.
    `source_root` seleciona a pasta local opcional das fontes; nulo conserva ART.
    """
    guides = v8.vigil.v2.load_cels((source_root or ART) / 'fontes' / f'{state}-16q.png')
    height = float(np.median([c.getbbox()[3]-c.getbbox()[1] for c in guides]))
    target_height = float(np.median([c.getbbox()[3]-c.getbbox()[1] for c in originals]))
    factor = target_height / height
    aligned = []
    # Alinha somente a guia; os cels finais mantêm exatamente os pixels/âncoras de origem.
    for guide, old in zip(guides, originals):
        x, y = v8.foot_anchor(guide)
        tx, ty = v8.foot_anchor(old)
        fitted = guide.resize((round(guide.width*factor), round(guide.height*factor)), Image.Resampling.NEAREST)
        layer = Image.new('RGBA', old.size)
        layer.alpha_composite(fitted, (round(tx-x*factor), round(ty-y*factor)))
        aligned.append(layer)
    return aligned


def refine_edge(old: Image.Image, guide: Image.Image) -> tuple[Image.Image, dict]:
    """Transfere a correção de `guide` RGBA somente à borda escura de `old` RGBA.

    Ambas são entradas emprestadas com mesmo canvas. Retorna imagem nova e métricas.
    Protege alfa, cores claras, interior a mais de dois pixels da transparência e
    coordenadas de todos os membros; falha se qualquer região protegida mudar.
    """
    data = np.asarray(old).copy()
    proposed = np.asarray(guide)
    alpha = old.getchannel('A')
    opaque = data[:, :, 3] == 255
    # Erosão serve apenas para medir distância da borda, sem encolher a silhueta final.
    core = np.asarray(alpha.filter(ImageFilter.MinFilter(5))) == 255
    dark = data[:, :, :3].max(axis=2) <= 64
    allowed = opaque & ~core & dark
    candidate = proposed[:, :, :3].astype(int)
    original = data[:, :, :3].astype(int)
    # Só aceita preenchimentos mais claros da proposta; nunca engrossa ou adiciona aro/halo.
    brighter = candidate.max(axis=2) >= original.max(axis=2)+8
    selected = allowed & (proposed[:, :, 3] == 255) & brighter
    data[selected, :3] = proposed[selected, :3]
    result = Image.fromarray(data)
    palette = v8.common_palette([old], 64)
    quantized = np.asarray(result.convert('RGB').quantize(palette=palette, dither=Image.Dither.NONE).convert('RGB'))
    # A transferência usa somente tons já existentes; recoloca exclusivamente a região autorizada.
    data[selected, :3] = quantized[selected]
    changed = np.any(data != np.asarray(old), axis=2)
    if np.any(changed & ~allowed) or not np.array_equal(data[:, :, 3], np.asarray(alpha)):
        raise ValueError('O refinamento alterou o núcleo ou a silhueta protegidos.')
    return Image.fromarray(data), {'changed_pixels': int(changed.sum()),
        'eligible_edge_pixels': int(allowed.sum()), 'interior_identical': True,
        'alpha_identical': True, 'bounds_identical': Image.fromarray(data).getbbox() == old.getbbox()}


def comparison(before: list[Image.Image], after: list[Image.Image], output_root: Path | None = None,
               labels: tuple[str, str] = ('V8 | ANTES', 'V9 | CONTORNO FINO')) -> None:
    """Grava PNG/GIF antes/depois com `before` e `after`, listas emprestadas de 16 RGBA.

    Não altera entradas. Painéis usam escala nativa e ampliação inteira, com rótulos
    fora da arte; erros de escrita ou GIF são propagados.
    `output_root` é destino opcional (nulo usa ART); `labels` contém os dois rótulos PT-BR.
    """
    frames = []
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 12)
    # O mesmo fundo claro evidencia a espessura; o fundo noturno também aparece no painel inferior.
    for first, second in zip(before, after):
        board = Image.new('RGBA', (432, 450), '#0B0E11')
        draw = ImageDraw.Draw(board)
        draw.rectangle((0, 20, 431, 234), fill='#d5dfd8')
        # Compara os mesmos cels nos dois fundos sem qualquer transformação adicional.
        for col, (cel, label) in enumerate(((first, labels[0]), (second, labels[1]))):
            board.alpha_composite(cel, (col*216, 20))
            board.alpha_composite(cel, (col*216, 234))
            draw.text((col*216+6, 2), label, font=font, fill='#D4AF37')
        frames.append(board.convert('RGB'))
    folder = output_root or ART
    frames[0].save(folder / 'contorno-antes-depois-1x.png')
    frames[0].resize((1296, 1350), Image.Resampling.NEAREST).save(folder / 'contorno-antes-depois-3x.png')
    frames[0].crop((0, 0, 432, 235)).resize((1296, 705), Image.Resampling.NEAREST).save(folder / 'contorno-detalhe-3x.png')
    palette = v8.common_palette(frames, 256)
    v8.showcase.export_gif(frames, folder / 'contorno-antes-depois.gif', v8.vigil.TIMES, palette, 2)


def build() -> None:
    """Gera contorno v9 e showcase v4 com núcleo/VFX protegidos, registrando validação local."""
    TARGET.mkdir(parents=True, exist_ok=True)
    results, retained = {}, {}
    # Cada estado mantém seus 16 desenhos; só a faixa escura de até dois pixels recebe a proposta.
    for state in ('conjuracao', 'vigilia'):
        before = old_keys(state)
        guides = align_guides(state, before)
        after, checks = [], []
        # Confere isolamento de cada correção antes de gravar quadros/cenas ou reutilizar seus VFX.
        for index, (old, guide) in enumerate(zip(before, guides)):
            cel, proof = refine_edge(old, guide)
            after.append(cel)
            checks.append({'key': index, **proof})
        if state == 'conjuracao':
            # Mantém igualdade exata entre a pose de retorno e a pose inicial da versão aprovada.
            after[-1] = after[0].copy()
            checks[-1] = {'key': 15, **{k: v for k, v in checks[0].items() if k != 'key'}}
        measures = {'source_v8': str((v8.ART / state).relative_to(v8.ROOT)),
                    'guide_sha256': v8.vigil.v2.digest(ART / 'fontes' / f'{state}-16q.png'),
                    'edge_width_limit_px': 2, 'validation': checks}
        results[state] = v8.write_state(state, after, measures, ART)
        retained[state] = (before, after)
    comparison(*retained['vigilia'])
    stage = v8.showcase.stage_background()
    # Os outros quatro Guardiões e o palco continuam nas mesmas fontes e posições do showcase anterior.
    for mode in ('acao', 'repouso'):
        results[f'showcase_{mode}'] = v8.showcase.build_mode(mode, stage, ART, SHOWCASE)
    receipt = {'states': results, 'runtime_export': False, 'walking_revised': False}
    text = json.dumps(receipt, ensure_ascii=False, indent=2)
    (ART / 'alinhamento-e-validacao.json').write_text(text, encoding='utf-8')
    (TARGET / 'receipt.json').write_text(text, encoding='utf-8')
    print(json.dumps({state: sum(p['changed_pixels'] for p in results[state]['alignment']['validation'])
                      for state in retained}))


if __name__ == '__main__':
    build()
