"""Retira o aro escuro externo do Lobo, preservando as formas e sombras internas aprovadas."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

# Reutiliza apenas os compositores locais também no Python portátil isolado.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import refine_lobo_guara_outline_v9 as v9

v8 = v9.v8
ART = v8.showcase.ART / 'lobo-guara-sem-aro-v10'
TARGET = v8.ROOT / 'target/lobo-guara-sem-aro-v10'
SHOWCASE = v8.showcase.ART / 'hd-showcase/elenco-mata-v5'


def remove_ring(old: Image.Image, guide: Image.Image) -> tuple[Image.Image, dict]:
    """Remove o aro de `old` RGBA usando cores de borda da proposta `guide` RGBA.

    Entradas são emprestadas, do mesmo tamanho. Retorna cel novo e métricas. A faixa
    de até três pixels pode mudar; o núcleo permanece RGBA idêntico. Retira somente
    a camada externa escura do alfa, sem apagar globalmente preto das sombras/olhos.
    Recusa alteração fora da faixa ou desaparecimento do personagem.
    """
    original = np.asarray(old)
    data = original.copy()
    proposed = np.asarray(guide)
    opaque = original[:, :, 3] == 255
    alpha = old.getchannel('A')
    core = np.asarray(alpha.filter(ImageFilter.MinFilter(7))) == 255
    inner = np.asarray(alpha.filter(ImageFilter.MinFilter(3))) == 255
    edge = opaque & ~core
    dark = original[:, :, :3].max(axis=2) <= 64
    # Elimina a camada que desenhava a linha na transparência; sombra interna fica no lugar.
    removed = opaque & ~inner & dark
    data[removed] = 0
    proposed_light = proposed[:, :, :3].max(axis=2).astype(int)
    old_light = original[:, :, :3].max(axis=2).astype(int)
    fill = edge & dark & ~removed & (proposed[:, :, 3] == 255) & (proposed_light > old_light+4)
    data[fill, :3] = proposed[fill, :3]
    # Mantém a paleta do personagem; somente a faixa autorizada recebe cores da proposta.
    palette = v8.common_palette([old], 64)
    colored = Image.fromarray(data).convert('RGB').quantize(palette=palette, dither=Image.Dither.NONE).convert('RGB')
    data[fill, :3] = np.asarray(colored)[fill]
    changed = np.any(data != original, axis=2)
    if np.any(changed & ~edge) or not np.array_equal(data[core], original[core]):
        raise ValueError('A remoção do aro alterou o núcleo protegido.')
    out = Image.fromarray(data)
    if out.getbbox() is None:
        raise ValueError('A remoção eliminou o personagem.')
    return out, {'removed_outline_pixels': int(removed.sum()), 'repainted_edge_pixels': int(fill.sum()),
        'core_identical': True, 'edge_band_px': 3, 'bounds_before': old.getbbox(), 'bounds_after': out.getbbox()}


def build() -> None:
    """Gera cels sem aro, cenas, comparação com Curupira e showcase; registra validação local."""
    TARGET.mkdir(parents=True, exist_ok=True)
    results, retained = {}, {}
    # Mantém as mesmas 16 chaves por estado; atua somente na borda de cada imagem v9 existente.
    for state in ('conjuracao', 'vigilia'):
        step = 2 if state == 'conjuracao' else 1
        folder = v9.ART / state / 'corpo/quadros'
        before = [Image.open(folder / f'Q{i*step:02d}.png').convert('RGBA') for i in range(16)]
        guides = v9.align_guides(state, before, ART)
        after, checks = [], []
        # Valida cada cel antes de recompor o VFX; não gera poses nem interpola o corpo.
        for index, (old, guide) in enumerate(zip(before, guides)):
            cel, proof = remove_ring(old, guide)
            after.append(cel)
            checks.append({'key': index, **proof})
        if state == 'conjuracao':
            after[-1] = after[0].copy()
            checks[-1] = {**checks[0], 'key': 15}
        measures = {'source_v9': str((v9.ART / state).relative_to(v8.ROOT)), 'validation': checks,
                    'guide_sha256': v8.vigil.v2.digest(ART / 'fontes' / f'{state}-16q.png')}
        results[state] = v8.write_state(state, after, measures, ART)
        retained[state] = (before, after)
    v9.comparison(*retained['vigilia'], ART, ('V9 | ARO ESCURO', 'V10 | SEM ARO'))
    # O Curupira entra sem alteração e com o mesmo apoio para comparação de acabamento em 1:1.
    cur = Image.open(v8.CURUPIRA / 'idle/quadros/Q01.png').convert('RGBA')
    pair = Image.new('RGBA', (432, 216), '#0B0E11')
    pair.alpha_composite(cur, (0, 15))
    pair.alpha_composite(retained['vigilia'][1][0], (216, 0))
    pair.convert('RGB').save(ART / 'curupira-lobo-1x.png')
    pair.resize((1296, 648), Image.Resampling.NEAREST).convert('RGB').save(ART / 'curupira-lobo-3x.png')
    stage = v8.showcase.stage_background()
    # A composição preserva os outros quatro personagens, palco, posições e magia já aprovados.
    for mode in ('acao', 'repouso'):
        results[f'showcase_{mode}'] = v8.showcase.build_mode(mode, stage, ART, SHOWCASE)
    text = json.dumps({'states': results, 'runtime_export': False, 'walking_revised': False},
                      ensure_ascii=False, indent=2)
    (ART / 'alinhamento-e-validacao.json').write_text(text, encoding='utf-8')
    (TARGET / 'receipt.json').write_text(text, encoding='utf-8')
    print(json.dumps({state: sum(p['removed_outline_pixels'] for p in results[state]['alignment']['validation'])
                      for state in retained}))


if __name__ == '__main__':
    build()
