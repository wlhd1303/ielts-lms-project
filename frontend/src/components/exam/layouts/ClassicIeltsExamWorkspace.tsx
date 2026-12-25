import React, { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from 'react';
import TextHighlightViewer from '../TextHighlightViewer';
import InteractivePdfViewer from '../../InteractivePdfViewer';
import ExamQuestionRenderer from './ExamQuestionRenderer';
import {
  buildExamPartGroups,
  isQuestionAnswered,
  type ExamFontSize,
  type ExamWorkspaceProps,
} from './examWorkspaceTypes';

const FONT_SIZE_KEY = 'event_exam_font_size';

const FONT_SIZE_CLASSES: Record<ExamFontSize, string> = {
  sm: 'text-[13px] md:text-[14px]',
  md: 'text-[14px] md:text-[15px]',
  lg: 'text-[16px] md:text-[17px]',
};

const FONT_SIZE_ORDER: ExamFontSize[] = ['sm', 'md', 'lg'];

const FONT_SIZE_LABELS: Record<ExamFontSize, string> = {
  sm: 'Nhỏ',
  md: 'Vừa',
  lg: 'Lớn',
};

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

function subscribeDesktopMedia(callback: () => void): () => void {
  const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getDesktopSnapshot(): boolean {
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktopMedia, getDesktopSnapshot, () => true);
}

export default function ClassicIeltsExamWorkspace({
  examData,
  timeLeft,
  isWarningTime,
  isTimeExpired,
  isBoth,
  isAdmin,
  activeSkill,
  currentStage,
  submitting,
  submitError,
  saveBadgeMeta,
  answers,
  reviewFlags,
  activePassageId,
  activeQuestionNum,
  leftTab,
  mobileTab,
  parsedPassages,
  currentPassage,
  currentSkillQuestions,
  currentSkillAnsweredCount,
  pdfHighlightKey,
  getTextHighlightKey,
  audioRef,
  resolvedAudioSrc,
  audioPlayBlocked,
  audioLoadError,
  audioUseProxyFallback,
  isExternalNonDriveAudio,
  playbackRate,
  questionSheetRef,
  floatingToolbarRef,
  headerHighlightBtnRef,
  toolbarInteractingRef,
  lastTouchEndAtRef,
  questionHighlights,
  pendingQuestionHighlights,
  questionFloatingMenu,
  totalQuestionHighlights,
  formatSeconds,
  onLeaveRequest,
  onResetMyExam,
  onSubmit,
  onRetrySubmit,
  onDismissSubmitError,
  onSwitchToReading,
  onAnswerChange,
  onToggleFlag,
  onSelectQuestion,
  onNavigateRelative,
  onSelectPassage,
  onSetLeftTab,
  onSetMobileTab,
  onPreviewImage,
  onSkipAudio,
  onSetPlaybackRate,
  onSetAudioPlayBlocked,
  onSetAudioLoadError,
  onSetAudioUseProxyFallback,
  onQuestionTouchEnd,
  onApplyQuestionHighlight,
  onRemoveQuestionHighlight,
  onClearAllQuestionHighlights,
  onDismissQuestionFloatingMenu,
  onChangeLayoutMode,
}: ExamWorkspaceProps) {
  const isDesktop = useIsDesktop();
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const bottomBarScrollRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  const [splitPct, setSplitPct] = useState<number>(48);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [audioDrawerOpen, setAudioDrawerOpen] = useState(true);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [fontSize, setFontSize] = useState<ExamFontSize>(() => {
    try {
      const saved = localStorage.getItem(FONT_SIZE_KEY);
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
    } catch {
      // ignore
    }
    return 'md';
  });

  const handleSetFontSize = (next: ExamFontSize) => {
    setFontSize(next);
    try {
      localStorage.setItem(FONT_SIZE_KEY, next);
    } catch {
      // ignore
    }
  };

  const stepFontSize = (delta: -1 | 1) => {
    const idx = FONT_SIZE_ORDER.indexOf(fontSize);
    const nextIdx = Math.max(0, Math.min(FONT_SIZE_ORDER.length - 1, idx + delta));
    handleSetFontSize(FONT_SIZE_ORDER[nextIdx]);
  };

  // Close options menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  // Resizable split divider pointer handlers
  const handleDividerPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isDraggingRef.current = true;
    setIsDraggingSplit(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(30, Math.min(70, rawPct));
      setSplitPct(clamped);
    };

    const handlePointerUp = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      setIsDraggingSplit(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, []);

  // Build IELTS Part / Passage groups
  const partGroups = useMemo(
    () => buildExamPartGroups(activeSkill, currentSkillQuestions, parsedPassages, answers),
    [activeSkill, currentSkillQuestions, parsedPassages, answers]
  );

  const activePartGroup = useMemo(() => {
    if (partGroups.length === 0) return null;
    return partGroups.find((g) => g.id === activePassageId) || partGroups[0];
  }, [partGroups, activePassageId]);

  const sortedAllSkillQuestions = useMemo(
    () => [...currentSkillQuestions].sort((a, b) => a.questionNumber - b.questionNumber),
    [currentSkillQuestions]
  );

  const currentQuestionIndex = useMemo(() => {
    if (activeQuestionNum === null) return -1;
    return sortedAllSkillQuestions.findIndex((q) => q.questionNumber === activeQuestionNum);
  }, [sortedAllSkillQuestions, activeQuestionNum]);

  const canGoPrev = sortedAllSkillQuestions.length > 0 && currentQuestionIndex > 0;
  const canGoNext =
    sortedAllSkillQuestions.length > 0 &&
    (currentQuestionIndex === -1 || currentQuestionIndex < sortedAllSkillQuestions.length - 1);

  // Auto-scroll active bottom pill into view on narrow screens
  useEffect(() => {
    if (activeQuestionNum === null || !bottomBarScrollRef.current) return;
    const pill = bottomBarScrollRef.current.querySelector<HTMLElement>(
      `[data-bottom-q="${activeQuestionNum}"]`
    );
    if (pill && typeof pill.scrollIntoView === 'function') {
      pill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [activeQuestionNum, activePartGroup?.id]);

  // Determine whether to show Split Screen or Centered Single-Column
  const hasPassageMedia = Boolean(
    currentPassage?.content?.trim() || currentPassage?.imageUrl?.trim()
  );
  const hasLeftContent =
    activeSkill === 'READING' ||
    leftTab === 'pdf' ||
    hasPassageMedia ||
    Boolean(examData.pdfUrl);
  const showPdfOnLeft =
    (leftTab === 'pdf' && Boolean(examData.pdfUrl)) ||
    (!hasPassageMedia && Boolean(examData.pdfUrl));

  // Treat legacy 'navigator' mobile tab gracefully as 'questions' inside Classic layout
  const effectiveMobileTab: 'content' | 'questions' | 'split' =
    mobileTab === 'navigator' ? 'questions' : mobileTab;

  const isLocked = isTimeExpired || submitting;
  const fontSizeClass = FONT_SIZE_CLASSES[fontSize];
  const audioDrawerVisible = audioDrawerOpen || audioPlayBlocked || audioLoadError;
  const totalSkillCount = currentSkillQuestions.length || 40;
  const partQuestions = activePartGroup ? activePartGroup.questions : sortedAllSkillQuestions;

  const isListening = activeSkill === 'LISTENING';
  const showSwitchToReading = isBoth && currentStage === 'LISTENING' && timeLeft > 0;

  const saveShortIcon = saveBadgeMeta.label.includes('Đang lưu')
    ? '…'
    : saveBadgeMeta.label.includes('⚠️')
    ? '!'
    : saveBadgeMeta.label.includes('💾')
    ? '💾'
    : '✓';

  const floatingHighlightMenuNode = questionFloatingMenu.visible ? (
    <div
      ref={floatingToolbarRef}
      style={{
        left: `${Math.min(window.innerWidth - 150, Math.max(150, questionFloatingMenu.x))}px`,
        top: `${questionFloatingMenu.y}px`,
      }}
      onMouseDown={(e) => e.preventDefault()}
      onMouseUp={(e) => e.stopPropagation()}
      onTouchStart={() => {
        toolbarInteractingRef.current = true;
      }}
      onTouchEnd={(e) => {
        e.stopPropagation();
        toolbarInteractingRef.current = false;
      }}
      onTouchCancel={() => {
        toolbarInteractingRef.current = false;
      }}
      className="fixed z-50 -translate-x-1/2 flex items-center gap-1 bg-slate-900/95 backdrop-blur-md text-white px-2 py-1 rounded-xl shadow-2xl border border-slate-700 text-xs animate-fadeIn"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onTouchStart={() => {
          toolbarInteractingRef.current = true;
        }}
        onTouchEnd={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toolbarInteractingRef.current = false;
          lastTouchEndAtRef.current = Date.now();
          onApplyQuestionHighlight();
        }}
        onTouchCancel={() => {
          toolbarInteractingRef.current = false;
        }}
        onClick={() => {
          if (Date.now() - lastTouchEndAtRef.current < 400) return;
          onApplyQuestionHighlight();
        }}
        className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-lg font-black transition-all cursor-pointer shadow-sm"
      >
        <span>Highlight</span>
        <span className="hidden sm:inline font-mono text-[10px] opacity-80">(Ctrl+H)</span>
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onTouchStart={() => {
          toolbarInteractingRef.current = true;
        }}
        onTouchEnd={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toolbarInteractingRef.current = false;
          lastTouchEndAtRef.current = Date.now();
          onDismissQuestionFloatingMenu();
        }}
        onTouchCancel={() => {
          toolbarInteractingRef.current = false;
        }}
        onClick={() => {
          if (Date.now() - lastTouchEndAtRef.current < 400) return;
          onDismissQuestionFloatingMenu();
        }}
        className="px-1.5 py-1 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg transition-colors cursor-pointer"
        title="Đóng"
        aria-label="Đóng thanh công cụ highlight"
      >
        ✕
      </button>
    </div>
  ) : null;

  const questionPaneInner = (
    <div
      ref={questionSheetRef}
      onTouchEnd={onQuestionTouchEnd}
      className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3.5 md:p-5 pb-24 select-text bg-slate-50/40"
    >
      <ExamQuestionRenderer
        questions={partQuestions}
        allSkillQuestions={sortedAllSkillQuestions}
        answers={answers}
        reviewFlags={reviewFlags}
        activeQuestionNum={activeQuestionNum}
        isLocked={isLocked}
        fontSizeClass={fontSizeClass}
        questionHighlights={questionHighlights}
        onAnswerChange={onAnswerChange}
        onToggleFlag={onToggleFlag}
        onFocusQuestion={(num) => onSelectQuestion(num, false)}
        onNavigateRelative={onNavigateRelative}
        onPreviewImage={onPreviewImage}
        onRemoveQuestionHighlight={onRemoveQuestionHighlight}
      />
    </div>
  );

  const leftPaneInner = showPdfOnLeft && examData.pdfUrl ? (
    <div className="w-full h-full overflow-hidden">
      <InteractivePdfViewer pdfUrl={examData.pdfUrl} storageKey={pdfHighlightKey} />
    </div>
  ) : hasPassageMedia || currentPassage?.title ? (
    <TextHighlightViewer
      variant="classic"
      fontSizeClass={fontSizeClass}
      content={currentPassage.content}
      title={currentPassage.title}
      instruction={currentPassage.instruction}
      imageUrl={currentPassage.imageUrl}
      storageKey={getTextHighlightKey(activeSkill, activePassageId)}
      onImageClick={onPreviewImage}
    />
  ) : (
    <div className="w-full h-full p-6 flex items-center justify-center bg-slate-50/60">
      <div className="max-w-sm text-center space-y-2">
        <div className="text-2xl">{isListening ? '🎧' : '📖'}</div>
        <h3 className="text-sm font-bold text-slate-800">
          {isListening ? 'IELTS Listening' : `Passage ${activePassageId}`}
        </h3>
        <p className="text-xs text-slate-500">
          Chưa có văn bản hoặc hình ảnh cho phần này. Hãy theo dõi câu hỏi ở khung bên cạnh.
        </p>
      </div>
    </div>
  );

  return (
    <div className="h-screen supports-[height:100dvh]:h-[100dvh] flex flex-col overflow-hidden bg-slate-50 text-slate-800 studio-scope">
      {/* Slim Admin Mode Bar */}
      {isAdmin && (
        <div className="bg-slate-900 text-white px-3 md:px-5 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 z-40 shrink-0">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-900 font-black text-[10px] tracking-wider uppercase">
              Admin Mode
            </span>
            <span className="text-slate-300 font-medium text-[11px] hidden sm:inline">
              Kiểm thử phòng thi dưới quyền Quản Trị Viên
            </span>
          </div>
          <button
            type="button"
            onClick={onResetMyExam}
            className="px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-lg text-[11px] font-black cursor-pointer shadow-xs transition-all flex items-center gap-1"
          >
            <span>Reset lượt thi</span>
          </button>
        </div>
      )}

      {/* TOP UTILITY HEADER (h-14) */}
      <header className="h-14 bg-white border-b border-slate-200/80 px-2 sm:px-3 md:px-4 flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 z-30">
        {/* Left: Back + Title + Timer + Audio Pill */}
        <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 min-w-0 flex-1 overflow-hidden">
          <button
            type="button"
            onClick={onLeaveRequest}
            className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200/80 bg-white text-slate-600 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-all cursor-pointer flex items-center justify-center shrink-0 font-bold text-sm"
            title="Rời phòng thi"
            aria-label="Rời phòng thi"
          >
            ←
          </button>

          <div className="min-w-0 overflow-hidden">
            <h1 className="text-xs md:text-sm font-black text-slate-900 truncate leading-tight">
              {examData.eventTitle}
            </h1>
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              <span
                className={`text-[9px] md:text-[10px] font-black px-1.5 sm:px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                  isListening
                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                }`}
              >
                <span className="sm:hidden">{isListening ? 'Listen' : 'Read'}</span>
                <span className="hidden sm:inline">
                  {isBoth
                    ? isListening
                      ? 'Listening 1/2'
                      : 'Reading 2/2'
                    : isListening
                    ? 'Listening'
                    : 'Reading'}
                </span>
              </span>
              <span className="hidden lg:inline text-[11px] text-slate-400 font-medium truncate">
                {examData.shiftName}
              </span>
            </div>
          </div>

          <div
            className={`hidden sm:flex items-center gap-1.5 px-2.5 md:px-3 py-1 rounded-xl font-tabular text-xs md:text-sm font-black border shrink-0 transition-all ${
              isWarningTime
                ? 'bg-rose-50 text-rose-600 border-rose-200 animate-pulse'
                : 'bg-slate-50 text-slate-800 border-slate-200/80'
            }`}
            aria-label="Thời gian còn lại"
          >
            <svg
              className="w-3.5 h-3.5 shrink-0 opacity-75"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>{formatSeconds(timeLeft)}</span>
          </div>

          {/* Listening Audio Drawer Trigger Pill */}
          {isListening && (
            <button
              type="button"
              onClick={() => setAudioDrawerOpen((o) => !o)}
              className={`min-w-[40px] min-h-[38px] px-2 sm:px-2.5 md:px-3 rounded-xl border text-[11px] md:text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 ${
                audioDrawerVisible
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-200 hover:text-indigo-700'
              }`}
              title="Mở/thu gọn trình phát Audio"
              aria-label="Mở hoặc thu gọn trình phát Audio"
              aria-expanded={audioDrawerVisible}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  audioLoadError
                    ? 'bg-rose-500'
                    : audioPlayBlocked
                    ? 'bg-amber-400'
                    : isAudioPlaying
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-slate-300'
                }`}
              />
              <span className="sm:hidden text-sm leading-none" aria-hidden="true">🎧</span>
              <span className="hidden md:inline">Audio player</span>
              <span className="hidden sm:inline md:hidden">Audio</span>
            </button>
          )}
        </div>

        {/* Right: Mobile Timer + Save Badge + Font Size + PDF + Stage Switch + Menu */}
        <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 shrink-0">
          {/* Compact mobile timer */}
          <div
            className={`sm:hidden flex items-center px-2 py-1 rounded-lg font-tabular text-[11px] font-black border shrink-0 ${
              isWarningTime
                ? 'bg-rose-50 text-rose-600 border-rose-200 animate-pulse'
                : 'bg-slate-50 text-slate-800 border-slate-200/80'
            }`}
            aria-label="Thời gian còn lại"
          >
            {formatSeconds(timeLeft)}
          </div>

          {/* Save status pill (desktop/tablet text + icon; compact dot on < sm) */}
          <div
            className={`hidden sm:flex items-center gap-1 px-2 md:px-2.5 py-1 rounded-lg text-[10px] md:text-[11px] font-bold border border-slate-200/80 bg-slate-50/80 shrink-0 ${saveBadgeMeta.textClass}`}
            title={saveBadgeMeta.label}
            aria-label={saveBadgeMeta.label}
          >
            <span className="md:hidden font-black">{saveShortIcon}</span>
            <span className="hidden md:inline whitespace-nowrap">{saveBadgeMeta.label}</span>
          </div>

          {/* Font size A- / A / A+ (desktop) */}
          <div className="hidden md:flex items-center bg-slate-100 rounded-xl p-0.5 border border-slate-200/70">
            <button
              type="button"
              onClick={() => stepFontSize(-1)}
              disabled={fontSize === 'sm'}
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-white disabled:opacity-40 cursor-pointer transition-colors"
              title="Giảm cỡ chữ"
              aria-label="Giảm cỡ chữ"
            >
              A-
            </button>
            <button
              type="button"
              onClick={() => handleSetFontSize('md')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                fontSize === 'md' ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-600 hover:bg-white'
              }`}
              title="Cỡ chữ mặc định"
              aria-label="Cỡ chữ mặc định"
            >
              A
            </button>
            <button
              type="button"
              onClick={() => stepFontSize(1)}
              disabled={fontSize === 'lg'}
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-white disabled:opacity-40 cursor-pointer transition-colors"
              title="Tăng cỡ chữ"
              aria-label="Tăng cỡ chữ"
            >
              A+
            </button>
          </div>

          {/* PDF Toggle Button (when examData.pdfUrl exists) */}
          {examData.pdfUrl && (
            <button
              type="button"
              onClick={() => onSetLeftTab(leftTab === 'pdf' ? 'passage' : 'pdf')}
              className={`hidden sm:inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                leftTab === 'pdf'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
              }`}
              title={leftTab === 'pdf' ? 'Quay lại đề văn bản' : 'Mở PDF đề thi'}
            >
              <span>{leftTab === 'pdf' ? 'Văn bản' : 'PDF'}</span>
            </button>
          )}

          {/* Stage Switch Button (desktop quick access) */}
          {showSwitchToReading && (
            <button
              type="button"
              onClick={onSwitchToReading}
              className="hidden lg:inline-flex items-center gap-1.5 min-h-[36px] px-3 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 shadow-xs"
            >
              <span>Sang Reading</span>
              <span>➔</span>
            </button>
          )}

          {/* Options Menu (☰) */}
          <div ref={menuContainerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className={`min-w-[40px] min-h-[40px] rounded-xl border transition-all cursor-pointer flex items-center justify-center ${
                menuOpen
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200/80 hover:bg-slate-50'
              }`}
              title="Tùy chọn phòng thi"
              aria-label="Mở menu tùy chọn phòng thi"
              aria-expanded={menuOpen}
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 p-2 space-y-1 animate-fadeIn">
                {/* Mobile save status */}
                <div className={`sm:hidden px-3 py-1.5 text-[11px] font-bold border-b border-slate-100 ${saveBadgeMeta.textClass}`}>
                  Trạng thái lưu: {saveBadgeMeta.label}
                </div>
                {/* Font size picker */}
                <div className="px-2.5 py-2 border-b border-slate-100">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1.5">
                    Cỡ chữ bài thi
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 p-0.5 rounded-xl">
                    {FONT_SIZE_ORDER.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleSetFontSize(sz)}
                        className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                          fontSize === sz
                            ? 'bg-white text-blue-600 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {FONT_SIZE_LABELS[sz]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* PDF toggle */}
                {examData.pdfUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetLeftTab(leftTab === 'pdf' ? 'passage' : 'pdf');
                      setMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left rounded-xl text-xs font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer flex items-center justify-between"
                  >
                    <span>{leftTab === 'pdf' ? 'Xem đề văn bản' : 'Mở PDF đề thi'}</span>
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                      PDF
                    </span>
                  </button>
                )}

                {/* Clear question highlights */}
                {totalQuestionHighlights > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllQuestionHighlights();
                      setMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer flex items-center justify-between"
                  >
                    <span>Xóa highlight câu hỏi</span>
                    <span className="font-tabular text-[11px] font-black">
                      ({totalQuestionHighlights})
                    </span>
                  </button>
                )}

                {/* Keyboard shortcut hint */}
                <div className="px-3 py-2 text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100">
                  <span>Bôi đen &amp; Highlight</span>
                  <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px] text-slate-700">
                    Ctrl+H
                  </kbd>
                </div>

                {/* Switch to Legacy layout */}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onChangeLayoutMode('legacy');
                  }}
                  className="w-full px-3 py-2.5 text-left rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer flex items-center justify-between"
                >
                  <span>Chuyển sang giao diện 3 cột cũ (Legacy)</span>
                  <span className="text-slate-400">↗</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* PERSISTENT LISTENING AUDIO DRAWER (NEVER unmounted while activeSkill === 'LISTENING') */}
      {isListening && (
        <div
          className={`bg-white border-b border-indigo-100 px-3 md:px-5 py-2 shrink-0 z-20 ${
            audioDrawerVisible ? 'block' : 'hidden'
          }`}
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-2">
            <div className="flex flex-wrap md:flex-nowrap items-center gap-2 md:gap-3">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onSkipAudio(-5)}
                  className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 rounded-lg text-[11px] font-black cursor-pointer transition-colors"
                  title="Tua lại 5 giây"
                >
                  -5s
                </button>
                <button
                  type="button"
                  onClick={() => onSkipAudio(5)}
                  className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 rounded-lg text-[11px] font-black cursor-pointer transition-colors"
                  title="Tua tới 5 giây"
                >
                  +5s
                </button>
              </div>

              <audio
                ref={audioRef}
                controls
                autoPlay
                playsInline
                onPlay={() => {
                  onSetAudioPlayBlocked(false);
                  setIsAudioPlaying(true);
                }}
                onPause={() => setIsAudioPlaying(false)}
                onEnded={() => setIsAudioPlaying(false)}
                onLoadedMetadata={() => {
                  if (audioRef.current) {
                    audioRef.current.playbackRate = playbackRate;
                  }
                }}
                onCanPlay={() => onSetAudioLoadError(false)}
                onError={() => {
                  setIsAudioPlaying(false);
                  if (!audioUseProxyFallback && isExternalNonDriveAudio) {
                    onSetAudioUseProxyFallback(true);
                    onSetAudioLoadError(false);
                  } else {
                    onSetAudioLoadError(true);
                  }
                }}
                className="flex-1 min-w-[200px] h-9 rounded-lg outline-none order-first md:order-none w-full md:w-auto"
                src={resolvedAudioSrc}
              >
                Trình duyệt của bạn không hỗ trợ phát âm thanh.
              </audio>

              <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200/80 shrink-0">
                {[0.75, 1, 1.25].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => onSetPlaybackRate(rate)}
                    className={`px-2 py-1 rounded-md text-[10px] font-black font-tabular transition-all cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {rate === 1 ? '1.0x' : `${rate}x`}
                  </button>
                ))}
              </div>
            </div>

            {audioPlayBlocked && !audioLoadError && (
              <button
                type="button"
                onClick={() => {
                  if (audioRef.current) {
                    audioRef.current.playbackRate = playbackRate;
                    audioRef.current
                      .play()
                      .then(() => {
                        onSetAudioPlayBlocked(false);
                        setIsAudioPlaying(true);
                      })
                      .catch(() => {});
                  }
                }}
                className="w-full min-h-[38px] py-1.5 px-3 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-xl text-xs font-black shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Bấm để phát âm thanh bài Nghe</span>
              </button>
            )}

            {audioLoadError && (
              <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-rose-700 font-bold">
                  Không thể tải file âm thanh. Vui lòng kiểm tra mạng hoặc tải lại audio.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSetAudioLoadError(false);
                    if (audioRef.current) {
                      audioRef.current.load();
                      audioRef.current.play().catch(() => {});
                    }
                  }}
                  className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-black cursor-pointer shrink-0"
                >
                  Tải lại Audio
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Time-Expired Lock Banner */}
      {isTimeExpired && (
        <div className="bg-amber-50 border-b border-amber-300 px-3 md:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
          <span className="text-xs font-black text-amber-900">
            Đã hết giờ làm bài — Bài làm đã được khóa.
          </span>
          {submitError && (
            <button
              type="button"
              disabled={submitting}
              onClick={onRetrySubmit}
              className="min-h-[36px] px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-xs cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Đang gửi lại...' : 'Gửi lại bài thi'}
            </button>
          )}
        </div>
      )}

      {/* Submit Error Retry Banner */}
      {submitError && (
        <div className="bg-rose-50 border-b border-rose-200 px-3 md:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
          <span className="text-xs font-bold text-rose-700">{submitError}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onRetrySubmit}
              className="min-h-[36px] px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-xs cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Đang thử lại...' : 'Thử nộp bài lại'}
            </button>
            <button
              type="button"
              onClick={onDismissSubmitError}
              className="px-2 py-1 text-rose-600 hover:bg-rose-100 rounded-lg text-xs font-bold cursor-pointer"
              aria-label="Đóng thông báo lỗi"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* PART BANNER */}
      {activePartGroup && (
        <div className="mx-2 md:mx-4 mt-2 px-3.5 md:px-5 py-2 md:py-2.5 bg-white rounded-2xl border border-slate-200/80 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs md:text-sm font-black text-slate-900">
                {activePartGroup.label}
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full font-tabular ${
                  activePartGroup.answeredCount === activePartGroup.totalCount &&
                  activePartGroup.totalCount > 0
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {activePartGroup.answeredCount}/{activePartGroup.totalCount} câu
              </span>
            </div>
            <p className="text-[11px] md:text-xs text-slate-500 font-medium truncate sm:whitespace-normal mt-0.5">
              {activePartGroup.instruction}
            </p>
          </div>

          {pendingQuestionHighlights.length > 0 && (
            <button
              ref={headerHighlightBtnRef}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onTouchStart={() => {
                toolbarInteractingRef.current = true;
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toolbarInteractingRef.current = false;
                lastTouchEndAtRef.current = Date.now();
                onApplyQuestionHighlight();
              }}
              onTouchCancel={() => {
                toolbarInteractingRef.current = false;
              }}
              onClick={() => {
                if (Date.now() - lastTouchEndAtRef.current < 400) return;
                onApplyQuestionHighlight();
              }}
              className="text-xs font-black px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-xl shadow-xs transition-all cursor-pointer shrink-0"
              title="Highlight đoạn văn bản đã bôi đen (Ctrl+H)"
            >
              🖍️ Highlight đoạn đã chọn
            </button>
          )}
        </div>
      )}

      {/* Mobile Segmented Switcher (only shown when Split view has left content) */}
      {hasLeftContent && (
        <div className="lg:hidden mx-2 mt-2 flex items-center bg-white rounded-xl border border-slate-200/80 p-1 gap-1 shrink-0 shadow-2xs">
          <button
            type="button"
            onClick={() => onSetMobileTab('content')}
            className={`flex-1 min-h-[38px] rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              effectiveMobileTab === 'content'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {showPdfOnLeft ? '📄 Đề PDF' : `📖 ${activePartGroup?.label || `Passage ${activePassageId}`}`}
          </button>
          <button
            type="button"
            onClick={() => onSetMobileTab('questions')}
            className={`flex-1 min-h-[38px] rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              effectiveMobileTab === 'questions'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Câu hỏi ({currentSkillAnsweredCount}/{totalSkillCount})
          </button>
          <button
            type="button"
            onClick={() => onSetMobileTab('split')}
            className={`flex-1 min-h-[38px] rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              effectiveMobileTab === 'split'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            ⊞ Chia đôi
          </button>
        </div>
      )}

      {/* MAIN VIEWPORT */}
      <div className="flex-1 min-h-0 relative px-2 md:px-4 py-2 overflow-hidden">
        {hasLeftContent ? (
          <div
            ref={splitContainerRef}
            className="w-full h-full flex flex-col lg:flex-row bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs"
          >
            {/* Left Pane: Passage or PDF */}
            <div
              style={isDesktop ? { width: `${splitPct}%` } : undefined}
              className={`min-h-0 min-w-0 flex flex-col overflow-hidden ${
                effectiveMobileTab === 'split'
                  ? 'w-full flex-[9_9_0%] lg:flex-none lg:h-full border-b lg:border-b-0 border-slate-200/80'
                  : effectiveMobileTab === 'content'
                  ? 'w-full h-full'
                  : 'hidden lg:flex lg:h-full'
              }`}
            >
              {leftPaneInner}
            </div>

            {/* Center Draggable Divider (desktop only) */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Kéo để thay đổi độ rộng khung bài đọc và câu hỏi"
              aria-valuemin={30}
              aria-valuemax={70}
              aria-valuenow={Math.round(splitPct)}
              onPointerDown={handleDividerPointerDown}
              onDoubleClick={() => setSplitPct(50)}
              title="Kéo để đổi tỷ lệ • Nhấp đúp để đặt lại 50/50"
              className={`hidden lg:flex w-3 shrink-0 cursor-col-resize touch-none items-center justify-center border-x border-slate-200/80 select-none transition-colors ${
                isDraggingSplit
                  ? 'bg-blue-50'
                  : 'bg-slate-50 hover:bg-blue-50/70'
              }`}
            >
              <span
                className={`w-7 h-7 -mx-2 z-10 rounded-lg bg-white border shadow-xs flex items-center justify-center text-xs font-bold transition-colors ${
                  isDraggingSplit
                    ? 'border-blue-600 text-blue-600'
                    : 'border-slate-300 text-slate-500'
                }`}
              >
                ↔
              </span>
            </div>

            {/* Right Pane: Active Part Questions */}
            <div
              className={`min-h-0 min-w-0 flex-1 flex flex-col overflow-hidden ${
                effectiveMobileTab === 'split'
                  ? 'w-full flex-[11_11_0%] lg:flex-1 lg:h-full'
                  : effectiveMobileTab === 'questions'
                  ? 'w-full h-full'
                  : 'hidden lg:flex lg:h-full'
              }`}
            >
              {floatingHighlightMenuNode}
              {questionPaneInner}
            </div>
          </div>
        ) : (
          /* Single-Column Centered Viewport (Pure Listening without Passage/PDF) */
          <div className="max-w-4xl mx-auto w-full h-full bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
            {floatingHighlightMenuNode}
            {questionPaneInner}
          </div>
        )}

        {/* Floating Prev / Next Question Arrows */}
        {sortedAllSkillQuestions.length > 0 && (
          <div className="absolute bottom-3 right-3 md:right-6 z-20 flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canGoPrev}
              onClick={() => onNavigateRelative(-1)}
              className="w-10 h-10 md:w-11 md:h-11 rounded-xl bg-white border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-600 disabled:opacity-40 disabled:cursor-not-allowed shadow-md flex items-center justify-center font-bold text-base cursor-pointer transition-all active:scale-95"
              title="Câu trước"
              aria-label="Câu trước"
            >
              ←
            </button>
            <button
              type="button"
              disabled={!canGoNext}
              onClick={() => onNavigateRelative(1)}
              className="w-10 h-10 md:w-11 md:h-11 rounded-xl bg-slate-900 text-white hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed shadow-md flex items-center justify-center font-bold text-base cursor-pointer transition-all active:scale-95"
              title="Câu tiếp theo"
              aria-label="Câu tiếp theo"
            >
              →
            </button>
          </div>
        )}
      </div>

      {/* BOTTOM PART & QUESTION NAVIGATION BAR */}
      <nav
        aria-label="Điều hướng phần thi và câu hỏi"
        className="shrink-0 bg-white border-t border-slate-200/90 shadow-[0_-2px_12px_rgba(15,23,42,0.05)] pb-[env(safe-area-inset-bottom)] z-30"
      >
        <div className="min-h-[56px] flex items-stretch">
          <div
            ref={bottomBarScrollRef}
            className="flex-1 min-w-0 flex items-center gap-2 md:gap-4 px-2.5 md:px-4 py-1.5 overflow-x-auto custom-scrollbar"
          >
            {partGroups.map((group) => {
              const isActivePart = activePartGroup?.id === group.id;
              const isComplete = group.totalCount > 0 && group.answeredCount === group.totalCount;

              if (!isActivePart) {
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => onSelectPassage(group.id, true)}
                    className="shrink-0 px-3 py-2 rounded-xl border border-slate-200/80 bg-slate-50/80 hover:bg-blue-50/60 hover:border-blue-200 flex items-center gap-2 cursor-pointer transition-all"
                  >
                    <span className="text-xs font-bold text-slate-700 whitespace-nowrap">
                      {group.label}
                    </span>
                    <span
                      className={`font-tabular text-[11px] font-bold ${
                        isComplete ? 'text-emerald-600' : 'text-slate-500'
                      }`}
                    >
                      {group.answeredCount}/{group.totalCount}
                    </span>
                  </button>
                );
              }

              return (
                <div key={group.id} className="shrink-0 flex items-center gap-2">
                  <span className="text-xs font-black text-slate-900 whitespace-nowrap pr-1">
                    {group.label}
                  </span>
                  <div className="flex items-center gap-1">
                    {group.questions.map((q) => {
                      const answerKey = `${q.skill}_${q.questionNumber}`;
                      const isAnswered = isQuestionAnswered(answers, q);
                      const isFlagged = !!reviewFlags[answerKey];
                      const isCurrent = activeQuestionNum === q.questionNumber;

                      return (
                        <button
                          key={answerKey}
                          type="button"
                          data-bottom-q={q.questionNumber}
                          onClick={() => onSelectQuestion(q.questionNumber, false)}
                          className={`min-w-[34px] h-9 md:min-w-[32px] md:h-8 rounded-lg flex flex-col items-center justify-center relative font-tabular text-xs font-bold cursor-pointer transition-all ${
                            isCurrent
                              ? 'border-2 border-blue-600 bg-blue-50 text-blue-700 shadow-2xs'
                              : isFlagged
                              ? 'border border-amber-400 bg-amber-50/70 text-slate-900 hover:bg-amber-100/70'
                              : 'border border-slate-200/80 bg-white text-slate-700 hover:border-blue-300'
                          }`}
                          title={`Câu ${q.questionNumber}: ${isAnswered ? 'Đã trả lời' : 'Chưa trả lời'}${isFlagged ? ' (Đánh dấu xem lại)' : ''}`}
                        >
                          <span
                            className={`h-[3px] w-4 rounded-full mb-0.5 ${
                              isFlagged
                                ? 'bg-amber-400'
                                : isAnswered
                                ? 'bg-blue-600'
                                : 'bg-slate-200'
                            }`}
                          />
                          <span className="leading-none">{q.questionNumber}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right-Anchored Submit / Stage CTA */}
          <div className="shrink-0 border-l border-slate-200/80 px-2.5 md:px-3 flex items-center bg-white">
            {showSwitchToReading ? (
              <button
                type="button"
                onClick={onSwitchToReading}
                className="min-h-[40px] px-3 md:px-4 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black shadow-sm transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
              >
                <span className="hidden sm:inline">Sang Reading</span>
                <span>➔</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSubmit(false)}
                disabled={submitting}
                className={`min-w-[44px] min-h-[40px] px-3 md:px-4 text-white rounded-xl text-xs font-black shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  timeLeft <= 0
                    ? 'bg-rose-600 hover:bg-rose-700 animate-pulse'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
                title="Nộp bài thi"
                aria-label="Nộp bài thi"
              >
                <span>✓</span>
                <span className="hidden sm:inline">{submitting ? 'Đang nộp...' : 'Nộp bài'}</span>
              </button>
            )}
          </div>
        </div>
      </nav>
    </div>
  );
}
