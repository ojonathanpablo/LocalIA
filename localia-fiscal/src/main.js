import './styles.css';
import { bootstrapApp } from './app.js';
import { h } from './shared/dom.js';

const root = document.querySelector('#app');

if (!(root instanceof HTMLElement)) {
  throw new Error('Elemento #app não encontrado.');
}

try {
  await bootstrapApp(root);
} catch (error) {
  console.error('Falha ao iniciar o LocalIA Fiscal:', error);
  root.replaceChildren(
    h(
      'main',
      { className: 'fatal-error' },
      h('h1', {}, 'Não foi possível abrir o LocalIA Fiscal.'),
      h('p', {}, 'Recarregue a página. Se o problema continuar, verifique o console (F12).'),
    ),
  );
}
