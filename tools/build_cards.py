"""Конвертирует исходные PNG из source/ в WebP для app/img и пишет app/cards.js.
Запуск: python tools/build_cards.py  (из папки igroskaz)

Карточки истории описаны в source/story.json: id, подпись (title — крупно, sub — строкой ниже),
категория c. Картинка — source/story/<id>.png.
Финалы описаны в source/finals.json: id, текст t, happy (счастливый или грустный). Картинка — source/final/<id>.png.

Замена картинок: положите новые PNG в папку «обновить» (в корне проекта).
Сюжетные называйте как подпись на карточке («Подарок.png», «Река, ручей, озеро, пруд.png»;
номер в начале имени — «67. Подарок.png» — не мешает), финалы — «35.png».
Скрипт сам найдёт, какую карточку они заменяют, пересоберёт её и очистит папку."""
import hashlib, json, os, re, shutil, unicodedata
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source')
APP = os.path.join(ROOT, 'app')

def natural(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r'(\d+)', s)]

story = json.load(open(os.path.join(SRC, 'story.json'), encoding='utf-8'))
final = json.load(open(os.path.join(SRC, 'finals.json'), encoding='utf-8'))

# --- замена картинок из папки «обновить» ---
UPD = os.path.join(ROOT, 'обновить')
def norm(t):
    return unicodedata.normalize('NFC', re.sub(r'\.png$', '', t, flags=re.I)).strip().lower()
by_title = {}
for m in final:
    by_title[norm(m['id'][1:].lstrip('0'))] = ('final', m)  # «35.png» → f035
    if m.get('file'): by_title[norm(m['file'])] = ('final', m)
for m in story:
    for t in (m['title'], m['title'] + ', ' + m['sub'] if m['sub'] else None, m.get('file')):
        if t: by_title.setdefault(norm(t), ('story', m))
replaced, unknown = [], []
if os.path.isdir(UPD):
    for fn in sorted(os.listdir(UPD)):
        if not fn.lower().endswith('.png'):
            continue
        hit = by_title.get(norm(fn)) or by_title.get(norm(re.sub(r'^(\d+\.\s*|new_)', '', fn)))
        if not hit:
            unknown.append(fn); continue
        kind, m = hit
        shutil.copyfile(os.path.join(UPD, fn), os.path.join(SRC, kind, m['id'] + '.png'))
        os.remove(os.path.join(UPD, fn))
        replaced.append(fn)

out = {'story': [], 'final': []}
seen = set()
def webp(kind, src_name, cid):
    d = os.path.join(APP, 'img', kind); os.makedirs(d, exist_ok=True)
    dst = os.path.join(d, cid + '.webp')
    png = os.path.join(SRC, kind, src_name + '.png')
    # пересобираем, если WebP ещё нет или исходник новее
    if not os.path.exists(dst) or os.path.getmtime(png) > os.path.getmtime(dst):
        # прозрачность сохраняем: у карточек скруглённые прозрачные уголки, без неё они заливаются белым/чёрным
        Image.open(png).convert('RGBA').save(dst, 'WEBP', quality=82, alpha_quality=90, method=6)
    seen.add(os.path.join(d, cid + '.webp'))
    # «отпечаток» картинки: изменилась картинка — изменится адрес, и телефоны скачают новую
    return hashlib.md5(open(dst, 'rb').read()).hexdigest()[:8]
def audio_v(kind, cid):
    # отпечаток озвучки — после переозвучки адрес mp3 меняется (запустите сборку ещё раз после build_audio.py)
    p = os.path.join(APP, 'audio', kind, cid + '.mp3')
    return hashlib.md5(open(p, 'rb').read()).hexdigest()[:6] if os.path.exists(p) and os.path.getsize(p) > 1000 else ''

def tg_jpg(kind, cid):
    # JPG для бота: Telegram берёт картинку по ссылке с сайта (img/tg/<kind>/<id>.jpg)
    tg = os.path.join(APP, 'img', 'tg', kind); os.makedirs(tg, exist_ok=True)
    jpg = os.path.join(tg, cid + '.jpg'); png = os.path.join(SRC, kind, cid + '.png')
    if not os.path.exists(jpg) or os.path.getmtime(png) > os.path.getmtime(jpg):
        # JPG не бывает прозрачным: уголки за скруглённой рамкой заливаем цветом фона сайта, а не белым/чёрным
        im = Image.open(png).convert('RGBA')
        bg = Image.new('RGBA', im.size, (36, 27, 61, 255))  # #241b3d
        Image.alpha_composite(bg, im).convert('RGB').resize((640, 640), Image.LANCZOS).save(jpg, "JPEG", quality=78, optimize=True, progressive=True)
    seen.add(jpg)

CATS = {'who', 'place', 'thing', 'event', 'trait', 'power', 'when', 'goal', 'rule', 'choice', 'clue', 'price'}
for m in story:
    if m['c'] not in CATS:
        raise SystemExit(f"Неизвестная категория «{m['c']}» у карточки {m['id']} {m['title']}")
    words = [m['title']] + [w.strip() for w in m['sub'].split(',') if w.strip()]
    out['story'].append({'id': m['id'], 'w': words, 'c': m['c'], 'v': webp('story', m['id'], m['id']), 'a': audio_v('story', m['id'])})
    tg_jpg('story', m['id'])
for m in final:
    out['final'].append({'id': m['id'], 't': m['t'], 'happy': m['happy'], 'v': webp('final', m['id'], m['id']), 'a': audio_v('final', m['id'])})
    tg_jpg('final', m['id'])

# лишние WebP (карточки, которых больше нет в колоде) — удаляем
for d in [os.path.join(APP, 'img', *k) for k in (('story',), ('final',), ('tg', 'story'), ('tg', 'final'))]:
    for f in os.listdir(d):
        if os.path.join(d, f) not in seen: os.remove(os.path.join(d, f)); print('удалена картинка', f)

with open(os.path.join(APP, 'cards.js'), 'w', encoding='utf-8') as f:
    f.write('// Сгенерировано tools/build_cards.py — не править вручную\n')
    f.write('window.CARDS = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')

print('карточек:', len(out['story']), 'историй,', len(out['final']), 'финалов')
if replaced: print('заменены:', ', '.join(replaced))
if unknown: print('НЕ НАЙДЕНЫ (проверьте название):', ', '.join(unknown))
