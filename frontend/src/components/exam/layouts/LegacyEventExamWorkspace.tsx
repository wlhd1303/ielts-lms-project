import React from 'react';
import {
  parseQuestionData,
  formatPromptBlanks,
  normalizeImageUrl,
  getGoogleDriveFileId,
} from '../../../types/eventExamTypes';
import HighlightableText from '../HighlightableText';
import TextHighlightViewer from '../TextHighlightViewer';
import InteractivePdfViewer from '../../InteractivePdfViewer';
import { isQuestionAnswered, type ExamWorkspaceProps } from './examWorkspaceTypes';

export default function LegacyEventExamWorkspace({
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
  return (
    <div className="h-screen supports-[height:100dvh]:h-[100dvh] flex flex-col font-sans overflow-hidden bg-slate-100 text-slate-800">
      {/* THANH ĐIỀU KHIỂN DÀNH CHO ADMIN */}
      {isAdmin && (
        <div className="bg-slate-900 text-white px-3 md:px-6 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 z-30">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-900 font-black text-[10px] tracking-wider uppercase">
              Admin Mode
            </span>
            <span className="text-slate-300 font-medium text-[11px] hidden sm:inline">
              Bạn đang kiểm thử phòng thi dưới quyền Quản Trị Viên
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onResetMyExam}
              className="px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-lg text-[11px] font-black cursor-pointer shadow-sm transition-all flex items-center gap-1"
            >
              <span>🔄</span>
              <span>Reset Lượt Thi (Làm Lại)</span>
            </button>
          </div>
        </div>
      )}

      {/* HEADER PHÒNG THI */}
      <header className="h-14 bg-white shadow-xs flex items-center justify-between px-3 md:px-6 z-20 shrink-0 border-b border-slate-200/80">
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <button
            type="button"
            onClick={onLeaveRequest}
            className="p-1.5 min-w-[40px] min-h-[40px] bg-slate-50 text-slate-500 hover:bg-rose-50 hover:text-rose-600 rounded-xl transition-all cursor-pointer shrink-0 flex items-center justify-center"
            title="Rời phòng thi"
          >
            ←
          </button>
          <div className="min-w-0">
            <h1 className="text-xs md:text-sm font-black text-slate-900 truncate max-w-[140px] sm:max-w-xs md:max-w-md">
              {examData.eventTitle}
            </h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              {isBoth ? (
                <span
                  className={`text-[9px] md:text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                    currentStage === 'LISTENING'
                      ? 'bg-purple-100 text-purple-800 border border-purple-200'
                      : 'bg-blue-100 text-blue-800 border border-blue-200'
                  }`}
                >
                  {currentStage === 'LISTENING' ? '🎧 Listening (1/2)' : '📖 Reading (2/2)'}
                </span>
              ) : (
                <span className="text-[9px] font-black px-2 py-0.5 rounded uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200/60 shrink-0">
                  {examData.skillType}
                </span>
              )}
              <span className="text-[10px] text-slate-400 font-medium hidden md:inline truncate">
                • {examData.shiftName}
              </span>
            </div>
          </div>
        </div>

        {/* Thanh trạng thái nhanh trên Header */}
        <div className="flex items-center gap-1.5 md:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeLayoutMode('classic')}
            className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0"
            title="Chuyển sang giao diện chuẩn IELTS trên máy tính (2 cột + thanh điều hướng dưới)"
          >
            <span>✨</span>
            <span className="hidden sm:inline">Giao diện mới</span>
          </button>

          <div
            className={`flex items-center gap-1.5 px-2.5 md:px-3 py-1 rounded-xl font-mono text-xs md:text-sm font-black shadow-xs border transition-all ${
              isWarningTime
                ? 'bg-rose-50 text-rose-600 border-rose-200 animate-pulse'
                : 'bg-slate-900 text-white border-slate-800'
            }`}
          >
            <span>⏱️</span>
            <span>{formatSeconds(timeLeft)}</span>
          </div>

          {isBoth && currentStage === 'LISTENING' && timeLeft > 0 ? (
            <button
              onClick={onSwitchToReading}
              className="px-3 md:px-4 py-1.5 bg-purple-600 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-purple-600/20 transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <span className="hidden sm:inline">Nộp Listening & Sang Reading</span>
              <span className="sm:hidden">Sang Reading</span>
              <span>➔</span>
            </button>
          ) : (
            <button
              onClick={() => onSubmit(false)}
              disabled={submitting}
              className={`px-3 md:px-4 py-1.5 text-white rounded-xl text-xs font-black shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50 flex items-center gap-1.5 ${
                timeLeft <= 0
                  ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/30 animate-pulse'
                  : 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/20'
              }`}
            >
              <span>🎓</span>
              <span>{submitting ? 'Đang nộp...' : 'Nộp Bài'}</span>
            </button>
          )}
        </div>
      </header>

      {/* THANH PHÁT AUDIO CHUYÊN NGHIỆP TOÀN CHIỀU RỘNG (KHÔNG BỊ ẨN / RESET KHI CHUYỂN TAB MOBILE) */}
      {activeSkill === 'LISTENING' && (
        <div className="px-3 md:px-6 py-2 bg-slate-900 bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 text-white flex flex-col gap-1.5 shrink-0 border-b border-purple-800 shadow-sm z-20">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className="p-1 bg-purple-500/20 text-purple-300 rounded-md text-xs shrink-0">🎧</span>
              <span className="text-[11px] md:text-xs font-black uppercase tracking-wider text-purple-200 truncate">
                Official Audio Track
              </span>
              <span className="hidden sm:inline text-[10px] font-bold bg-purple-500/30 text-purple-300 px-2 py-0.5 rounded-full border border-purple-400/30">
                IELTS Listening
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Skip -5s / +5s */}
              <button
                type="button"
                onClick={() => onSkipAudio(-5)}
                className="px-2 py-1 bg-white/10 hover:bg-white/20 text-purple-100 rounded-lg text-[10px] font-black transition-colors cursor-pointer"
                title="Tua lại 5 giây"
              >
                ⏪ -5s
              </button>
              <button
                type="button"
                onClick={() => onSkipAudio(5)}
                className="px-2 py-1 bg-white/10 hover:bg-white/20 text-purple-100 rounded-lg text-[10px] font-black transition-colors cursor-pointer"
                title="Tua tới 5 giây"
              >
                +5s ⏩
              </button>

              {/* Playback Speed Toggle */}
              <div className="flex items-center bg-slate-800/80 rounded-lg p-0.5 border border-purple-500/30">
                {[0.75, 1, 1.25].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => onSetPlaybackRate(rate)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-purple-500 text-white shadow-xs'
                        : 'text-purple-200 hover:bg-white/10'
                    }`}
                  >
                    {rate === 1 ? '1.0x' : `${rate}x`}
                  </button>
                ))}
              </div>

              {isBoth && (
                <button
                  type="button"
                  onClick={onSwitchToReading}
                  className="hidden sm:inline-flex px-2.5 py-1 bg-purple-500/30 hover:bg-purple-500/50 text-purple-100 hover:text-white rounded-lg text-[10px] font-bold transition-all border border-purple-400/30 cursor-pointer"
                >
                  Sang Reading ➔
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <audio
              ref={audioRef}
              controls
              autoPlay
              playsInline
              onPlay={() => onSetAudioPlayBlocked(false)}
              onLoadedMetadata={() => {
                if (audioRef.current) {
                  audioRef.current.playbackRate = playbackRate;
                }
              }}
              onCanPlay={() => onSetAudioLoadError(false)}
              onError={() => {
                if (!audioUseProxyFallback && isExternalNonDriveAudio) {
                  onSetAudioUseProxyFallback(true);
                  onSetAudioLoadError(false);
                } else {
                  onSetAudioLoadError(true);
                }
              }}
              className="w-full h-9 rounded-lg outline-none"
              src={resolvedAudioSrc}
            >
              Trình duyệt của bạn không hỗ trợ phát âm thanh.
            </audio>
          </div>

          {audioPlayBlocked && !audioLoadError && (
            <button
              type="button"
              onClick={() => {
                if (audioRef.current) {
                  audioRef.current.playbackRate = playbackRate;
                  audioRef.current.play().then(() => onSetAudioPlayBlocked(false)).catch(() => {});
                }
              }}
              className="w-full min-h-[38px] py-1.5 px-3 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl text-xs font-black shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span>▶️ Bấm để phát âm thanh bài Nghe</span>
            </button>
          )}

          {audioLoadError && (
            <div className="flex items-center justify-between gap-2 bg-rose-950/70 border border-rose-500/50 rounded-xl px-3 py-1.5 text-xs">
              <span className="text-rose-200 font-bold">
                ⚠️ Không thể tải file âm thanh. Vui lòng kiểm tra mạng hoặc tải lại audio.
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
                className="px-3 py-1 bg-rose-500 hover:bg-rose-400 text-white rounded-lg text-[11px] font-black cursor-pointer shrink-0"
              >
                🔄 Tải lại Audio
              </button>
            </div>
          )}
        </div>
      )}

      {/* SEGMENTED TAB SWITCHER CHO MOBILE & TABLET (< LG) */}
      <div className="lg:hidden flex items-center bg-white border-b border-slate-200 px-2 py-1.5 gap-1.5 shrink-0 z-10 shadow-xs">
        <button
          type="button"
          onClick={() => onSetMobileTab('content')}
          className={`flex-1 min-h-[38px] py-1.5 px-1.5 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
            mobileTab === 'content'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span>{activeSkill === 'LISTENING' ? '🎧 Audio' : `📖 Pass ${activePassageId}`}</span>
        </button>
        <button
          type="button"
          onClick={() => onSetMobileTab('questions')}
          className={`flex-1 min-h-[38px] py-1.5 px-1.5 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
            mobileTab === 'questions'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span>📝 Câu hỏi</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
              mobileTab === 'questions' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-700'
            }`}
          >
            {currentSkillAnsweredCount}/40
          </span>
        </button>
        <button
          type="button"
          onClick={() => onSetMobileTab('split')}
          className={`flex-1 min-h-[38px] py-1.5 px-1.5 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
            mobileTab === 'split'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span>📖+📝 Chia đôi</span>
        </button>
        <button
          type="button"
          onClick={() => onSetMobileTab('navigator')}
          className={`flex-1 min-h-[38px] py-1.5 px-1.5 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
            mobileTab === 'navigator'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span>⏱️ Bảng Số</span>
        </button>
      </div>

      {/* BANNER KHÓA BÀI KHI HẾT GIỜ */}
      {isTimeExpired && (
        <div className="bg-amber-50 border-b border-amber-300 px-3 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
          <div className="text-xs font-black text-amber-950 flex items-center gap-2">
            <span>⏰ Đã hết giờ làm bài — Bài làm đã được khóa.</span>
          </div>
          {submitError && (
            <button
              type="button"
              disabled={submitting}
              onClick={onRetrySubmit}
              className="min-h-[36px] px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Đang gửi lại...' : '🔄 Gửi lại bài thi'}
            </button>
          )}
        </div>
      )}

      {/* BANNER LỖI NỘP BÀI + NÚT THỬ LẠI (KHÔNG MẤT ĐÁP ÁN) */}
      {submitError && (
        <div className="bg-rose-50 border-b border-rose-200 px-3 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
          <div className="text-xs font-bold text-rose-800 flex items-center gap-2">
            <span>⚠️</span>
            <span>{submitError}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onRetrySubmit}
              className="min-h-[36px] px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Đang thử lại...' : '🔄 Thử Nộp Bài Lại'}
            </button>
            <button
              type="button"
              onClick={onDismissSubmitError}
              className="px-2 py-1 text-rose-600 hover:bg-rose-100 rounded-lg text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* WORKSPACE 3 CỘT CHUẨN THI MÁY (DESKTOP: 3 PANES; MOBILE: SEGMENTED SWITCHER) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative p-2 md:p-3 gap-2 md:gap-3">
        {/* CỘT 1 (TRÁI): ĐỀ THI (PDF / BÀI ĐỌC / BÀI NGHE / MAP / DIAGRAM) */}
        <div
          className={`w-full lg:w-[44%] xl:w-[46%] min-h-0 flex flex-col overflow-hidden relative bg-white rounded-2xl md:rounded-3xl border border-slate-200/80 shadow-xs ${
            mobileTab === 'split'
              ? 'flex-[9_9_0%] lg:flex-none lg:h-full flex'
              : mobileTab === 'content'
              ? 'h-full lg:h-full flex'
              : 'hidden lg:flex lg:h-full'
          }`}
        >
          {/* THANH HEADER ĐIỀU KHIỂN ĐỀ THI: CHỌN PART / PASSAGE HOẶC CHUYỂN ĐỔI PDF */}
          <div className="p-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
              {(activeSkill === 'LISTENING' ? [1, 2, 3, 4] : [1, 2, 3]).map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => {
                    onSelectPassage(num, false);
                    onSetLeftTab('passage');
                    if (activeSkill === 'LISTENING') {
                      const firstQ = (num - 1) * 10 + 1;
                      const targetEl =
                        document.getElementById(`listening_part_header_${num}`) ||
                        document.getElementById(`q_box_LISTENING_${firstQ}`);
                      if (targetEl) {
                        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }
                    }
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
                    activePassageId === num && leftTab === 'passage'
                      ? activeSkill === 'LISTENING'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {activeSkill === 'LISTENING' ? `Part ${num}` : `Passage ${num}`}
                </button>
              ))}
            </div>

            {examData.pdfUrl && (
              <button
                type="button"
                onClick={() => onSetLeftTab(leftTab === 'pdf' ? 'passage' : 'pdf')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-all border cursor-pointer flex items-center gap-1.5 ${
                  leftTab === 'pdf'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50 font-black'
                }`}
              >
                <span>{leftTab === 'pdf' ? '📝 Xem Đề Văn Bản' : '📄 Xem PDF Đề Thi'}</span>
              </button>
            )}
          </div>

          {/* VÙNG HIỂN THỊ NỘI DUNG ĐỀ THI: PDF HOẶC VĂN BẢN / HÌNH ẢNH MAP */}
          <div className="flex-1 min-h-0 overflow-hidden relative">
            {leftTab === 'pdf' && examData.pdfUrl ? (
              <div className="w-full h-full overflow-hidden">
                <InteractivePdfViewer pdfUrl={examData.pdfUrl} storageKey={pdfHighlightKey} />
              </div>
            ) : currentPassage &&
              (currentPassage.content ||
                currentPassage.imageUrl ||
                currentPassage.title ||
                currentPassage.instruction) ? (
              <TextHighlightViewer
                variant="legacy"
                content={currentPassage.content}
                title={currentPassage.title}
                instruction={currentPassage.instruction}
                imageUrl={currentPassage.imageUrl}
                storageKey={getTextHighlightKey(activeSkill, activePassageId)}
                onImageClick={onPreviewImage}
              />
            ) : examData.pdfUrl ? (
              <div className="w-full h-full overflow-hidden">
                <InteractivePdfViewer pdfUrl={examData.pdfUrl} storageKey={pdfHighlightKey} />
              </div>
            ) : (
              <div className="w-full h-full p-6 flex flex-col justify-between overflow-y-auto custom-scrollbar">
                <div className="space-y-4">
                  <div className="p-5 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl border border-blue-200/80 space-y-2 text-center">
                    <span className="text-3xl">🎧</span>
                    <h4 className="font-black text-slate-800 text-sm">
                      {activeSkill === 'LISTENING'
                        ? 'IELTS Academic Listening'
                        : 'IELTS Academic Reading'}
                    </h4>
                    <p className="text-xs text-slate-500 font-medium">
                      {activeSkill === 'LISTENING'
                        ? 'Đề thi đã sẵn sàng. Bạn hãy lắng nghe đoạn ghi âm và trả lời 40 câu hỏi ở cột bên phải.'
                        : 'Chưa có nội dung văn bản cho phần đọc này.'}
                    </p>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-2 text-xs text-slate-600">
                    <h4 className="font-black text-slate-800 flex items-center gap-1.5">
                      <span>📋</span> Hướng Dẫn Thí Sinh:
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-4 text-slate-600 leading-relaxed font-medium text-[11px]">
                      <li>Bạn có 40 câu hỏi ở cột câu hỏi bên phải.</li>
                      <li>Chọn hoặc điền đáp án trực tiếp vào ô tương ứng cho từng câu.</li>
                      {activeSkill === 'LISTENING' && isBoth && (
                        <li>
                          Sau khi hoàn thành phần Listening, bấm{' '}
                          <strong className="text-purple-700">"Sang Reading ➔"</strong> để làm tiếp
                          phần Đọc.
                        </li>
                      )}
                      <li>Có thể click vào số thứ tự câu hỏi ở bảng bên phải để di chuyển nhanh.</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* CỘT 2 (GIỮA): PHIẾU CÂU HỎI (QUESTION SHEET CUỘN DỌC, CÓ XUỐNG DÒNG, BADGE TRÒN & ẢNH MAP) */}
        <div
          className={`w-full lg:w-[32%] xl:w-[33%] min-h-0 flex flex-col bg-white rounded-2xl md:rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs ${
            mobileTab === 'split'
              ? 'flex-[11_11_0%] lg:flex-none lg:h-full flex'
              : mobileTab === 'questions'
              ? 'h-full lg:h-full flex'
              : 'hidden lg:flex lg:h-full'
          }`}
        >
          {/* Header Phiếu câu hỏi */}
          <div className="px-3 md:px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider">
                {activeSkill === 'LISTENING' ? '🎧 Phiếu Listening' : '📖 Phiếu Reading'}
              </span>
              <span className="text-[10px] bg-blue-500/30 text-blue-300 font-bold px-2 py-0.5 rounded-full border border-blue-400/30">
                {currentSkillAnsweredCount}/40 câu
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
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
                  className="text-[11px] font-black px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg shadow-xs cursor-pointer flex items-center gap-1"
                  title="Highlight đoạn văn bản đã bôi đen (Ctrl+H)"
                >
                  <span>🖍️ Highlight đoạn đã chọn</span>
                </button>
              )}
              {totalQuestionHighlights > 0 && (
                <button
                  type="button"
                  onClick={onClearAllQuestionHighlights}
                  className="text-[10px] font-bold px-2 py-1 bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-400/30 rounded-lg cursor-pointer transition-colors"
                  title="Xóa tất cả highlight trên phiếu câu hỏi"
                >
                  Xóa HL ({totalQuestionHighlights})
                </button>
              )}
              <span className="text-[10px] bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded font-bold hidden xl:inline-flex items-center gap-1">
                <span>🖍️</span>
                <span>Ctrl+H</span>
              </span>
              <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${saveBadgeMeta.badgeClass}`}>
                {saveBadgeMeta.label}
              </span>
            </div>
          </div>

          {/* Floating Highlight Toolbar cho câu hỏi */}
          {questionFloatingMenu.visible && (
            <div
              ref={floatingToolbarRef}
              style={{
                left: `${Math.min(window.innerWidth - 160, Math.max(160, questionFloatingMenu.x))}px`,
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
              className="fixed z-50 -translate-x-1/2 flex items-center gap-1 bg-slate-900/95 backdrop-blur-md text-white px-2 py-1 rounded-xl shadow-2xl border border-slate-700 text-xs animate-in fade-in zoom-in-95 duration-150"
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
                <span>🖍️</span>
                <span>Highlight Câu Hỏi (Ctrl+H)</span>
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
                className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                title="Đóng"
              >
                ✕
              </button>
            </div>
          )}

          {/* Danh sách 40 câu hỏi cuộn dọc */}
          <div
            ref={questionSheetRef}
            onTouchEnd={onQuestionTouchEnd}
            className="flex-1 min-h-0 p-3 md:p-4 overflow-y-auto custom-scrollbar space-y-3 bg-slate-50/50 relative select-text"
          >
            {currentSkillQuestions.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs font-medium">
                Chưa có câu hỏi nào được khai báo cho phần thi này.
              </div>
            ) : (
              (() => {
                const renderedGroupIds = new Set<string>();
                const renderedParts = new Set<number>();
                const PART_LABELS: Record<number, string> = {
                  1: 'PART 1 • Câu 1–10',
                  2: 'PART 2 • Câu 11–20',
                  3: 'PART 3 • Câu 21–30',
                  4: 'PART 4 • Câu 31–40',
                };
                const renderPartDivider = (partNum: number) => {
                  if (activeSkill !== 'LISTENING' || renderedParts.has(partNum)) return null;
                  renderedParts.add(partNum);
                  return (
                    <div
                      id={`listening_part_header_${partNum}`}
                      className="flex items-center gap-2 pt-1 pb-0.5"
                    >
                      <span className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-900 border border-purple-200 text-[10px] font-black uppercase tracking-wider shrink-0">
                        {PART_LABELS[partNum]}
                      </span>
                      <div className="flex-1 h-px bg-purple-200/70" />
                    </div>
                  );
                };

                return currentSkillQuestions.map((q) => {
                  const answerKey = `${q.skill}_${q.questionNumber}`;
                  const val =
                    answers[answerKey] !== undefined
                      ? answers[answerKey]
                      : answers[String(q.questionNumber)] || '';
                  const isActive = activeQuestionNum === q.questionNumber;
                  const isFlagged = !!reviewFlags[answerKey];
                  const parsedQ = parseQuestionData(q.questionText);
                  const partNum =
                    q.questionNumber <= 10
                      ? 1
                      : q.questionNumber <= 20
                      ? 2
                      : q.questionNumber <= 30
                      ? 3
                      : 4;

                  if (parsedQ.groupId) {
                    const groupQuestions = currentSkillQuestions.filter(
                      (gq) => parseQuestionData(gq.questionText).groupId === parsedQ.groupId
                    );
                    if (groupQuestions.length >= 2) {
                      if (renderedGroupIds.has(parsedQ.groupId)) {
                        return null;
                      }
                      renderedGroupIds.add(parsedQ.groupId);
                      const partDivider = renderPartDivider(partNum);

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
                      const selectedLetters = slotKeys
                        .map((sk, i) => {
                          const sv =
                            answers[sk] !== undefined
                              ? answers[sk]
                              : answers[String(groupQuestions[i].questionNumber)] || '';
                          return sv.trim().toUpperCase();
                        })
                        .filter(Boolean);

                      const toggleGroupLetter = (letter: string) => {
                        if (isTimeExpired || submitting) return;
                        const existingIdx = slotKeys.findIndex((sk, i) => {
                          const sv =
                            answers[sk] !== undefined
                              ? answers[sk]
                              : answers[String(groupQuestions[i].questionNumber)] || '';
                          return sv.trim().toUpperCase() === letter;
                        });
                        if (existingIdx !== -1) {
                          onAnswerChange(slotKeys[existingIdx], '');
                          return;
                        }
                        const emptyIdx = slotKeys.findIndex((sk, i) => {
                          const sv =
                            answers[sk] !== undefined
                              ? answers[sk]
                              : answers[String(groupQuestions[i].questionNumber)] || '';
                          return !sv.trim();
                        });
                        if (emptyIdx !== -1) {
                          onAnswerChange(slotKeys[emptyIdx], letter);
                        }
                      };

                      const groupPromptId = `group_${parsedQ.groupId}_prompt`;
                      const groupPromptText =
                        formatPromptBlanks(parsedQ.prompt) ||
                        `Câu ${groupQuestions[0].questionNumber}–${groupQuestions[groupQuestions.length - 1].questionNumber}: Chọn ${groupQuestions.length} đáp án đúng`;

                      return (
                        <React.Fragment key={`group_${parsedQ.groupId}`}>
                          {partDivider}
                          <div
                            className={`p-3.5 bg-white rounded-2xl border transition-all space-y-3 ${
                              isGroupActive
                                ? 'border-purple-500 ring-2 ring-purple-100 shadow-sm'
                                : 'border-purple-200 shadow-2xs'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div className="flex items-start gap-2.5">
                                <div className="flex items-center gap-1 shrink-0 mt-0.5 flex-wrap">
                                  {groupQuestions.map((gq) => (
                                    <span
                                      key={gq.questionNumber}
                                      className="w-6 h-6 rounded-full bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black"
                                    >
                                      {gq.questionNumber}
                                    </span>
                                  ))}
                                </div>
                                <div>
                                  <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 mb-1">
                                    🔀 Chọn {groupQuestions.length} đáp án (Không phân biệt thứ tự)
                                  </span>
                                  <div className="text-xs md:text-sm font-bold text-slate-900 leading-relaxed whitespace-pre-line">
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
                              <div className="my-2 p-2 bg-slate-50 border border-slate-200 rounded-xl inline-block">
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
                                        const sel = window.getSelection();
                                        if (
                                          sel &&
                                          !sel.isCollapsed &&
                                          sel.rangeCount > 0 &&
                                          sel.toString().trim().length > 0
                                        ) {
                                          const range = sel.getRangeAt(0);
                                          if (
                                            e.currentTarget.contains(range.commonAncestorContainer) ||
                                            range.intersectsNode(e.currentTarget)
                                          ) {
                                            e.preventDefault();
                                          }
                                        }
                                      }}
                                      className={`relative flex items-start gap-2.5 p-2.5 min-h-[44px] rounded-xl border transition-all ${
                                        isTimeExpired || submitting
                                          ? 'opacity-60 cursor-not-allowed'
                                          : 'cursor-pointer'
                                      } ${
                                        isSelected
                                          ? 'bg-purple-50 border-purple-500 shadow-2xs ring-1 ring-purple-400'
                                          : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        className="sr-only"
                                        checked={isSelected}
                                        disabled={isTimeExpired || submitting}
                                        onChange={() => toggleGroupLetter(optKey)}
                                      />
                                      <div
                                        className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-black transition-all select-none ${
                                          isSelected
                                            ? 'border-purple-600 bg-purple-600 text-white'
                                            : 'border-slate-300 bg-white'
                                        }`}
                                      >
                                        {isSelected ? '✓' : ''}
                                      </div>
                                      <div className="flex-1 text-xs text-slate-800 leading-relaxed select-text">
                                        <strong className="mr-1.5 font-bold">{optKey}.</strong>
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
                                        disabled={isTimeExpired || submitting}
                                        onClick={() => toggleGroupLetter(optKey)}
                                        className={`min-w-[40px] min-h-[40px] px-2.5 rounded-xl text-xs font-black transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                                          isSelected
                                            ? 'bg-purple-600 text-white shadow-sm ring-2 ring-purple-200'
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

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                              {groupQuestions.map((gq) => {
                                const gKey = `${gq.skill}_${gq.questionNumber}`;
                                const gVal =
                                  answers[gKey] !== undefined
                                    ? answers[gKey]
                                    : answers[String(gq.questionNumber)] || '';
                                return (
                                  <div
                                    key={gKey}
                                    id={`q_box_${gKey}`}
                                    className="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-200"
                                  >
                                    <span className="text-[11px] font-black text-purple-800 pl-1 shrink-0">
                                      Câu {gq.questionNumber}:
                                    </span>
                                    <input
                                      type="text"
                                      value={gVal}
                                      placeholder="..."
                                      disabled={isTimeExpired || submitting}
                                      readOnly={isTimeExpired || submitting}
                                      autoComplete="off"
                                      autoCorrect="off"
                                      autoCapitalize="off"
                                      spellCheck={false}
                                      enterKeyHint="next"
                                      onFocus={() => onSelectQuestion(gq.questionNumber, false)}
                                      onChange={(e) => onAnswerChange(gKey, e.target.value)}
                                      className="w-full px-2 py-1 text-base lg:text-xs font-black text-slate-900 bg-white border border-slate-200 rounded-lg outline-none focus:border-purple-600 text-center disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    }
                  }

                  const partDivider = renderPartDivider(partNum);
                  const promptItemId = `${answerKey}_prompt`;
                  const promptText =
                    formatPromptBlanks(parsedQ.prompt) || `Câu hỏi số ${q.questionNumber}`;

                  return (
                    <React.Fragment key={answerKey}>
                      {partDivider}
                      <div
                        id={`q_box_${answerKey}`}
                        onClick={() => onSelectQuestion(q.questionNumber, false)}
                        className={`p-3.5 bg-white rounded-2xl border transition-all ${
                          isActive
                            ? 'border-blue-500 ring-2 ring-blue-100 shadow-sm'
                            : 'border-slate-200/90 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-xs font-black shrink-0 mt-0.5">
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
                                    ? 'YES / NO / NOT GIVEN (Theo quan điểm tác giả)'
                                    : 'TRUE / FALSE / NOT GIVEN (So với thông tin bài đọc)'}
                                </span>
                              )}
                              <div className="text-xs md:text-sm font-bold text-slate-900 leading-relaxed whitespace-pre-line">
                                <HighlightableText
                                  itemId={promptItemId}
                                  text={promptText}
                                  ranges={questionHighlights[promptItemId]}
                                  onRemoveRange={onRemoveQuestionHighlight}
                                />
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFlag(answerKey);
                            }}
                            className={`p-1 px-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer shrink-0 ${
                              isFlagged
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                            }`}
                            title={isFlagged ? 'Bỏ cờ review' : 'Gắn cờ review'}
                          >
                            {isFlagged ? '🚩 Review' : '🏳️'}
                          </button>
                        </div>

                        {parsedQ.imageUrl && (
                          <div className="my-2.5 p-2 bg-slate-50 border border-slate-200 rounded-xl inline-block">
                            <img
                              src={normalizeImageUrl(parsedQ.imageUrl)}
                              alt={`Minh họa câu ${q.questionNumber}`}
                              className="max-h-56 max-w-full rounded-lg object-contain cursor-zoom-in hover:opacity-95 bg-slate-100"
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
                            <span
                              className="text-[10px] text-blue-600 font-bold mt-1 block text-center cursor-pointer hover:underline"
                              onClick={() => onPreviewImage(normalizeImageUrl(parsedQ.imageUrl!))}
                            >
                              🔍 Nhấp để phóng to bản đồ/sơ đồ
                            </span>
                          </div>
                        )}

                        <div className="pt-2.5">
                          {parsedQ.type === 'MULTIPLE_CHOICE' ? (
                            <div className="space-y-1.5">
                              {(() => {
                                const mcKeys: string[] =
                                  parsedQ.optionLetters && parsedQ.optionLetters.length > 0
                                    ? parsedQ.optionLetters
                                    : parsedQ.options && Object.keys(parsedQ.options).length > 0
                                    ? Object.keys(parsedQ.options)
                                    : ['A', 'B', 'C', 'D'];
                                return mcKeys.map((optKey) => {
                                  const optText =
                                    parsedQ.options?.[optKey] || `Lựa chọn ${optKey}`;
                                  const optItemId = `${answerKey}_opt_${optKey}`;
                                  const isSelected =
                                    (val || '').trim().toUpperCase() === optKey.toUpperCase();
                                  return (
                                    <label
                                      key={optKey}
                                      onClick={(e) => {
                                        const sel = window.getSelection();
                                        if (
                                          sel &&
                                          !sel.isCollapsed &&
                                          sel.rangeCount > 0 &&
                                          sel.toString().trim().length > 0
                                        ) {
                                          const range = sel.getRangeAt(0);
                                          if (
                                            e.currentTarget.contains(range.commonAncestorContainer) ||
                                            range.intersectsNode(e.currentTarget)
                                          ) {
                                            e.preventDefault();
                                          }
                                        }
                                      }}
                                      className={`relative flex items-start gap-2.5 p-2.5 min-h-[44px] rounded-xl border transition-all ${
                                        isTimeExpired || submitting
                                          ? 'opacity-60 cursor-not-allowed'
                                          : 'cursor-pointer'
                                      } ${
                                        isSelected
                                          ? 'bg-blue-50 border-blue-500 shadow-2xs ring-1 ring-blue-400'
                                          : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                                      }`}
                                    >
                                      <input
                                        type="radio"
                                        name={`mc_${answerKey}`}
                                        className="sr-only"
                                        checked={isSelected}
                                        disabled={isTimeExpired || submitting}
                                        onChange={() => onAnswerChange(answerKey, optKey)}
                                      />
                                      <div
                                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 text-[9px] font-bold transition-all select-none ${
                                          isSelected
                                            ? 'border-blue-600 bg-blue-600 text-white'
                                            : 'border-slate-300 bg-white'
                                        }`}
                                      >
                                        {isSelected && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                        )}
                                      </div>
                                      <div className="flex-1 text-xs text-slate-800 leading-relaxed select-text">
                                        <strong className="mr-1.5 font-bold">{optKey}.</strong>
                                        <HighlightableText
                                          itemId={optItemId}
                                          text={optText}
                                          ranges={questionHighlights[optItemId]}
                                          onRemoveRange={onRemoveQuestionHighlight}
                                        />
                                      </div>
                                    </label>
                                  );
                                });
                              })()}
                            </div>
                          ) : parsedQ.type === 'MULTI_SELECT' ? (
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-1.5">
                                {(parsedQ.optionLetters && parsedQ.optionLetters.length > 0
                                  ? parsedQ.optionLetters
                                  : ['A', 'B', 'C', 'D', 'E', 'F']
                                ).map((optKey) => {
                                  const currentTokens = (val || '')
                                    .toUpperCase()
                                    .split(/[,&+;\s]+/)
                                    .filter(Boolean);
                                  const isSelected = currentTokens.includes(optKey);
                                  return (
                                    <button
                                      key={optKey}
                                      type="button"
                                      disabled={isTimeExpired || submitting}
                                      onClick={() => {
                                        if (isTimeExpired || submitting) return;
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
                                          ? 'bg-purple-600 text-white shadow-xs'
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
                                placeholder="Hoặc nhập nhiều đáp án (VD: A, B, C)..."
                                value={val}
                                disabled={isTimeExpired || submitting}
                                readOnly={isTimeExpired || submitting}
                                autoComplete="off"
                                autoCorrect="off"
                                autoCapitalize="off"
                                spellCheck={false}
                                enterKeyHint="next"
                                onChange={(e) => onAnswerChange(answerKey, e.target.value)}
                                onFocus={() => onSelectQuestion(q.questionNumber, false)}
                                className="w-full px-3 py-2 text-base lg:text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-purple-600 transition-all disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                              />
                            </div>
                          ) : parsedQ.type === 'TFNG' || parsedQ.type === 'YNNG' ? (
                            <div className="flex flex-wrap gap-2">
                              {(parsedQ.type === 'YNNG'
                                ? ['YES', 'NO', 'NOT GIVEN']
                                : ['TRUE', 'FALSE', 'NOT GIVEN']
                              ).map((choice) => {
                                const isSelected =
                                  (val || '').trim().toUpperCase() === choice;
                                return (
                                  <button
                                    type="button"
                                    key={choice}
                                    disabled={isTimeExpired || submitting}
                                    onClick={() => onAnswerChange(answerKey, choice)}
                                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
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
                              placeholder="Nhập câu trả lời của bạn..."
                              value={val}
                              disabled={isTimeExpired || submitting}
                              readOnly={isTimeExpired || submitting}
                              autoComplete="off"
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              enterKeyHint="next"
                              onChange={(e) => onAnswerChange(answerKey, e.target.value)}
                              onFocus={() => onSelectQuestion(q.questionNumber, false)}
                              className="w-full px-3 py-2 text-base lg:text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-600 transition-all disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                            />
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                });
              })()
            )}
          </div>
        </div>

        {/* CỘT 3 (PHẢI): ĐỒNG HỒ, NỘP BÀI & BẢNG ĐIỀU HƯỚNG CÂU HỎI THEO PASSAGE */}
        <div
          className={`w-full lg:w-[24%] xl:w-[21%] h-full min-h-0 flex flex-col bg-white rounded-2xl md:rounded-3xl border border-slate-200/80 p-3 md:p-4 shadow-xs overflow-hidden shrink-0 ${
            mobileTab === 'navigator' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* ĐỒNG HỒ & NÚT NỘP BÀI */}
          <div className="pb-3 border-b border-slate-100 space-y-2.5 shrink-0">
            <div>
              <span className="text-[11px] font-bold text-slate-400 block mb-0.5">
                Thời gian còn lại:
              </span>
              <span
                className={`font-mono text-2xl md:text-3xl font-black block tracking-wider ${
                  isWarningTime ? 'text-rose-600 animate-pulse' : 'text-slate-900'
                }`}
              >
                {formatSeconds(timeLeft)}
              </span>
            </div>

            {isBoth && currentStage === 'LISTENING' && timeLeft > 0 ? (
              <button
                onClick={onSwitchToReading}
                className="w-full min-h-[44px] py-2.5 bg-purple-600 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-purple-600/20 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Nộp Listening & Sang Reading</span>
                <span>➔</span>
              </button>
            ) : (
              <button
                onClick={() => onSubmit(false)}
                disabled={submitting}
                className={`w-full min-h-[44px] py-2.5 text-white rounded-xl text-xs font-black shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 ${
                  timeLeft <= 0
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/30 animate-pulse'
                    : 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/20'
                }`}
              >
                <span>🎓 {submitting ? 'ĐANG NỘP BÀI...' : 'NỘP BÀI'}</span>
              </button>
            )}

            <div className="space-y-1 text-[10px] text-slate-500 pt-1">
              <div className={`flex items-center justify-between font-bold ${saveBadgeMeta.textClass}`}>
                <span>Tự động lưu bài (2 tầng)</span>
                <span className="text-[9px] font-mono">{saveBadgeMeta.label}</span>
              </div>
              <p className="text-[10px] text-amber-700 font-medium">
                💡 Bạn có thể gắn cờ trên câu hỏi để nhớ xem lại trước khi nộp.
              </p>
            </div>
          </div>

          {/* BẢNG ĐIỀU HƯỚNG 40 CÂU HỎI THEO PASSAGE / PART */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pt-3 space-y-3.5">
            {(activeSkill === 'LISTENING'
              ? [
                  { passageNum: 1, label: 'Part 1', range: [1, 10] as const },
                  { passageNum: 2, label: 'Part 2', range: [11, 20] as const },
                  { passageNum: 3, label: 'Part 3', range: [21, 30] as const },
                  { passageNum: 4, label: 'Part 4', range: [31, 40] as const },
                ]
              : [
                  { passageNum: 1, label: 'Passage 1', range: [1, 13] as const },
                  { passageNum: 2, label: 'Passage 2', range: [14, 26] as const },
                  { passageNum: 3, label: 'Passage 3', range: [27, 40] as const },
                ]
            ).map((grp) => {
              const grpQuestions = currentSkillQuestions.filter(
                (q) => q.questionNumber >= grp.range[0] && q.questionNumber <= grp.range[1]
              );
              if (grpQuestions.length === 0) return null;

              return (
                <div key={grp.passageNum} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-black text-slate-800">
                    <span>{grp.label}</span>
                    <span className="text-[9px] font-bold text-slate-400">
                      (Câu {grp.range[0]} - {grp.range[1]})
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    {grpQuestions.map((q) => {
                      const answerKey = `${q.skill}_${q.questionNumber}`;
                      const isFilled = isQuestionAnswered(answers, q);
                      const isActive = activeQuestionNum === q.questionNumber;
                      const isFlagged = !!reviewFlags[answerKey];

                      return (
                        <button
                          key={answerKey}
                          type="button"
                          onClick={() => onSelectQuestion(q.questionNumber, false)}
                          className={`relative min-h-[36px] lg:h-7 rounded-lg text-[11px] font-black transition-all cursor-pointer flex items-center justify-center ${
                            isActive
                              ? 'bg-blue-600 text-white ring-2 ring-blue-300 shadow-sm scale-105'
                              : isFlagged
                              ? 'bg-amber-100 text-amber-900 border border-amber-400 font-extrabold'
                              : isFilled
                              ? 'bg-blue-50 text-blue-800 border border-blue-300 font-extrabold'
                              : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-400'
                          }`}
                          title={`Câu ${q.questionNumber}: ${isFilled ? 'Đã làm' : 'Chưa làm'}${isFlagged ? ' (Đã gắn cờ review)' : ''}`}
                        >
                          {q.questionNumber}
                          {isFlagged && (
                            <span className="absolute -top-1 -right-1 text-[8px]">🚩</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
