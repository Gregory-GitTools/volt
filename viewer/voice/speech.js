// Голос для чтения — перенос из Atlas (core/speech.js). Голос браузера: по-русски лучший из найденных —
// «естественные» онлайн-голоса (Edge: Svetlana/Dmitry Online), потом «Google русский» (Chrome), потом простые
// голоса Windows. Текст читается по предложениям: Chrome обрывает длинную фразу онлайн-голоса через ~15 с.
// **Свой голос** (Piper, voice/piper.js; выбор — в настройках, «voice.piper») читает русский текст сам:
// следующее предложение считается, пока звучит текущее; голос не загрузился или сломался — читает голос
// браузера. Текст на другом языке свой голос читает голосом этого языка (COUNTRY в voice/piper.js): ещё не
// скачан — сейчас читает голос браузера, а голос языка качается в фоне.
// Своё здесь: скорость чтения («voice.rate») и onPart(номер) — какое предложение зазвучало, чтобы помнить место
// и onPos(номер, знак) — до какого знака предложения дошёл голос, для курсора чтения (voice/timing.js)
import * as store from './storage.js';
import { timing, voiced } from './timing.js';

export const canSpeak = () => 'speechSynthesis' in window;
export const piperVoice = () => store.get('voice.piper');
export const rate = () => store.get('voice.rate', 1);
const voiceRank = v => (/natural|neural|online/i.test(v.name) ? 0 : /google/i.test(v.name) ? 1 : 2);
const norm = l => l.toLowerCase().replace('_', '-');

let status = () => {};
export const onStatus = fn => { status = fn; };

export function langVoice(lang = 'ru-RU') {
  if (!canSpeak()) return null;
  const base = norm(lang).split('-')[0];
  const exact = v => (norm(v.lang) === norm(lang) ? 0 : 1);
  return speechSynthesis.getVoices().filter(v => norm(v.lang).split('-')[0] === base)
    .sort((a, b) => exact(a) - exact(b) || voiceRank(a) - voiceRank(b))[0] || null;
}

// остановить речь — только если она идёт: на Android Chrome cancel() вплотную перед speak() глотает
// новую фразу (опыт travel-earth)
export function stopSpeech() {
  stopPiper();
  browserDone?.();
  if (canSpeak() && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
}

// предложения; перенос строки — граница абзаца. Точка кончает предложение, только если за ней пробел («1.4.5» —
// одно целое) и это не сокращение («Fig. 5», «см. рис. 3»). Длинные куски без точек (таблицы, подписи) режутся по
// ~160 знаков на границе слов: онлайн-голоса Chrome обрывают фразу длиннее ~15 с. Куски без букв и цифр не читаются
const SHORT = /(?:^|[\s(«"])(?:fig|figs|no|nos|vs|cf|e\.g|i\.e|approx|max|min|см|рис|табл|стр|гл|п|пп|т\.е|т\.д|др|им|ул|\p{Lu})\.$/iu;
export function sentences(text) {
  const out = [];
  for (const para of text.split('\n')) {
    let from = 0;
    const list = [];
    for (const m of para.matchAll(/[.!?…]+[)»"”]*(?=\s|$)/g)) {
      const end = m.index + m[0].length;
      if (end < para.trimEnd().length && (SHORT.test(para.slice(from, end)) || /^\s*\d+\.$/.test(para.slice(from, end)))) continue;
      list.push(para.slice(from, end));
      from = end;
    }
    list.push(para.slice(from));
    for (let s of list) {
      s = s.trim();
      while (s.length > 180) {
        let cut = s.lastIndexOf(', ', 160);
        if (cut < 60) cut = s.lastIndexOf(' ', 160);
        if (cut < 60) cut = 160;
        out.push(s.slice(0, cut + 1).trim());
        s = s.slice(cut + 1).trim();
      }
      out.push(s);
    }
  }
  return out.filter(s => /[\p{L}\d]/u.test(s));
}

// прочитать предложения (lang — язык, по умолчанию русский); onPart(i) — зазвучало предложение i;
// промис — когда дочитано или прервано
export async function speakParts(parts, lang = 'ru-RU', onPart, onPos) {
  const id = piperVoice();
  await voicesLoaded();
  // у браузера нет голоса языка (эстонского обычно нет) — читает свой голос, даже если для русского выбран браузер
  if (!id && parts.length && norm(lang).split('-')[0] !== 'ru' && !langVoice(lang)) return speakCountry(parts, lang, onPart, onPos);
  if (id && parts.length && norm(lang).split('-')[0] === 'ru') return speakPiper(parts, id, onPart, onPos).catch(() => { status('Свой голос не загрузился — читает голос браузера'); return browserSpeak(parts, lang, onPart, onPos); });
  if (id && parts.length) return speakCountry(parts, lang, onPart, onPos);
  return browserSpeak(parts, lang, onPart, onPos);
}
export const speakText = (text, lang) => speakParts(sentences(text), lang);

// Chrome отдаёт список голосов не сразу: в первый раз он пустой — подождать (не дольше секунды)
let loaded = null;
const voicesLoaded = () => (loaded ??= !canSpeak() || speechSynthesis.getVoices().length ? Promise.resolve()
  : new Promise(r => { speechSynthesis.addEventListener('voiceschanged', r, { once: true }); setTimeout(r, 1000); }));

// текст на другом языке: свой голос языка скачан — читает он. Не скачан: у браузера голос языка есть — читает
// браузер, а свой качается в фоне; нет — свой скачивается (ход — в строке состояния) и читает
let fetching = null;
async function speakCountry(parts, lang, onPart, onPos) {
  piper ??= import('./piper.js');
  const P = await piper;
  const v = P.countryVoice(lang);
  if (!v) return browserSpeak(parts, lang, onPart, onPos);
  const m = store.models();
  if (m[`piper-${v.id}`] && m['piper-ort'] && m['piper-espeak']) return speakPiper(parts, v.id, onPart, onPos).catch(() => browserSpeak(parts, lang, onPart, onPos));
  if (!langVoice(lang)) return speakPiper(parts, v.id, onPart, onPos).catch(() => { status(`Голос «${v.name}» не скачался`); });
  if (!fetching) {
    fetching = P.download(v.id, (f, what) => status(`Свой голос: скачивается ${what} — ${Math.round(Math.min(f, 1) * 100)} %`))
      .then(() => status(`Голос «${v.name}» скачан — дальше читает он`), () => status(`Голос «${v.name}» не скачался — читает голос браузера`))
      .finally(() => { fetching = null; });
  }
  return browserSpeak(parts, lang, onPart, onPos);
}

// ---------- свой голос ----------
let piperRun = 0, audio = null, piperDone = null, piper = null;
function stopPiper() {
  piperRun++;
  if (audio) { audio.pause(); URL.revokeObjectURL(audio.src); audio = null; }
  piperDone?.();
  piperDone = null;
}
// первое предложение — с загрузкой голоса (один раз, ход — в строке состояния); промис — когда дочитано или
// прервано; ошибка до первого звука — наружу (тогда читает голос браузера)
async function speakPiper(parts, id, onPart, onPos, who) {
  stopPiper();
  const run = piperRun;
  piper ??= import('./piper.js');
  const P = await piper;
  let loading = false;
  const progress = (f, what) => { loading = true; status(`Свой голос: скачивается ${what} — ${Math.round(Math.min(f, 1) * 100)} %`); };
  const once = i => P.synth(parts[i], id, progress, who).then(s => ({ blob: P.wav(s), ...voiced(s) }));
  // не хватило памяти или сети — ещё одна попытка
  const make = i => (i < parts.length ? once(i).catch(() => new Promise(r => setTimeout(r, 500)).then(() => (run === piperRun ? once(i) : null))) : null);
  // голос открывается несколько секунд — сказать об этом, чтобы не казалось, что всё зависло
  const wait = setTimeout(() => { if (run === piperRun && !loading) { loading = true; status('Готовлю голос…'); } }, 400);
  let next = make(0);
  let first;
  try {
    first = await next;
  } finally { clearTimeout(wait); }
  if (loading) status('');
  for (let i = 0; first && run === piperRun; i++) {
    const { blob, from, to } = first;
    next = make(i + 1);
    next?.catch(() => {});
    onPart?.(i);
    onPos?.(i, 0);
    const time = timing(parts[i]);
    let tick = 0, bad = false;
    await new Promise(resolve => {
      piperDone = resolve;
      audio = new Audio(URL.createObjectURL(blob));
      audio.playbackRate = rate();
      const end = () => { if (audio) URL.revokeObjectURL(audio.src); audio = null; piperDone = null; resolve(); };
      audio.onended = end;
      const fail = () => { bad = true; end(); };
      audio.onerror = fail;
      audio.play().catch(fail);
      if (onPos) tick = setInterval(() => { if (audio && run === piperRun) onPos(i, time.at((audio.currentTime - from) / (to - from))); }, 50);
    });
    clearInterval(tick);
    // фраза не посчиталась — читаем со следующей, а не бросаем весь лист
    first = run === piperRun && !bad ? await next?.catch(() => null) : null;
    for (let miss = 0; !first && !bad && run === piperRun && i + 2 < parts.length && miss < 3; miss++) first = await make(++i + 1).catch(() => null);
    // свой голос сломался посреди листа — остаток дочитывает голос браузера
    const rest = bad ? i : i + 1;
    if (!first && run === piperRun && rest < parts.length) {
      status('Свой голос прервался — дальше читает голос браузера');
      setTimeout(() => status(''), 4000);
      if (!canSpeak()) return false;
      return browserSpeak(parts.slice(rest), parts.some(p => /[а-яё]/i.test(p)) ? 'ru-RU' : 'en-US', j => onPart?.(rest + j), (j, ch) => onPos?.(rest + j, ch));
    }
  }
}
// послушать голос в настройках: фраза-образец; onProgress(доля, что качается) — пока голос скачивается
// who — диктор (у эстонского голоса их четыре)
export async function tryVoice(id, onProgress, who) {
  const text = /^en/.test(id || '') ? 'Hello! I will read the book to you. This is how my voice sounds.'
    : /^et/.test(id || '') ? 'Tere! Ma loen teile raamatut. Nii kõlab minu hääl.' : 'Здравствуйте! Я буду читать вам книгу. Так звучит мой голос.';
  if (!id) { stopSpeech(); return speakText(text); }
  piper ??= import('./piper.js');
  const P = await piper;
  await P.synth('Да.', id, onProgress, who);
  stopSpeech();
  return speakPiper(sentences(text), id, null, null, who);
}
// скорость меняется и у звучащей фразы
export function setRate(r) {
  store.set('voice.rate', r);
  if (audio) audio.playbackRate = r;
}

let browserDone = null;
let speed = 15; // знаков (по весу) в секунду у голоса, который не сообщает о словах; уточняется по ходу чтения
// Фразы — по одной: сбой или обрыв одной (Chrome бросает длинные фразы онлайн-голосов, не прислав onend) раньше
// считался концом листа, и книга листалась дальше. Теперь после сбоя читается следующая фраза
function browserSpeak(parts, lang, onPart, onPos) {
  return new Promise(resolve => {
    if (!canSpeak() || !parts.length) { resolve(); return; }
    let poll = 0, tick = 0, mute = 0;
    const clear = () => { clearInterval(poll); clearInterval(tick); };
    const done = ok => { clear(); browserDone = null; resolve(ok); };
    browserDone = done;
    speechSynthesis.resume(); // Chrome иногда держит синтезатор на паузе
    const voice = langVoice(lang);
    const say = i => {
      if (i >= parts.length) { done(); return; }
      const u = new SpeechSynthesisUtterance(parts[i]);
      u.lang = voice?.lang || lang;
      if (voice) u.voice = voice;
      u.rate = rate();
      const time = timing(parts[i]);
      let t0 = 0, exact = false, over = false, idle = 0;
      const next = () => {
        if (over || browserDone !== done) return;
        over = true;
        clear();
        mute = t0 ? 0 : mute + 1;
        if (mute >= 3) done(false); // три фразы подряд без звука — голос не работает
        else say(i + 1);
      };
      u.onstart = () => {
        if (over || browserDone !== done) return;
        t0 = performance.now();
        onPart?.(i);
        onPos?.(i, 0);
        clearInterval(tick);
        // голос не назвал ни одного слова за 0,4 с — ведём курсор по времени
        if (onPos) tick = setInterval(() => {
          const s = (performance.now() - t0) / 1000;
          if (!exact && s > 0.4) onPos(i, time.at(s * speed * u.rate / time.total));
        }, 50);
      };
      u.onboundary = e => { if (over || browserDone !== done || (e.name && e.name !== 'word')) return; exact = true; onPos?.(i, e.charIndex); };
      u.onend = () => {
        const s = (performance.now() - t0) / 1000;
        if (!over && t0 && !exact && s > 1.5) speed = Math.max(6, Math.min(40, time.total / s / u.rate));
        next();
      };
      u.onerror = next;
      speechSynthesis.speak(u);
      // onend не пришёл, а синтезатор молчит две проверки подряд — фраза кончилась
      poll = setInterval(() => {
        idle = speechSynthesis.speaking || speechSynthesis.pending ? 0 : idle + 1;
        if (idle >= 2) next();
      }, 500);
    };
    say(0);
  });
}

// Android Chrome: речь, начатая не прямо в обработчике касания, может молчать — при первом касании
// страницы синтезатор «разблокируется» беззвучной фразой
let unlocked = false;
function unlock() {
  if (unlocked || !canSpeak()) return;
  unlocked = true;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, unlock, { capture: true, once: true });
// список голосов приходит не сразу
if (canSpeak()) speechSynthesis.getVoices();
