// Хранилище для своего голоса (урезанный core/storage.js из Atlas): большие файлы — в Cache Storage,
// список скачанного и настройки голосов — в localStorage. Скачанное видно и удаляется в настройках голоса
const MODEL_CACHE = 'flipbook-models';
const PREFIX = 'flipbook.';

export const get = (key, fallback = null) => {
  try { const v = localStorage.getItem(PREFIX + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
};
export const set = (key, value) => {
  if (value === undefined || value === null) localStorage.removeItem(PREFIX + key);
  else localStorage.setItem(PREFIX + key, JSON.stringify(value));
};

export const cacheGet = async key => get('cache/' + key);
export const cacheSet = async (key, value) => set('cache/' + key, value);

// { id: { title, url, bytes, saved } } — что скачано
export const models = () => get('models', {});

// скачать (или взять уже скачанную) модель; onProgress(доля 0..1)
export async function model(id, { url, title }, onProgress) {
  const cache = await caches.open(MODEL_CACHE);
  const hit = await cache.match(url);
  if (hit) return hit.blob();
  await navigator.storage?.persist?.().catch(() => {});
  const res = await fetch(url);
  if (!res.ok) throw new Error(`не скачалось (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (total) onProgress?.(got / total);
  }
  const blob = new Blob(parts);
  await cache.put(url, new Response(blob, { headers: { 'content-type': res.headers.get('content-type') || '' } }));
  set('models', { ...models(), [id]: { title, url, bytes: blob.size, saved: new Date().toISOString() } });
  return blob;
}

// удалить всё скачанное для голосов
export async function removeModels() {
  await caches.delete(MODEL_CACHE);
  set('models', null);
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX + 'cache/piper/')) localStorage.removeItem(k);
}

export const formatBytes = n =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} ГБ` : n >= 1e6 ? `${Math.round(n / 1e6)} МБ` : n >= 1e3 ? `${Math.round(n / 1e3)} КБ` : `${n} Б`;
