"""Prepara referências e conceito da Onça-Pintada na pipeline artística local."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# O cliente herdado valida loopback/porta e oferece upload/download sem alterar o projeto anterior.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_lobo_guara_concept as client

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'previews-pixel-arts/tokibi-guardioes-brasil-arts/onca-pintada-conceito-v1'
TARGET = ROOT / 'target/onca-pintada-conceito-v1'
REFERENCES = [
    ('Scarlet Elemental Warrior.jpg', '1 | Fogo escarlate e linhas de ouro'),
    ('download (9).jpg', '2 | Forca, anatomia e magia violeta'),
    ('Blood Panther (Dark Beast).jpg', '3 | Lanca, ouro e vestes de guerreiro'),
    ('download (8).jpg', '4 | Rosto, rosetas e postura de cacador'),
    ('download (7).jpg', '5 | Presenca ancestral e cauda'),
    ('download (6).jpg', '6 | Manchas e contraste em pixel art'),
    ('download (5).jpg', '7 | Silhueta, patas e arma longa'),
]

POSITIVE = (
    'masterpiece, best quality, solo, 1boy, male focus, anthro jaguar warrior, '
    'golden yellow jaguar fur, black rosettes with central spots, cream muzzle and chest, '
    'broad short feline muzzle, rounded ears, amber eyes, noble protective expression, '
    'athletic muscular physique, three quarter view, full body, grounded digitigrade feline paws, '
    'one thick curved spotted tail, one long obsidian and antique gold spear held in one paw, '
    'violet crystal spearhead, compact violet and scarlet elemental flame on spear tip, '
    'pointed gold collar, gold armlets, scarlet layered waistcloth, original gold geometric motifs, '
    'small emerald clasp, Brazilian jaguar guardian, premium indie RPG hi-bit 2d HD pixel art, '
    'purposeful rich multitone pixel clusters, crisp opaque material edges without black sticker rim, '
    'warm golden light, cool slate shadows, simple solid white background, clean studio isolation'
)
NEGATIVE = (
    'multiple characters, extra heads, extra limbs, extra tails, extra spears, human face, '
    'human skin, wolf muzzle, pointed wolf ears, tiger stripes, uniform cheetah dots, '
    'black panther fur, pink fur, human boots, full plate armor, giant bodybuilder, '
    'huge fire hair, oversized orb, green flame, horror gore, broken anatomy, deformed hands, '
    'cropped spear, cropped feet, cropped tail, text, watermark, signature, border, '
    'black sticker outline, thick outline, drop shadow, scenery, background forest, '
    'photorealistic microfur, 3d render, smooth gradients, smooth anime, flat vector, '
    '8bit, giant pixel blocks, mosaic, blurry, noise, low quality'
)


def write_status(phase: str, **details: object) -> None:
    """Persiste `phase` e `details` fechados da autoria em target, com horário UTC.

    Entradas são nomes/códigos/IDs/tempos desta execução, nunca conteúdo do prompt.
    Grava evidência local de progresso; não é logger do produto ou telemetria.
    """
    TARGET.mkdir(parents=True, exist_ok=True)
    record = {'utc': datetime.now(timezone.utc).isoformat(), 'phase': phase, **details}
    (TARGET / 'progress.json').write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(record, ensure_ascii=False), flush=True)


def run_comfy(seed: int, timeout: int) -> None:
    """Executa um img2img local com `seed` inteira e `timeout` positivo em segundos.

    Lê o mestre transparente ImageGen, prepara RGB 640×960 com margens, envia uma
    imagem e um grafo ao ComfyUI 127.0.0.1:8188 e baixa bruto/RGBA. Lote1, sem
    downloads de modelos ou alteração de configuração. Falha HTTP/execução/tempo
    é propagada; timeout não cancela trabalhos alheios da instância.
    """
    source = ART / 'fontes/onca-mestre-imagegen.png'
    image = Image.open(source).convert('RGBA')
    box = image.getchannel('A').point(lambda a: 255 if a >= 128 else 0).getbbox()
    if box is None:
        raise ValueError('Mestre da Onça vazio.')
    trimmed = image.crop(box)
    factor = min(600/trimmed.width, 900/trimmed.height)
    fitted = trimmed.resize((round(trimmed.width*factor), round(trimmed.height*factor)), Image.Resampling.NEAREST)
    reference = Image.new('RGB', (640,960), 'white')
    reference.paste(fitted.convert('RGB'), ((640-fitted.width)//2,(960-fitted.height)//2), fitted.getchannel('A'))
    reference_path = ART / 'referencia-comfy-640x960.png'
    reference.save(reference_path)
    server = 'http://127.0.0.1:8188'
    write_status('upload_started', seed=seed)
    uploaded = client.upload_reference(server, reference_path)
    workflow = client.build_workflow(uploaded, seed)
    workflow.pop('5', None)
    workflow['3']['inputs'].update({'steps':22,'cfg':5.0,'denoise':0.18})
    workflow['6']['inputs']['text'] = POSITIVE
    workflow['7']['inputs']['text'] = NEGATIVE
    workflow['15']['inputs']['upscale_method'] = 'nearest-exact'
    workflow['9']['inputs']['filename_prefix'] = 'onca_pintada_conceito_v1_rgba'
    workflow['12']['inputs']['filename_prefix'] = 'onca_pintada_conceito_v1_raw'
    (ART / 'onca-pintada-comfy.api.json').write_text(json.dumps(workflow, ensure_ascii=False, indent=2), encoding='utf-8')
    started = time.monotonic()
    result = client.request_json(server, '/prompt', {'prompt':workflow,'client_id':str(uuid.uuid4())})
    prompt_id = result.get('prompt_id')
    if not isinstance(prompt_id, str):
        raise RuntimeError('ComfyUI não retornou prompt_id.')
    write_status('queued', prompt_id=prompt_id, seed=seed)
    entry, next_report = None, 60
    # Consulta somente este ID até conclusão/erro/limite; o processo é retomável pelo recibo em target.
    while time.monotonic()-started < timeout:
        history = client.request_json(server, f'/history/{prompt_id}').get(prompt_id)
        if isinstance(history, dict):
            if history.get('status',{}).get('status_str') == 'error':
                write_status('failed', prompt_id=prompt_id, code='COMFY_EXECUTION_ERROR')
                raise RuntimeError('Falha de execução ComfyUI; consulte o histórico deste prompt.')
            if history.get('outputs'):
                entry = history
                break
        elapsed = round(time.monotonic()-started)
        if elapsed >= next_report:
            write_status('running', prompt_id=prompt_id, elapsed_seconds=elapsed)
            next_report += 60
        time.sleep(3)
    if entry is None:
        write_status('timeout', prompt_id=prompt_id, code='COMFY_WAIT_TIMEOUT')
        raise TimeoutError('Espera local excedida; a execução não foi cancelada.')
    outputs = {}
    # Copia os dois resultados do mesmo job e os identifica pelos nós, sem usar caminhos arbitrários do servidor.
    for node, name in (('12','onca-comfy-bruto.png'),('9','onca-comfy-rgba.png')):
        metadata = entry['outputs'][node]['images'][0]
        client.download_output(server, {k:metadata[k] for k in ('filename','subfolder','type')}, ART/name)
        outputs[name] = {'sha256':hashlib.sha256((ART/name).read_bytes()).hexdigest(), 'comfy':metadata}
    receipt = {'prompt_id':prompt_id,'seed':seed,'elapsed_seconds':round(time.monotonic()-started),
        'width':640,'height':960,'batch':1,'steps':22,'cfg':5.0,'denoise':0.18,'lora':0.18,
        'checkpoint':'animagine-xl-3.1.safetensors','outputs':outputs}
    (TARGET / 'comfy-receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    write_status('completed', prompt_id=prompt_id, elapsed_seconds=receipt['elapsed_seconds'])


def reference_board() -> None:
    """Monta prancha com os sete anexos do usuário e registra hashes das fontes.

    Lê apenas os arquivos nomeados em Downloads; não os move nem altera. Grava
    prancha no diretório artístico e manifesto local. Curupira entra como oitava
    amostra de acabamento, ampliada por NEAREST; outras imagens são referências.
    """
    folder = ART / 'fontes'
    folder.mkdir(parents=True, exist_ok=True)
    board = Image.new('RGB', (1760, 1440), '#10151f')
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 17)
    records = []
    # Cada anexo ocupa uma célula fixa; arquivos visualmente duplicados continuam identificados.
    for i, (name, title) in enumerate(REFERENCES):
        path = Path('C:/Users/bryan/Downloads') / name
        with Image.open(path) as image:
            sample = image.convert('RGB')
            sample.thumbnail((420, 672), Image.Resampling.LANCZOS)
        x, y = (i % 4)*440, (i//4)*720
        board.paste(sample, (x+(440-sample.width)//2, y+36+(672-sample.height)//2))
        ImageDraw.Draw(board).text((x+8, y+8), title, font=font, fill='#F0C96A')
        records.append({'file': name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'role': title})
    cur_path = ROOT / 'previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao/estados-loop-curupira-v9/idle/quadros/Q01.png'
    cur = Image.open(cur_path).convert('RGBA').resize((432,432), Image.Resampling.NEAREST)
    board.paste(cur.convert('RGB'), (1324, 864), cur.getchannel('A'))
    ImageDraw.Draw(board).text((1328,728), '8 | Curupira: acabamento do elenco', font=font, fill='#A3FF7A')
    board.save(folder / 'referencias-7-anexos-curupira.jpg', quality=95)
    (ART / 'referencias.json').write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')


def main() -> None:
    """Executa a preparação solicitada por CLI; propaga falhas de arquivos e argumentos."""
    parser = argparse.ArgumentParser(description='Conceito da Onça-Pintada do Tokibi.')
    parser.add_argument('--references', action='store_true', help='Prepara prancha dos sete anexos.')
    parser.add_argument('--run', action='store_true', help='Executa um passe ComfyUI local.')
    parser.add_argument('--seed', type=int, default=30112026, help='Semente inteira do passe local.')
    parser.add_argument('--timeout', type=int, default=900, help='Limite em segundos para aguardar o próprio job.')
    args = parser.parse_args()
    if args.references:
        reference_board()
    if args.run:
        run_comfy(args.seed, args.timeout)


if __name__ == '__main__':
    main()
