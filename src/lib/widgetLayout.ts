/*
  1.10 (same change as RJ Tasks for Students 2.10, from Kayden Teves's form
  #96): arrange the Dashboard widgets.

  - Packing: each widget takes only the height it needs, and the next one
    moves up into the gap under a shorter one (widgets.ts measures them).
  - Arranging: "Arrange widgets" under the row lets a teacher drag widgets into
    the order they want (or use the arrows) and make any widget wide (two
    columns). Saved in the settings (chrome.storage.sync) as widgetOrder and
    widgetWide, so it follows the teacher's Edge profile.

  These helpers only tidy and change the saved lists. Nothing here touches
  Canvas.
*/
import { WIDGETS, WidgetId } from './widgetList';

const IDS: WidgetId[] = WIDGETS.map((w) => w.id);

function isId(x: unknown): x is WidgetId {
  return typeof x === 'string' && (IDS as string[]).includes(x);
}

/* The saved order, cleaned: known ids once each, any missing ones added in the
   usual order (so a widget added in a later version still shows). */
export function widgetOrder(saved: unknown): WidgetId[] {
  const out: WidgetId[] = [];
  if (Array.isArray(saved)) for (const x of saved) if (isId(x) && !out.includes(x)) out.push(x);
  for (const id of IDS) if (!out.includes(id)) out.push(id);
  return out;
}

/* The saved wide list, cleaned. */
export function wideSet(saved: unknown): WidgetId[] {
  const out: WidgetId[] = [];
  if (Array.isArray(saved)) for (const x of saved) if (isId(x) && !out.includes(x)) out.push(x);
  return out;
}

/* Drag `id` onto `target`: it takes the target's place, and the widgets in
   between shift one step toward where it came from. */
export function dropOn(order: WidgetId[], id: WidgetId, target: WidgetId): WidgetId[] {
  if (id === target) return order;
  const from = order.indexOf(id);
  const to = order.indexOf(target);
  if (from < 0 || to < 0) return order;
  const next = order.filter((x) => x !== id);
  next.splice(next.indexOf(target) + (from < to ? 1 : 0), 0, id);
  return next;
}

/* Move one widget a step earlier (-1) or later (+1) among the ones showing. */
export function moveWidget(order: WidgetId[], id: WidgetId, step: -1 | 1, showing: WidgetId[] = order): WidgetId[] {
  const vis = order.filter((x) => showing.includes(x));
  const i = vis.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= vis.length) return order;
  return dropOn(order, id, vis[j]);
}

export function toggleWide(wide: WidgetId[], id: WidgetId): WidgetId[] {
  return wide.includes(id) ? wide.filter((x) => x !== id) : [...wide, id];
}

/* Masonry rows: the grid's rows are ROW_PX tall, and each widget spans as
   many as its height plus the gap below it needs. */
export const ROW_PX = 4;
export const GAP_PX = 16;
export function rowSpan(heightPx: number): number {
  return Math.max(1, Math.ceil((heightPx + GAP_PX) / ROW_PX));
}

/* How many columns a grid-template-columns value has ("266px 266px" -> 2). */
export function columnCount(template: string): number {
  return Math.max(1, (template || '').trim().split(/\s+/).filter(Boolean).length);
}
