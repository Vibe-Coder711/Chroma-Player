import React from 'react';
import ICONS from '../assets/hairline-icons.js';

const camel = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/-(\w)/g, (_, c) => c.toUpperCase()), v]));

// Hairline icons: outline normally, solid when "active"
export default function Icon({ name, size = 18, active = false }) {
  const ic = ICONS[name];
  if (!ic) return null;
  const [attrs, inner] = active ? ic.s : ic.o;
  return <svg {...camel(attrs)} width={size} height={size} aria-hidden="true" dangerouslySetInnerHTML={{ __html: inner }} />;
}
