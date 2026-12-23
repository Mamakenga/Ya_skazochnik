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
    tools: $('card-tools'), say: $('btn-say'), again: $('btn-again'), catBtn: $('btn-cat'),
    catSheet: $('cat-sheet'), catList: $('cat-list'), catClose: $('cat-close'),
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
    last: saved.last || null, // откуда вытянута последняя карточка — для кнопки «Другую»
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
  // Категории карточек истории (поле c в cards.js)
  const CATS = [
    ['who', 'Персонаж', 'кто действует'],
    ['place', 'Место', 'где происходит, куда ведёт путь'],
    ['thing', 'Предмет', 'что попадает в руки'],
    ['event', 'Событие', 'что случается или что герой делает'],
    ['trait', 'Черта или состояние', 'какой герой и что переживает'],
    ['power', 'Способность', 'что герой умеет'],
    ['when', 'Обстоятельство', 'в какой ситуации оказался'],
    ['goal', 'Цель', 'чего хочет герой', 2],
    ['rule', 'Правило', 'условие или запрет', 2],
    ['choice', 'Выбор', 'как поступит герой', 2],
    ['clue', 'Подсказка', 'зацепка или загадка', 2],
    ['price', 'Цена', 'чем придётся заплатить', 2],
  ].filter(([k]) => ALL.story.some(id => byId.get(id).c === k));
  const catName = k => (CATS.find(c => c[0] === k) || [, ''])[1];
  const ofCat = (id, cat) => byId.get(id).c === cat;
  // случайная карточка нужной категории из колоды; закончились — возвращаем в колоду карточки этой категории
  function takeCat(cat) {
    const d = state.deck.story;
    const idx = () => d.flatMap((id, i) => ofCat(id, cat) ? [i] : []);
    let found = idx(), reshuffled = false;
    if (!found.length) {
      const inStory = new Set(state.trail);
      let pool = ALL.story.filter(id => ofCat(id, cat) && !inStory.has(id));
      if (!pool.length) pool = ALL.story.filter(id => ofCat(id, cat));
      pool.forEach(id => d.splice(rnd(d.length + 1), 0, id));
      found = idx(); reshuffled = true;
    }
    return { id: d.splice(found[rnd(found.length)], 1)[0], reshuffled };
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
  const audioSrc = c => `audio/${c.kind}/${c.id}.mp3${c.a ? `?v=${c.a}` : ''}`;

  /* ---------- отрисовка ---------- */
  function show(id, animate) {
    const c = byId.get(id); if (!c) return;
    state.current = id;
    const d = describe(c);
    el.placeholder.hidden = true;
    el.card.hidden = false;
    el.tools.hidden = false;
    el.again.hidden = id !== state.trail.at(-1); // «Другую» — только для последней вытянутой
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
    // листаем только саму ленту по горизонтали — экран остаётся на месте
    if (cur) {
      const t = el.trail, tr = t.getBoundingClientRect(), cr = cur.getBoundingClientRect();
      if (cr.left < tr.left) t.scrollBy({ left: cr.left - tr.left - 8, behavior: 'smooth' });
      else if (cr.right > tr.right) t.scrollBy({ left: cr.right - tr.right + 8, behavior: 'smooth' });
    }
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
      for (const b of [$(`count-${k}`), $(`count-${k}2`)]) {
        if (!b) continue;
        b.textContent = v;
        b.title = `Осталось в колоде: ${v}`;
        b.setAttribute('aria-label', `осталось ${v}`);
      }
    }
    el.voice.setAttribute('aria-pressed', String(state.voice));
  }

  function preloadNext() {
    const next = [state.deck.story.at(-1), state.deck.happy.at(-1), state.deck.sad.at(-1)];
    next.forEach(id => { if (id) { const i = new Image(); i.src = src(byId.get(id)); } });
  }

  /* ---------- действия ---------- */
  // картинка новой карты должна быть загружена до переворота, иначе мелькает пустая/прежняя карта
  function ready(id) {
    const i = new Image(); i.src = src(byId.get(id));
    const loaded = i.decode ? i.decode().catch(() => {}) : new Promise(r => { i.onload = i.onerror = r; });
    return Promise.race([loaded, new Promise(r => setTimeout(r, 2500))]);
  }
  let flying = false, busy = false; // busy — карта ещё не открыта (летит или грузится картинка)
  function draw(kind, mood = 'any', cat = null) {
    if (flying || busy) return;
    busy = true;
    const k = kind === 'story' ? 'story' : finalKey(mood);
    const { id, reshuffled } = cat ? takeCat(cat) : take(k);
    state.trail.push(id);
    state.last = { kind, mood, cat };
    save();
    haptic();
    track(kind === 'story' ? 'draw_story' : 'draw_final', { card_id: id, mood, category: cat || (kind === 'story' ? 'random' : '') });
    Promise.all([flyCard(kind, mood), ready(id)]).then(() => {
      busy = false;
      show(id, true);
      save();
      if (reshuffled) toast(cat ? `Карточки «${catName(cat)}» закончились — перемешали их заново`
        : kind === 'story' ? 'Все карточки сыграли — колода перемешана заново' : 'Финалы перемешаны заново');
      if (state.voice) speak();
      preloadNext();
    });
  }

  // «Другую»: последняя карточка уходит обратно в колоду (не наверх), вместо неё — новая из того же места
  function again() {
    if (flying || busy || !state.trail.length || state.current !== state.trail.at(-1)) return;
    busy = true;
    const old = state.current, c = byId.get(old);
    const last = state.last?.kind === c.kind ? state.last : { kind: c.kind, mood: 'any', cat: null };
    // сначала тянем новую (старая ещё в сказке — refill её не возьмёт), потом возвращаем старую
    const { id } = last.cat ? takeCat(last.cat) : take(last.kind === 'story' ? 'story' : finalKey(last.mood));
    state.trail.pop();
    const d = state.deck[c.kind === 'story' ? 'story' : c.happy ? 'happy' : 'sad'];
    d.splice(rnd(d.length || 1), 0, old); // любое место, кроме верха
    state.trail.push(id);
    save();
    haptic();
    track('another_card', { card_id: id, kind: last.kind });
    Promise.all([flyCard(last.kind, last.mood), ready(id)]).then(() => { busy = false; show(id, true); save(); if (state.voice) speak(); preloadNext(); });
  }

  /* ---------- выбор категории ---------- */
  function renderCats() {
    el.catList.textContent = '';
    let group = 0;
    for (const [k, name, hint, g = 1] of CATS) {
      if (g !== group) {
        group = g;
        const h = document.createElement('li');
        h.className = 'cat-group'; h.setAttribute('role', 'presentation');
        h.textContent = g === 1 ? 'Из чего сказка' : 'Сюжетный ход';
        el.catList.appendChild(h);
      }
      const left = state.deck.story.filter(id => ofCat(id, k)).length;
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cat-item';
      b.innerHTML = `<b></b><span></span><em title="Осталось в колоде"></em>`;
      b.querySelector('b').textContent = name;
      b.querySelector('span').textContent = hint;
      b.querySelector('em').textContent = left;
      b.addEventListener('click', () => { closeSheet(); draw('story', 'any', k); });
      li.appendChild(b); el.catList.appendChild(li);
    }
  }

  // Верхняя карта колоды рубашкой вверх летит на стол и переворачивается (дальше её «довернёт» анимация flip)
  function flyCard(kind, mood) {
    const btn = kind === 'story' ? el.story : el.final;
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
    // одна непрерывная анимация: полёт по дуге и поворот ребром (у всех кадров одинаковый набор функций — без рывков)
    const at = (x, y, sc, r, ry) => `perspective(1400px) translate(${x}px, ${y}px) scale(${sc}) rotate(${r}deg) translateX(${w}px) rotateY(${ry}deg) translateX(-${w}px)`;
    const midY = Math.min(a.top, b.top + b.height * .2) - 30;
    f.style.transform = at(a.left, a.top, s0, -3, 0);
    const fly = 'cubic-bezier(.3, .7, .3, 1)';
    const anim = f.animate([
      { transform: at(a.left, a.top, s0, -3, 0), easing: fly },
      { transform: at((a.left + b.left) / 2, midY, (s0 + 1) / 2, 7, 0), offset: .38, easing: fly },
      { transform: at(b.left, b.top, 1, 0, 0), offset: .75, easing: 'ease-in' },
      { transform: at(b.left, b.top, 1, 0, 90) }
    ], { duration: 700, fill: 'forwards' }).finished.catch(() => {});
    // страховка: если анимация «застряла» (вкладка в фоне и т.п.) — не держим приложение дольше секунды
    const guard = new Promise(r => setTimeout(r, 1200));
    return Promise.race([anim, guard]).finally(() => { f.remove(); btn.classList.remove('is-drawing'); flying = false; });
  }

  function newStory() {
    if (!state.trail.length) return;
    const prev = { trail: state.trail.slice(), current: state.current };
    track('new_story', { cards: prev.trail.length });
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
    player.src = audioSrc(c);
    player.currentTime = 0;
    player.play().catch(err => {
      // автоплей без нажатия может быть запрещён — это не ошибка файла
      if (err?.name !== 'NotAllowedError') speakFallback(describe(c).speech);
    });
  }
  player.addEventListener('error', () => { if (state.current) speakFallback(describe(byId.get(state.current)).speech); });

  /* ---------- поделиться ---------- */

  /* ---------- шторка «Как играть» ---------- */
  let lastFocus = null, openSh = null;
  function openSheet(sh = el.sheet) {
    if (openSh) closeSheet();
    if (sh === el.catSheet) renderCats();
    lastFocus = document.activeElement;
    openSh = sh;
    sh.hidden = false; el.backdrop.hidden = false;
    // фокус на заголовок (не на кнопку внизу — иначе шторка открывается прокрученной)
    sh.scrollTop = 0;
    sh.querySelector('h2').focus({ preventScroll: true });
    tg?.BackButton?.show();
  }
  function closeSheet() {
    const sh = openSh; if (!sh) return;
    openSh = null;
    sh.hidden = true; el.backdrop.hidden = true;
    tg?.BackButton?.hide();
    lastFocus?.focus?.({ preventScroll: true });
    if (sh === el.sheet) try { localStorage.setItem(KEY + ':seen', '1'); } catch {}
    setTimeout(askConsent, 500);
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
  // Кнопка «Скачать приложение для Android» — только на сенсорных устройствах; не показываем в Telegram, на iPhone/iPad
  // и внутри уже установленного приложения (APK и установленный сайт открываются как standalone)
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone || document.referrer.startsWith('android-app://');
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const touch = matchMedia('(pointer: coarse)').matches; // на компьютере APK не нужен
  // телефон: кнопка «Скачать приложение» внизу → окно: Android — ссылка на APK, iPhone/iPad — как добавить на экран «Домой»
  if ((touch || apple) && !inTelegram && !standalone) $('get-app').hidden = false;
  $('app-android').hidden = apple; $('app-ios').hidden = !apple;
  if (!touch && !inTelegram && !standalone) $('btn-install').hidden = false;   // компьютер: кнопка в шапке → окно с QR-кодами для телефона

  /* ---------- статистика: Google Analytics, только после «Да» в плашке ----------
     До согласия счётчик вообще не загружается и ничего не отправляет (базовый режим согласия).
     Адрес отправляем без хвоста #tgWebAppData — в нём имя и id пользователя Telegram. */
  const GA_ID = 'G-1R4M9F3F1M';
  const CONSENT = KEY + ':stats';
  const platform = inTelegram ? 'telegram' : standalone ? 'app' : 'web';
  let gaOn = false;
  function consent() { try { return localStorage.getItem(CONSENT); } catch { return null; } }
  function startStats() {
    if (gaOn || !/^G-[A-Z0-9]+$/.test(GA_ID) || GA_ID === 'G-XXXXXXXXXX') return;
    gaOn = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('set', 'user_properties', { platform });
    gtag('config', GA_ID, { page_location: location.origin + location.pathname, page_referrer: inTelegram ? '' : document.referrer, platform });
    const s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
  }
  function track(name, params = {}) { if (gaOn) try { gtag('event', name, { platform, ...params }); } catch {} }
  const consentBar = $('consent');
  function askConsent() {
    if (consent() || GA_ID === 'G-XXXXXXXXXX' || openSh) return;
    consentBar.hidden = false;
    alignConsent();
  }
  // на компьютере — ровно по ширине колонки «Ваша сказка»
  function alignConsent() {
    if (consentBar.hidden) return;
    const col = document.querySelector('.trail-sec');
    if (innerWidth < 900 || !col) { consentBar.classList.remove('aligned'); consentBar.style.left = consentBar.style.width = ''; return; }
    const r = col.getBoundingClientRect();
    consentBar.classList.add('aligned');
    consentBar.style.left = r.left + 'px'; consentBar.style.width = r.width + 'px';
  }
  addEventListener('resize', alignConsent);
  function answerConsent(yes) {
    try { localStorage.setItem(CONSENT, yes ? 'yes' : 'no'); } catch {}
    consentBar.hidden = true;
    if (yes) startStats();
  }
  $('consent-yes').addEventListener('click', () => answerConsent(true));
  $('consent-no').addEventListener('click', () => answerConsent(false));
  if (consent() === 'yes') startStats();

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
      if (openSh) tg.BackButton.show();
      try { tg.disableVerticalSwipes?.(); } catch {}
      tg.expand();
      tg.ready();
    };
    document.head.appendChild(s);
  }

  /* ---------- события ---------- */
  el.story.addEventListener('click', () => draw('story'));
  el.final.addEventListener('click', () => draw('final'));
  // «Выбрать финал»: счастливый / грустный / любой — как «Выбрать категорию»
  const moodSheet = $('mood-sheet');
  $('btn-mood').addEventListener('click', () => openSheet(moodSheet));
  $('mood-close').addEventListener('click', closeSheet);
  moodSheet.querySelectorAll('.mood-item').forEach(b => b.addEventListener('click', () => { closeSheet(); draw('final', b.dataset.mood); }));
  el.newBtn.addEventListener('click', newStory);
  el.say.addEventListener('click', () => { track('read_aloud'); speak(); });
  el.voice.addEventListener('click', () => {
    state.voice = !state.voice; save(); renderMeta();
    track('voice_toggle', { on: state.voice ? 'yes' : 'no' });
    toast(state.voice ? 'Карточки будут читаться вслух' : 'Озвучка выключена');
    if (state.voice) speak(); else synth?.cancel();
  });
  el.help.addEventListener('click', () => openSheet());
  el.again.addEventListener('click', again);
  el.catBtn.addEventListener('click', () => openSheet(el.catSheet));
  el.catClose.addEventListener('click', closeSheet);
  el.sheetClose.addEventListener('click', closeSheet);

  /* ---------- окно «Установить приложение на телефон» (на компьютере) ---------- */
  const installSheet = $('install-sheet'), siteUrl = 'https://skazka.webify.group/';
  const tabs = [$('tab-android'), $('tab-ios')];
  function pickOs(tab) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    }
    $('btn-send-link').hidden = tab !== tabs[1];
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pickOs(t));
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const n = tabs[(i + 1) % 2]; pickOs(n); n.focus();
    });
  });
  $('btn-install').addEventListener('click', () => { track('install_qr_open'); openSheet(installSheet); });
  $('btn-get-app').addEventListener('click', () => { track('get_app_open'); openSheet($('app-sheet')); });
  document.querySelector('.app-dl')?.addEventListener('click', () => track('apk_download'));
  $('app-close').addEventListener('click', closeSheet);
  $('install-close').addEventListener('click', closeSheet);
  $('btn-send-link').addEventListener('click', async () => {
    track('share_link');
    // «Поделиться» системы (почта, мессенджеры), а если его нет — копируем ссылку
    if (navigator.share) { try { await navigator.share({ title: 'Я — сказочник', url: siteUrl }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(siteUrl); toast('Ссылка скопирована — отправьте её себе в мессенджер'); }
    catch { toast(siteUrl); }
  });
  el.backdrop.addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') return closeSheet();
    if (openSh || e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target.closest?.('button, a, input');
    if (e.code === 'Space' && !onButton) { e.preventDefault(); draw('story'); }
    else if (e.code === 'KeyF') { e.preventDefault(); draw('final'); }
    else if (e.key === '?') openSheet();
  });

  /* ---------- старт ---------- */
  if (state.current && state.trail.includes(state.current)) show(state.current, false);
  else renderTrail();
  preloadNext();
  try { if (!localStorage.getItem(KEY + ':seen')) setTimeout(openSheet, 400); else setTimeout(askConsent, 1500); } catch {}

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
      // Если сеть не мобильная/не экономная — в фоне сохраняем всю колоду (~10 МБ) для игры без интернета
      const conn = navigator.connection;
      if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return;
      const urls = [...byId.values()].flatMap(c => [src(c), audioSrc(c)]);
      const go = () => reg.active?.postMessage({ type: 'precache', urls });
      'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 8000 }) : setTimeout(go, 5000);
    }).catch(() => {});
  }
})();
