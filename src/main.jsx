import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const isMini = window.location.hash === '#mini';
document.documentElement.dataset.theme = 'light';
document.documentElement.dataset.glass = 'full';
document.body.classList.toggle('is-mini', isMini);

(isMini ? import('./Mini.jsx') : import('./App.jsx')).then(({ default: C }) => {
  createRoot(document.getElementById('root')).render(<C />);
});
