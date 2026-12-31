
/* ---------- библиотека: та же, что у Volt (modules/books.js); книгу открывает сам Flipbook ---------- */

let libView = null;
function toggleLib(on = $('libWin').hidden) {
  $('libWin').hidden = !on;
  $('bLib').classList.toggle('on', on);
  if (!on) return;
  toggleMenu(false);
  if (libView) return libView.render($('libWin'));
  import('./library.js').then(({ createBooks }) => {
    libView = createBooks({
      toast,
      win: () => window,
      view: async (b, url, page) => {
        if (S.dirty && !confirm('Изменения не сохранены. Открыть другой файл?')) return;
        try {
          const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
          S.url = null;
          toggleLib(false);
          await openBytes(bytes, (b.file || b.title).split('/').pop(), null, !!page);
          if (page) goTo(page - 1, false);
        } catch { toast('Не удалось открыть файл'); }
      },
    });
    libView.render($('libWin'));
  });
}
$('bLib').onclick = $('bLibBig').onclick = () => toggleLib();
