import './styles/main.css';
import { PaletteApp } from './app/PaletteApp.ts';
import { CONFIG } from './config/constants.ts';
import { masterColorsList } from './data/colors.ts';
import { initGL, type GLHandle } from './utils/gl.ts';

function showError(message: string): void {
  const screen = document.createElement('div');
  screen.className = 'error-screen';
  screen.setAttribute('role', 'alert');

  const card = document.createElement('div');
  card.className = 'error-card';

  const title = document.createElement('h1');
  title.className = 'error-title';
  title.textContent = 'Error';

  const body = document.createElement('p');
  body.className = 'error-message';
  body.textContent = message;

  card.appendChild(title);
  card.appendChild(body);
  screen.appendChild(card);

  document.body.replaceChildren(screen);
}

function init(): void {
  try {
    let glHandle: GLHandle | null = null;
    try {
      glHandle = initGL();
    } catch (error) {
      console.warn('Background animation unavailable', error);
    }
    if (!glHandle) {
      console.warn('WebGL not available, continuing without background animation');
    }

    const app = new PaletteApp('paletteContainer', CONFIG, masterColorsList);
    if (!app.container) {
      throw new Error('Failed to initialize palette app');
    }

    if (glHandle) {
      const activeGL = glHandle;
      app.onPaletteUpdate(({ colors }) => {
        activeGL.updatePaletteColors(colors);
      });
    }

    window.addEventListener('pagehide', (event: PageTransitionEvent) => {
      if (!event.persisted) {
        app.destroy();
        glHandle?.destroy();
      }
    });
  } catch (error) {
    console.error('Initialization error:', error);
    showError('Failed to initialize the application. Please refresh the page.');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

window.addEventListener('error', (event: ErrorEvent) => {
  console.error('Global error:', event.error);
});

window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
  console.error('Unhandled promise rejection:', event.reason);
});
