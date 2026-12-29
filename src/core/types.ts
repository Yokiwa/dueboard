import type { IcsEvent } from '../schedule/ics';
import type { BrightspaceSsoProvider } from './brightspaceSso';
import type { CourseGradebook, CourseOverride, ExtraRow } from './grades';

export type SourceId = 'brightspace' | 'gradescope' | 'pearson';
/** Always synced. */
export const SOURCES: SourceId[] = ['brightspace', 'gradescope'];
/** Every platform DueBoard can read; the extra ones only sync when the student's courses use them. */
export const ALL_SOURCES: SourceId[] = ['brightspace', 'gradescope', 'pearson'];
export type ItemType = 'assignment' | 'quiz' | 'exam' | 'event' | 'manual';
export type LinkCategory = 'textbook' | 'homework' | 'discussion' | 'website' | 'lms' | 'other';

/** A score read from a platform: "18/20" or "92%". */
export interface Score {
  /** As shown: "18/20", "1.5/25" or "92%". */
  text: string;
  earned?: number;
  possible?: number;
  /** The platform's name, for "Read from WileyPLUS". */
  from: string;
  /** The source line, at most 120 characters. */
  evidence?: string;
}

export interface RawCourse {
  source: SourceId;
  sourceCourseId: string;
  name: string;
  code: string | null;
  url: string;
  /** Brightspace term dates (Access.StartDate / EndDate), when known. */
  start?: string | null;
  end?: string | null;
}
export interface RawItem {
  source: SourceId;
  sourceItemId: string;
  sourceCourseId: string;
  title: string;
  type: ItemType;
  dueAt: string | null;
  /**
   * An all-day calendar event over several days ("due the night before your REC"): the end of its last day. `dueAt` is
   * the end of its first day, so the date shown is never late; the same work due on any of the days merges with it.
   */
  lastDueAt?: string;
  url: string;
  submitted: boolean;
  /** Absolute Brightspace launch URL (a content topic's Url), used to visit the platform. */
  launchUrl?: string;
  /** The LTI link an LTI content topic launches (its ToolItemId), whose custom parameters may name the platform's assignment. */
  ltiLinkId?: number;
  /** The publisher needs Brightspace to launch the assignment in a normal tab. */
  nativeLaunch?: true;
  /** The latest score the platform shows; the work may still be in progress. */
  score?: Score;
  /** The source answered "submitted or not" for this item (`submitted` is then an answer, not a default). */
  submissionKnown?: boolean;
}

/** What one source or one page says about whether the work was handed in. */
export type CheckAnswer =
  | { state: 'done'; by: 'submitted' | 'score'; source: string; score?: Score; evidence?: string }
  | { state: 'not_done'; source: string; evidence?: string };

/** What DueBoard has learned about one item's completion, kept across syncs (StoreShape.completion). */
export interface CompletionRecord {
  state: 'done' | 'not_done' | 'unknown';
  /** Achieve confirmed the closed assignment has no incomplete questions. */
  achieveConfirmed?: true;
  by?: 'submitted' | 'score';
  /** 'Brightspace', 'Gradescope', 'Pearson' or a platform label. */
  source?: string;
  score?: Score;
  /** The page or API text it was decided from. */
  evidence?: string;
  /** Last time any source answered (or a page was checked) for this item. */
  checkedAt: string;
  /** Page checks in a row that found no answer. */
  tries?: number;
}
export interface RawLink {
  source: 'brightspace';
  sourceCourseId: string;
  title: string;
  url: string;
}

export type ConnectorFailureReason = 'not_logged_in' | 'network' | 'parse_error';
export interface GradebookFailure {
  courseId: string;
  status: number | 'signed_out' | 'network' | 'not_json' | 'unexpected_shape';
}
export type ConnectorResult =
  | {
      ok: true; courses: RawCourse[]; items: RawItem[]; links: RawLink[]; partial: string[] /* sourceCourseIds that failed */; syllabusSources?: SyllabusSource[]; meetings?: RawMeeting[]; gradebookFailures?: GradebookFailure[];
      /** Brightspace only: each course's gradebook read this time, by sourceCourseId (courses whose read failed are left out). */
      gradebooks?: Record<string, CourseGradebook>;
      /** Brightspace only: the calendar could not be read this time, so its work ("event:" items) and meetings are kept from the last sync. */
      calendarFailed?: boolean;
    }
  | { ok: false; reason: ConnectorFailureReason; detail?: string };
export interface Connector {
  id: SourceId;
  fetchAll(): Promise<ConnectorResult>;
}

/** A class meeting posted in the Brightspace calendar (a lecture, a recitation): shown in the calendar only, never as work. */
export interface RawMeeting {
  source: 'brightspace';
  /** "event:<CalendarEventId>" */
  sourceId: string;
  sourceCourseId: string;
  title: string;
  startAt: string;
  endAt: string;
  url: string;
}

export interface Snapshot {
  syncedAt: string;
  courses: RawCourse[];
  items: RawItem[];
  links: RawLink[];
  partial: string[];
  /** Brightspace only: grade reads that failed on this sync, without response contents. */
  gradebookFailures?: GradebookFailure[];
  /** Brightspace only: syllabus files and launches found in course content. */
  syllabusSources?: SyllabusSource[];
  /** Brightspace only: class meetings from the calendar (shown in the calendar, never as work). */
  meetings?: RawMeeting[];
  /** A calendar read can fail independently of the courses. Older snapshots have no verified calendar time. */
  calendarFailed?: boolean;
  calendarLastSuccess?: string;
  /**
   * Brightspace only: each course's gradebook, by sourceCourseId. Shown only on the Grades tab, never in a copy, report
   * or export. A course whose read failed keeps the last good one. Missing in older snapshots: no grades yet until the next sync.
   */
  gradebooks?: Record<string, CourseGradebook>;
}

/** Why a class schedule link could not be read. */
export type ScheduleError = 'no_access' | 'network' | 'signed_out' | 'not_calendar';

/**
 * The student's class schedule, read in the background from Purdue's Timetabling (see schedule/feed.ts). Shown in the
 * calendar only, never as work.
 */
export interface ClassSchedule {
  url: string;
  events: IcsEvent[];
  /** Last successful read; '' before the first one. */
  readAt: string;
  /** The last read failed (the events are from readAt). */
  /** The last failed read. `since`: the first failure of the current run of failures (Settings waits before asking). */
  error?: { at: string; reason: ScheduleError; since?: string };
}

/** A class meeting as the calendar shows it. */
export interface Meeting {
  /** "brightspace:event:<id>", or "schedule:<uid>:<start>" for a meeting from the class schedule. */
  id: string;
  courseId: string;
  title: string;
  startAt: string;
  endAt: string;
  /** Where clicking the meeting goes; empty when there is nowhere to go. */
  url: string;
  /** The room, when the class schedule gives one. */
  location?: string;
  /** The class's instructors, when the class schedule gives them. */
  instructors?: string[];
}

/** A syllabus DueBoard can read for one course: a file in Content, or a launch (Simple Syllabus) read by a visit. */
export interface SyllabusSource {
  ou: string;
  kind: 'pdf' | 'html' | 'visit';
  url: string;
  title: string;
  /** Brightspace LastModifiedDate, when known. */
  modified: string | null;
}
/** One dated row found in a syllabus. */
export interface SyllabusRow {
  title: string;
  dueAt: string;
  allDay: boolean;
  /** The source line, at most 120 characters. */
  excerpt: string;
}
export interface CourseSyllabus {
  /** The source's URL. */
  source: string;
  kind: SyllabusSource['kind'];
  readAt: string;
  modified: string | null;
  rows: SyllabusRow[];
  error?: 'unreadable';
}

export interface Course {
  id: string;
  code: string;
  name: string;
  sources: Partial<Record<SourceId, string>>;
  color: string;
  hidden: boolean;
  url: string;
  partial: boolean;
  /** false for Brightspace org units without a course code (orientation, trainings…): hidden unless shown. Gradescope courses are always true. */
  isCourse: boolean;
}
export interface Item {
  id: string;
  courseId: string;
  title: string;
  type: ItemType;
  dueAt: string | null;
  /** See RawItem.lastDueAt: the end of the last day of an all-day calendar event over several days. */
  lastDueAt?: string;
  url: string;
  /** Brightspace's assignment-specific launch, when a Content topic supplies one. */
  launchUrl?: string;
  nativeLaunch?: true;
  sources: (SourceId | 'manual')[];
  /** "<source>:<sourceItemId>" for every merged source; keys of UserState.done */
  sourceKeys: string[];
  submitted: boolean;
  doneByUser: boolean;
  /** Where a date came from when not from a source's own field: a platform page, or the item's title ("_due_Nov 11"). */
  dueFrom?: 'platform' | 'title';
  /** Only the date was written; the stored time is for grouping and sorting. */
  dueDateOnly?: true;
  /** The platform's name, for "Read from ALEKS". */
  duePlatform?: string;
  /** "Read from ALEKS: 'Due: 11/10/2026 11:59 PM'" */
  dueEvidence?: string;
  /** The score of done work, when a source shows one. */
  score?: Score;
  /** Why the item counts as done, when it does. */
  doneBy?: { by: 'submitted' | 'score' | 'user'; source?: string };
  /** Past due, and nothing has said whether it was handed in. */
  notSure?: boolean;
  /** A source shows the work handed in, whether or not the student ticked it too (un-ticking it then records notDone). */
  sourcesDone?: boolean;
}
export interface CourseLink {
  courseId: string;
  label: string;
  url: string;
  category: LinkCategory;
  source: 'brightspace' | 'manual';
}
export interface ManualItem {
  id: string;
  courseId: string;
  title: string;
  dueAt: string | null;
  url: string;
}
export interface UserState {
  done: Record<string, true>;
  /** Work DueBoard marked done that the student un-ticked: never marked done automatically again. */
  notDone: Record<string, true>;
  colors: Record<string, string>;
  hidden: Record<string, true>;
  /** Non-course entries the user chose to show (they are hidden by default). */
  shown: Record<string, true>;
  /** "gradescope:<id>" → Course.id of the Brightspace course it should merge into */
  merges: Record<string, string>;
  /** Syllabus suggestions the student hid (Suggestion.key). */
  syllabusHidden: Record<string, true>;
}
export type VisitMode = 'auto' | 'manual' | 'off';
export interface SetupState {
  completed: string[];
}
export type DashboardTheme = 'nightowl' | 'morning-dew' | 'noon-cafe' | 'dusk-lullaby' | 'automatic';
/** A palette Automatic can show: every theme except Automatic itself. */
export type TimeTheme = Exclude<DashboardTheme, 'automatic'>;
/** Automatic's palettes in the order of the day, starting at 05:00. */
export const TIME_THEMES: readonly TimeTheme[] = ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'];
/** How the dashboard is laid out: Workspace (#133) or Bento (the 2026-12-02 tiles). */
export type DashboardLayout = 'workspace' | 'bento';
export interface Settings {
  /** When to read platform pages in the background. */
  visits: VisitMode;
  /** Show dates found in syllabi as suggestions. */
  syllabus: boolean;
  /** Where finished work shows on the Courses page: at the bottom of each course card, or in a "Done this week" section. */
  completed: CompletedPlacement;
  /** Deprecated compatibility field. Always false; platform visits never open windows. */
  windowFallback: boolean;
  /** Visual palette used by the dashboard. */
  theme: DashboardTheme;
  /** The palettes Automatic rotates through. Never empty. */
  automaticThemes: TimeTheme[];
  /** The dashboard layout, chosen independently of the palette. */
  layout: DashboardLayout;
  /** Read the class schedule from MyPurdue and show it in the calendar. */
  schedule: boolean;
}
export type CompletedPlacement = 'card' | 'section';
export const DEFAULT_SETTINGS: Settings = { visits: 'auto', syllabus: true, completed: 'card', windowFallback: false, theme: 'automatic', schedule: true, layout: 'workspace', automaticThemes: [...TIME_THEMES] };
export interface VisitState {
  /** The minimized window of a run in progress, so a restart can close it. */
  windowId?: number;
  lastRun?: string;
  /** Landing hosts DueBoard has no permission for (unknown platforms). */
  needsPermission: string[];
  /** Permission asks the student postponed: platform id or host → ISO time until which not to ask. */
  snoozed: Record<string, string>;
  /**
   * Per source: the last hidden-frame session renewal, and how many consecutive attempts failed verification.
   */
  sessions?: Partial<Record<SourceId, { at: string; failures: number; /** The hidden frame signed in but the platform still read as signed out: go straight to the window. */ frame?: 'failed' }>>;
  /**
   * Per platform key (see frameKey): how many hidden-frame visits in a row ended blocked, and until when frame mode
   * is skipped for it (its pages go straight to the window).
   */
  frame: Record<string, { blocked: number; skipUntil?: string }>;
  /**
   * Per item key: check visits in a row that never reached a page to read (the launch failed), and when the last one
   * ran. Kept apart from completion, which only records pages that were read.
   */
  checkFailures?: Record<string, { at: string; n: number }>;
}
export interface SyncMeta {
  lastSuccess?: string;
  lastError?: { at: string; reason: string; detail?: string };
}
/** A due date read on a platform page: by a visit, or when the student opened the page. */
export interface CapturedDue {
  /** "brightspace:topic:123" — set by visits. */
  itemKey?: string;
  /** The page heading; matched by title when there is no item key (1.0 behavior). */
  title: string;
  /** null: visited, nothing found. */
  dueAt: string | null;
  /** Registry id, or the landing host for unknown platforms. */
  platform: string;
  via: 'visit' | 'opened';
  /** Read from the platform's own data (not a page's wording): it wins over a date in the item's title. */
  exact?: true;
  evidence?: string;
  checkedAt: string;
  /** Visits in a row that found no date. */
  misses?: number;
  /** Visits in a row that failed (timeout, window closed). */
  failures?: number;
  /** The visit landed on this host without site access; wait until access is granted. */
  blocked?: string;
}

export interface StoreShape {
  schemaVersion: 1;
  /** Last automatic sync that ran with no Chrome window open: proof Chrome stays running in the background (Windows). */
  keepRunning?: { windowlessAt: string };
  /** Which first-run setup steps the student has done (ids like connect_v1). Always set by migrate. */
  setup?: SetupState;
  /** Last public campus SSO entry selected by the student. A routing preference, never proof of authentication. */
  brightspaceSso?: BrightspaceSsoProvider;
  snapshots: Partial<Record<SourceId, Snapshot>>;
  manualItems: ManualItem[];
  manualLinks: CourseLink[];
  userState: UserState;
  settings: Settings;
  syncMeta: Partial<Record<SourceId, SyncMeta>>;
  /** Keyed by itemKey, else "title:" + normalizeTitle(title). */
  captured: Record<string, CapturedDue>;
  visitState: VisitState;
  /** Syllabus rows read per Brightspace course (ou). */
  syllabus: Record<string, CourseSyllabus>;
  /** Weekly check of each course's navigation bar for a "Syllabus" launch (ou → result). */
  syllabusNav: Record<string, { url: string | null; checkedAt: string }>;
  /** Whether each item was handed in, by item key ("<source>:<sourceItemId>"). */
  completion: Record<string, CompletionRecord>;
  /** The class schedule from the student's iCalendar link, if they added one. */
  classSchedule?: ClassSchedule;
  /** What the student set on the Grades tab. Never overwritten by a sync. */
  grades: GradesState;
}

/** Category weights found in a course's syllabus, offered once; they count only after the student accepts them. */
export interface SyllabusWeightOffer {
  /** Category → percent of the course. */
  weights: Record<string, number>;
  status: 'pending' | 'accepted' | 'ignored';
  /** The syllabus version the offer came from (its modified date, else when it was read): a new version offers again. */
  version: string;
}
/** What-if predictions for one course: only for trying things out, never a real grade. */
export interface WhatIf {
  /** Remaining row id → predicted percent. */
  predictions: Record<string, number>;
  /** Rows the student added (e.g. a final exam DueBoard does not know about). */
  extra: ExtraRow[];
}
/** The Grades tab's own data, by Brightspace course (ou). */
export interface GradesState {
  /** Credit hours per course; 0 leaves the course out of GPA (e.g. pass/fail). Missing: not set yet. */
  credits: Record<string, number>;
  /** Overall GPA and credits completed before this term, typed by the student or read from myPurdue. */
  prior?: { gpa: number; credits: number; from: 'typed' | 'mypurdue'; at: string };
  overrides: Record<string, CourseOverride>;
  syllabusOffers: Record<string, SyllabusWeightOffer>;
  whatIf: Record<string, WhatIf>;
}
