# Собирает PDF Flipbook из вьювера Volt: вьювер правят здесь, pdf-flipbook только пересобирают.
# Запуск: python tools/flipbook.py (pdf-flipbook лежит рядом с volt)
import shutil, os, re, subprocess
V = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); F = os.path.join(os.path.dirname(V), 'pdf-flipbook')
src = os.path.join(V, 'viewer')
for d in ('voice', 'lib'):
    shutil.rmtree(os.path.join(F, d)); shutil.copytree(os.path.join(src, d), os.path.join(F, d))
for f in ('app.js', 'style.css', 'icons.js', 'index.html'):
    shutil.copy(os.path.join(src, f), os.path.join(F, f))
shutil.copy(os.path.join(V, 'core', 'symbols.js'), os.path.join(F, 'symbols.js'))
def sub(path, a, b, n=1):
    p = os.path.join(F, path); t = open(p, encoding='utf-8').read()
    assert t.count(a) == n, (path, a, t.count(a)); open(p, 'w', encoding='utf-8', newline='\n').write(t.replace(a, b))
sub('icons.js', "from '../core/symbols.js'", "from './symbols.js'")
sub('icons.js', "share: UI.share,", "share: UI.share, install: UI.install,")
sub('index.html', '''<title>Volt</title>
<meta name="theme-color" content="#3b4453">
<link rel="icon" href="../icon.svg" type="image/svg+xml">''', '''<title>PDF Flipbook</title>
<meta name="theme-color" content="#1e2023">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icons/icon-192.png">''')
sub('index.html', '<div id="menu" hidden>\n', '<div id="menu" hidden>\n  <button id="mInstall" data-i="install"><span>Установить</span></button>\n')
sub('app.js', "S.name || 'Volt'", "S.name || 'PDF Flipbook'")
sub('app.js', "{ title: 'Volt', url: new URL('../', location.href).href }", "{ title: 'PDF Flipbook', url: location.origin + location.pathname }")
sub('app.js', '''/* ---------- настройки: поделиться ---------- */

function toggleMenu(on = $('menu').hidden) {''', '''/* ---------- настройки: установить и поделиться ---------- */

let installEvt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
window.addEventListener('appinstalled', () => { installEvt = null; toast('Приложение установлено'); });

function toggleMenu(on = $('menu').hidden) {''')
sub('app.js', "  if (on) { toggleLang(false); toggleRate(false); }\n", "  if (on) { toggleLang(false); toggleRate(false); }\n  if (on) $('mInstall').disabled = standalone();\n")
sub('app.js', "$('mShare').onclick", '''$('mInstall').onclick = async () => {
  toggleMenu(false);
  if (installEvt) {
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    return;
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  ask('Установить', ios
    ? '<p>В Safari нажмите «Поделиться», затем «На экран „Домой“».</p>'
    : '<p>Откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран».</p>');
};

$('mShare').onclick''')
t = open(os.path.join(F, 'app.js'), encoding='utf-8').read()
assert t.rstrip().endswith('updateTitle();')
t = t.rstrip()[:-len('updateTitle();')] + '''// Установленное приложение может открывать PDF двойным щелчком по файлу
if ('launchQueue' in window) {
  launchQueue.setConsumer(async p => { if (p.files?.length) openFile(await p.files[0].getFile()); });
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');

updateTitle();
'''
open(os.path.join(F, 'app.js'), 'w', encoding='utf-8', newline='\n').write(t)
# библиотека — та же, что у Volt: перечень и оглавление из modules/books.js, книгу открывает сам Flipbook
def copy(src, dst, fixes=()):
    s = open(os.path.join(V, src), encoding='utf-8').read()
    for x, y in fixes:
        assert x in s, (src, x); s = s.replace(x, y)
    open(os.path.join(F, dst), 'w', encoding='utf-8', newline='\n').write(s)
copy('core/books.js', 'books.js', [('../viewer/lib/', './lib/')])
copy('core/voices.js', 'voices.js', [('../viewer/voice/', './voice/')])
copy('modules/books.js', 'library.js', [('../core/i18n.js', './i18n.js'), ('../core/symbols.js', './symbols.js'), ('../core/books.js', './books.js')])
copy('core/i18n.js', 'i18n.js')
sub('icons.js', "share: UI.share,", "share: UI.share, books: UI.books,")
sub('index.html', '<button id="bOpen" data-i="open"></button>\n', '<button id="bOpen" data-i="open"></button>\n  <button id="bLib" title="Библиотека" data-i="books"></button>\n')
sub('index.html', '<span>Открыть PDF</span></button>\n', '<span>Открыть PDF</span></button>\n      <button id="bLibBig" data-i="books"><span>Библиотека</span></button>\n')
sub('index.html', '  </section>\n</main>', '  </section>\n  <div id="libWin" hidden></div>\n</main>')
sub('app.js', "  if (!pf || !$('zoom').hidden) return;\n", "  if (!pf || !$('zoom').hidden || !$('libWin').hidden) return;\n")
sub('app.js', "    setPlacing(false);\n    return;\n", "    setPlacing(false);\n    toggleLib(false);\n    return;\n")
t = open(os.path.join(F, 'app.js'), encoding='utf-8').read().rstrip()
assert t.endswith('updateTitle();')
t = t[:-len('updateTitle();')].rstrip() + '\n' + open(os.path.join(V, 'tools/flipbook/library.js'), encoding='utf-8').read() + '\nupdateTitle();\n'
open(os.path.join(F, 'app.js'), 'w', encoding='utf-8', newline='\n').write(t)
css = open(os.path.join(V, 'core/style.css'), encoding='utf-8').read()
i = css.index('/* библиотека: слева перечень'); j = css.index('/* сюда можно отпустить', i)
with open(os.path.join(F, 'style.css'), 'a', encoding='utf-8', newline='\n') as f:
    f.write('\n' + css[i:j].rstrip() + '\n' + open(os.path.join(V, 'tools/flipbook/library.css'), encoding='utf-8').read())
# офлайн-кэш: все файлы оболочки
shell = ['./', 'index.html', 'style.css', 'app.js', 'icons.js', 'symbols.js', 'library.js', 'books.js', 'voices.js', 'i18n.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png']
shell += ['lib/' + f for f in sorted(os.listdir(os.path.join(F, 'lib')))] + ['voice/' + f for f in sorted(os.listdir(os.path.join(F, 'voice')))]
p = os.path.join(F, 'sw.js'); s = subprocess.run(['git', '-C', F, 'show', 'HEAD:sw.js'], capture_output=True, encoding='utf-8', check=True).stdout
n = int(re.search(r"flipbook-v(\d+)", s).group(1))
s = s.replace(f"'flipbook-v{n}'", f"'flipbook-v{n+1}'")
s = re.sub(r"const SHELL = \[.*?\];", "const SHELL = [" + ", ".join(f"'{x}'" for x in shell) + "];", s, flags=re.S)
open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('ok v', n + 1)
