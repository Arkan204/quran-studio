import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { keepSiteLater } from './lib/offline';

const target = document.getElementById('app');
if (!target) throw new Error('The page has no #app element.');
target.replaceChildren(); // what index.html says to those for whom nothing comes
mount(App, { target });
void keepSiteLater();
