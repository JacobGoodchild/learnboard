import './styles/app.css';
import { Room } from './app/room';
import { toast } from './ui/overlays';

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

// A new version was published while this page was open, so an old piece of the app is gone.
// Saving and reloading picks up the new version.
window.addEventListener('vite:preloadError', () => {
  toast('Learnboard has been updated. Reload to carry on (your lesson is saved).', {
    ms: 30000,
    action: { label: 'Reload', run: () => void room.save().finally(() => location.reload()) },
  });
});

// Handy for debugging in the console.
(window as any).learnboard = room;
