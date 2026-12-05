"""Конвертирует исходные PNG из source/ в WebP для app/img и пишет app/cards.js.
Запуск: python tools/build_cards.py  (из папки igroskaz)

Замена картинок: положите новые PNG в папку «обновить» (рядом с этим README),
назвав их так же, как файлы на Google Диске («Подарок.png», для финалов — «35.png»).
Скрипт сам найдёт, какую карточку они заменяют, пересоберёт её и очистит папку.
Подписи и озвучка не меняются."""
import hashlib, json, os, re, shutil, unicodedata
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

# --- замена картинок из папки «обновить» ---
UPD = os.path.join(ROOT, 'обновить')
def norm(t):
    return unicodedata.normalize('NFC', re.sub(r'\.png$', '', t, flags=re.I)).strip().lower()
by_title = {}
for kind, items in (('story', story), ('final', final)):
    for m in items:
        by_title[norm(m['title'])] = (kind, m)
replaced, unknown = [], []
if os.path.isdir(UPD):
    for fn in sorted(os.listdir(UPD)):
        if not fn.lower().endswith('.png'):
            continue
        hit = by_title.get(norm(fn))
        if not hit:
            unknown.append(fn); continue
        kind, m = hit
        shutil.copyfile(os.path.join(UPD, fn), os.path.join(SRC, kind, m['id'] + '.png'))
        os.remove(os.path.join(UPD, fn))
        replaced.append(fn)

# Категории карточек истории (по первому слову подписи). Новая карточка без категории — сборка остановится.
CATS = {
    'who': 'Баба Яга|Бедняк|Богатырь|Брат и сестра|Великан|Воин|Враг|Друг|Домовой|Зверь|Знахарка|Калека|Колдунья|Королева|Король|Купец|Леший|Мастер|Моряк|Музыкант|Нежить|Нечисть|Отряд|Принцесса|Разбойники|Ребенок|Родители|Русалка|Рыцарь|Сказочное создание|Слуга|Старый человек|Супруги|Чудовище',
    'place': 'Водоем|Город|Горы|Дом|Дорога|Замок|Королевство|Лавка|Лес|Мост|Пещера|Поселение|Проём|Река|Руины|Сокровищница|Тюрьма',
    'thing': 'Живая вода|Кинжал|Ключ|Книга|Ковер-самолет|Корабль|Музыкальный инструмент|Оружие|Письмо|Плащ-невидимка|Повозка|Подарок|Растение|Сапоги-скороходы|Скатерть-самобранка|Сокровище|Украшение|Яд',
    'event': 'Болезнь|Встреча|Заклинание|Исследование|Ловушка|Любовь|Неожиданность|Погоня|Превращение|Предательство|Предсказание|Пророчество|Путешествие|Разоблачение|Разрушение|Рождение|Свадьба|Сказка|Смерть|Спасение|Спор|Сражение',
    'trait': 'Глупый|Добрый|Заколдованный|Злой|Коварный|Красивый|Мудрый|Печальный|Проклятый|Скрывающийся|Страшный|Счастливый|Уродливый',
    'power': 'Может говорить|Может летать',
    'when': 'Долгий|Непогода|Под водой|Потерянный|Тайный|Украденный',
}
CAT_OF = {norm(w): c for c, ws in CATS.items() for w in ws.split('|')}

out = {'story': [], 'final': []}
for kind, items, prefix in (('story', story, 's'), ('final', final, 'f')):
    d = os.path.join(APP, 'img', kind); os.makedirs(d, exist_ok=True)
    for i, m in enumerate(items, 1):
        cid = f'{prefix}{i:03d}'
        dst = os.path.join(d, cid + '.webp')
        png = os.path.join(SRC, kind, m['id'] + '.png')
        # пересобираем, если WebP ещё нет или исходник новее
        if not os.path.exists(dst) or os.path.getmtime(png) > os.path.getmtime(dst):
            Image.open(png).convert('RGB').save(dst, 'WEBP', quality=82, method=6)
        # «отпечаток» картинки: изменилась картинка — изменится адрес, и телефоны скачают новую
        v = hashlib.md5(open(dst, 'rb').read()).hexdigest()[:8]
        name = re.sub(r'\.png$', '', m['title']).strip()
        if kind == 'story':
            name = re.sub(r'\d+$', '', name)  # «…отчим2», «…и пр1» — дубли в именах файлов
            name = name.replace('и пр', 'и другие').replace('дркон', 'дракон').replace('крестьянин рабочий', 'крестьянин, рабочий')
            words = [w.strip() for w in name.split(',') if w.strip()]
            c = CAT_OF.get(norm(words[0]))
            if not c:
                raise SystemExit(f'Нет категории для карточки «{words[0]}» — допишите её в CATS')
            out['story'].append({'id': cid, 'w': words, 'c': c, 'v': v})
        else:
            out['final'].append({'id': cid, 't': finals_text[i - 1], 'happy': i <= 27, 'v': v})

with open(os.path.join(APP, 'cards.js'), 'w', encoding='utf-8') as f:
    f.write('// Сгенерировано tools/build_cards.py — не править вручную\n')
    f.write('window.CARDS = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')

print('карточек:', len(out['story']), 'историй,', len(out['final']), 'финалов')
if replaced: print('заменены:', ', '.join(replaced))
if unknown: print('НЕ НАЙДЕНЫ (проверьте название):', ', '.join(unknown))
