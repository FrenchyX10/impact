import '@fontsource/oxanium/600.css';
import '@fontsource/sora/400.css';
import '@fontsource/sora/600.css';
import './style.css';
import { Game } from './game/game';

const root = document.querySelector('#app');
if (!(root instanceof HTMLElement)) throw new Error('IMPACT root is missing');
const game = new Game(root);
void game.start();
