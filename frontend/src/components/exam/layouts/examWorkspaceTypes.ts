import type React from 'react';
import type { StartExamResponse, StudentQuestion } from '../../../services/bookingService';
import type { PassageData } from '../../../types/eventExamTypes';
import type { HighlightRange } from '../HighlightableText';

export type ExamLayoutMode = 'classic' | 'legacy';
export type ExamFontSize = 'sm' | 'md' | 'lg';
export type ExamMobileTab = 'content' | 'questions' | 'split' | 'navigator';

export interface PendingQuestionHighlight {
  itemId: string;
  start: number;
  end: number;
}

export interface SaveBadgeMeta {
  label: string;
  badgeClass: string;
  textClass: string;
}

export interface ExamPartGroup {
  id: number;
  label: string;
  shortLabel: string;
  range: [number, number];
  instruction: string;
  questions: StudentQuestion[];
  answeredCount: number;
  totalCount: number;
}

interface PartBucketDef {
  id: number;
  label: string;
  shortLabel: string;
  range: [number, number];
}

const READING_BUCKETS: PartBucketDef[] = [
  { id: 1, label: 'Passage 1', shortLabel: 'P1', range: [1, 13] },
  { id: 2, label: 'Passage 2', shortLabel: 'P2', range: [14, 26] },
  { id: 3, label: 'Passage 3', shortLabel: 'P3', range: [27, 40] },
];

const LISTENING_BUCKETS: PartBucketDef[] = [
  { id: 1, label: 'Part 1', shortLabel: 'Pt 1', range: [1, 10] },
  { id: 2, label: 'Part 2', shortLabel: 'Pt 2', range: [11, 20] },
  { id: 3, label: 'Part 3', shortLabel: 'Pt 3', range: [21, 30] },
  { id: 4, label: 'Part 4', shortLabel: 'Pt 4', range: [31, 40] },
];

export function getAnswerValue(answers: Record<string, string>, q: StudentQuestion): string {
  const key = `${q.skill}_${q.questionNumber}`;
  if (answers[key] !== undefined) return answers[key];
  return answers[String(q.questionNumber)] || '';
}

export function isQuestionAnswered(answers: Record<string, string>, q: StudentQuestion): boolean {
  return getAnswerValue(answers, q).trim().length > 0;
}

/**
 * Split a FILL_IN_BLANK prompt around the first literal `[questionNumber]` marker.
 * Returns null if no literal `[questionNumber]` placeholder exists.
 */
export function splitInlineBlankPrompt(
  prompt: string,
  questionNumber: number
): { before: string; after: string } | null {
  if (!prompt) return null;
  const regex = new RegExp(`\\[${questionNumber}\\]`);
  const match = prompt.match(regex);
  if (!match || match.index === undefined) return null;
  return {
    before: prompt.slice(0, match.index),
    after: prompt.slice(match.index + match[0].length),
  };
}

/**
 * Group questions of the active skill into IELTS Parts (Listening 1-4) or Passages (Reading 1-3).
 * Preserves every question even if questionNumber falls outside 1..40 by attaching outliers
 * to the nearest boundary group.
 */
export function buildExamPartGroups(
  activeSkill: 'LISTENING' | 'READING',
  questions: StudentQuestion[],
  passages: PassageData[],
  answers: Record<string, string> = {}
): ExamPartGroup[] {
  if (!Array.isArray(questions) || questions.length === 0) {
    return [];
  }

  const bucketDefs = activeSkill === 'LISTENING' ? LISTENING_BUCKETS : READING_BUCKETS;
  const buckets = bucketDefs.map((def) => ({
    ...def,
    questions: [] as StudentQuestion[],
  }));

  const sortedQuestions = [...questions].sort((a, b) => a.questionNumber - b.questionNumber);

  for (const q of sortedQuestions) {
    let target = buckets.find(
      (b) => q.questionNumber >= b.range[0] && q.questionNumber <= b.range[1]
    );
    if (!target) {
      if (q.questionNumber < buckets[0].range[0]) {
        target = buckets[0];
      } else {
        target = buckets[buckets.length - 1];
      }
    }
    target.questions.push(q);
  }

  return buckets
    .filter((b) => b.questions.length > 0)
    .map((b) => {
      const sorted = b.questions.sort((a, c) => a.questionNumber - c.questionNumber);
      const minNum = sorted[0].questionNumber;
      const maxNum = sorted[sorted.length - 1].questionNumber;
      const matchedPassage = passages.find((p) => p.id === b.id);
      const customInstruction = matchedPassage?.instruction?.trim();
      const defaultInstruction =
        activeSkill === 'LISTENING'
          ? `Listen and answer questions ${minNum}-${maxNum}`
          : `Read the text and answer questions ${minNum}-${maxNum}`;

      const answeredCount = sorted.reduce(
        (count, q) => count + (isQuestionAnswered(answers, q) ? 1 : 0),
        0
      );

      return {
        id: b.id,
        label: b.label,
        shortLabel: b.shortLabel,
        range: b.range,
        instruction: customInstruction || defaultInstruction,
        questions: sorted,
        answeredCount,
        totalCount: sorted.length,
      };
    });
}

export interface ExamWorkspaceProps {
  examData: StartExamResponse;
  timeLeft: number;
  isWarningTime: boolean;
  isTimeExpired: boolean;
  isBoth: boolean;
  isAdmin: boolean;
  activeSkill: 'LISTENING' | 'READING';
  currentStage: 'LISTENING' | 'READING';
  submitting: boolean;
  submitError: string | null;
  saveBadgeMeta: SaveBadgeMeta;
  answers: Record<string, string>;
  reviewFlags: Record<string, boolean>;
  activePassageId: number;
  activeQuestionNum: number | null;
  leftTab: 'passage' | 'pdf';
  mobileTab: ExamMobileTab;
  parsedPassages: PassageData[];
  currentPassage: PassageData;
  currentSkillQuestions: StudentQuestion[];
  currentSkillAnsweredCount: number;
  pdfHighlightKey: string;
  getTextHighlightKey: (skill: string, passageNum: number) => string;

  // Audio state & refs
  audioRef: React.RefObject<HTMLAudioElement | null>;
  resolvedAudioSrc: string;
  audioPlayBlocked: boolean;
  audioLoadError: boolean;
  audioUseProxyFallback: boolean;
  isExternalNonDriveAudio: boolean;
  playbackRate: number;

  // Highlight state & refs
  questionSheetRef: React.RefObject<HTMLDivElement | null>;
  floatingToolbarRef: React.RefObject<HTMLDivElement | null>;
  headerHighlightBtnRef: React.RefObject<HTMLButtonElement | null>;
  toolbarInteractingRef: React.MutableRefObject<boolean>;
  lastTouchEndAtRef: React.MutableRefObject<number>;
  questionHighlights: Record<string, HighlightRange[]>;
  pendingQuestionHighlights: PendingQuestionHighlight[];
  questionFloatingMenu: { x: number; y: number; visible: boolean };
  totalQuestionHighlights: number;

  // Layout & formatting
  layoutMode: ExamLayoutMode;
  formatSeconds: (sec: number) => string;

  // Handlers
  onLeaveRequest: () => void;
  onResetMyExam: () => void;
  onSubmit: (isTimeout?: boolean) => void;
  onRetrySubmit: () => void;
  onDismissSubmitError: () => void;
  onSwitchToReading: () => void;
  onAnswerChange: (key: string, value: string) => void;
  onToggleFlag: (answerKey: string) => void;
  onSelectQuestion: (num: number, focusInput?: boolean) => void;
  onNavigateRelative: (delta: -1 | 1) => void;
  onSelectPassage: (passageId: number, activateFirstQuestion?: boolean) => void;
  onSetLeftTab: (tab: 'passage' | 'pdf') => void;
  onSetMobileTab: (tab: ExamMobileTab) => void;
  onPreviewImage: (url: string) => void;
  onSkipAudio: (deltaSeconds: number) => void;
  onSetPlaybackRate: (rate: number) => void;
  onSetAudioPlayBlocked: (blocked: boolean) => void;
  onSetAudioLoadError: (err: boolean) => void;
  onSetAudioUseProxyFallback: (useProxy: boolean) => void;
  onQuestionTouchEnd: () => void;
  onApplyQuestionHighlight: () => void;
  onRemoveQuestionHighlight: (itemId: string, index: number) => void;
  onClearAllQuestionHighlights: () => void;
  onDismissQuestionFloatingMenu: () => void;
  onChangeLayoutMode: (mode: ExamLayoutMode) => void;
}
