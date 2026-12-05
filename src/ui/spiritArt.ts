/*
  1.5.2: our own small drawings for Winter Spirit Week, the same ones as RJ
  Tasks for Students 2.2.1 (components/up-next/SpiritArt.tsx there). Built
  with svg() from ui/dom.ts from fixed shapes; nothing is downloaded.
  data-rj-keep-colors lets RJ Tasks dark mode flip them back to their real
  colors (src/dark.ts). Decorative only: the words beside them say the same
  thing, so every drawing is aria-hidden.
*/
import { svg } from './dom';

const RED = '#c8102e';
const DEEP_RED = '#8a0f22';
const GREEN = '#1b7a3e';
const DEEP_GREEN = '#0f5a2c';
const GOLD = '#e0a526';
const SNOW = '#ffffff';
const ICE = '#7fb4e0';
const BROWN = '#8b5a2b';

const BASE = { 'aria-hidden': 'true', focusable: 'false', 'data-rj-keep-colors': '' };

export function lights(): SVGElement {
  const bulbs = [RED, GREEN, GOLD, ICE, RED, GREEN, GOLD, ICE, RED, GREEN];
  const root = svg('svg', { ...BASE, class: 'lights', viewBox: '0 0 300 18', width: '100%', height: 18, preserveAspectRatio: 'none' });
  root.appendChild(
    svg('path', {
      d: 'M0 4 Q15 10 30 4 T60 4 T90 4 T120 4 T150 4 T180 4 T210 4 T240 4 T270 4 T300 4',
      fill: 'none',
      stroke: '#3f4a3c',
      'stroke-width': 1.2,
    })
  );
  bulbs.forEach((c, i) => {
    const x = 15 + i * 30;
    root.appendChild(
      svg(
        'g',
        { transform: `translate(${x} 7)` },
        svg('rect', { x: -2, y: 0, width: 4, height: 3, rx: 0.6, fill: '#3f4a3c' }),
        svg('ellipse', { class: `bulb b${i % 4}`, cx: 0, cy: 7, rx: 3.4, ry: 4.6, fill: c })
      )
    );
  });
  return root;
}

function snowflake(): SVGElement {
  const g = svg('g', { fill: 'none', stroke: ICE, 'stroke-linecap': 'round', 'stroke-width': 1.6 });
  for (const r of [0, 60, 120, 180, 240, 300]) {
    g.appendChild(
      svg(
        'g',
        { transform: `rotate(${r} 12 12)` },
        svg('line', { x1: 12, x2: 12, y1: 12, y2: 3 }),
        svg('polyline', { points: '9.5,5.5 12,7.5 14.5,5.5' })
      )
    );
  }
  g.appendChild(svg('circle', { cx: 12, cy: 12, r: 1.6, fill: SNOW, stroke: ICE }));
  return g;
}

function tie(): SVGElement {
  return svg(
    'g',
    {},
    svg('path', { d: 'M10 3h4l-0.8 3h-2.4z', fill: DEEP_RED }),
    svg('path', { d: 'M10.8 6h2.4l2.3 10-3.5 5-3.5-5z', fill: RED }),
    svg('path', { d: 'M10.2 10l4.6-1.4M9.7 13.5l5.6-1.8', stroke: SNOW, 'stroke-width': 1 }),
    svg('path', { d: 'M16 4c2 0 3.5 1 4 3-2 0-3.5-1-4-3z', fill: GREEN }),
    svg('path', { d: 'M16 4c0 2 1 3.5 3 4 0-2-1-3.5-3-4z', fill: DEEP_GREEN }),
    svg('circle', { cx: 16.2, cy: 4.4, r: 1.2, fill: RED })
  );
}

function hats(): SVGElement {
  return svg(
    'g',
    {},
    svg('path', { d: 'M2 17c1-6 4-10 8-11 1 2 0 4-1 5l2 6z', fill: RED }),
    svg('circle', { cx: 10, cy: 6.2, r: 1.8, fill: SNOW, stroke: '#d4d8dc', 'stroke-width': 0.5 }),
    svg('rect', { x: 1.5, y: 16, width: 10, height: 3, rx: 1.5, fill: SNOW, stroke: '#d4d8dc', 'stroke-width': 0.5 }),
    svg('path', { d: 'M13 18c0.5-5 3-10 9-13-1 4-1.5 8-1 13z', fill: GREEN }),
    svg('circle', { cx: 22, cy: 5, r: 1.3, fill: GOLD }),
    svg('rect', { x: 12.5, y: 17, width: 9, height: 2.6, rx: 1.3, fill: DEEP_GREEN })
  );
}

function sweater(): SVGElement {
  return svg(
    'g',
    {},
    svg('path', {
      d: 'M8 3h8l5 3 2 7-3 1-1-3v10H5V11l-1 3-3-1 2-7z',
      fill: GREEN,
      stroke: DEEP_GREEN,
      'stroke-linejoin': 'round',
      'stroke-width': 0.8,
    }),
    svg('path', { d: 'M9.5 3c0.7 1.6 4.3 1.6 5 0', fill: 'none', stroke: DEEP_GREEN, 'stroke-width': 1 }),
    svg('path', {
      d: 'M5 13l1.7-1.6 1.6 1.6 1.7-1.6 1.6 1.6 1.7-1.6 1.6 1.6 1.7-1.6 1.6 1.6 1.7-1.6 1.6 1.6',
      fill: 'none',
      stroke: SNOW,
      'stroke-width': 1,
    }),
    svg('path', { d: 'M12 14.5l2.2 3.5h-4.4z', fill: SNOW }),
    svg('circle', { cx: 12, cy: 7.8, r: 1.4, fill: RED }),
    svg('circle', { cx: 8.2, cy: 8.4, r: 0.9, fill: GOLD }),
    svg('circle', { cx: 15.8, cy: 8.4, r: 0.9, fill: GOLD })
  );
}

function mittens(): SVGElement {
  const mitten = (x: number, flip: boolean) =>
    svg(
      'g',
      { transform: `translate(${x} 0)${flip ? ' scale(-1 1) translate(-10 0)' : ''}` },
      svg('path', {
        d: 'M2 18V9c0-3 2-5 4.5-5S11 6 11 9v3.5c1-1.2 2.8-1.2 2.8 0.6 0 1.5-1.4 3-2.8 4.4V18z',
        fill: RED,
        stroke: DEEP_RED,
        'stroke-width': 0.7,
        transform: 'scale(.82) translate(0 2)',
      }),
      svg('rect', { x: 1.4, y: 16.2, width: 8, height: 3, rx: 1, fill: SNOW }),
      svg('path', { d: 'M3.2 11.5l1.6-1.5 1.6 1.5 1.6-1.5', fill: 'none', stroke: SNOW, 'stroke-width': 0.9 })
    );
  return svg('g', {}, mitten(1, false), mitten(13, true));
}

function antlers(): SVGElement {
  return svg(
    'g',
    { fill: 'none', stroke: BROWN, 'stroke-linecap': 'round', 'stroke-width': 1.8 },
    svg('path', { d: 'M4 20c0-6 4-10 8-10s8 4 8 10', stroke: RED, 'stroke-width': 2 }),
    svg('path', { d: 'M7 12C5 8 5 5 6 3M6 7L3 5.5M5.8 9.5L2.5 9' }),
    svg('path', { d: 'M17 12c2-4 2-7 1-9M18 7l3-1.5M18.2 9.5l3.3-.5' })
  );
}

const ICONS: Record<string, () => SVGElement> = { snowflake, tie, hats, sweater, mittens, antlers };
export const SPIRIT_ICON_NAMES = Object.keys(ICONS);

export function spiritIcon(name: string, size = 26): SVGElement | null {
  const draw = ICONS[name];
  if (!draw) return null;
  return svg('svg', { ...BASE, viewBox: '0 0 24 24', width: size, height: size }, draw());
}
