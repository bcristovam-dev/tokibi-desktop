"""Empacota os quadros PNG (f00.png em diante, até 96) (480x320) do boot da Succubus no formato TKBBOOT1 do firmware.

Reusa panel_pixels/encode_frame de tools/export_es3c35p_boot.py (mesma rotação, RGB565 e regiões).
Uso: python pack_succubus_boot.py <pasta_com_f00.png..f47.png> <saida.tkb> [pasta_do_exportador]
A pasta do exportador é a que contém export_es3c35p_boot.py (padrão: tools/ deste checkout).
"""
import sys,hashlib,json
from pathlib import Path
TOOLS_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, sys.argv[3] if len(sys.argv) > 3 else str(TOOLS_DIR))
import export_es3c35p_boot as ex
from PIL import Image

def main(src,out):
    prev=None;segs=[];sent=[]
    N=len(list(Path(src).glob('f[0-9][0-9].png')))
    if not 1<=N<=96:raise SystemExit(f'esperava de 1 a 96 quadros, achei {N}')
    for i in range(N):
        im=Image.open(Path(src)/f'f{i:02d}.png')
        if im.size!=(480,320):raise SystemExit('quadro fora de 480x320')
        px=ex.panel_pixels(im)
        seg,n=ex.encode_frame(prev,px,80)
        segs.append(seg);sent.append(n);prev=px
    pk=ex.HEADER.pack(b'TKBBOOT1',ex.WIDTH,ex.HEIGHT,N,0)+b''.join(segs)
    if len(pk)>1_000_000:raise SystemExit(f'pacote grande demais: {len(pk)}')
    Path(out).write_bytes(pk)
    print(json.dumps({'bytes':len(pk),'sha256':hashlib.sha256(pk).hexdigest(),'first_frame_px':sent[0]//2,'max_frame_px':max(sent)//2,'total_px':sum(sent)//2,'px_by_frame':[s//2 for s in sent]}))
if __name__ == "__main__":
    output = Path(sys.argv[2]).resolve()
    original_boot = (TOOLS_DIR.parent / "firmware/tokibi-gadgets-es3c35p/main/tokibi_boot.tkb").resolve()
    if output == original_boot:
        raise SystemExit("Use tokibi_boot_succubus.tkb para a variante local da Succubus.")
    main(sys.argv[1], output)
