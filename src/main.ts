import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/saira-semi-condensed/500.css';
import '@fontsource/saira-semi-condensed/600.css';
import '@fontsource/saira-semi-condensed/700.css';
import './ui/app.css';
import { App } from './app';

// the card and mount labels are drawn into canvases, so wait for the fonts
await Promise.race([
  Promise.all(['500 40px "IBM Plex Mono"', '500 30px "IBM Plex Sans"'].map((f) => document.fonts.load(f, 'µ0'))),
  new Promise((r) => setTimeout(r, 2000)),
]);
const app = new App();
Object.assign(window, { __app: app });
requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('preload')));
const demo = new URLSearchParams(location.search).get('demo');
if (demo) import('./demo').then((m) => m.runDemo(app, demo));
