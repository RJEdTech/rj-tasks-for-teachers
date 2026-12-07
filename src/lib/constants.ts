export const PRODUCT_NAME = 'RJ Tasks for Teachers';

/* The only Canvas site this extension works on. The manifest limits the
   content script to it too; canvasApi.ts checks again before every request. */
export const ALLOWED_ORIGINS = ['https://rjhs.instructure.com'];

/* "RJ Tasks Review (Microsoft Edge certification)": a sandbox course with
   made-up assignments in the Default Term. Shown even though it isn't a
   semester class, so Microsoft's reviewers can test each update. Only its
   review teacher is enrolled. */
export const REVIEW_COURSE_IDS = ['17272'];

/* "Regis Jesuit Professional Development" in RJ Canvas: where teachers go
   with questions. Same site, so these are ordinary Canvas links. */
export const PD_COURSE_PATH = '/courses/5414';
export const PD_URL = 'https://rjhs.instructure.com/courses/5414';
/* How-to pages in that course, linked from matching Check-up items. */
/* Every Check-up rule links to the matching how-to (pages read Dec 2, 2026).
   If a page is renamed in the PD course, update its slug here. */
export const PD_HELP: Record<string, string> = {
  not_in_module: '/courses/5414/pages/module-setup',
  missing_policy: '/courses/5414/pages/setting-up-our-automatic-missing-slash-late-policy-in-canvas',
  weekly_graded: '/courses/5414/pages/what-every-course-must-have-the-rj-baseline',
  grading_waiting: '/courses/5414/pages/what-every-course-must-have-the-rj-baseline',
  no_due_date: '/courses/5414/pages/fix-a-due-date-students-cant-use',
  unpublished_due: '/courses/5414/pages/publishing-your-course-modules-and-items',
  locks_before_due: '/courses/5414/pages/fix-a-due-date-students-cant-use',
  opens_after_due: '/courses/5414/pages/fix-a-due-date-students-cant-use',
  outside_term: '/courses/5414/pages/fix-a-due-date-students-cant-use',
  midnight_due: '/courses/5414/pages/fix-a-due-date-students-cant-use',
  weekend_due: '/courses/5414/pages/fix-a-due-date-students-cant-use',
  rubric_points: '/courses/5414/pages/enhanced-rubrics-what-changed-for-teachers-who-used-the-old-ones',
  weights_total: '/courses/5414/pages/set-up-your-gradebook',
  weights_off: '/courses/5414/pages/set-up-your-gradebook',
  zero_weight_group: '/courses/5414/pages/set-up-your-gradebook',
  zero_points: '/courses/5414/pages/should-this-be-graded',
  points_typo: '/courses/5414/pages/a-grade-total-looks-wrong-what-to-check',
  omitted: '/courses/5414/pages/a-grade-total-looks-wrong-what-to-check',
  duplicate_name: '/courses/5414/pages/everything-in-my-course-shows-up-twice',
  // 1.8: Links students can't open (chosen by each link's status, not by rule)
  link_blocked: '/courses/5414/pages/why-is-this-link-blocked-for-students',
  link_dead: '/courses/5414/pages/fix-a-link-that-doesnt-work-for-anyone',
  youtube_video: '/courses/5414/pages/canvas-studio-record-share-assess-innovate#youtube-blocked', // section "A YouTube video is blocked" on the Studio page
  ask_ed_tech: '/courses/5414/pages/ask-ed-tech-to-open-a-link',
};

/* 1.8: Links students can't open. Ed Tech's morning run rewrites this page in
   the PD course every school day (teachers are enrolled there, so they can
   read it). It is the only page in that course the extension may read. */
export const LINK_STATUS_API = '/api/v1/courses/5414/pages/student-link-status';

/* 1.8: how a teacher asks Ed Tech to open a link for students (Jason, Dec 7, 2026).
   - Not urgent: an email to Ed Tech's request address, checked every school morning.
   - I need this now: a Teams chat to Jason Beyer with the request written out.
   Both only open the teacher's own Outlook or Teams with a draft; the teacher
   sends it. check-build.js allows exactly these two addresses. */
export const ED_TECH_REQUEST_EMAIL = 'securly@regisjesuit.com';
export const ED_TECH_URGENT_TEAMS = 'https://teams.microsoft.com/l/chat/0/0?users=jbeyer@regisjesuit.com';

/* How-tos for the 1.5 views (same PD course). */
export const PD_PAGES = {
  closingBooks: '/courses/5414/pages/end-of-quarter-closing-the-books',
  absent: '/courses/5414/pages/absent-students-and-the-missing-0-without-extra-work',
  submittingGrades: '/courses/5414/pages/submitting-grades-end-of-quarter',
  notPosted: '/courses/5414/pages/students-cant-see-my-feedback',
  quizData: '/courses/5414/pages/quiz-data-coach-reading-your-own-numbers',
  fixQuestion: '/courses/5414/pages/fixing-a-question-after-students-have-taken-it',
} as const;

/* Bug reports and feature requests: the RJ Tasks for Teachers Microsoft Form
   (RJ sign-in required). Opened in a new tab from the popup and settings page
   only; never fetched. */
export const FEEDBACK_FORM_URL =
  'https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=4SwuQZc-CEClZjjFdYLisQzihhIB-7hPp9L3AOSeJONUMFQ0SlRPSTgwQkJCWDM4SkEzNzFPRFZDUi4u';

export const HOMEPAGE_URL = 'https://rjedtech.github.io/rj-tasks-for-teachers/';

/* Dark mode on/off (chrome.storage.sync, boolean). Here so modules can read it without starting dark mode. */
export const DARK_KEY = 'dark_canvas';
