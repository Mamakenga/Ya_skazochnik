"""Конвертирует исходные PNG из source/ в WebP для app/img и пишет app/cards.js.
Запуск: python tools/build_cards.py  (из папки igroskaz)"""
import json, os, re
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source')
APP = os.path.join(ROOT, 'app')
man = json.load(open(os.path.join(SRC, 'manifest.json'), encoding='utf-8'))

def natural(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r'(\d+)', s)]

story = sorted([m for m in man if m['set'] == 'story'], key=lambda m: natural(m['title']))
final = sorted([m for m in man if m['set'] == 'final'], key=lambda m: natural(m['title']))

# Тексты финалов переписаны с картинок вручную, по порядку f001..f052.
# 1–27 — счастливые концовки (оранжевый фон), 28–52 — грустные/поучительные (зелёный).
finals_text = [l.strip() for l in open(os.path.join(SRC, 'finals.txt'), encoding='utf-8') if l.strip()]
assert len(finals_text) == len(final), (len(finals_text), len(final))

out = {'story': [], 'final': []}
for kind, items, prefix in (('story', story, 's'), ('final', final, 'f')):
    d = os.path.join(APP, 'img', kind); os.makedirs(d, exist_ok=True)
    for i, m in enumerate(items, 1):
        cid = f'{prefix}{i:03d}'
        dst = os.path.join(d, cid + '.webp')
        if not os.path.exists(dst):
            Image.open(os.path.join(SRC, kind, m['id'] + '.png')).convert('RGB').save(dst, 'WEBP', quality=82, method=6)
        name = re.sub(r'\.png$', '', m['title']).strip()
        if kind == 'story':
            name = re.sub(r'\d+$', '', name)  # «…отчим2», «…и пр1» — дубли в именах файлов
            name = name.replace('и пр', 'и другие').replace('дркон', 'дракон').replace('крестьянин рабочий', 'крестьянин, рабочий')
            words = [w.strip() for w in name.split(',') if w.strip()]
            out['story'].append({'id': cid, 'w': words})
        else:
            out['final'].append({'id': cid, 't': finals_text[i - 1], 'happy': i <= 27})

with open(os.path.join(APP, 'cards.js'), 'w', encoding='utf-8') as f:
    f.write('// Сгенерировано tools/build_cards.py — не править вручную\n')
    f.write('window.CARDS = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')

# иконки из центра сюжетной карточки
icon_src = Image.open(os.path.join(SRC, 'story', story[0]['id'] + '.png')).convert('RGB')
os.makedirs(os.path.join(APP, 'icons'), exist_ok=True)
crop = icon_src.crop((150, 90, 570, 510))
for s in (192, 512):
    crop.resize((s, s), Image.LANCZOS).save(os.path.join(APP, 'icons', f'icon-{s}.png'))
crop.resize((180, 180), Image.LANCZOS).save(os.path.join(APP, 'icons', 'apple-touch-icon.png'))
print(len(out['story']), len(out['final']))
