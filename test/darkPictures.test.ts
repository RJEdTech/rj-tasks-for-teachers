// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BG_PICTURES, DARK_CSS } from '../src/dark';
import { miniList, MINI_FIRST } from '../src/ui/gradesView';

/* 1.8.1: markup copied from live RJ Canvas (Dec 8, 2026). */
function el(html: string): Element {
  const box = document.createElement('div');
  box.innerHTML = html;
  return box.firstElementChild as Element;
}

describe('dark mode flips background pictures back (1.8.1)', () => {
  it('matches avatars and course pictures drawn as backgrounds', () => {
    [
      '<span class="css-1lz7ybw-view--inlineBlock-avatar"><img aria-hidden="true" class="css-bt94pf-avatar__loadImage"></span>',
      '<span class="fs-exclude avatar " style="background-image: url(https://rjhs.instructure.com/images/thumbnails/1/x)"></span>',
      '<div data-testid="course-16739-image" style="height: 146px; background-image: url(&quot;https://x/y.png&quot;)"></div>',
    ].forEach((h) => expect(el(h).matches(BG_PICTURES)).toBe(true));
  });
  it('leaves gradients, initials and plain boxes alone', () => {
    [
      '<div style="background-image: linear-gradient(red, blue)"></div>',
      '<span class="css-r5k4kk-avatar__initials">TF</span>',
      '<div class="ic-avatar"><img src="x"></div>',
    ].forEach((h) => expect(el(h).matches(BG_PICTURES)).toBe(false));
  });
  it('flips them back once, never twice', () => {
    expect(DARK_CSS).toContain(`:is(${BG_PICTURES}):not(:is(#header, .ic-app-header, .ic-DashboardCard__header_image, [data-rj-dark-bar], [data-rj-keep-colors]) *) { filter: invert(1) hue-rotate(180deg) !important; }`);
    expect(DARK_CSS).toMatch(/:is\([^)]*span\.avatar\) :is\([^)]*img, video, iframe, embed, object, canvas\) \{ filter: none !important; \}/);
  });
});

describe('Grades view lists show everything (1.8.1)', () => {
  const li = (n: number) => { const x = document.createElement('li'); x.textContent = `item ${n}`; return x; };
  it('shows the first 12, then the rest behind "Show N more"', () => {
    const box = miniList(Array.from({ length: 20 }, (_, i) => i + 1), li);
    expect(box.querySelectorAll('li').length).toBe(20);
    expect(box.querySelector(':scope > ul')!.children.length).toBe(MINI_FIRST);
    expect(box.querySelector('summary')!.textContent).toBe('Show 8 more');
  });
  it('has no "Show more" for a short list', () => {
    const box = miniList([1, 2, 3], li);
    expect(box.querySelectorAll('li').length).toBe(3);
    expect(box.querySelector('details')).toBeNull();
  });
});
