// Какое слово звучит сейчас — для курсора чтения. Голос браузера обычно сам сообщает о каждом слове
// (onboundary); свой голос (Piper) и онлайн-голоса Chrome молчат — для них место считается по времени:
// у каждого знака свой «вес» (цифры читаются дольше букв, на запятых и точках — пауза)
const weight = c => (/\d/.test(c) ? 3 : /[,;:—–]/.test(c) ? 4 : /[.!?…]/.test(c) ? 6 : /[\p{L}]/u.test(c) ? 1 : 0.4);

// { total, at(доля 0..1) → номер знака }; знаки после последнего слова не звучат
export function timing(text) {
  const end = text.replace(/[^\p{L}\d]+$/u, '').length || text.length;
  const sum = [0];
  for (let i = 0; i < end; i++) sum.push(sum[i] + weight(text[i]));
  const total = sum[end];
  return {
    total,
    at(f) {
      const w = Math.max(0, Math.min(1, f)) * total;
      let i = 0;
      while (i < end - 1 && sum[i + 1] <= w) i++;
      return i;
    },
  };
}

// где в записи начинается и кончается голос, в секундах: тишина по краям сбивала бы курсор
export function voiced({ pcm, rate }) {
  let a = 0, b = pcm.length - 1;
  while (a < b && Math.abs(pcm[a]) < 0.02) a++;
  while (b > a && Math.abs(pcm[b]) < 0.02) b--;
  return { from: a / rate, to: (b + 1) / rate };
}
