import './ui/styles.css';
import { GameApp, readUrlOptions } from './app/GameApp';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

const app = new GameApp(root, readUrlOptions(window.location.search, import.meta.env.DEV));
void app.boot();

if (import.meta.hot) {
  import.meta.hot.dispose(() => app.dispose());
}
