/*
  School spirit days on the Red/White day line (RJ Tasks for Teachers 1.5.2;
  the same file as RJ Tasks for Students 2.2.1 utils/spiritDays.ts: keep them the same).

  Kingston Smetana (junior, Dec 2, 2026) asked for a Winter Spirit Week look,
  and Jason asked for a matching theme plus a way to show what each day is,
  in the Red/White day area (Dec 3, 2026).

  Like the Red/White table (utils/rjDays.ts), the days live inside the
  extension and are never fetched. Add the next event (e.g. Cybersecurity
  Month, a spring spirit week) as another entry in EVENTS. Each day's text
  comes from Servant Leadership's announcement, in our own short words.

  The line shows today's theme on a spirit day, and the next spirit day's
  theme when it's the next school day ("Tomorrow: Christmas Sweaters"), so
  students know the night before. Nothing shows outside an event.
*/
import { dayColor, localKey } from './rjDays';

export interface SpiritDay {
  title: string; // short, shown on the line
  detail: string; // one plain sentence, shown under it and read out
  icon: string; // a drawing in SpiritArt (Students) / ui/spiritArt.ts (Teachers)
  required?: boolean; // the dress is required that day (not "theme or dress code")
}

export interface SpiritEvent {
  id: string;
  name: string;
  dates: string; // shown in the header, e.g. "Dec 7–11"
  note?: string; // shown once, e.g. what's optional
  extras?: string[]; // the rest of the week's fun, one short line each
  days: Record<string, SpiritDay>; // YYYY-MM-DD, local time
}

export const EVENTS: SpiritEvent[] = [
  {
    id: 'winter-2026',
    name: 'RJ Winter Spirit Week',
    dates: 'Dec 7–11',
    note: 'Mon and Wed–Fri: the day’s theme or regular dress code. Tue: Mass Dress for everyone.',
    extras: [
      'Lunch: festive, silly activities every day',
      '2RW door decorating: judged Wednesday',
      '2RW Holiday Drive: food, school supplies or small gifts, Mon–Fri',
    ],
    days: {
      '2026-12-07': {
        title: 'Winter Wonderland Whiteout',
        detail: 'Wear all white. Silver, sparkles and ice are a bonus.',
        icon: 'snowflake',
      },
      '2026-12-08': {
        title: 'Mass Dress with holiday cheer',
        detail:
          'Mass dress is required for the Mass of the Immaculate Conception. Add one Christmas touch: tie, socks, jewelry or scarf.',
        icon: 'tie',
        required: true,
      },
      '2026-12-09': {
        title: 'Team Santa or Team Elf',
        detail: 'Wear red for Team Santa or green for Team Elf.',
        icon: 'hats',
      },
      '2026-12-10': {
        title: 'Christmas Sweaters',
        detail: 'Ugly or nah? Your call.',
        icon: 'sweater',
      },
      '2026-12-11': {
        title: 'Holiday Twin Day',
        detail: 'Match a friend in holiday outfits.',
        icon: 'mittens',
      },
    },
  },
];

export interface SpiritLine {
  event: SpiritEvent;
  today: SpiritDay | null;
  next: (SpiritDay & { label: string }) | null;
}

function find(key: string): { event: SpiritEvent; day: SpiritDay } | null {
  for (const event of EVENTS) {
    const day = event.days[key];
    if (day) return { event, day };
  }
  return null;
}

/* The next school day after `d` (has a Red or White color), up to a week out. */
function nextSchoolDate(d: Date): Date | null {
  for (let i = 1; i <= 7; i++) {
    const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
    if (dayColor(n)) return n;
  }
  return null;
}

/*
  What to show for spirit days: today's theme (on a spirit day), and the next
  school day's theme when that day is a spirit day. Null outside an event.
*/
export function spiritLine(now: Date = new Date()): SpiritLine | null {
  const todayHit = find(localKey(now));
  const nextDate = nextSchoolDate(now);
  const nextHit = nextDate ? find(localKey(nextDate)) : null;
  if (!todayHit && !nextHit) return null;
  let next: SpiritLine['next'] = null;
  if (nextHit && nextDate) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const away = Math.round((nextDate.getTime() - start.getTime()) / 86400000);
    const label =
      away === 1
        ? 'Tomorrow'
        : nextDate.toLocaleDateString('en-US', { weekday: 'long' });
    next = { ...nextHit.day, label };
  }
  const event = todayHit
    ? todayHit.event
    : (nextHit as { event: SpiritEvent }).event;
  return { event, today: todayHit ? todayHit.day : null, next };
}

/* The event's days in order, for the Mon–Fri strip. `when` says how each day
   relates to `now`: past, today, next (the next school day) or later. */
export interface StripDay extends SpiritDay {
  key: string;
  weekday: string; // "Mon"
  when: 'past' | 'today' | 'next' | 'later';
}

export function spiritStrip(
  event: SpiritEvent,
  now: Date = new Date()
): StripDay[] {
  const todayKey = localKey(now);
  const nextDate = nextSchoolDate(now);
  const nextKey = nextDate ? localKey(nextDate) : '';
  return Object.keys(event.days)
    .sort()
    .map((key) => {
      const [y, m, d] = key.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      const when: StripDay['when'] =
        key === todayKey
          ? 'today'
          : key === nextKey
          ? 'next'
          : key < todayKey
          ? 'past'
          : 'later';
      return {
        ...event.days[key],
        key,
        weekday: date.toLocaleDateString('en-US', { weekday: 'short' }),
        when,
      };
    });
}

/* True on the days of an event (for holiday confetti for everyone). */
export function isSpiritDay(now: Date = new Date()): boolean {
  return !!find(localKey(now));
}
