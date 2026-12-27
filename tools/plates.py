"""Rebuild the plate atlas from the detail photographs with ImageMagick 6 or 7."""
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IM = shutil.which('magick') or shutil.which('convert')
SIZE = 2048
# Corners clockwise from upper left in a 960 × 720 reference image. The engraved
# CAD faces supply the outlines, including the non-rectangular direction scales.
PLATES = [
    (60, '面板金属盖', [3418], 'front', (1080,1680,448,348), (388,322,518,325,514,416,390,415)),
    (63, '产品铭牌', [3412], 'front', (16,16,1196,780), (292,146,650,162,626,382,296,370)),
    (63, '防爆标志', [3411], 'front', (16,828,1080,524), (278,434,663,447,643,607,283,597)),
    (59, '按钮标牌', [3397], 'front', (1244,16,112,700), (524,165,591,165,586,575,525,576)),
    (61, '矿用产品安全标志', [3410], 'front', (1388,16,320,224), (322,260,508,258,507,390,322,389)),
    (62, '开门警示牌', [3414], 'front', (1388,272,560,350), (486,236,762,250,754,422,480,414)),
    (63, '隔离小车指示牌', [3413], 'front', (1128,828,620,248), (367,623,550,628,550,694,367,690)),
    (56, '断路器指示牌', [4129], 'right', (1128,1108,620,248), (391,312,794,323,790,488,387,477)),
    (55, '停止标牌', [3675], 'right', (1776,828,238,126), (359,470,496,483,491,546,355,533)),
    (57, '备用标牌', [4128], 'right', (16,1384,480,300), (360,294,697,301,682,444,363,439)),
    (51, '接地开关指示牌', [3665], 'right', (528,1384,512,512), (394,285,634,213,707,456,477,547)),
    (49, '右端盖运输防护牌', [1818], 'right', (1072,1384,424,265), (452,389,594,395,590,473,452,466)),
    (50, '左端盖运输防护牌', [1821], 'left', (1528,1384,424,265), (438,393,595,386,594,448,442,455)),
    (53, '后盖警示牌', [1819,1820], 'rear', (16,1716,480,300), (402,50,534,53,533,116,402,114)),
    (53, '顶盖警示牌', [1822,1823], 'top', (16,1716,480,300), (402,50,534,53,533,116,402,114)),
]


def main():
    if not IM:
        raise SystemExit('重建标牌图集需要 ImageMagick')
    records = {}
    photos = {}
    atlas = [IM, '-size', f'{SIZE}x{SIZE}', 'xc:#aaa9a5']
    with tempfile.TemporaryDirectory() as tmp:
        for number, title, nodes, face, rect, corners in PLATES:
            x, y, w, h = rect
            if number not in photos:
                photo, = (ROOT / 'picandvideo/11').glob(f'*_{number}_936.jpg')
                photos[number] = dict(file=photo.name, sha256=hashlib.sha256(photo.read_bytes()).hexdigest())
            for node in nodes:
                records[node] = dict(photo=number, title=title, face=face, uv=[v/SIZE for v in rect])
                if number == 60:
                    records[node]['cover'] = True
            tile = Path(tmp) / f'{x}-{y}.png'
            if tile.exists():
                continue
            photo = ROOT / 'picandvideo/11' / photos[number]['file']
            # Work at native resolution. Strip EXIF and extend edge texels into mipmap gutters.
            width = int(subprocess.check_output([IM, str(photo), '-format', '%w', 'info:']))
            dst = [0,0,w,0,w,h,0,h]
            control = ' '.join(f'{corners[i]*width/960} {corners[i+1]*width/960} {dst[i]} {dst[i+1]}'
                               for i in range(0,8,2))
            # Lift the engraved lower characters on the nearly black button strip, and
            # use the blue channel on the glossy black product nameplate to suppress warm reflections.
            if number == 63 and nodes == [3412]:
                tone = ['-channel', 'B', '-separate', '+channel', '-sigmoidal-contrast', '8x44%', '-level', '0%,90%', '-colorspace', 'sRGB']
            elif number == 59:
                tone = ['-level', '3%,62%,1.25']
            elif number in (55, 60, 63):
                tone = ['-gamma', '1.24']
            else:
                tone = []
            subprocess.run([IM, str(photo), '-strip', *tone, '-set', 'option:distort:viewport', f'{w}x{h}+0+0',
                            '-distort', 'Perspective', control, '+repage', '-virtual-pixel', 'edge',
                            '-set', 'option:distort:viewport', f'{w+24}x{h+24}-12-12',
                            '-distort', 'SRT', '0', '+repage', str(tile)], check=True)
            atlas.extend([str(tile), '-geometry', f'+{x-12}+{y-12}', '-composite'])
        subprocess.run([*atlas, '-strip', '-quality', '94', str(ROOT / 'assets/plates.webp')], check=True)
    (ROOT / 'assets/plates.json').write_text(json.dumps(dict(photos=photos, nodes=records),
                                                       ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    print(f'{len(photos)} photos, {len(records)} plates')


if __name__ == '__main__':
    main()
