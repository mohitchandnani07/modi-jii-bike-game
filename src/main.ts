import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { AudioEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { GameStorage } from './game/storage';
import { GameAppUI } from './ui/app';

function bootstrap(): void {
  // Enable basic PWA service worker for offline play & APK wrappers
  registerSW({ immediate: true });

  // Prevent Android WebView / mobile long-press context menu during rapid touch play
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const appRoot = document.getElementById('app') as HTMLElement;
  const blurEl = document.getElementById('motion-blur-overlay') as HTMLElement;
  const flashEl = document.getElementById('screen-flash-overlay') as HTMLElement;

  const storage = new GameStorage();
  const audio = new AudioEngine(storage.data.settings);

  let ui: GameAppUI | null = null;

  const engine = new GameEngine(canvas, storage, audio, {
    onHudUpdate: (hud) => ui?.updateHud(hud),
    onDialogue: (evt) => ui?.showDialogue(evt),
    onPopup: (evt) => ui?.showPopup(evt),
    onRaceFinish: (res) => ui?.onRaceFinish(res),
    onMotionBlur: (amt) => ui?.showMotionBlur(amt),
    onScreenFlash: (col) => ui?.showScreenFlash(col),
  });

  ui = new GameAppUI(appRoot, blurEl, flashEl, storage, audio, engine);

  // Unlock audio cleanly on first gesture
  const unlockOnce = () => {
    audio.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });
}

bootstrap();
