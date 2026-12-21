import React, { useState, useEffect, useMemo, useRef } from 'react';
import { bookingService, type ExamSubmissionResult } from '../../services/bookingService';
import {
  downloadCombinedAnswerSheetPdf,
  downloadExamAudioFile,
  downloadExamPaperPdfFile,
  exportAnswerSheetCsv,
  extractPdfDownloadError,
} from '../../utils/answerSheetExport';
import {
  AlertTriangleIcon,
  AwardIcon,
  BookOpenIcon,
  CheckCircleIcon,
  CloseIcon,
  DownloadIcon,
  FileTextIcon,
  HeadphonesIcon,
  RefreshIcon,
  XCircleIcon,
} from '../../components/admin/exam/ExamIcons';

interface StudentExamDetailModalProps {
  registrationId: number;
  onClose: () => void;
}

export default function StudentExamDetailModal({
  registrationId,
  onClose,
}: StudentExamDetailModalProps) {
  const [detail, setDetail] = useState<ExamSubmissionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [regrading, setRegrading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState<'exam' | 'answer' | 'audio' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [answerFilter, setAnswerFilter] = useState<'ALL' | 'CORRECT' | 'WRONG'>('ALL');
  const [activeSkillFilter, setActiveSkillFilter] = useState<string>('ALL');

  const fetchDetail = async () => {
    try {
      setLoading(true);
      const data = await bookingService.getRegistrationExamDetailAdmin(registrationId);
      setDetail(data);
    } catch (err) {
      console.error('Lỗi khi tải chi tiết bài làm:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [registrationId]);

  const handleRegradeEvent = async () => {
    if (!detail?.eventId) return;
    try {
      setRegrading(true);
      await bookingService.regradeAllAdmin(detail.eventId);
      await fetchDetail();
    } catch (err) {
      console.error('Lỗi khi chấm lại bài thi:', err);
      alert('Không thể chấm lại bài thi lúc này.');
    } finally {
      setRegrading(false);
    }
  };

  const handleDownloadPdf = async (type: 'exam' | 'answer' | 'audio') => {
    if (!detail || downloadingPdf) return;
    try {
      setDownloadError(null);
      setDownloadingPdf(type);
      if (type === 'exam') {
        await downloadExamPaperPdfFile(detail);
      } else if (type === 'audio') {
        await downloadExamAudioFile(detail);
      } else {
        await downloadCombinedAnswerSheetPdf(detail);
      }
    } catch (err: any) {
      const msg = await extractPdfDownloadError(
        err,
        type === 'audio' ? 'Không thể tải tệp âm thanh (Audio) lúc này.' : 'Không thể tải file PDF lúc này.'
      );
      setDownloadError(msg);
    } finally {
      setDownloadingPdf(null);
    }
  };

  const scrollTimersRef = useRef<{ outer?: number; inner?: number }>({});

  useEffect(() => {
    const timers = scrollTimersRef.current;
    return () => {
      if (timers.outer !== undefined) window.clearTimeout(timers.outer);
      if (timers.inner !== undefined) window.clearTimeout(timers.inner);
    };
  }, []);

  const reviewDetails = useMemo(() => detail?.reviewDetails ?? [], [detail]);

  const skillSet = useMemo(() => {
    const s = new Set<string>();
    reviewDetails.forEach((q) => {
      if (q.skill) s.add(q.skill);
    });
    return Array.from(s);
  }, [reviewDetails]);

  const summary = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    reviewDetails.forEach((q) => {
      const isOk = Boolean(q.isCorrect ?? (q as any).correct);
      if (isOk) correct++;
      else wrong++;
    });
    return { total: reviewDetails.length, correct, wrong };
  }, [reviewDetails]);

  const filteredDetails = useMemo(() => {
    return reviewDetails.filter((q) => {
      if (activeSkillFilter !== 'ALL' && q.skill !== activeSkillFilter) return false;
      const isOk = Boolean(q.isCorrect ?? (q as any).correct);
      if (answerFilter === 'CORRECT' && !isOk) return false;
      if (answerFilter === 'WRONG' && isOk) return false;
      return true;
    });
  }, [reviewDetails, activeSkillFilter, answerFilter]);

  const scrollToQuestion = (skill: string, num: number) => {
    if (scrollTimersRef.current.outer !== undefined) {
      window.clearTimeout(scrollTimersRef.current.outer);
    }
    if (scrollTimersRef.current.inner !== undefined) {
      window.clearTimeout(scrollTimersRef.current.inner);
    }
    setAnswerFilter('ALL');
    setActiveSkillFilter('ALL');
    scrollTimersRef.current.outer = window.setTimeout(() => {
      const el = document.getElementById(`review_q_${skill}_${num}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('ring-2', 'ring-[#B46212]');
        scrollTimersRef.current.inner = window.setTimeout(
          () => el.classList.remove('ring-2', 'ring-[#B46212]'),
          1400
        );
      }
    }, 30);
  };

  return (
    <div className="editorial-scope fixed inset-0 z-50 bg-[#16243D]/60 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 animate-fadeIn">
      <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-3xl border border-[#E5DFD3] shadow-2xl flex flex-col overflow-hidden animate-scaleUp">
        {/* Header */}
        <div className="px-6 py-4 bg-[#FAF8F4] border-b border-[#EAE4D9] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#16243D] text-[#E3B86A] flex items-center justify-center shrink-0">
              <FileTextIcon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-editorial text-lg font-bold text-[#16243D] leading-tight">
                Chi Tiết Bài Làm Thí Sinh
              </h3>
              {detail && (
                <p className="text-xs text-[#5C6470] font-medium mt-0.5 truncate">
                  <strong className="text-[#16243D]">{detail.studentName}</strong> · {detail.eventTitle} ({detail.shiftName})
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#EFEAE0] hover:bg-[#E2DBCD] text-[#5C6470] hover:text-[#16243D] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 md:p-7 space-y-6 custom-scrollbar bg-[#FCFBF8]">
          {loading ? (
            <div className="py-20 text-center text-xs text-[#646B78] font-semibold inline-flex items-center justify-center gap-2 w-full">
              <span className="w-4 h-4 rounded-full border-2 border-[#16243D] border-t-transparent animate-spin" />
              Đang tải chi tiết bài thi...
            </div>
          ) : !detail ? (
            <div className="py-12 text-center text-[#7A818E] text-xs">
              Không tìm thấy dữ liệu bài thi.
            </div>
          ) : (
            <>
              {/* Score Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {detail.scoreListening !== null && detail.scoreListening !== undefined && (
                  <div className="editorial-card rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#146C53]">
                      <span className="inline-flex items-center gap-1.5">
                        <HeadphonesIcon className="w-3.5 h-3.5" />
                        Listening
                      </span>
                      <span className="font-tabular text-[#646B78]">
                        {detail.listeningCorrectCount || 0}/40
                      </span>
                    </div>
                    <div className="font-editorial font-tabular text-4xl font-bold text-[#146C53] leading-none">
                      {detail.scoreListening.toFixed(1)}
                    </div>
                    <div className="h-1.5 rounded-full bg-[#EFEAE0] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#146C53] transition-all duration-500"
                        style={{ width: `${Math.min(100, ((detail.listeningCorrectCount || 0) / 40) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {detail.scoreReading !== null && detail.scoreReading !== undefined && (
                  <div className="editorial-card rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#1E4D8C]">
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpenIcon className="w-3.5 h-3.5" />
                        Reading
                      </span>
                      <span className="font-tabular text-[#646B78]">
                        {detail.readingCorrectCount || 0}/40
                      </span>
                    </div>
                    <div className="font-editorial font-tabular text-4xl font-bold text-[#1E4D8C] leading-none">
                      {detail.scoreReading.toFixed(1)}
                    </div>
                    <div className="h-1.5 rounded-full bg-[#EFEAE0] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1E4D8C] transition-all duration-500"
                        style={{ width: `${Math.min(100, ((detail.readingCorrectCount || 0) / 40) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {detail.overallScore !== null && detail.overallScore !== undefined && (
                  <div className="rounded-2xl p-4 bg-[#16243D] text-[#FAF8F4] space-y-2 shadow-[0_10px_24px_-12px_rgba(22,36,61,0.5)]">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#E3B86A]">
                      <span className="inline-flex items-center gap-1.5">
                        <AwardIcon className="w-3.5 h-3.5" />
                        Overall Band
                      </span>
                      <span className="text-[10px] text-[#BAC4D4] normal-case font-medium">
                        Quy đổi chuẩn
                      </span>
                    </div>
                    <div className="font-editorial font-tabular text-4xl font-bold text-white leading-none">
                      {detail.overallScore.toFixed(1)}
                    </div>
                    <div className="text-[11px] text-[#D6C39A] font-tabular font-semibold">
                      Đúng {summary.correct}/{summary.total} câu ({summary.total > 0 ? Math.round((summary.correct / summary.total) * 100) : 0}%)
                    </div>
                  </div>
                )}
              </div>

              {/* Interactive Answer Matrix (Q1–Q40 visual overview) */}
              {reviewDetails.length > 0 && (
                <div className="editorial-card rounded-2xl p-4 md:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#16243D]">
                        Bản đồ đáp án (Nhấp số câu để cuộn nhanh)
                      </h4>
                      <p className="text-[11px] text-[#7A818E]">
                        Dễ dàng nhận diện cụm câu sai liên tiếp để phản hồi học viên.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 text-[#146C53]">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#146C53]" />
                        Đúng ({summary.correct})
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#A62C3B]">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#A62C3B]" />
                        Sai / Trống ({summary.wrong})
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {(skillSet.length > 1
                      ? skillSet.map((skill) => ({
                          skill,
                          items: reviewDetails.filter((q) => q.skill === skill),
                        }))
                      : [{ skill: null as string | null, items: reviewDetails }]
                    ).map((group) => (
                      <div key={group.skill ?? 'all'} className="space-y-1.5">
                        {group.skill && (
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6470]">
                            {group.skill} ({group.items.length} câu)
                          </div>
                        )}
                        <div className="grid grid-cols-10 sm:grid-cols-10 md:grid-cols-20 gap-1.5">
                          {group.items.map((q) => {
                            const isOk = Boolean(q.isCorrect ?? (q as any).correct);
                            return (
                              <button
                                key={`matrix_${q.skill}_${q.questionNumber}`}
                                type="button"
                                onClick={() => scrollToQuestion(q.skill, q.questionNumber)}
                                title={`${q.skill} #${q.questionNumber}: ${q.studentAnswer || '(Trống)'} → ${q.correctAnswer}`}
                                className={`h-8 rounded-lg font-tabular text-[11px] font-bold transition-transform hover:scale-105 cursor-pointer border ${
                                  isOk
                                    ? 'bg-[#E9F4F0] text-[#146C53] border-[#BBDAD0] hover:bg-[#D5ECE4]'
                                    : 'bg-[#FBECEE] text-[#A62C3B] border-[#EBC3C9] hover:bg-[#F5D6DB]'
                                }`}
                              >
                                {q.questionNumber}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Detailed Question List with Filters */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16243D] uppercase tracking-wider">
                    Đối chiếu chi tiết ({filteredDetails.length}/{summary.total})
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {skillSet.length > 1 && (
                      <div className="flex items-center bg-[#F3EFE7] border border-[#E5DFD3] p-0.5 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setActiveSkillFilter('ALL')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            activeSkillFilter === 'ALL' ? 'bg-white text-[#16243D] shadow-2xs' : 'text-[#5C6470]'
                          }`}
                        >
                          Cả hai
                        </button>
                        {skillSet.map((sk) => (
                          <button
                            key={sk}
                            type="button"
                            onClick={() => setActiveSkillFilter(sk)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              activeSkillFilter === sk ? 'bg-white text-[#16243D] shadow-2xs' : 'text-[#5C6470]'
                            }`}
                          >
                            {sk}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center bg-[#F3EFE7] border border-[#E5DFD3] p-0.5 rounded-xl">
                      {(
                        [
                          { key: 'ALL', label: `Tất cả (${summary.total})` },
                          { key: 'CORRECT', label: `Đúng (${summary.correct})` },
                          { key: 'WRONG', label: `Sai (${summary.wrong})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setAnswerFilter(tab.key)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                            answerFilter === tab.key
                              ? 'bg-[#16243D] text-[#FAF8F4]'
                              : 'text-[#5C6470] hover:text-[#16243D]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 max-h-96 overflow-y-auto pr-1 custom-scrollbar">
                  {filteredDetails.length > 0 ? (
                    filteredDetails.map((q) => {
                      const isCorrect = Boolean(q.isCorrect ?? (q as any).correct);
                      return (
                        <div
                          key={`${q.skill}_${q.questionNumber}`}
                          id={`review_q_${q.skill}_${q.questionNumber}`}
                          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs transition-all ${
                            isCorrect
                              ? 'bg-white border-[#CBE2DA]'
                              : 'bg-[#FEF8F9] border-[#EBC3C9]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center font-tabular font-bold text-[11px] text-white shrink-0 ${
                                isCorrect ? 'bg-[#146C53]' : 'bg-[#A62C3B]'
                              }`}
                            >
                              {q.questionNumber}
                            </span>
                            <div className="min-w-0">
                              <span className="font-bold text-[#16243D] block">
                                {q.skill} · Câu {q.questionNumber}
                              </span>
                              <div className="flex items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] flex-wrap text-[#5C6470]">
                                <span>
                                  Trả lời:{' '}
                                  <strong
                                    className={`font-tabular ${
                                      isCorrect ? 'text-[#146C53]' : 'text-[#A62C3B]'
                                    }`}
                                  >
                                    {q.studentAnswer || '(Bỏ trống)'}
                                  </strong>
                                </span>
                                <span className="text-[#D2C9B8]">|</span>
                                <span>
                                  Đáp án chuẩn:{' '}
                                  <strong className="font-tabular text-[#16243D]">
                                    {q.correctAnswer}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 inline-flex items-center gap-1 border ${
                              isCorrect
                                ? 'bg-[#E9F4F0] text-[#146C53] border-[#BBDAD0]'
                                : 'bg-[#FBECEE] text-[#A62C3B] border-[#EBC3C9]'
                            }`}
                          >
                            {isCorrect ? (
                              <>
                                <CheckCircleIcon className="w-3 h-3" />
                                Đúng
                              </>
                            ) : (
                              <>
                                <XCircleIcon className="w-3 h-3" />
                                Sai
                              </>
                            )}
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-8 text-[#7A818E] text-xs italic bg-white rounded-2xl border border-[#EAE4D9]">
                      {reviewDetails.length === 0
                        ? 'Học viên chưa nộp bài hoặc chưa có câu hỏi nào được lưu.'
                        : 'Không có câu hỏi nào thuộc bộ lọc này.'}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#FAF8F4] border-t border-[#EAE4D9] space-y-2 shrink-0">
          {downloadError && (
            <div className="px-3.5 py-2 bg-[#FBECEE] border border-[#EBC3C9] text-[#A62C3B] rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangleIcon className="w-3.5 h-3.5 shrink-0" />
                {downloadError}
              </span>
              <button
                type="button"
                onClick={() => setDownloadError(null)}
                className="text-[#A62C3B] hover:opacity-75 cursor-pointer font-bold"
              >
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {detail?.eventId && (
                <button
                  type="button"
                  onClick={handleRegradeEvent}
                  disabled={regrading}
                  className="px-3 py-2 bg-white hover:bg-[#ECF2FA] text-[#1E4D8C] border border-[#C3D4EC] rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <RefreshIcon className={`w-3.5 h-3.5 ${regrading ? 'animate-spin' : ''}`} />
                  <span>{regrading ? 'Đang chấm lại...' : 'Chấm lại'}</span>
                </button>
              )}
              {detail && (
                <button
                  type="button"
                  disabled={downloadingPdf !== null}
                  onClick={() => handleDownloadPdf('exam')}
                  className="px-3.5 py-2 bg-white hover:bg-[#F3EFE7] text-[#16243D] border border-[#DED6C6] rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                  title="Tải file PDF đề thi"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  <span>{downloadingPdf === 'exam' ? 'Đang tải...' : 'Đề Thi (PDF)'}</span>
                </button>
              )}
              {detail &&
                (['LISTENING', 'BOTH'].includes((detail.skillType || '').toUpperCase()) ||
                  Boolean(detail.audioUrl?.trim())) && (
                  <button
                    type="button"
                    disabled={downloadingPdf !== null}
                    onClick={() => handleDownloadPdf('audio')}
                    className="px-3.5 py-2 bg-white hover:bg-[#E9F4F0] text-[#146C53] border border-[#BBDAD0] rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    title="Tải file Audio đề thi Listening (MP3)"
                  >
                    <HeadphonesIcon className="w-3.5 h-3.5" />
                    <span>{downloadingPdf === 'audio' ? 'Đang tải...' : 'Audio (MP3)'}</span>
                  </button>
                )}
              {detail && reviewDetails.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={downloadingPdf !== null}
                    onClick={() => handleDownloadPdf('answer')}
                    className="px-3.5 py-2 bg-[#16243D] hover:bg-[#1E3254] text-[#FAF8F4] rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    title="Tải file PDF phiếu đối chiếu đáp án & bài làm"
                  >
                    <FileTextIcon className="w-3.5 h-3.5" />
                    <span>{downloadingPdf === 'answer' ? 'Đang tạo PDF...' : 'Phiếu Đáp Án (PDF)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportAnswerSheetCsv(detail)}
                    className="px-3.5 py-2 bg-[#E9F4F0] hover:bg-[#D5ECE4] text-[#146C53] border border-[#BBDAD0] rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5"
                    title="Tải bảng đối chiếu ra file CSV mở bằng Excel"
                  >
                    <DownloadIcon className="w-3.5 h-3.5" />
                    <span>Excel (CSV)</span>
                  </button>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-[#EFEAE0] hover:bg-[#E2DBCD] text-[#16243D] rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
