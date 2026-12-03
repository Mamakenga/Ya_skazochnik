(() => {
  'use strict';

  const KEY = 'igroskaz:v1';
  const C = window.CARDS;
  const byId = new Map();
  C.story.forEach(c => byId.set(c.id, { ...c, kind: 'story' }));
  C.final.forEach(c => byId.set(c.id, { ...c, kind: 'final' }));
  const ALL = {
    story: C.story.map(c => c.id),
    happy: C.final.filter(c => c.happy).map(c => c.id),
    sad: C.final.filter(c => !c.happy).map(c => c.id),
  };

  const $ = id => document.getElementById(id);
  const el = {
    card: $('card'), img: $('card-img'), caption: $('card-caption'), placeholder: $('placeholder'),
    tools: $('card-tools'), say: $('btn-say'), share: $('btn-share'),
    story: $('btn-story'), final: $('btn-final'),
    trail: $('trail'), trailEmpty: $('trail-empty'), trailCount: $('trail-count'), newBtn: $('btn-new'),
    voice: $('btn-voice'), help: $('btn-help'), sheet: $('sheet'), backdrop: $('sheet-backdrop'), sheetClose: $('sheet-close'),
    toast: $('toast'), stage: $('stage'),
  };

  /* ---------- состояние ---------- */
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  }
  const saved = load();
  const state = {
    deck: { story: [], happy: [], sad: [], ...(saved.deck || {}) },
    trail: (saved.trail || []).filter(id => byId.has(id)),
    current: byId.has(saved.current) ? saved.current : null,
    mood: ['any', 'happy', 'sad'].includes(saved.mood) ? saved.mood : 'any',
    voice: !!saved.voice,
  };
  // выбросить из колод несуществующие id (если набор карточек обновился)
  for (const k of Object.keys(ALL)) state.deck[k] = state.deck[k].filter(id => ALL[k].includes(id));
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* приватный режим — ничего страшного */ }
  }

  /* ---------- колоды без повторов ---------- */
  function rnd(n) {
    if (window.crypto?.getRandomValues) {
      const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function refill(k) {
    const inStory = new Set(state.trail);
    let pool = ALL[k].filter(id => !inStory.has(id));
    if (!pool.length) pool = ALL[k];
    state.deck[k] = shuffle(pool);
  }
  function take(k) {
    let reshuffled = false;
    if (!state.deck[k].length) { refill(k); reshuffled = true; }
    return { id: state.deck[k].pop(), reshuffled };
  }
  function finalKey(mood) {
    if (mood === 'happy' || mood === 'sad') return mood;
    const h = state.deck.happy.length || ALL.happy.length;
    const s = state.deck.sad.length || ALL.sad.length;
    return rnd(h + s) < h ? 'happy' : 'sad';
  }
  // первая раздача: пустые колоды заполняем молча
  for (const k of Object.keys(ALL)) if (!state.deck[k].length) refill(k);

  /* ---------- текст карточки ---------- */
  function describe(c) {
    if (c.kind === 'story') {
      const [main, ...rest] = c.w;
      return { alt: `Карточка «${main}»${rest.length ? ` (${rest.join(', ')})` : ''}`, speech: c.w.join(', ') };
    }
    return { alt: `Финал: ${c.t}`, speech: c.t };
  }
  // ?v= — отпечаток картинки: после замены картинки адрес меняется, и у всех скачивается новая
  const src = c => `img/${c.kind}/${c.id}.webp${c.v ? `?v=${c.v}` : ''}`;

  /* ---------- отрисовка ---------- */
  function show(id, animate) {
    const c = byId.get(id); if (!c) return;
    state.current = id;
    const d = describe(c);
    el.placeholder.hidden = true;
    el.card.hidden = false;
    el.tools.hidden = false;
    el.img.src = src(c);
    el.img.alt = d.alt;
    el.caption.textContent = d.alt;
    if (animate) { el.card.classList.remove('flip'); void el.card.offsetWidth; el.card.classList.add('flip'); }
    renderTrail();
  }

  function renderTrail() {
    el.trail.textContent = '';
    state.trail.forEach((id, i) => {
      const c = byId.get(id);
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `${i + 1}. ${describe(c).alt}`);
      if (id === state.current) b.setAttribute('aria-current', 'true');
      b.innerHTML = `<img src="${src(c)}" alt="" loading="lazy" width="72" height="72"><span class="num">${i + 1}</span>`;
      b.addEventListener('click', () => { show(id, false); save(); if (state.voice) speak(); });
      li.appendChild(b); el.trail.appendChild(li);
    });
    const n = state.trail.length;
    el.trailEmpty.hidden = n > 0;
    el.trailCount.textContent = n ? `· ${n}` : '';
    el.newBtn.disabled = n === 0;
    const cur = el.trail.querySelector('[aria-current="true"]');
    if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    renderMeta();
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }
  // подпись колоды историй: «Тяни карту» в начале сказки, дальше — случайно «Поворот сюжета» или «Что дальше?»
  const storyLabel = el.story.querySelector('.draw-label');
  let labelFor = -1;
  function renderStoryLabel() {
    const n = state.trail.length;
    if (n === labelFor) return;
    labelFor = n;
    storyLabel.textContent = n === 0 ? 'Тяни карту' : (Math.random() < .5 ? 'Поворот сюжета' : 'Что дальше?');
  }

  function renderMeta() {
    renderStoryLabel();
    const n = { story: state.deck.story.length, happy: state.deck.happy.length, sad: state.deck.sad.length };
    n.any = n.happy + n.sad;
    for (const [k, v] of Object.entries(n)) {
      const b = $(`count-${k}`); if (!b) continue;
      b.textContent = v;
      b.title = `Осталось в колоде: ${v}`;
      b.setAttribute('aria-label', `осталось ${v}`);
    }
    el.voice.setAttribute('aria-pressed', String(state.voice));
  }

  function preloadNext() {
    const next = [state.deck.story.at(-1), state.deck.happy.at(-1), state.deck.sad.at(-1)];
    next.forEach(id => { if (id) { const i = new Image(); i.src = src(byId.get(id)); } });
  }

  /* ---------- действия ---------- */
  let flying = false;
  function draw(kind, mood = 'any') {
    if (flying) return;
    const k = kind === 'story' ? 'story' : finalKey(mood);
    const { id, reshuffled } = take(k);
    state.trail.push(id);
    save();
    haptic();
    flyCard(kind, mood).then(() => {
      show(id, true);
      if (reshuffled) toast(kind === 'story' ? 'Все карточки сыграли — колода перемешана заново' : 'Финалы перемешаны заново');
      if (state.voice) speak();
      preloadNext();
    });
  }

  // Верхняя карта колоды рубашкой вверх летит на стол и переворачивается (дальше её «довернёт» анимация flip)
  function flyCard(kind, mood) {
    const btn = kind === 'story' ? el.story : document.querySelector(`.draw-final[data-mood="${mood}"]`);
    const back = kind === 'story' ? 'story' : mood === 'any' ? 'final' : mood;
    const top = btn.querySelector('.deck-top');
    const wrap = $('card-wrap');
    if (!top || !wrap || !top.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    const a = top.getBoundingClientRect(), b = wrap.getBoundingClientRect();
    if (b.bottom < 40 || b.top > innerHeight - 40) return Promise.resolve(); // стол не виден — без полёта
    const f = document.createElement('div');
    f.className = 'flyer';
    f.style.backgroundImage = `url("img/back-${back}.webp")`;
    f.style.width = b.width + 'px'; f.style.height = b.height + 'px';
    document.body.appendChild(f);
    btn.classList.add('is-drawing');
    flying = true;
    const s0 = a.width / b.width, w = b.width / 2;
    const at = (x, y, sc, extra = '') => `perspective(1400px) translate(${x}px, ${y}px) scale(${sc}) ${extra}`;
    const midY = Math.min(a.top, b.top + b.height * .2) - 30;
    const anim = f.animate([
      { transform: at(a.left, a.top, s0, 'rotate(-3deg)') },
      { transform: at((a.left + b.left) / 2, midY, (s0 + 1) / 2, 'rotate(7deg)'), offset: .5 },
      { transform: at(b.left, b.top, 1, 'rotate(0deg)') }
    ], { duration: 520, easing: 'cubic-bezier(.3, .7, .3, 1)' }).finished
      .then(() => f.animate([
        { transform: at(b.left, b.top, 1, `translateX(${w}px) rotateY(0deg) translateX(-${w}px)`) },
        { transform: at(b.left, b.top, 1, `translateX(${w}px) rotateY(90deg) translateX(-${w}px)`) }
      ], { duration: 170, easing: 'ease-in', fill: 'forwards' }).finished)
      .catch(() => {});
    // страховка: если анимация «застряла» (вкладка в фоне и т.п.) — не держим приложение дольше секунды
    const guard = new Promise(r => setTimeout(r, 1000));
    return Promise.race([anim, guard]).finally(() => { f.remove(); btn.classList.remove('is-drawing'); flying = false; });
  }

  function newStory() {
    if (!state.trail.length) return;
    const prev = { trail: state.trail.slice(), current: state.current };
    state.trail = []; state.current = null;
    el.card.hidden = true; el.tools.hidden = true; el.placeholder.hidden = false;
    renderTrail(); save();
    toast('Начинаем новую сказку', 'Вернуть', () => {
      state.trail = prev.trail; state.current = prev.current; save();
      if (state.current) show(state.current, false); else renderTrail();
    });
  }

  /* ---------- озвучка ---------- */
  // Заранее записанные mp3 (tools/build_audio.py): работают везде, включая Telegram на Android,
  // где встроенного синтеза речи нет. Синтез браузера — только запасной вариант, если файл не загрузился.
  const player = new Audio();
  player.preload = 'none';
  const synth = { cancel() { player.pause(); window.speechSynthesis?.cancel(); } };

  function speakFallback(text) {
    const s = window.speechSynthesis; if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ru-RU'; u.rate = .95;
    const ru = s.getVoices().filter(v => /^ru/i.test(v.lang));
    u.voice = ru.find(v => /natural|online|google/i.test(v.name)) || ru[0] || null;
    s.speak(u);
  }

  function speak() {
    if (!state.current) return;
    const c = byId.get(state.current);
    synth.cancel();
    player.src = `audio/${c.kind}/${c.id}.mp3`;
    player.currentTime = 0;
    player.play().catch(err => {
      // автоплей без нажатия может быть запрещён — это не ошибка файла
      if (err?.name !== 'NotAllowedError') speakFallback(describe(c).speech);
    });
  }
  player.addEventListener('error', () => { if (state.current) speakFallback(describe(byId.get(state.current)).speech); });

  /* ---------- поделиться ---------- */
  async function share() {
    const c = byId.get(state.current); if (!c) return;
    const text = describe(c).alt;
    try {
      const blob = await (await fetch(src(c))).blob();
      const file = new File([blob], `igroskaz-${c.id}.webp`, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Игросказ', text });
      else await navigator.share({ title: 'Игросказ', text: `${text}\n${location.origin}${location.pathname}` });
    } catch (e) { if (e?.name !== 'AbortError') toast('Не получилось поделиться'); }
  }
  if (navigator.share) el.share.hidden = false;

  /* ---------- шторка «Как играть» ---------- */
  let lastFocus = null;
  function openSheet() {
    lastFocus = document.activeElement;
    el.sheet.hidden = false; el.backdrop.hidden = false;
    // фокус на заголовок (не на кнопку внизу — иначе шторка открывается прокрученной)
    el.sheet.scrollTop = 0;
    $('sheet-h').focus({ preventScroll: true });
    tg?.BackButton?.show();
  }
  function closeSheet() {
    if (el.sheet.hidden) return;
    el.sheet.hidden = true; el.backdrop.hidden = true;
    tg?.BackButton?.hide();
    lastFocus?.focus?.();
    try { localStorage.setItem(KEY + ':seen', '1'); } catch {}
  }

  /* ---------- тост ---------- */
  let toastTimer;
  function toast(msg, actionLabel, action) {
    el.toast.textContent = msg;
    if (actionLabel) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = actionLabel;
      b.style.cssText = 'margin-left:10px;border:0;background:none;color:inherit;font-weight:700;text-decoration:underline;pointer-events:auto';
      b.addEventListener('click', () => { action(); el.toast.classList.remove('show'); });
      el.toast.appendChild(b);
    }
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), actionLabel ? 5000 : 2600);
  }

  /* ---------- Telegram Mini App ----------
     Скрипт Telegram грузим только внутри Telegram: на обычном сайте он не нужен,
     а telegram.org бывает недоступен — сайт не должен от него зависеть. */
  let tg = null;
  function haptic() { try { tg?.HapticFeedback?.impactOccurred('medium'); } catch {} }
  const inTelegram = /tgWebApp(Data|Platform|Version)=/.test(location.hash + location.search) || !!window.TelegramWebviewProxy;
  if (inTelegram) {
    document.documentElement.classList.add('in-telegram');
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-web-app.js?57';
    s.onload = () => {
      const app = window.Telegram?.WebApp; if (!app) return;
      tg = app;
      const applyTheme = () => {
        // оформление всегда «ночное», как фон; шапку Telegram красим в тот же цвет
        const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
        try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); tg.setBottomBarColor?.(bg); } catch {}
      };
      applyTheme();
      tg.onEvent('themeChanged', applyTheme);
      tg.BackButton.onClick(closeSheet);
      if (!el.sheet.hidden) tg.BackButton.show();
      try { tg.disableVerticalSwipes?.(); } catch {}
      tg.expand();
      tg.ready();
    };
    document.head.appendChild(s);
  }

  /* ---------- события ---------- */
  el.story.addEventListener('click', () => draw('story'));
  document.querySelectorAll('.draw-final').forEach(b => b.addEventListener('click', () => draw('final', b.dataset.mood)));
  el.newBtn.addEventListener('click', newStory);
  el.say.addEventListener('click', speak);
  el.share.addEventListener('click', share);
  el.voice.addEventListener('click', () => {
    state.voice = !state.voice; save(); renderMeta();
    toast(state.voice ? 'Карточки будут читаться вслух' : 'Озвучка выключена');
    if (state.voice) speak(); else synth?.cancel();
  });
  el.help.addEventListener('click', openSheet);
  el.sheetClose.addEventListener('click', closeSheet);
  el.backdrop.addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') return closeSheet();
    if (!el.sheet.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target.closest?.('button, a, input');
    if (e.code === 'Space' && !onButton) { e.preventDefault(); draw('story'); }
    else if (e.code === 'KeyF') { e.preventDefault(); draw('final'); }
    else if (e.key === '?') openSheet();
  });

  /* ---------- старт ---------- */
  if (state.current && state.trail.includes(state.current)) show(state.current, false);
  else renderTrail();
  preloadNext();
  try { if (!localStorage.getItem(KEY + ':seen')) setTimeout(openSheet, 400); } catch {}

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
      // Если сеть не мобильная/не экономная — в фоне сохраняем всю колоду (~10 МБ) для игры без интернета
      const conn = navigator.connection;
      if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return;
      const urls = [...byId.values()].flatMap(c => [src(c), `audio/${c.kind}/${c.id}.mp3`]);
      const go = () => reg.active?.postMessage({ type: 'precache', urls });
      'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 8000 }) : setTimeout(go, 5000);
    }).catch(() => {});
  }
})();
