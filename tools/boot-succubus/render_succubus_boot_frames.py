"""Renderiza os 48 quadros do boot (forma Morena, conexões ok) a partir da prévia HTML.
Uso: python render_succubus_boot_frames.py <succubus-boot-preview.html> <pasta_de_saida> [quadros=80]
Precisa de Playwright com Chromium e Pillow."""
import sys,pathlib
import asyncio,base64,io,sys
from playwright.async_api import async_playwright
from PIL import Image
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch();pg=await br.new_page(viewport={'width':1100,'height':900})
        await pg.goto(pathlib.Path(sys.argv[1]).resolve().as_uri());await pg.wait_for_function('window.__ready===true')
        await pg.evaluate("(()=>{const s=__boot.S2;s.play=false;s.form=2;s.mode='normal';s.link='ok';__boot.sync()})()")
        import os;os.makedirs(sys.argv[2],exist_ok=True)
        for f in range(int(sys.argv[3]) if len(sys.argv)>3 else 80):
            d=await pg.evaluate(f"(()=>{{__boot.render({f});return document.getElementById('cv').toDataURL('image/png')}})()")
            Image.open(io.BytesIO(base64.b64decode(d.split(',')[1]))).convert('RGB').save(f'{sys.argv[2]}/f{f:02d}.png')
        await br.close()
asyncio.run(main())
