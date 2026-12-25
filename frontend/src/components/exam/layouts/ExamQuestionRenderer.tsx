import React from 'react';
import type { StudentQuestion } from '../../../services/bookingService';
import {
  parseQuestionData,
  formatPromptBlanks,
  normalizeImageUrl,
  getGoogleDriveFileId,
} from '../../../types/eventExamTypes';
import HighlightableText, { type HighlightRange } from '../HighlightableText';
import { getAnswerValue, splitInlineBlankPrompt } from './examWorkspaceTypes';

interface ExamQuestionRendererProps {
  questions: StudentQuestion[];
  allSkillQuestions: StudentQuestion[];
  answers: Record<string, string>;
  reviewFlags: Record<string, boolean>;
  activeQuestionNum: number | null;
  isLocked: boolean;
  fontSizeClass: string;
  questionHighlights: Record<string, HighlightRange[]>;
  onAnswerChange: (key: string, value: string) => void;
  onToggleFlag: (answerKey: string) => void;
  onFocusQuestion: (num: number) => void;
  onNavigateRelative: (delta: -1 | 1) => void;
  onPreviewImage: (url: string) => void;
  onRemoveQuestionHighlight: (itemId: string, index: number) => void;
}

const isSelectionInsideLabel = (labelEl: HTMLElement): boolean => {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !sel.toString().trim()) {
    return false;
  }
  const range = sel.getRangeAt(0);
  return labelEl.contains(range.commonAncestorContainer) || range.intersectsNode(labelEl);
};

export default function ExamQuestionRenderer({
  questions,
  allSkillQuestions,
  answers,
  reviewFlags,
  activeQuestionNum,
  isLocked,
  fontSizeClass,
  questionHighlights,
  onAnswerChange,
  onToggleFlag,
  onFocusQuestion,
  onNavigateRelative,
  onPreviewImage,
  onRemoveQuestionHighlight,
}: ExamQuestionRendererProps) {
  if (questions.length === 0) {
    return (
      <div className="text-center py-12 text-slate-400 text-xs font-medium">
        Chưa có câu hỏi nào được khai báo cho phần thi này.
      </div>
    );
  }

  const renderedGroupIds = new Set<string>();

  const handleBlankKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onNavigateRelative(1);
    }
  };

  return (
    <div className="space-y-3">
      {questions.map((q) => {
        const answerKey = `${q.skill}_${q.questionNumber}`;
        const val = getAnswerValue(answers, q);
        const isActive = activeQuestionNum === q.questionNumber;
        const isFlagged = !!reviewFlags[answerKey];
        const parsedQ = parseQuestionData(q.questionText);

        // Grouped multi-select (e.g., Questions 21-23 choose 3 from A-F, any order)
        if (parsedQ.groupId) {
          const groupQuestions = allSkillQuestions
            .filter((gq) => parseQuestionData(gq.questionText).groupId === parsedQ.groupId)
            .sort((a, b) => a.questionNumber - b.questionNumber);

          if (groupQuestions.length >= 2) {
            if (renderedGroupIds.has(parsedQ.groupId)) {
              return null;
            }
            renderedGroupIds.add(parsedQ.groupId);

            const letters =
              parsedQ.optionLetters && parsedQ.optionLetters.length > 0
                ? parsedQ.optionLetters
                : parsedQ.options && Object.keys(parsedQ.options).length > 0
                ? Object.keys(parsedQ.options)
                : ['A', 'B', 'C', 'D', 'E', 'F'];

            const isGroupActive = groupQuestions.some(
              (gq) => gq.questionNumber === activeQuestionNum
            );
            const slotKeys = groupQuestions.map((gq) => `${gq.skill}_${gq.questionNumber}`);
            const selectedLetters = groupQuestions
              .map((gq) => getAnswerValue(answers, gq).trim().toUpperCase())
              .filter(Boolean);

            const toggleGroupLetter = (letter: string) => {
              if (isLocked) return;
              const existingIdx = groupQuestions.findIndex(
                (gq) => getAnswerValue(answers, gq).trim().toUpperCase() === letter
              );
              if (existingIdx !== -1) {
                onAnswerChange(slotKeys[existingIdx], '');
                return;
              }
              const emptyIdx = groupQuestions.findIndex(
                (gq) => !getAnswerValue(answers, gq).trim()
              );
              if (emptyIdx !== -1) {
                onAnswerChange(slotKeys[emptyIdx], letter);
              }
            };

            const groupPromptId = `group_${parsedQ.groupId}_prompt`;
            const groupPromptText =
              formatPromptBlanks(parsedQ.prompt) ||
              `Câu ${groupQuestions[0].questionNumber}–${groupQuestions[groupQuestions.length - 1].questionNumber}: Chọn ${groupQuestions.length} đáp án đúng`;

            return (
              <div
                key={`group_${parsedQ.groupId}`}
                className={`p-4 bg-white rounded-2xl border transition-all space-y-3 ${
                  isGroupActive
                    ? 'border-indigo-500 ring-2 ring-indigo-100 shadow-sm'
                    : 'border-slate-200/80 shadow-2xs'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="flex items-center gap-1 shrink-0 mt-0.5 flex-wrap">
                      {groupQuestions.map((gq) => (
                        <span
                          key={gq.questionNumber}
                          className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-black font-tabular"
                        >
                          {gq.questionNumber}
                        </span>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 mb-1.5">
                        Chọn {groupQuestions.length} đáp án (Không phân biệt thứ tự)
                      </span>
                      <div className={`font-semibold text-slate-900 leading-relaxed whitespace-pre-line ${fontSizeClass}`}>
                        <HighlightableText
                          itemId={groupPromptId}
                          text={groupPromptText}
                          ranges={questionHighlights[groupPromptId]}
                          onRemoveRange={onRemoveQuestionHighlight}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {parsedQ.imageUrl && (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl inline-block">
                    <img
                      src={normalizeImageUrl(parsedQ.imageUrl)}
                      alt={`Minh họa câu ${groupQuestions[0].questionNumber}`}
                      className="max-h-56 max-w-full rounded-lg object-contain cursor-zoom-in bg-slate-100"
                      onClick={() => onPreviewImage(normalizeImageUrl(parsedQ.imageUrl!))}
                      onError={(e) => {
                        const img = e.currentTarget;
                        const driveId = getGoogleDriveFileId(parsedQ.imageUrl);
                        if (driveId && !img.dataset.fallbackTried) {
                          img.dataset.fallbackTried = 'true';
                          img.src = `https://drive.google.com/thumbnail?id=${driveId}&sz=w1600`;
                        }
                      }}
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  {letters.some((l) => Boolean(parsedQ.options?.[l])) ? (
                    letters.map((optKey) => {
                      const optText = parsedQ.options?.[optKey] || `Lựa chọn ${optKey}`;
                      const optItemId = `group_${parsedQ.groupId}_opt_${optKey}`;
                      const isSelected = selectedLetters.includes(optKey);
                      return (
                        <label
                          key={optKey}
                          onClick={(e) => {
                            if (isSelectionInsideLabel(e.currentTarget)) {
                              e.preventDefault();
                            }
                          }}
                          className={`relative flex items-start gap-2.5 p-2.5 min-h-[44px] rounded-xl border transition-all ${
                            isLocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            isSelected
                              ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-300 shadow-2xs'
                              : 'bg-white border-slate-200/80 hover:bg-slate-50 hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={isSelected}
                            disabled={isLocked}
                            onChange={() => toggleGroupLetter(optKey)}
                          />
                          <div
                            className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-black transition-all select-none ${
                              isSelected
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected ? '✓' : ''}
                          </div>
                          <div className={`flex-1 text-slate-800 leading-relaxed select-text ${fontSizeClass}`}>
                            <strong className="mr-1.5 font-bold font-tabular">{optKey}.</strong>
                            <HighlightableText
                              itemId={optItemId}
                              text={optText}
                              ranges={questionHighlights[optItemId]}
                              onRemoveRange={onRemoveQuestionHighlight}
                            />
                          </div>
                        </label>
                      );
                    })
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {letters.map((optKey) => {
                        const isSelected = selectedLetters.includes(optKey);
                        return (
                          <button
                            key={optKey}
                            type="button"
                            disabled={isLocked}
                            onClick={() => toggleGroupLetter(optKey)}
                            className={`min-w-[40px] min-h-[40px] px-3 rounded-xl text-xs font-black transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                              isSelected
                                ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-200'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {optKey}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                  {groupQuestions.map((gq) => {
                    const gKey = `${gq.skill}_${gq.questionNumber}`;
                    const gVal = getAnswerValue(answers, gq);
                    const gFlagged = !!reviewFlags[gKey];
                    return (
                      <div
                        key={gKey}
                        id={`q_box_${gKey}`}
                        className="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-200/80"
                      >
                        <span className="text-[11px] font-black font-tabular text-indigo-700 pl-1 shrink-0">
                          {gq.questionNumber}.
                        </span>
                        <input
                          type="text"
                          data-q-input={gq.questionNumber}
                          value={gVal}
                          placeholder="..."
                          disabled={isLocked}
                          readOnly={isLocked}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          enterKeyHint="next"
                          onFocus={() => onFocusQuestion(gq.questionNumber)}
                          onKeyDown={handleBlankKeyDown}
                          onChange={(e) => onAnswerChange(gKey, e.target.value)}
                          className="w-full min-w-0 px-2 py-1 text-base lg:text-[13px] font-bold text-slate-900 bg-white border border-slate-200 rounded-lg outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 text-center disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFlag(gKey);
                          }}
                          className={`w-6 h-6 rounded-md text-[10px] shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
                            gFlagged
                              ? 'bg-amber-400 text-slate-900'
                              : 'text-slate-400 hover:bg-slate-200 hover:text-slate-700'
                          }`}
                          title={gFlagged ? `Bỏ đánh dấu câu ${gq.questionNumber}` : `Đánh dấu câu ${gq.questionNumber}`}
                          aria-label={gFlagged ? `Bỏ đánh dấu câu ${gq.questionNumber}` : `Đánh dấu xem lại câu ${gq.questionNumber}`}
                        >
                          {gFlagged ? '★' : '☆'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          }
        }

        const promptItemId = `${answerKey}_prompt`;
        const inlineSplit =
          parsedQ.type === 'FILL_IN_BLANK'
            ? splitInlineBlankPrompt(parsedQ.prompt, q.questionNumber)
            : null;
        const fallbackPromptText =
          formatPromptBlanks(parsedQ.prompt) || `Câu hỏi số ${q.questionNumber}`;

        return (
          <div
            key={answerKey}
            id={`q_box_${answerKey}`}
            onClick={() => onFocusQuestion(q.questionNumber)}
            className={`p-4 bg-white rounded-2xl border transition-all ${
              isActive
                ? 'border-blue-600 ring-2 ring-blue-100 shadow-sm'
                : 'border-slate-200/80 shadow-2xs hover:border-slate-300'
            }`}
          >
            {/* Header row: Question number badge + Prompt (or inline fill blank) + Bookmark/Flag */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <span
                  className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black font-tabular shrink-0 mt-0.5 transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : isFlagged
                      ? 'bg-amber-400 text-slate-900'
                      : 'bg-blue-50 text-blue-700 border border-blue-200/70'
                  }`}
                >
                  {q.questionNumber}
                </span>

                <div className="min-w-0 flex-1 space-y-1">
                  {(parsedQ.type === 'TFNG' || parsedQ.type === 'YNNG') && (
                    <span
                      className={`inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                        parsedQ.type === 'YNNG'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-sky-50 text-sky-700 border-sky-200'
                      }`}
                    >
                      {parsedQ.type === 'YNNG'
                        ? 'YES / NO / NOT GIVEN'
                        : 'TRUE / FALSE / NOT GIVEN'}
                    </span>
                  )}

                  {inlineSplit ? (
                    <div
                      className={`font-medium text-slate-900 leading-loose whitespace-pre-line ${fontSizeClass}`}
                    >
                      {inlineSplit.before && (
                        <HighlightableText
                          itemId={`${answerKey}_prompt_before`}
                          text={inlineSplit.before}
                          ranges={questionHighlights[`${answerKey}_prompt_before`]}
                          onRemoveRange={onRemoveQuestionHighlight}
                        />
                      )}
                      <input
                        type="text"
                        data-q-input={q.questionNumber}
                        placeholder={String(q.questionNumber)}
                        value={val}
                        disabled={isLocked}
                        readOnly={isLocked}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        enterKeyHint="next"
                        aria-label={`Đáp án câu ${q.questionNumber}`}
                        onFocus={() => onFocusQuestion(q.questionNumber)}
                        onKeyDown={handleBlankKeyDown}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onAnswerChange(answerKey, e.target.value)}
                        className="inline-block align-baseline mx-1.5 px-2.5 py-0.5 min-w-[110px] sm:min-w-[140px] max-w-[220px] w-36 text-base lg:text-[13px] font-bold text-slate-900 text-center bg-white border border-slate-300 rounded-lg outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all placeholder:text-slate-400 placeholder:font-tabular disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                      />
                      {inlineSplit.after && (
                        <HighlightableText
                          itemId={`${answerKey}_prompt_after`}
                          text={inlineSplit.after}
                          ranges={questionHighlights[`${answerKey}_prompt_after`]}
                          onRemoveRange={onRemoveQuestionHighlight}
                        />
                      )}
                    </div>
                  ) : (
                    <div
                      className={`font-semibold text-slate-900 leading-relaxed whitespace-pre-line ${fontSizeClass}`}
                    >
                      <HighlightableText
                        itemId={promptItemId}
                        text={fallbackPromptText}
                        ranges={questionHighlights[promptItemId]}
                        onRemoveRange={onRemoveQuestionHighlight}
                      />
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFlag(answerKey);
                }}
                className={`min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1 border ${
                  isFlagged
                    ? 'bg-amber-400 text-slate-900 border-amber-400 shadow-2xs'
                    : 'bg-white text-slate-500 border-slate-200 hover:border-amber-300 hover:text-slate-800'
                }`}
                title={isFlagged ? 'Bỏ đánh dấu xem lại' : 'Đánh dấu xem lại'}
                aria-label={isFlagged ? `Bỏ đánh dấu câu ${q.questionNumber}` : `Đánh dấu xem lại câu ${q.questionNumber}`}
                aria-pressed={isFlagged}
              >
                <svg
                  className="w-3.5 h-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill={isFlagged ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 3v18" />
                  <path d="M5 4h11l-2 4.5L16 13H5" />
                </svg>
                <span className="hidden sm:inline">{isFlagged ? 'Xem lại' : 'Đánh dấu'}</span>
              </button>
            </div>

            {/* Per-question image (map / diagram) */}
            {parsedQ.imageUrl && (
              <div className="my-2.5 p-2 bg-slate-50 border border-slate-200 rounded-xl inline-block">
                <img
                  src={normalizeImageUrl(parsedQ.imageUrl)}
                  alt={`Minh họa câu ${q.questionNumber}`}
                  className="max-h-56 max-w-full rounded-lg object-contain cursor-zoom-in hover:opacity-95 bg-slate-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPreviewImage(normalizeImageUrl(parsedQ.imageUrl!));
                  }}
                  onError={(e) => {
                    const img = e.currentTarget;
                    const driveId = getGoogleDriveFileId(parsedQ.imageUrl);
                    if (driveId && !img.dataset.fallbackTried) {
                      img.dataset.fallbackTried = 'true';
                      img.src = `https://drive.google.com/thumbnail?id=${driveId}&sz=w1600`;
                    }
                  }}
                />
                <span
                  className="text-[11px] text-blue-600 font-bold mt-1 block text-center cursor-pointer hover:underline"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPreviewImage(normalizeImageUrl(parsedQ.imageUrl!));
                  }}
                >
                  Nhấp để phóng to hình ảnh
                </span>
              </div>
            )}

            {/* Answer area (skipped when FILL_IN_BLANK already rendered inline) */}
            {!inlineSplit && (
              <div className="pt-2.5">
                {parsedQ.type === 'MULTIPLE_CHOICE' ? (
                  <div className="space-y-1.5">
                    {(parsedQ.optionLetters && parsedQ.optionLetters.length > 0
                      ? parsedQ.optionLetters
                      : parsedQ.options && Object.keys(parsedQ.options).length > 0
                      ? Object.keys(parsedQ.options)
                      : ['A', 'B', 'C', 'D']
                    ).map((optKey) => {
                      const optText = parsedQ.options?.[optKey] || `Lựa chọn ${optKey}`;
                      const optItemId = `${answerKey}_opt_${optKey}`;
                      const isSelected = val.trim().toUpperCase() === optKey.toUpperCase();
                      return (
                        <label
                          key={optKey}
                          onClick={(e) => {
                            if (isSelectionInsideLabel(e.currentTarget)) {
                              e.preventDefault();
                            }
                          }}
                          className={`relative flex items-start gap-2.5 p-2.5 min-h-[44px] rounded-xl border transition-all ${
                            isLocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            isSelected
                              ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-300 shadow-2xs'
                              : 'bg-white border-slate-200/80 hover:bg-slate-50 hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`mc_${answerKey}`}
                            className="sr-only"
                            checked={isSelected}
                            disabled={isLocked}
                            onChange={() => onAnswerChange(answerKey, optKey)}
                          />
                          <div
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all select-none ${
                              isSelected
                                ? 'border-blue-600 bg-blue-600'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div className={`flex-1 text-slate-800 leading-relaxed select-text ${fontSizeClass}`}>
                            <strong className="mr-1.5 font-bold font-tabular">{optKey}.</strong>
                            <HighlightableText
                              itemId={optItemId}
                              text={optText}
                              ranges={questionHighlights[optItemId]}
                              onRemoveRange={onRemoveQuestionHighlight}
                            />
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ) : parsedQ.type === 'MULTI_SELECT' ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(parsedQ.optionLetters && parsedQ.optionLetters.length > 0
                        ? parsedQ.optionLetters
                        : ['A', 'B', 'C', 'D', 'E', 'F']
                      ).map((optKey) => {
                        const currentTokens = val
                          .toUpperCase()
                          .split(/[,&+;\s]+/)
                          .filter(Boolean);
                        const isSelected = currentTokens.includes(optKey);
                        return (
                          <button
                            key={optKey}
                            type="button"
                            disabled={isLocked}
                            onClick={() => {
                              if (isLocked) return;
                              const nextSet = new Set(currentTokens);
                              if (isSelected) nextSet.delete(optKey);
                              else nextSet.add(optKey);
                              const lettersOrder = parsedQ.optionLetters || [
                                'A',
                                'B',
                                'C',
                                'D',
                                'E',
                                'F',
                                'G',
                                'H',
                              ];
                              const ordered = lettersOrder.filter((l) => nextSet.has(l));
                              onAnswerChange(answerKey, ordered.join(', '));
                            }}
                            className={`min-w-[40px] min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-black transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                              isSelected
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {optKey}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      data-q-input={q.questionNumber}
                      placeholder="Hoặc nhập nhiều đáp án (VD: A, B, C)..."
                      value={val}
                      disabled={isLocked}
                      readOnly={isLocked}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      onChange={(e) => onAnswerChange(answerKey, e.target.value)}
                      onFocus={() => onFocusQuestion(q.questionNumber)}
                      onKeyDown={handleBlankKeyDown}
                      className="w-full px-3 py-2 text-base lg:text-[13px] font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition-all disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    />
                  </div>
                ) : parsedQ.type === 'TFNG' || parsedQ.type === 'YNNG' ? (
                  <div className="flex flex-wrap gap-2">
                    {(parsedQ.type === 'YNNG'
                      ? ['YES', 'NO', 'NOT GIVEN']
                      : ['TRUE', 'FALSE', 'NOT GIVEN']
                    ).map((choice) => {
                      const isSelected = val.trim().toUpperCase() === choice;
                      return (
                        <button
                          type="button"
                          key={choice}
                          disabled={isLocked}
                          onClick={() => onAnswerChange(answerKey, choice)}
                          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                            isSelected
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                          }`}
                        >
                          {choice}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="text"
                    data-q-input={q.questionNumber}
                    placeholder="Nhập câu trả lời của bạn..."
                    value={val}
                    disabled={isLocked}
                    readOnly={isLocked}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    aria-label={`Đáp án câu ${q.questionNumber}`}
                    onChange={(e) => onAnswerChange(answerKey, e.target.value)}
                    onFocus={() => onFocusQuestion(q.questionNumber)}
                    onKeyDown={handleBlankKeyDown}
                    className="w-full px-3 py-2 text-base lg:text-[13px] font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
