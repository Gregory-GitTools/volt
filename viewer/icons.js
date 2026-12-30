// Значки вьювера — тонкие линии, как у кнопок Volt: общие берём из Volt, своих не хватает — дорисованы так же
import { UI } from '../core/symbols.js';

const I = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const lock = I('<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>');

export const ICON = {
  open: UI.open, list: UI.largeView, search: UI.search, save: UI.save, settings: UI.settings,
  share: UI.share, close: UI.close, plus: UI.plus, trash: UI.trash, undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  mark: I('<path d="M6 3h12v18l-6-4.5L6 21z"/>'),
  note: I('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'),
  read: I('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  pause: I('<path d="M9 5v14M15 5v14"/>'),
  zoom: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/>'),
  full: I('<path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5"/>'),
  edit: I('<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M14 6.5l3 3"/>'),
  key: I('<circle cx="8" cy="14" r="4"/><path d="M11 11l9-9M16.5 5.5l3 3M14 8l2 2"/>'),
  lock,
  unlock: I('<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7a4 4 0 0 1 7.8-1.2"/>'),
  voice: I('<circle cx="9" cy="8" r="4"/><path d="M2.5 21a6.5 6.5 0 0 1 13 0"/><path d="M17 6.5a4 4 0 0 1 0 5M19.5 4a7.5 7.5 0 0 1 0 10"/>'),
  sheet: I('<path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5"/>'),
  pdf: UI.merge,
  dock: I('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M15 15H8V8M8 15l9-9"/>'),
  translate: I('<path d="M3 5h9M7.5 3v2M10 5c-.5 4-3 7-6.5 8.5M5.5 8.5c1 2 2.8 3.6 5 4.5"/><path d="M12.5 21l4-10 4 10M14 17.5h5"/>'),
};

// значок ставится первым в кнопку; сменить — заменить первый svg
export function setIcon(el, name) {
  el.querySelector(':scope > svg')?.remove();
  el.insertAdjacentHTML('afterbegin', ICON[name]);
}
