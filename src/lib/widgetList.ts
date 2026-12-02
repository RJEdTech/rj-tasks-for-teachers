/* The Dashboard widgets (1.5), shared by the widget row and the settings page. */
export type WidgetId = 'grade' | 'ready' | 'students' | 'forecast';
export const WIDGETS: Array<{ id: WidgetId; label: string }> = [
  { id: 'grade', label: 'To grade' },
  { id: 'ready', label: 'Before grades are due' },
  { id: 'students', label: 'Students to check on' },
  { id: 'forecast', label: 'Grading coming in' },
];
