/* 2.2.1: Winter Spirit Week on the Red/White day line. */
import {
  EVENTS,
  isSpiritDay,
  spiritLine,
  spiritStrip,
} from '../src/lib/spiritDays';
import { SPIRIT_ICON_NAMES } from '../src/ui/spiritArt';
import { dayColor } from '../src/lib/rjDays';

const at = (m: number, d: number, h = 9) => new Date(2026, m - 1, d, h);

describe('spiritLine', () => {
  it('shows nothing outside a spirit week', () => {
    expect(spiritLine(at(12, 1))).toBeNull();
    expect(spiritLine(at(12, 14))).toBeNull();
    expect(spiritLine(at(11, 20))).toBeNull();
  });

  it('the Friday before, it says what Monday is', () => {
    const l = spiritLine(at(12, 4));
    expect(l?.today).toBeNull();
    expect(l?.next?.label).toBe('Monday');
    expect(l?.next?.title).toBe('Winter Wonderland Whiteout');
  });

  it('over the weekend, it still says what Monday is', () => {
    expect(spiritLine(at(12, 6))?.next?.label).toBe('Tomorrow');
    expect(spiritLine(at(12, 5))?.next?.label).toBe('Monday');
  });

  it('during the week it shows today and tomorrow', () => {
    const l = spiritLine(at(12, 9));
    expect(l?.today?.title).toBe('Team Santa or Team Elf');
    expect(l?.next?.label).toBe('Tomorrow');
    expect(l?.next?.title).toBe('Christmas Sweaters');
  });

  it('Tuesday is Mass Dress for the Immaculate Conception', () => {
    expect(spiritLine(at(12, 8))?.today?.title).toMatch(/Mass Dress/);
  });

  it('on the last day there is no "tomorrow"', () => {
    const l = spiritLine(at(12, 11));
    expect(l?.today?.title).toBe('Holiday Twin Day');
    expect(l?.next).toBeNull();
  });

  it('works in the evening too (students check the night before)', () => {
    expect(spiritLine(at(12, 7, 21))?.next?.title).toMatch(/Mass Dress/);
  });

  it('every spirit day is a Red or White school day', () => {
    for (const e of EVENTS) {
      for (const key of Object.keys(e.days)) {
        const [y, m, d] = key.split('-').map(Number);
        expect(dayColor(new Date(y, m - 1, d, 9))).not.toBeNull();
      }
    }
  });

  it('every day has a short title and a one-sentence detail', () => {
    for (const e of EVENTS) {
      for (const day of Object.values(e.days)) {
        expect(day.title.length).toBeLessThanOrEqual(32);
        expect(day.detail.length).toBeGreaterThan(0);
        expect(day.detail.length).toBeLessThanOrEqual(120);
      }
    }
  });

  it('Tuesday is marked required; the other days are not', () => {
    expect(spiritLine(at(12, 8))?.today?.required).toBe(true);
    expect(spiritLine(at(12, 7))?.today?.required).toBeFalsy();
    expect(spiritLine(at(12, 7))?.next?.required).toBe(true);
  });

  it('every day has a drawing', () => {
    for (const e of EVENTS) {
      for (const day of Object.values(e.days)) {
        expect(SPIRIT_ICON_NAMES).toContain(day.icon);
      }
    }
  });
});

describe('spiritStrip', () => {
  const ev = EVENTS[0];
  it('lists Mon to Fri in order', () => {
    expect(spiritStrip(ev, at(12, 4)).map((d) => d.weekday)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
    ]);
  });
  it('rings today, tags the next school day, dims the past', () => {
    const s = spiritStrip(ev, at(12, 9)).map((d) => d.when);
    expect(s).toEqual(['past', 'past', 'today', 'next', 'later']);
  });
  it('the Friday before, Monday is next', () => {
    expect(spiritStrip(ev, at(12, 4))[0].when).toBe('next');
  });
});

describe('isSpiritDay (holiday confetti for everyone)', () => {
  it('is true Dec 7 to 11 only', () => {
    expect(isSpiritDay(at(12, 7))).toBe(true);
    expect(isSpiritDay(at(12, 11))).toBe(true);
    expect(isSpiritDay(at(12, 4))).toBe(false);
    expect(isSpiritDay(at(12, 14))).toBe(false);
  });
});
