import './styles/app.css';
import { Room } from './app/room';

const root = document.getElementById('app')!;
const room = new Room(root);
room.start().catch((e) => {
  console.error(e);
  root.innerHTML = '<p style="padding:24px;font:16px system-ui">Sorry, Learnboard could not start. Try reloading the page.</p>';
});

// Offline support: keep a copy of the app so it opens without internet (production builds only).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// Handy for debugging in the console.
(window as any).learnboard = room;
