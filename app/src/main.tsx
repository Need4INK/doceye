import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './styles.css';

// A new build activates and reloads the page as soon as it is downloaded;
// also check for one whenever the app comes back to the foreground (iOS
// keeps home-screen apps alive for a long time).
const update = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update(); });
    setInterval(() => reg.update(), 60 * 60 * 1000);
  },
});
void update;

render(<App />, document.getElementById('app')!);
