/* The Dashboard widgets (1.5), shared by the widget row and the settings page.
   Only things the My Classes card doesn't already show, mostly as pictures
   (Jason, Dec 2, 2026: "if they don't add something, don't have them"). */
export type WidgetId = 'quiz' | 'forecast' | 'averages' | 'missing' | 'unposted';
export const WIDGETS: Array<{ id: WidgetId; label: string }> = [
  { id: 'quiz', label: 'Quiz check' },
  { id: 'forecast', label: 'Grading coming in' },
  { id: 'averages', label: 'Class averages' },
  { id: 'missing', label: 'Missing work by class' },
  { id: 'unposted', label: "Grades students can't see" },
];
