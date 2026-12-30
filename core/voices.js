// Голоса для чтения вслух из папки library/voices: копируются в хранилище браузера туда же, куда вьювер кладёт
// скачанные (viewer/voice/storage.js), — он находит их там и в интернет не идёт
import * as store from "../viewer/voice/storage.js";

const CACHE = "flipbook-models"; // как MODEL_CACHE во вьювере
const CHOSEN = "volt-voice"; // голос из перечня уже предлагали — дальше выбирает человек

export async function seed(fileAt) {
  let list;
  try {
    list = JSON.parse(await (await fileAt("voices/index.json")).text());
  } catch {
    return; // голосов в папке нет — вьювер скачает сам
  }
  const cache = await caches.open(CACHE);
  for (const x of list.files) {
    try {
      if (x.voice && !(await store.cacheGet(`piper/${x.voice}`))) await store.cacheSet(`piper/${x.voice}`, JSON.parse(await (await fileAt(`voices/${x.file}.json`)).text()));
      if (store.models()[x.id] && (await cache.match(x.url))) continue;
      const f = await fileAt(`voices/${x.file}`);
      if (f.size !== x.bytes) continue; // скопирован не до конца
      await cache.put(x.url, new Response(f));
      store.set("models", { ...store.models(), [x.id]: { title: x.title, url: x.url, bytes: f.size, saved: new Date().toISOString() } });
    } catch {} // файла нет или не хватило места — остальные всё равно пригодятся
  }
  if (list.voice && localStorage.getItem(CHOSEN) !== list.voice && store.models()[`piper-${list.voice}`]) {
    store.set("voice.piper", list.voice);
    localStorage.setItem(CHOSEN, list.voice);
  }
}
