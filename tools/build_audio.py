"""Озвучка карточек в mp3 (голос Microsoft через edge-tts).
Нужна, потому что встроенный браузер Telegram (Android) не умеет синтез речи.
Запуск:  pip install edge-tts==7.4.2 ; python tools/build_audio.py
Уже готовые файлы пропускаются; чтобы переозвучить карточку — удалите её mp3."""
import asyncio, json, os
import edge_tts

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'app')
VOICE, RATE, PITCH = 'ru-RU-DmitryNeural', '-10%', '-3Hz'

src = open(os.path.join(APP, 'cards.js'), encoding='utf-8').read()
cards = json.loads(src[src.index('{'):src.rindex(';')])

jobs = []
for c in cards['story']:
    jobs.append(('story', c['id'], '. '.join(c['w']) + '.'))
for c in cards['final']:
    jobs.append(('final', c['id'], c['t']))

async def one(sem, kind, cid, text):
    d = os.path.join(APP, 'audio', kind); os.makedirs(d, exist_ok=True)
    p = os.path.join(d, cid + '.mp3')
    if os.path.exists(p) and os.path.getsize(p) > 1000:
        return 'skip'
    async with sem:
        for attempt in range(3):
            try:
                await edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH).save(p)
                return 'ok'
            except Exception as e:
                err = e; await asyncio.sleep(2)
    return f'FAIL {cid}: {err}'

async def main():
    sem = asyncio.Semaphore(3)
    res = await asyncio.gather(*(one(sem, *j) for j in jobs))
    from collections import Counter
    print(Counter(r if not r.startswith('FAIL') else 'fail' for r in res))
    for r in res:
        if r.startswith('FAIL'): print(r)

asyncio.run(main())
