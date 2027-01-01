import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/tinos/400.css';
import '@fontsource/tinos/700.css';
import '@fontsource/tinos/400-italic.css';
import '@fontsource/pinyon-script/400.css';
import './styles.css';

const isMini = window.location.hash === '#mini';
document.documentElement.dataset.theme = 'dark';
document.body.classList.toggle('is-mini', isMini);

(isMini ? import('./Mini.jsx') : import('./App.jsx')).then(({ default: C }) => {
  createRoot(document.getElementById('root')).render(<C />);
});
