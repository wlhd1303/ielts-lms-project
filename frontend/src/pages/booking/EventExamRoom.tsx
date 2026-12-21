import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  bookingService,
  type ExamAccessStatus,
  type StartExamResponse,
  type ExamSubmissionResult,
} from '../../services/bookingService';
import { getBackendBaseUrl } from '../../services/axiosClient';
import {
  parsePassageData,
  parseQuestionData,
  formatPromptBlanks,
  type PassageData,
  normalizeImageUrl,
  getGoogleDriveFileId,
  resolveExamAudioUrl
} from '../../types/eventExamTypes';
import HighlightableText, {
  type HighlightRange,
  mergeRanges,
  getSelectionOffsets,
} from '../../components/exam/HighlightableText';
import TextHighlightViewer from '../../components/exam/TextHighlightViewer';
import InteractivePdfViewer from '../../components/InteractivePdfViewer';
import EventLeaderboardModal from '../../components/booking/EventLeaderboardModal';
import {
  downloadCombinedAnswerSheetPdf,
  downloadExamAudioFile,
  downloadExamPaperPdfFile,
  exportAnswerSheetCsv,
  extractPdfDownloadError
} from '../../utils/answerSheetExport';

export default function EventExamRoom() {
  const { shiftId } = useParams();
  const shiftIdNum = Number(shiftId);
  const navigate = useNavigate();

  // State quản lý trạng thái truy cập
  const [accessStatus, setAccessStatus] = useState<ExamAccessStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Đếm ngược phòng chờ (EARLY)
  const [secondsUntilStart, setSecondsUntilStart] = useState<number>(0);

  // Dữ liệu phòng thi (IN_PROGRESS)
  const [examData, setExamData] = useState<StartExamResponse | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(3600);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  
  // Quản lý giai đoạn thi tuần tự chuẩn IELTS: Listening -> Reading
  const [currentStage, setCurrentStage] = useState<'LISTENING' | 'READING'>('LISTENING');
  const [completedListening, setCompletedListening] = useState(false);
  const [leftTab, setLeftTab] = useState<'passage' | 'pdf'>('passage');
  const [submitting, setSubmitting] = useState(false);

  // Quản lý 3 Passages & Tab bài đọc đang xem
  const [activePassageId, setActivePassageId] = useState<number>(1);

  // Đánh dấu cờ Review cho từng câu hỏi
  const [reviewFlags, setReviewFlags] = useState<Record<string, boolean>>({});

  // Xem trước ảnh bản đồ/sơ đồ lớn (Lightbox)
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Tab hiển thị tối ưu cho giao diện Mobile & Tablet (< lg)
  const [mobileTab, setMobileTab] = useState<'content' | 'questions' | 'split' | 'navigator'>('content');
  const [activeQuestionNum, setActiveQuestionNum] = useState<number | null>(null);

  // Kết quả nộp bài
  const [resultRecord, setResultRecord] = useState<ExamSubmissionResult | null>(null);
  const [showReview, setShowReview] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);
  const [downloadingPdfType, setDownloadingPdfType] = useState<'exam' | 'answer' | 'audio' | null>(null);

  // 2-tier Auto-Save & Wall-Clock Deadline Refs/State
  const answersRef = useRef<Record<string, string>>({});
  const regIdRef = useRef<number | undefined>(undefined);
  const isDirtyRef = useRef(false);
  const submittingRef = useRef(false);
  const storageBlockedRef = useRef(false);
  const draftSaveTimerRef = useRef<number | null>(null);
  const deadlinePerfMsRef = useRef<number | null>(null);
  const waitTargetPerfMsRef = useRef<number | null>(null);
  const waitExpiredTriggeredRef = useRef<boolean>(false);
  const isTimeExpiredRef = useRef<boolean>(false);
  const autoSubmitTriggeredRef = useRef(false);

  const [saveStatus, setSaveStatus] = useState<
    'idle' | 'saving' | 'saved_server' | 'saved_local_only' | 'storage_warning'
  >('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    type: 'submit' | 'switch_reading' | 'leave' | 'reset';
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
  } | null>(null);

  // Audio Safari AutoPlay Fallback, Proxy Fallback, Playback Rate & Sound Check
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const soundCheckCtxRef = useRef<AudioContext | null>(null);
  const soundCheckTimerRef = useRef<number | null>(null);
  const [audioPlayBlocked, setAudioPlayBlocked] = useState(false);
  const [audioUseProxyFallback, setAudioUseProxyFallback] = useState(false);
  const [audioLoadError, setAudioLoadError] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [soundCheckState, setSoundCheckState] = useState<'idle' | 'playing' | 'done'>('idle');

  // Local storage auto-save keys (scoped theo registrationId để tránh xung đột tài khoản)
  const regId = regIdRef.current ?? accessStatus?.registrationId ?? examData?.registrationId;
  const getDraftKey = (customRegId?: number) => {
    const rid = customRegId ?? regIdRef.current ?? accessStatus?.registrationId ?? examData?.registrationId;
    return rid ? `event_exam_draft_reg_${rid}` : `event_exam_draft_${shiftIdNum}`;
  };
  const getStageKey = (customRegId?: number) => {
    const rid = customRegId ?? regIdRef.current ?? accessStatus?.registrationId ?? examData?.registrationId;
    return rid ? `event_exam_stage_reg_${rid}` : `event_exam_stage_${shiftIdNum}`;
  };
  const getPdfHighlightKey = (customRegId?: number) => {
    const rid = customRegId ?? regIdRef.current ?? accessStatus?.registrationId ?? examData?.registrationId;
    return rid ? `event_pdf_hl_reg_${rid}` : `event_pdf_hl_${shiftIdNum}`;
  };
  const storageKey = getDraftKey();
  const stageKey = getStageKey();
  const pdfHighlightKey = getPdfHighlightKey();
  const getTextHighlightKey = (skill: string, passageNum: number, customRegId?: number) => {
    const rid = customRegId ?? regId;
    return rid
      ? `event_text_hl_reg_${rid}_${skill}_p${passageNum}`
      : `event_text_hl_${shiftIdNum}_${skill}_p${passageNum}`;
  };
  const getQuestionHighlightKey = (skill: string, customRegId?: number) => {
    const rid = customRegId ?? regIdRef.current ?? accessStatus?.registrationId ?? examData?.registrationId;
    return rid ? `event_q_hl_reg_${rid}_${skill}` : `event_q_hl_${shiftIdNum}_${skill}`;
  };
  const clearAllPassageTextHighlights = (customRegId?: number) => {
    ['READING', 'LISTENING'].forEach((sk) => {
      try {
        localStorage.removeItem(getQuestionHighlightKey(sk, customRegId));
        localStorage.removeItem(`event_q_hl_${shiftIdNum}_${sk}`);
      } catch {
        // ignore
      }
      [1, 2, 3, 4].forEach((pNum) => {
        try {
          localStorage.removeItem(getTextHighlightKey(sk, pNum, customRegId));
          localStorage.removeItem(`event_text_hl_${shiftIdNum}_${sk}_p${pNum}`);
        } catch {
          // ignore
        }
      });
    });
  };
  const clearExamLocalStorage = (customRegId?: number) => {
    try {
      localStorage.removeItem(getDraftKey(customRegId));
      localStorage.removeItem(getStageKey(customRegId));
      localStorage.removeItem(getPdfHighlightKey(customRegId));
      localStorage.removeItem(`event_exam_draft_${shiftIdNum}`);
      localStorage.removeItem(`event_exam_stage_${shiftIdNum}`);
      localStorage.removeItem(`event_pdf_hl_${shiftIdNum}`);
    } catch {
      // ignore
    }
    clearAllPassageTextHighlights(customRegId);
  };

  const readLocalDraftMap = (customRegId?: number): Record<string, string> => {
    try {
      const primary = localStorage.getItem(getDraftKey(customRegId));
      const fallback = localStorage.getItem(`event_exam_draft_${shiftIdNum}`);
      const raw = primary || fallback;
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  };

  const mergeAnswerMaps = (
    ...maps: Array<Record<string, string> | null | undefined>
  ): Record<string, string> => {
    const merged: Record<string, string> = {};
    for (const map of maps) {
      if (!map || typeof map !== 'object') continue;
      for (const [k, v] of Object.entries(map)) {
        if (!k || typeof v !== 'string') continue;
        const trimmedKey = k.trim();
        if (!trimmedKey) continue;
        if (v.trim() !== '' || merged[trimmedKey] === undefined) {
          merged[trimmedKey] = v;
        }
      }
    }
    return merged;
  };

  const getSavedStage = (customRegId?: number) => {
    try {
      const primary = localStorage.getItem(getStageKey(customRegId));
      if (primary) return primary;
      return localStorage.getItem(`event_exam_stage_${shiftIdNum}`);
    } catch {
      return null;
    }
  };

  // Tải trạng thái truy cập ban đầu
  const checkStatus = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const res = await bookingService.getExamAccessStatus(shiftIdNum);
      setAccessStatus(res);

      if (res.status === 'EARLY' && res.secondsUntilWindow && res.secondsUntilWindow > 0) {
        waitTargetPerfMsRef.current = performance.now() + res.secondsUntilWindow * 1000;
        waitExpiredTriggeredRef.current = false;
        setSecondsUntilStart(res.secondsUntilWindow);
      } else {
        waitTargetPerfMsRef.current = null;
        waitExpiredTriggeredRef.current = false;
        if (res.status === 'EARLY') {
          setSecondsUntilStart(0);
        }
      }

      if (res.status === 'IN_PROGRESS' || res.status === 'OPEN_WINDOW') {
        if (res.status === 'IN_PROGRESS') {
          await handleResumeExam();
        }
      }

      if ((res.status === 'SUBMITTED' || res.status === 'EXPIRED') && res.registrationId) {
        try {
          const result = await bookingService.getMyExamResult(res.registrationId);
          setResultRecord(result);
        } catch {
          // Giữ nguyên accessStatus nếu chưa có kết quả
        }
      }
    } catch (err: any) {
      console.error('Lỗi kiểm tra quyền vào thi:', err);
      setErrorMsg(err?.response?.data?.message || err?.message || 'Không thể tải thông tin phòng thi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (shiftIdNum) {
      checkStatus();
    }
  }, [shiftIdNum]);

  // Đồng hồ đếm ngược phòng chờ (EARLY) theo monotonic performance.now()
  useEffect(() => {
    if (accessStatus?.status !== 'EARLY' || waitTargetPerfMsRef.current === null) return;

    const syncWaitClock = () => {
      if (waitTargetPerfMsRef.current === null) return;
      const remaining = Math.max(0, Math.ceil((waitTargetPerfMsRef.current - performance.now()) / 1000));
      setSecondsUntilStart(remaining);
      if (remaining <= 0 && !waitExpiredTriggeredRef.current) {
        waitExpiredTriggeredRef.current = true;
        void checkStatus();
      }
    };

    syncWaitClock();
    const interval = window.setInterval(syncWaitClock, 1000);
    const onWake = () => {
      if (document.visibilityState === 'visible') {
        syncWaitClock();
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', syncWaitClock);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', syncWaitClock);
    };
  }, [accessStatus?.status, accessStatus?.secondsUntilWindow]);

  const anchorDeadline = (data: StartExamResponse) => {
    let remainingMs = Math.max(0, data.remainingSeconds || 0) * 1000;
    if (data.serverTime && data.deadline) {
      const sMs = Date.parse(data.serverTime);
      const dMs = Date.parse(data.deadline);
      if (Number.isFinite(sMs) && Number.isFinite(dMs) && dMs >= sMs) {
        remainingMs = dMs - sMs;
      }
    }
    deadlinePerfMsRef.current = performance.now() + remainingMs;
    autoSubmitTriggeredRef.current = false;
    isTimeExpiredRef.current = remainingMs <= 0;
    setTimeLeft(Math.max(0, Math.ceil(remainingMs / 1000)));
  };

  const applyStageAndTabFromData = (data: StartExamResponse, shouldReadSavedStage: boolean) => {
    const hasPassages = !!data.passageText && data.passageText.trim().length > 0;
    const defaultToPdf = !!data.pdfUrl && !hasPassages;
    const savedStage = shouldReadSavedStage ? getSavedStage(data.registrationId) : null;
    if (data.skillType === 'BOTH') {
      if (savedStage === 'READING') {
        setCurrentStage('READING');
        setCompletedListening(true);
        setLeftTab(defaultToPdf ? 'pdf' : 'passage');
      } else {
        setCurrentStage('LISTENING');
        setCompletedListening(false);
        setLeftTab(defaultToPdf ? 'pdf' : 'passage');
      }
    } else if (data.skillType === 'LISTENING') {
      setCurrentStage('LISTENING');
      setLeftTab(defaultToPdf ? 'pdf' : 'passage');
    } else {
      setCurrentStage('READING');
      setLeftTab(defaultToPdf ? 'pdf' : 'passage');
    }
  };

  // Bắt đầu làm bài thi (Học viên bấm Mở đề)
  const handleStartExam = async () => {
    try {
      setLoading(true);
      setNoticeMsg(null);
      const data = await bookingService.startExam(shiftIdNum);
      regIdRef.current = data.registrationId;

      const hasServerSavedAnswers = !!data.savedAnswers && Object.keys(data.savedAnswers).length > 0;
      const isFreshSession = accessStatus?.status !== 'IN_PROGRESS' && !hasServerSavedAnswers;

      if (isFreshSession) {
        clearExamLocalStorage(data.registrationId);
        setAnswers({});
        answersRef.current = {};
      } else {
        const merged = mergeAnswerMaps(
          data.savedAnswers,
          readLocalDraftMap(data.registrationId),
          answersRef.current
        );
        setAnswers(merged);
        answersRef.current = merged;
        try {
          localStorage.setItem(getDraftKey(data.registrationId), JSON.stringify(merged));
          if (Object.keys(merged).length > 0) {
            setSaveStatus(hasServerSavedAnswers ? 'saved_server' : 'saved_local_only');
          }
        } catch {
          storageBlockedRef.current = true;
          setSaveStatus('storage_warning');
        }
      }

      setExamData(data);
      anchorDeadline(data);
      applyStageAndTabFromData(data, !isFreshSession);

      setAccessStatus((prev) => (prev ? { ...prev, status: 'IN_PROGRESS' } : null));
    } catch (err: any) {
      setNoticeMsg(err?.response?.data?.message || err?.message || 'Không thể bắt đầu làm bài.');
    } finally {
      setLoading(false);
    }
  };

  // Khôi phục phiên thi đang làm dở
  const handleResumeExam = async () => {
    try {
      const data = await bookingService.startExam(shiftIdNum);
      regIdRef.current = data.registrationId;
      setExamData(data);
      anchorDeadline(data);
      applyStageAndTabFromData(data, true);

      const merged = mergeAnswerMaps(
        data.savedAnswers,
        readLocalDraftMap(data.registrationId),
        answersRef.current
      );
      setAnswers(merged);
      answersRef.current = merged;
      try {
        localStorage.setItem(getDraftKey(data.registrationId), JSON.stringify(merged));
        if (Object.keys(merged).length > 0) {
          setSaveStatus(
            data.savedAnswers && Object.keys(data.savedAnswers).length > 0
              ? 'saved_server'
              : 'saved_local_only'
          );
        }
      } catch {
        storageBlockedRef.current = true;
        setSaveStatus('storage_warning');
      }
    } catch (err: any) {
      console.error('Không thể tiếp tục phiên thi:', err);
      setErrorMsg(err?.response?.data?.message || err?.message || 'Không thể tải đề thi.');
    }
  };

  // Hoàn thành phần thi Listening và chuyển sang phần thi Reading
  const handleCompleteListeningAndSwitchToReading = () => {
    if (!examData) return;
    const currentMap = answersRef.current;
    const listeningQuestions = examData.questions.filter((q) => q.skill === 'LISTENING');
    let answeredCount = 0;
    listeningQuestions.forEach((q) => {
      const k1 = `LISTENING_${q.questionNumber}`;
      const k2 = String(q.questionNumber);
      const val = currentMap[k1] ?? currentMap[k2] ?? '';
      if (val.trim() !== '') answeredCount++;
    });

    const confirmMsg = `Bạn đã trả lời ${answeredCount}/40 câu của phần thi Listening.\n\nBạn có chắc chắn muốn nộp phần Listening và chuyển sang phần thi Reading không?\n\n(Lưu ý: Sau khi chuyển sang Reading, bài thi Listening sẽ được khóa lại để bảo đảm tính nghiêm túc của kỳ thi).`;
    setConfirmModal({
      type: 'switch_reading',
      title: 'Chuyển sang phần thi Reading?',
      message: confirmMsg,
      confirmLabel: 'Xác nhận sang Reading ➔',
    });
  };

  const confirmSwitchToReading = () => {
    if (!examData) return;
    void triggerServerDraftSave();
    setConfirmModal(null);
    setCompletedListening(true);
    setCurrentStage('READING');
    setActivePassageId(1);
    setMobileTab('content');
    try {
      localStorage.setItem(getStageKey(regIdRef.current ?? examData.registrationId), 'READING');
    } catch {
      // ignore
    }
    if (examData.passageText) {
      setLeftTab('passage');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const triggerServerDraftSave = async () => {
    if (!examData || resultRecord || submittingRef.current) return;
    const snapshot = answersRef.current;
    if (!snapshot || Object.keys(snapshot).length === 0) return;

    setSaveStatus('saving');
    try {
      const res = await bookingService.saveExamDraft(shiftIdNum, snapshot);
      if (res?.saved) {
        isDirtyRef.current = false;
        setSaveStatus(storageBlockedRef.current ? 'storage_warning' : 'saved_server');
      }
    } catch {
      setSaveStatus(storageBlockedRef.current ? 'storage_warning' : 'saved_local_only');
    }
  };

  // Đồng hồ đếm ngược monotonic theo deadlinePerfMsRef (chống chỉnh giờ máy & Safari App Nap / iOS sleep drift)
  useEffect(() => {
    if (!examData || resultRecord || deadlinePerfMsRef.current === null) return;

    const syncClock = () => {
      if (deadlinePerfMsRef.current === null) return;
      const remaining = Math.max(0, Math.ceil((deadlinePerfMsRef.current - performance.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        isTimeExpiredRef.current = true;
        if (!autoSubmitTriggeredRef.current && !submittingRef.current) {
          autoSubmitTriggeredRef.current = true;
          handleAutoSubmit();
        }
      }
    };

    syncClock();
    const timer = window.setInterval(syncClock, 1000);
    const onWake = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', syncClock);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', syncClock);
    };
  }, [examData, resultRecord]);

  // Safety flush 25s định kỳ + keepalive khi đóng/ẩn tab
  useEffect(() => {
    if (!examData || resultRecord) return;

    const interval = window.setInterval(() => {
      if (isDirtyRef.current && !submittingRef.current) {
        triggerServerDraftSave();
      }
    }, 25000);

    const flushKeepalive = () => {
      const current = answersRef.current;
      if (isDirtyRef.current && !submittingRef.current && current && Object.keys(current).length > 0) {
        bookingService.flushExamDraftKeepalive(shiftIdNum, current);
      }
    };

    const handleVisibilityHidden = () => {
      if (document.visibilityState === 'hidden') {
        flushKeepalive();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityHidden);
    window.addEventListener('pagehide', flushKeepalive);
    window.addEventListener('beforeunload', flushKeepalive);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityHidden);
      window.removeEventListener('pagehide', flushKeepalive);
      window.removeEventListener('beforeunload', flushKeepalive);
      if (draftSaveTimerRef.current !== null) {
        window.clearTimeout(draftSaveTimerRef.current);
      }
    };
  }, [examData, resultRecord, shiftIdNum]);

  // Safari Audio AutoPlay fallback check & audio state sync
  useEffect(() => {
    setAudioUseProxyFallback(false);
    setAudioLoadError(false);
  }, [examData?.audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, examData?.audioUrl, currentStage, audioUseProxyFallback]);

  useEffect(() => {
    if (!examData || resultRecord) return;
    const isListeningStage =
      examData.skillType === 'LISTENING' ||
      (examData.skillType === 'BOTH' && currentStage === 'LISTENING');
    if (!isListeningStage) {
      setAudioPlayBlocked(false);
      return;
    }
    const audioEl = audioRef.current;
    if (!audioEl) return;
    audioEl.playbackRate = playbackRate;
    const playPromise = audioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setAudioPlayBlocked(true);
      });
    }
  }, [examData, currentStage, resultRecord]);

  const skipAudio = (deltaSeconds: number) => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    const duration = Number.isFinite(audioEl.duration) ? audioEl.duration : Infinity;
    audioEl.currentTime = Math.max(0, Math.min(duration, audioEl.currentTime + deltaSeconds));
  };

  useEffect(() => {
    return () => {
      if (soundCheckTimerRef.current !== null) {
        window.clearTimeout(soundCheckTimerRef.current);
        soundCheckTimerRef.current = null;
      }
      if (soundCheckCtxRef.current) {
        soundCheckCtxRef.current.close().catch(() => {});
        soundCheckCtxRef.current = null;
      }
    };
  }, []);

  const playSoundCheck = async () => {
    let ctx: AudioContext | null = null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        setNoticeMsg('Trình duyệt của bạn không hỗ trợ kiểm tra âm thanh trực tiếp. Vui lòng kiểm tra âm lượng thiết bị.');
        return;
      }
      if (soundCheckTimerRef.current !== null) {
        window.clearTimeout(soundCheckTimerRef.current);
        soundCheckTimerRef.current = null;
      }
      if (soundCheckCtxRef.current) {
        soundCheckCtxRef.current.close().catch(() => {});
        soundCheckCtxRef.current = null;
      }
      ctx = new AudioCtx();
      soundCheckCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      setSoundCheckState('playing');
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 chime (~1.2s)
      notes.forEach((freq, idx) => {
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.25);

        const start = now + idx * 0.25;
        const end = start + 0.55;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(end + 0.02);
      });

      soundCheckTimerRef.current = window.setTimeout(() => {
        soundCheckTimerRef.current = null;
        if (soundCheckCtxRef.current) {
          soundCheckCtxRef.current.close().catch(() => {});
          soundCheckCtxRef.current = null;
        }
        setSoundCheckState('done');
      }, 1250);
    } catch {
      if (ctx) {
        try {
          ctx.close().catch(() => {});
        } catch {
          // ignore
        }
      }
      if (soundCheckCtxRef.current === ctx) {
        soundCheckCtxRef.current = null;
      }
      setSoundCheckState('idle');
      setNoticeMsg('Không thể phát âm thanh thử. Hãy kiểm tra quyền âm thanh trên trình duyệt.');
    }
  };

  // Cập nhật đáp án & tự động lưu 2 tầng (localStorage + Server DB debounce)
  const handleAnswerChange = (key: string, value: string) => {
    if (resultRecord || isTimeExpiredRef.current || timeLeft <= 0 || autoSubmitTriggeredRef.current) return;
    const updated = { ...answersRef.current, [key]: value };
    answersRef.current = updated;
    setAnswers(updated);
    isDirtyRef.current = true;

    try {
      localStorage.setItem(getDraftKey(regIdRef.current ?? examData?.registrationId), JSON.stringify(updated));
      if (!storageBlockedRef.current) {
        setSaveStatus((prev) => (prev === 'saving' ? prev : 'saved_local_only'));
      }
    } catch {
      storageBlockedRef.current = true;
      setSaveStatus('storage_warning');
    }

    if (draftSaveTimerRef.current !== null) {
      window.clearTimeout(draftSaveTimerRef.current);
    }
    draftSaveTimerRef.current = window.setTimeout(() => {
      triggerServerDraftSave();
    }, storageBlockedRef.current ? 800 : 2000);
  };

  // Thực thi nộp bài (có blur IME, merge localStorage + ref, retry 3 lần)
  const executeSubmit = async (isTimeout = false) => {
    if (submittingRef.current || resultRecord) return;
    submittingRef.current = true;
    setConfirmModal(null);
    setSubmitError(null);

    if (draftSaveTimerRef.current !== null) {
      window.clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const activeRegId = regIdRef.current ?? examData?.registrationId;
    const finalAnswers = mergeAnswerMaps(readLocalDraftMap(activeRegId), answersRef.current);
    answersRef.current = finalAnswers;
    setAnswers(finalAnswers);

    setSubmitting(true);
    try {
      const maxAttempts = 3;
      let lastError: any = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const res = await bookingService.submitExam(shiftIdNum, finalAnswers);
          if (!res || typeof res.registrationId !== 'number') {
            throw new Error('Phản hồi nộp bài chưa hợp lệ từ máy chủ, vui lòng thử lại.');
          }
          setResultRecord(res);
          isDirtyRef.current = false;
          clearExamLocalStorage(activeRegId);
          setAccessStatus((prev) => (prev ? { ...prev, status: 'SUBMITTED' } : null));
          return;
        } catch (err: any) {
          lastError = err;
          const status = err?.response?.status;
          const isTransient =
            !err?.response ||
            status >= 500 ||
            status === 408 ||
            status === 429 ||
            String(err?.message || '').includes('Máy chủ đang khởi động lại');
          if (attempt < maxAttempts && isTransient) {
            await new Promise((r) => setTimeout(r, 2000));
            continue;
          }
          break;
        }
      }

      const msg =
        lastError?.response?.data?.message ||
        lastError?.response?.data?.error ||
        lastError?.message ||
        (isTimeout
          ? 'Hết giờ làm bài nhưng kết nối máy chủ tạm gián đoạn. Đáp án của bạn vẫn được giữ nguyên trên máy!'
          : 'Có lỗi xảy ra khi nộp bài. Đáp án của bạn vẫn được giữ nguyên trên máy!');
      setSubmitError(msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Mở modal xác nhận nộp bài hoặc nộp ngay khi hết giờ
  const handleSubmit = (isTimeout = false) => {
    if (submittingRef.current || resultRecord) return;
    if (isTimeout) {
      executeSubmit(true);
      return;
    }

    const activeRegId = regIdRef.current ?? examData?.registrationId;
    const merged = mergeAnswerMaps(readLocalDraftMap(activeRegId), answersRef.current);
    const answeredCount = Object.values(merged).filter(
      (v) => typeof v === 'string' && v.trim() !== ''
    ).length;
    const totalQuestions = examData?.questions?.length || 40;
    const emptyCount = Math.max(0, totalQuestions - answeredCount);
    const flaggedCount = Object.values(reviewFlags).filter(Boolean).length;

    setConfirmModal({
      type: 'submit',
      title: 'Xác nhận nộp bài thi?',
      message: `• Số câu đã trả lời: ${answeredCount}/${totalQuestions}\n• Số câu còn trống: ${emptyCount}\n• Số câu đang gắn cờ Review: ${flaggedCount}\n\nSau khi xác nhận, hệ thống sẽ chấm điểm và kết thúc lượt thi.`,
      confirmLabel: '🎓 Xác nhận Nộp Bài',
    });
  };

  const handleAutoSubmit = () => {
    executeSubmit(true);
  };

  const formatSeconds = (sec: number) => {
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (hours > 0) {
      return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const formatExamDateBanner = (dateStr?: string | null): string => {
    if (!dateStr) return '';
    const clean = dateStr.substring(0, 10);
    const parts = clean.split('-');
    if (parts.length !== 3) return dateStr.toUpperCase();
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) return dateStr.toUpperCase();
    const localDate = new Date(y, m - 1, d);
    const weekdays = ['CHỦ NHẬT', 'THỨ HAI', 'THỨ BA', 'THỨ TƯ', 'THỨ NĂM', 'THỨ SÁU', 'THỨ BẢY'];
    const weekday = weekdays[localDate.getDay()] || '';
    return `${weekday}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  };

  const userRole = localStorage.getItem('role') || '';
  const isAdmin = userRole === 'ROLE_ADMIN' || userRole === 'ADMIN';

  const handleResetMyExam = () => {
    setConfirmModal({
      type: 'reset',
      title: 'Đặt lại lượt thi?',
      message: 'Đặt lại lượt thi này để làm lại từ đầu? Tất cả câu trả lời và kết quả trước đó sẽ bị xóa.',
      confirmLabel: '🔄 Đặt lại lượt thi',
      danger: true,
    });
  };

  const executeResetMyExam = async () => {
    setConfirmModal(null);
    try {
      setLoading(true);
      await bookingService.resetMyExam(shiftIdNum);
      clearExamLocalStorage(regIdRef.current ?? examData?.registrationId);
      setQuestionHighlights({});
      setPendingQuestionHL([]);
      setQuestionFloatingMenu({ x: 0, y: 0, visible: false });
      setAudioUseProxyFallback(false);
      setAudioLoadError(false);
      setResultRecord(null);
      setExamData(null);
      setAnswers({});
      answersRef.current = {};
      isDirtyRef.current = false;
      deadlinePerfMsRef.current = null;
      waitTargetPerfMsRef.current = null;
      waitExpiredTriggeredRef.current = false;
      isTimeExpiredRef.current = false;
      autoSubmitTriggeredRef.current = false;
      setSubmitError(null);
      await checkStatus();
      setNoticeMsg('Đã đặt lại lượt thi thành công! Bạn có thể bắt đầu làm bài lại.');
    } catch (err: any) {
      setNoticeMsg(err?.response?.data?.message || err?.message || 'Không thể đặt lại lượt thi.');
    } finally {
      setLoading(false);
    }
  };

  // --- HIGHLIGHT CÂU HỎI & LỰA CHỌN BỀN VỮNG THEO OFFSET (REACT STATE + LOCALSTORAGE) ---
  interface PendingQuestionHighlight {
    itemId: string;
    start: number;
    end: number;
  }

  const effectiveSkill: 'LISTENING' | 'READING' = examData
    ? examData.skillType === 'BOTH'
      ? currentStage
      : examData.skillType === 'LISTENING'
      ? 'LISTENING'
      : 'READING'
    : 'READING';

  const questionSheetRef = useRef<HTMLDivElement>(null);
  const floatingToolbarRef = useRef<HTMLDivElement>(null);
  const headerHighlightBtnRef = useRef<HTMLButtonElement>(null);
  const questionTouchTimerRef = useRef<number | null>(null);
  const pendingQuestionHighlightsRef = useRef<PendingQuestionHighlight[]>([]);
  const toolbarInteractingRef = useRef(false);
  const lastTouchEndAtRef = useRef(0);
  const [questionHighlights, setQuestionHighlights] = useState<Record<string, HighlightRange[]>>({});
  const [pendingQuestionHighlights, setPendingQuestionHighlights] = useState<PendingQuestionHighlight[]>([]);
  const [questionFloatingMenu, setQuestionFloatingMenu] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  const setPendingQuestionHL = useCallback((items: PendingQuestionHighlight[]) => {
    pendingQuestionHighlightsRef.current = items;
    setPendingQuestionHighlights(items);
  }, []);

  // Nạp lại highlights câu hỏi theo registrationId + kỹ năng
  useEffect(() => {
    const key = getQuestionHighlightKey(effectiveSkill);
    try {
      const raw = localStorage.getItem(key);
      if (!raw) {
        setQuestionHighlights({});
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const sanitized: Record<string, HighlightRange[]> = {};
        Object.entries(parsed).forEach(([itemId, ranges]) => {
          if (Array.isArray(ranges)) {
            const valid = ranges.filter(
              (r: any) => typeof r?.start === 'number' && typeof r?.end === 'number' && r.end > r.start
            );
            const merged = mergeRanges(valid, Number.MAX_SAFE_INTEGER);
            if (merged.length > 0) {
              sanitized[itemId] = merged;
            }
          }
        });
        setQuestionHighlights(sanitized);
      } else {
        setQuestionHighlights({});
      }
    } catch {
      setQuestionHighlights({});
    }
    setPendingQuestionHL([]);
    setQuestionFloatingMenu({ x: 0, y: 0, visible: false });
  }, [regId, effectiveSkill, shiftIdNum, setPendingQuestionHL]);

  const persistQuestionHighlights = useCallback(
    (nextMap: Record<string, HighlightRange[]>) => {
      const key = getQuestionHighlightKey(effectiveSkill);
      try {
        if (Object.keys(nextMap).length > 0) {
          localStorage.setItem(key, JSON.stringify(nextMap));
        } else {
          localStorage.removeItem(key);
        }
      } catch {
        // ignore storage errors
      }
    },
    [effectiveSkill, regId, shiftIdNum]
  );

  const collectSelectedQuestionItems = useCallback((range: Range): PendingQuestionHighlight[] => {
    const sheet = questionSheetRef.current;
    if (!sheet || range.collapsed) return [];
    const itemNodes = sheet.querySelectorAll<HTMLElement>('[data-hl-item-id]');
    const items: PendingQuestionHighlight[] = [];
    itemNodes.forEach((el) => {
      const itemId = el.getAttribute('data-hl-item-id');
      if (!itemId) return;
      const rawText = el.textContent || '';
      if (!rawText) return;
      const offsets = getSelectionOffsets(range, el, rawText.length);
      if (offsets) {
        let { start, end } = offsets;
        while (start < end && /\s/.test(rawText[start])) start++;
        while (end > start && /\s/.test(rawText[end - 1])) end--;
        if (end > start) {
          items.push({ itemId, start, end });
        }
      }
    });
    return items;
  }, []);

  const detectQuestionSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !sel.toString().trim()) {
      setPendingQuestionHL([]);
      setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
      return;
    }

    const range = sel.getRangeAt(0);
    if (!questionSheetRef.current?.contains(range.commonAncestorContainer)) {
      setPendingQuestionHL([]);
      setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
      return;
    }

    const items = collectSelectedQuestionItems(range);
    if (items.length === 0) {
      setPendingQuestionHL([]);
      setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
      return;
    }

    setPendingQuestionHL(items);
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setQuestionFloatingMenu({
        x: rect.left + rect.width / 2,
        y: Math.max(10, rect.top - 46),
        visible: true,
      });
    }
  }, [collectSelectedQuestionItems, setPendingQuestionHL]);

  const handleQuestionTouchEnd = () => {
    if (questionTouchTimerRef.current !== null) {
      window.clearTimeout(questionTouchTimerRef.current);
    }
    questionTouchTimerRef.current = window.setTimeout(() => {
      questionTouchTimerRef.current = null;
      if (!toolbarInteractingRef.current) {
        detectQuestionSelection();
      }
    }, 120);
  };

  useEffect(() => {
    return () => {
      if (questionTouchTimerRef.current !== null) {
        window.clearTimeout(questionTouchTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let selectionTimerId: number | null = null;

    const handleDocumentMouseUp = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        toolbarInteractingRef.current ||
        (target &&
          (floatingToolbarRef.current?.contains(target) ||
            headerHighlightBtnRef.current?.contains(target)))
      ) {
        return;
      }
      detectQuestionSelection();
    };

    const handleSelectionChange = () => {
      if (toolbarInteractingRef.current) return;
      if (selectionTimerId !== null) {
        window.clearTimeout(selectionTimerId);
      }
      selectionTimerId = window.setTimeout(() => {
        selectionTimerId = null;
        if (toolbarInteractingRef.current) return;
        detectQuestionSelection();
      }, 80);
    };

    document.addEventListener('mouseup', handleDocumentMouseUp);
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('mouseup', handleDocumentMouseUp);
      document.removeEventListener('selectionchange', handleSelectionChange);
      if (selectionTimerId !== null) {
        window.clearTimeout(selectionTimerId);
      }
    };
  }, [detectQuestionSelection]);

  const applyQuestionHighlight = useCallback(() => {
    let items = pendingQuestionHighlightsRef.current;
    if (items.length === 0) {
      const sel = window.getSelection();
      if (
        sel &&
        !sel.isCollapsed &&
        sel.rangeCount > 0 &&
        sel.toString().trim().length > 0 &&
        questionSheetRef.current?.contains(sel.getRangeAt(0).commonAncestorContainer)
      ) {
        items = collectSelectedQuestionItems(sel.getRangeAt(0));
      }
    }
    if (items.length === 0) return;

    setQuestionHighlights((prev) => {
      const next: Record<string, HighlightRange[]> = { ...prev };
      items.forEach(({ itemId, start, end }) => {
        const el = questionSheetRef.current?.querySelector<HTMLElement>(`[data-hl-item-id="${CSS.escape(itemId)}"]`);
        const maxLen = el?.textContent?.length ?? end;
        const existing = next[itemId] || [];
        next[itemId] = mergeRanges([...existing, { start, end }], maxLen);
      });
      persistQuestionHighlights(next);
      return next;
    });

    window.getSelection()?.removeAllRanges();
    setPendingQuestionHL([]);
    setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
  }, [collectSelectedQuestionItems, persistQuestionHighlights, setPendingQuestionHL]);

  const handleRemoveQuestionHighlight = useCallback(
    (itemId: string, index: number) => {
      setQuestionHighlights((prev) => {
        const list = prev[itemId];
        if (!list) return prev;
        const merged = mergeRanges(list, Number.MAX_SAFE_INTEGER);
        const filtered = merged.filter((_, i) => i !== index);
        const next = { ...prev };
        if (filtered.length > 0) {
          next[itemId] = filtered;
        } else {
          delete next[itemId];
        }
        persistQuestionHighlights(next);
        return next;
      });
      setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
    },
    [persistQuestionHighlights]
  );

  const clearAllQuestionHighlights = useCallback(() => {
    setQuestionHighlights({});
    persistQuestionHighlights({});
    setPendingQuestionHL([]);
    setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
  }, [persistQuestionHighlights, setPendingQuestionHL]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        const sel = window.getSelection();
        const hasLiveSelection =
          sel &&
          !sel.isCollapsed &&
          sel.toString().trim().length > 0 &&
          sel.rangeCount > 0;
        const liveInSheet =
          hasLiveSelection &&
          Boolean(questionSheetRef.current?.contains(sel.getRangeAt(0).commonAncestorContainer));

        if (hasLiveSelection && !liveInSheet) {
          return;
        }

        if (pendingQuestionHighlightsRef.current.length > 0 || liveInSheet) {
          e.preventDefault();
          applyQuestionHighlight();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [applyQuestionHighlight]);

  const totalQuestionHighlights = Object.values(questionHighlights).reduce((sum, list) => sum + list.length, 0);

  const getSaveBadgeMeta = () => {
    switch (saveStatus) {
      case 'saving':
        return { label: 'Đang lưu...', badgeClass: 'bg-amber-400/20 text-amber-200 border border-amber-400/30', textClass: 'text-amber-600' };
      case 'saved_server':
        return { label: '✓ Đã lưu hệ thống', badgeClass: 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30', textClass: 'text-emerald-700' };
      case 'saved_local_only':
        return { label: '💾 Đã lưu trên máy', badgeClass: 'bg-sky-500/20 text-sky-200 border border-sky-400/30', textClass: 'text-sky-700' };
      case 'storage_warning':
        return { label: '⚠️ Lưu tạm trên máy', badgeClass: 'bg-rose-500/25 text-rose-200 border border-rose-400/40', textClass: 'text-rose-600' };
      default:
        return { label: '✓ Sẵn sàng lưu', badgeClass: 'bg-white/20 text-white', textClass: 'text-emerald-700' };
    }
  };
  const saveBadgeMeta = getSaveBadgeMeta();

  const renderNoticeBanner = () =>
    noticeMsg ? (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-70 max-w-md w-[calc(100%-2rem)] bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center justify-between gap-3 text-xs">
        <span className="font-bold leading-snug">{noticeMsg}</span>
        <button
          type="button"
          onClick={() => setNoticeMsg(null)}
          className="px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded-lg font-bold cursor-pointer shrink-0"
        >
          Đóng
        </button>
      </div>
    ) : null;

  const renderConfirmModal = () =>
    confirmModal ? (
      <div className="fixed inset-0 z-70 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-3xl border border-slate-200 shadow-2xl p-6 space-y-4">
          <h3 className="text-base font-black text-slate-900">{confirmModal.title}</h3>
          <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">{confirmModal.message}</p>
          <div className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmModal(null)}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-all"
            >
              Hủy / Quay lại
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmModal.type === 'submit') {
                  executeSubmit(false);
                } else if (confirmModal.type === 'switch_reading') {
                  confirmSwitchToReading();
                } else if (confirmModal.type === 'leave') {
                  setConfirmModal(null);
                  navigate('/booking');
                } else if (confirmModal.type === 'reset') {
                  executeResetMyExam();
                }
              }}
              className={`flex-1 min-h-[44px] px-4 py-2.5 text-white rounded-xl text-xs font-black cursor-pointer transition-all ${
                confirmModal.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {confirmModal.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const handleDownloadExamPaperPdf = async () => {
    if (!resultRecord || downloadingPdfType) return;
    try {
      setDownloadingPdfType('exam');
      await downloadExamPaperPdfFile(resultRecord);
    } catch (err: any) {
      const msg = await extractPdfDownloadError(err, 'Không thể tải file PDF đề thi lúc này.');
      setNoticeMsg(msg);
    } finally {
      setDownloadingPdfType(null);
    }
  };

  const handleDownloadAnswerSheetPdf = async () => {
    if (!resultRecord || downloadingPdfType) return;
    try {
      setDownloadingPdfType('answer');
      await downloadCombinedAnswerSheetPdf(resultRecord);
    } catch (err: any) {
      const msg = await extractPdfDownloadError(err, 'Không thể tải file PDF phiếu đáp án lúc này.');
      setNoticeMsg(msg);
    } finally {
      setDownloadingPdfType(null);
    }
  };

  const handleDownloadExamAudio = async () => {
    if (!resultRecord || downloadingPdfType) return;
    try {
      setDownloadingPdfType('audio');
      await downloadExamAudioFile(resultRecord);
    } catch (err: any) {
      const msg = await extractPdfDownloadError(err, 'Không thể tải tệp âm thanh (Audio) lúc này.');
      setNoticeMsg(msg);
    } finally {
      setDownloadingPdfType(null);
    }
  };

  // --- RENDER 1: LOADING HOẶC LỖI ---
  if (loading && !examData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-slate-500">Đang chuẩn bị phòng thi...</p>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 font-sans">
        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm max-w-md w-full text-center space-y-4">
          <span className="text-5xl">⚠️</span>
          <h2 className="text-base font-black text-slate-900">Không thể truy cập</h2>
          <p className="text-xs text-slate-500 font-medium">{errorMsg}</p>
          <button
            onClick={() => navigate('/booking')}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-600/20 cursor-pointer"
          >
            Quay lại Lịch Thi Thử
          </button>
        </div>
      </div>
    );
  }

  // --- RENDER 2: ĐÃ NỘP BÀI (HIỂN THỊ ĐIỂM CÁ NHÂN & REVIEW) ---
  if (resultRecord) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 md:p-8 font-sans flex flex-col items-center justify-center">
        <div className="bg-white max-w-3xl w-full rounded-3xl border border-slate-200/80 shadow-xl overflow-hidden animate-[fadeIn_0.3s_ease-out]">
          <div className="bg-blue-600 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 p-8 text-white text-center relative">
            <span className="text-4xl mb-2 block">🎓</span>
            <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-3 py-1 rounded-full inline-block mb-2">
              KẾT QUẢ THI ONLINE CHÍNH THỨC
            </span>
            <h1 className="text-xl md:text-2xl font-black">{resultRecord.eventTitle}</h1>
            <p className="text-xs text-blue-100 font-medium mt-1">
              Thí sinh: <strong className="text-white">{resultRecord.studentName}</strong> • {resultRecord.shiftName}
            </p>
          </div>

          <div className="p-6 md:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {resultRecord.scoreListening !== null && resultRecord.scoreListening !== undefined && (
                <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-5 text-center flex flex-col items-center justify-center">
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Listening Band</span>
                  <span className="text-4xl font-black text-emerald-600 my-1">{resultRecord.scoreListening.toFixed(1)}</span>
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Đúng {resultRecord.listeningCorrectCount || 0} / 40 câu
                  </span>
                </div>
              )}

              {resultRecord.scoreReading !== null && resultRecord.scoreReading !== undefined && (
                <div className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-5 text-center flex flex-col items-center justify-center">
                  <span className="text-xs font-bold text-blue-800 uppercase tracking-wider">Reading Band</span>
                  <span className="text-4xl font-black text-blue-600 my-1">{resultRecord.scoreReading.toFixed(1)}</span>
                  <span className="text-[11px] font-semibold text-blue-700">
                    Đúng {resultRecord.readingCorrectCount || 0} / 40 câu
                  </span>
                </div>
              )}

              {resultRecord.overallScore !== null && resultRecord.overallScore !== undefined && (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 text-center flex flex-col items-center justify-center text-white sm:col-span-1 shadow-md">
                  <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Overall Band Score</span>
                  <span className="text-4xl font-black text-white my-1">{resultRecord.overallScore.toFixed(1)}</span>
                  <span className="text-[10px] text-slate-400 font-medium">Quy đổi chuẩn Quốc tế</span>
                </div>
              )}
            </div>

            {resultRecord.feedback && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-1">
                <span className="font-bold text-slate-700">Nhận xét từ giáo viên/hệ thống:</span>
                <p className="text-slate-600 italic leading-relaxed">{resultRecord.feedback}</p>
              </div>
            )}

            {resultRecord.allowReview && (
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={downloadingPdfType !== null}
                    onClick={handleDownloadExamPaperPdf}
                    className="flex-1 min-w-[160px] py-2.5 px-4 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-60"
                    title="Tải file PDF đề thi (không bao gồm đáp án)"
                  >
                    <span>📘</span>
                    <span>{downloadingPdfType === 'exam' ? 'Đang tải Đề Thi...' : 'Tải Đề Thi (PDF)'}</span>
                  </button>
                  {(['LISTENING', 'BOTH'].includes((resultRecord.skillType || '').toUpperCase()) ||
                    Boolean(resultRecord.audioUrl?.trim())) && (
                    <button
                      type="button"
                      disabled={downloadingPdfType !== null}
                      onClick={handleDownloadExamAudio}
                      className="flex-1 min-w-[160px] py-2.5 px-4 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-60"
                      title="Tải file Audio đề thi Listening (MP3)"
                    >
                      <span>🎧</span>
                      <span>{downloadingPdfType === 'audio' ? 'Đang tải Audio...' : 'Tải Audio (MP3)'}</span>
                    </button>
                  )}
                  {resultRecord.reviewDetails && resultRecord.reviewDetails.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={downloadingPdfType !== null}
                        onClick={handleDownloadAnswerSheetPdf}
                        className="flex-1 min-w-[160px] py-2.5 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-60"
                        title="Tải file PDF phiếu đáp án và bài làm của bạn"
                      >
                        <span>📄</span>
                        <span>{downloadingPdfType === 'answer' ? 'Đang tạo PDF...' : 'Tải Đáp Án & Bài Làm (PDF)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => exportAnswerSheetCsv(resultRecord)}
                        className="flex-1 min-w-[160px] py-2.5 px-4 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                        title="Tải bảng đối chiếu ra file CSV mở bằng Excel"
                      >
                        <span>📊</span> Tải File Excel (CSV)
                      </button>
                    </>
                  )}
                </div>

                {resultRecord.reviewDetails && resultRecord.reviewDetails.length > 0 && (
                  <>
                    <button
                      onClick={() => setShowReview(!showReview)}
                      className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>{showReview ? '▲ Thu gọn bảng xem lại đáp án' : '▼ Xem chi tiết đáp án & câu trả lời của bạn'}</span>
                    </button>

                    {showReview && (
                      <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-96 overflow-y-auto custom-scrollbar">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 sticky top-0">
                            <tr>
                              <th className="p-3">Câu</th>
                              <th className="p-3">Kỹ năng</th>
                              <th className="p-3">Câu trả lời của bạn</th>
                              <th className="p-3">Đáp án chuẩn</th>
                              <th className="p-3 text-center">Kết quả</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {resultRecord.reviewDetails.map((item, idx) => {
                              const isCorrect = Boolean(item.isCorrect ?? (item as any).correct);
                              return (
                              <tr key={idx} className={isCorrect ? 'bg-emerald-50/30' : 'bg-rose-50/30'}>
                                <td className="p-3 font-bold">{item.questionNumber}</td>
                                <td className="p-3 text-slate-500 font-medium">{item.skill}</td>
                                <td className="p-3 font-semibold text-slate-800">{item.studentAnswer || '(Để trống)'}</td>
                                <td className="p-3 font-bold text-emerald-700">{item.correctAnswer}</td>
                                <td className="p-3 text-center">
                                  {isCorrect ? (
                                    <span className="text-emerald-600 font-bold">✓ Đúng</span>
                                  ) : (
                                    <span className="text-rose-500 font-bold">✗ Sai</span>
                                  )}
                                </td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 flex-wrap gap-2">
              <button
                onClick={() => navigate('/booking')}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                ← Quay lại Trang Chủ
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {isAdmin && (
                  <button
                    onClick={handleResetMyExam}
                    className="px-4 py-2.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5"
                    title="Đặt lại lượt thi của bạn để kiểm thử lại từ đầu"
                  >
                    <span>🔄</span>
                    <span>Reset & Thi Lại (Admin)</span>
                  </button>
                )}

                <button
                  onClick={() => setShowLeaderboardModal(true)}
                  className="px-6 py-2.5 bg-amber-500 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs font-black transition-all shadow-md shadow-amber-500/20 cursor-pointer flex items-center gap-2"
                >
                  <span>🏆 Xem Vị Trí Của Bạn Trên Bảng Xếp Hạng</span>
                  <span>➔</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Bảng Xếp Hạng Đợt Thi */}
        <EventLeaderboardModal
          isOpen={showLeaderboardModal}
          onClose={() => setShowLeaderboardModal(false)}
          eventId={resultRecord.eventId}
          isAdmin={isAdmin}
        />
        {renderConfirmModal()}
        {renderNoticeBanner()}
      </div>
    );
  }

  // --- RENDER 3: PHÒNG CHỜ (EARLY) ---
  if (accessStatus?.status === 'EARLY') {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white font-sans">
        <div className="max-w-md w-full bg-slate-900/90 rounded-3xl border border-slate-800 p-8 text-center space-y-6 shadow-2xl backdrop-blur-md">
          <div className="inline-flex p-4 rounded-3xl bg-blue-500/10 border border-blue-500/30 text-4xl">
            ⏳
          </div>

          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-400 bg-blue-500/20 px-3 py-1 rounded-full border border-blue-500/30">
              PHÒNG CHỜ THI TRỰC TUYẾN
            </span>
            <h1 className="text-xl md:text-2xl font-black mt-3">{accessStatus.eventTitle}</h1>
            <p className="text-xs text-slate-400 font-medium mt-1">
              Ca thi: <strong>{accessStatus.shiftName}</strong>
            </p>
            {(accessStatus.eventDate || accessStatus.windowStart) && (
              <div className="mt-3 bg-red-500/20 border-2 border-red-400/70 rounded-xl px-3.5 py-2">
                <p className="text-sm font-black text-red-300 uppercase tracking-wide">
                  📅 NGÀY THI: {formatExamDateBanner(accessStatus.eventDate || accessStatus.windowStart)}
                </p>
              </div>
            )}
          </div>

          <div className="p-6 bg-slate-800/80 rounded-2xl border border-slate-700/80 space-y-2">
            <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">
              Thời gian đếm ngược đến giờ mở đề:
            </span>
            <span className="font-mono text-4xl md:text-5xl font-black text-amber-400 tracking-wider">
              {formatSeconds(secondsUntilStart)}
            </span>
          </div>

          <div className="text-left bg-slate-900/60 border border-slate-700/60 rounded-xl p-4 text-xs text-slate-300 space-y-1.5 font-medium">
            <p className="font-bold text-white flex items-center gap-1.5">
              <span>📋</span> Quy chế mở đề thi:
            </p>
            <p>• Khung giờ mở đề diễn ra trong suốt thời gian ca thi.</p>
            <p>• Thời gian làm bài <strong>({accessStatus.durationMinutes} phút)</strong> chỉ bắt đầu đếm ngược khi bạn bấm "Bắt đầu làm bài".</p>
            <p>• Hệ thống sẽ tự động chuyển sang trang mở đề ngay khi đồng hồ điểm 00:00:00.</p>
          </div>

          {isAdmin && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-2 text-left">
              <span className="text-[11px] font-bold text-amber-300 block">
                👑 Bạn là Admin: Có thể mở đề kiểm thử ngay mà không cần đợi đếm ngược
              </span>
              <button
                onClick={handleStartExam}
                className="w-full py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-xl text-xs font-black transition-all cursor-pointer shadow-md"
              >
                🚀 Bỏ Qua Chờ & Mở Đề Thi Ngay (Admin Mode)
              </button>
            </div>
          )}

          <button
            onClick={() => navigate('/booking')}
            className="w-full py-2.5 bg-slate-700 hover:bg-slate-600 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            ← Quay lại Trang Chủ
          </button>
        </div>
        {renderNoticeBanner()}
      </div>
    );
  }

  // --- RENDER 4: CỬA SỔ MỞ ĐỀ (OPEN_WINDOW) ---
  if (accessStatus?.status === 'OPEN_WINDOW') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-xl w-full bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-6 shadow-xl animate-[fadeIn_0.3s_ease-out]">
          <div className="inline-flex p-4 rounded-3xl bg-emerald-50 border border-emerald-200 text-4xl">
            🚀
          </div>

          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-100 px-3 py-1 rounded-full border border-emerald-200">
              CỔNG THI ĐANG MỞ
            </span>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 mt-3">{accessStatus.eventTitle}</h1>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Ca thi: <strong>{accessStatus.shiftName}</strong> • Thời lượng: <strong>{accessStatus.durationMinutes} phút</strong>
            </p>
            {(accessStatus.eventDate || accessStatus.windowStart) && (
              <div className="mt-3 bg-red-50 border-2 border-red-300 rounded-xl px-3.5 py-2 inline-block">
                <p className="text-sm font-black text-red-600 uppercase tracking-wide">
                  📅 NGÀY THI: {formatExamDateBanner(accessStatus.eventDate || accessStatus.windowStart)}
                </p>
              </div>
            )}
          </div>

          <div className="p-4 bg-blue-50 border border-blue-200/80 rounded-2xl text-left text-xs text-blue-900 space-y-2">
            <p className="font-bold flex items-center gap-1.5 text-blue-950">
              <span>💡</span> Lưu ý quan trọng trước khi làm bài:
            </p>
            <p>• Cổng mở đề sẽ mở trong suốt ca thi. Bạn đang nằm trong khung giờ hợp lệ để làm bài.</p>
            <p>• Đồng hồ làm bài <strong>{accessStatus.durationMinutes} phút</strong> của bạn sẽ bắt đầu đếm ngược ngay khi bạn bấm nút dưới đây.</p>
            <p>• Có thể sử dụng tính năng <strong>Highlight & Bỏ highlight</strong> trực tiếp trên bài đọc & câu hỏi bằng chuột, chạm hoặc phím tắt <kbd className="bg-white px-1.5 py-0.5 rounded border shadow-sm">Ctrl+H</kbd>.</p>
            <p>• Hệ thống hỗ trợ Auto-save liên tục, không lo mất bài khi mất mạng.</p>
          </div>

          {(accessStatus.skillType === 'LISTENING' || accessStatus.skillType === 'BOTH') && (
            <div className="p-4 bg-purple-50 border border-purple-200/90 rounded-2xl text-left space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <p className="text-xs font-black text-purple-950 flex items-center gap-1.5">
                    <span>🎧</span> Kiểm tra loa / tai nghe (Sound Check)
                  </p>
                  <p className="text-[11px] text-purple-800/90 mt-0.5">
                    Hãy bấm phát thử âm thanh chuông 1.2 giây để chắc chắn tai nghe hoặc loa đang hoạt động tốt trước khi vào thi Listening.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={playSoundCheck}
                  disabled={soundCheckState === 'playing'}
                  className="min-h-[40px] px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer shrink-0 flex items-center gap-1.5"
                >
                  <span>{soundCheckState === 'playing' ? '🔊' : '🔔'}</span>
                  <span>
                    {soundCheckState === 'playing'
                      ? 'Đang phát thử...'
                      : soundCheckState === 'done'
                      ? 'Phát lại Sound Check'
                      : 'Nghe thử âm thanh'}
                  </span>
                </button>
              </div>
              {soundCheckState === 'done' && (
                <p className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5">
                  ✓ Đã phát âm thanh thử! Nếu bạn nghe rõ tiếng chuông, thiết bị của bạn đã sẵn sàng.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <button
              onClick={handleStartExam}
              className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-sm font-black shadow-lg shadow-emerald-600/30 transition-all active:scale-95 cursor-pointer"
            >
              🚀 BẮT ĐẦU LÀM BÀI NGAY
            </button>
            <button
              onClick={() => navigate('/booking')}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              Để lát nữa quay lại
            </button>
          </div>
        </div>
        {renderNoticeBanner()}
      </div>
    );
  }

  // --- RENDER 5: BỎ LỠ CỬA SỔ MỞ ĐỀ (MISSED_WINDOW) ---
  if (accessStatus?.status === 'MISSED_WINDOW') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4 shadow-sm">
          <span className="text-5xl">⏰</span>
          <h2 className="text-base font-black text-rose-700">Đã quá giờ mở đề thi</h2>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">
            Thời gian mở cổng của ca thi này đã kết thúc. Bạn không thể mở bài thi mới được nữa.
          </p>
          {isAdmin && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-2xl space-y-2 text-left">
              <span className="text-[11px] font-bold text-amber-900 block">
                👑 Chế độ Admin: Bạn vẫn có thể mở đề kiểm thử / thi lại dù đã quá khung giờ ca thi.
              </span>
              <button
                onClick={handleStartExam}
                className="w-full py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-xl text-xs font-black transition-all cursor-pointer shadow-sm"
              >
                🚀 Mở Đề Thi Ngay (Admin Mode)
              </button>
            </div>
          )}
          <button
            onClick={() => navigate('/booking')}
            className="w-full py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-all cursor-pointer"
          >
            Quay lại Danh sách Đợt thi
          </button>
        </div>
        {renderNoticeBanner()}
      </div>
    );
  }

  // --- RENDER 6: PHIÊN THI ĐÃ HẾT HẠN (EXPIRED) ---
  if (accessStatus?.status === 'EXPIRED') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-3xl border border-amber-200 p-8 text-center space-y-4 shadow-sm animate-scaleUp">
          <span className="text-5xl">⌛</span>
          <h2 className="text-base font-black text-amber-800">Thời gian làm bài đã kết thúc</h2>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">
            Phiên làm bài của ca thi này đã kết thúc do đã vượt quá thời gian quy định ({accessStatus.durationMinutes || 120} phút).
          </p>
          <div className="space-y-2 pt-2">
            {accessStatus.registrationId && (
              <button
                onClick={async () => {
                  try {
                    setLoading(true);
                    const res = await bookingService.getMyExamResult(accessStatus.registrationId!);
                    setResultRecord(res);
                  } catch (e: any) {
                    setNoticeMsg('Chưa có bảng điểm hoặc bài thi chưa được lưu.');
                  } finally {
                    setLoading(false);
                  }
                }}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-600/20 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>🎓</span>
                <span>Xem Kết Quả & Điểm Thi Đã Thu</span>
              </button>
            )}

            {isAdmin && (
              <button
                onClick={handleResetMyExam}
                className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-xl text-xs font-black transition-all shadow-md shadow-amber-400/20 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>🔄</span>
                <span>Reset Lượt Thi (Chế Độ Admin)</span>
              </button>
            )}

            <button
              onClick={() => navigate('/booking')}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              Quay lại Lịch Thi & Đặt Chỗ
            </button>
          </div>
        </div>
        {renderConfirmModal()}
        {renderNoticeBanner()}
      </div>
    );
  }

  // --- RENDER 7: PHÒNG THI ONLINE (IN_PROGRESS) ---
  if (!examData) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <h2 className="text-sm font-black text-slate-800">Đang khởi tạo phòng thi...</h2>
          <p className="text-xs text-slate-400">Nếu trang không tự cập nhật sau vài giây, vui lòng bấm Tải lại.</p>
          <button
            onClick={() => checkStatus()}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
          >
            Tải Lại Phòng Thi
          </button>
        </div>
      </div>
    );
  }

  const isWarningTime = timeLeft <= 300;
  const isTimeExpired = !!examData && !resultRecord && timeLeft <= 0;
  const isBoth = examData.skillType === 'BOTH';
  const activeSkill = isBoth ? currentStage : examData.skillType;
  const currentSkillQuestions = examData.questions.filter((q) => q.skill === activeSkill);

  // Parse Passages / Listening Parts
  const parsedPassages: PassageData[] = parsePassageData(examData.passageText);
  const currentPassage =
    parsedPassages.find((p) => p.id === activePassageId) ||
    (activeSkill === 'LISTENING'
      ? {
          id: activePassageId,
          title: `Part ${activePassageId}`,
          instruction: `Questions ${(activePassageId - 1) * 10 + 1}-${activePassageId * 10}.`,
          content: '',
          imageUrl: '',
        }
      : parsedPassages[0]);

  const rawAudioUrl = (examData.audioUrl || '').trim();
  const isExternalNonDriveAudio =
    (rawAudioUrl.startsWith('http://') || rawAudioUrl.startsWith('https://')) &&
    !rawAudioUrl.includes('drive.google.com') &&
    !rawAudioUrl.includes('docs.google.com');
  const resolvedAudioSrc = resolveExamAudioUrl(examData.audioUrl, getBackendBaseUrl(), audioUseProxyFallback);

  // Đếm số câu đã làm trong kỹ năng hiện tại
  let currentSkillAnsweredCount = 0;
  currentSkillQuestions.forEach((q) => {
    const k1 = `${q.skill}_${q.questionNumber}`;
    const k2 = String(q.questionNumber);
    if (answers[k1] || answers[k2]) currentSkillAnsweredCount++;
  });

  // Chọn câu hỏi từ Navigator -> Cuộn đến câu hỏi & chuyển tab Passage tương ứng
  const handleSelectQuestion = (num: number) => {
    setActiveQuestionNum(num);

    // Tự động chuyển Passage ở cột trái nếu là bài Reading hoặc Listening
    if (activeSkill === 'READING') {
      if (num <= 13) setActivePassageId(1);
      else if (num <= 26) setActivePassageId(2);
      else setActivePassageId(3);
    } else if (activeSkill === 'LISTENING') {
      if (num <= 10) setActivePassageId(1);
      else if (num <= 20) setActivePassageId(2);
      else if (num <= 30) setActivePassageId(3);
      else setActivePassageId(4);
    }

    const el = document.getElementById(`q_box_${activeSkill}_${num}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    setMobileTab('questions');
  };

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
              onClick={handleResetMyExam}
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
            onClick={() =>
              setConfirmModal({
                type: 'leave',
                title: 'Thoát phòng thi?',
                message: 'Thoát phòng thi? Đồng hồ vẫn sẽ tiếp tục chạy theo thời gian thực và đáp án của bạn đang được lưu tự động.',
                confirmLabel: 'Rời phòng thi',
                danger: true,
              })
            }
            className="p-1.5 min-w-[40px] min-h-[40px] bg-slate-50 text-slate-500 hover:bg-rose-50 hover:text-rose-600 rounded-xl transition-all cursor-pointer shrink-0 flex items-center justify-center"
            title="Rời phòng thi"
          >
            ←
          </button>
          <div className="min-w-0">
            <h1 className="text-xs md:text-sm font-black text-slate-900 truncate max-w-[150px] sm:max-w-xs md:max-w-md">
              {examData.eventTitle}
            </h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              {isBoth ? (
                <span className={`text-[9px] md:text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                  currentStage === 'LISTENING'
                    ? 'bg-purple-100 text-purple-800 border border-purple-200'
                    : 'bg-blue-100 text-blue-800 border border-blue-200'
                }`}>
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
        <div className="flex items-center gap-2 md:gap-3 shrink-0">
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
              onClick={handleCompleteListeningAndSwitchToReading}
              className="px-3 md:px-4 py-1.5 bg-purple-600 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-purple-600/20 transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <span className="hidden sm:inline">Nộp Listening & Sang Reading</span>
              <span className="sm:hidden">Sang Reading</span>
              <span>➔</span>
            </button>
          ) : (
            <button
              onClick={() => handleSubmit(false)}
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
                onClick={() => skipAudio(-5)}
                className="px-2 py-1 bg-white/10 hover:bg-white/20 text-purple-100 rounded-lg text-[10px] font-black transition-colors cursor-pointer"
                title="Tua lại 5 giây"
              >
                ⏪ -5s
              </button>
              <button
                type="button"
                onClick={() => skipAudio(5)}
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
                    onClick={() => setPlaybackRate(rate)}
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
                  onClick={handleCompleteListeningAndSwitchToReading}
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
              onPlay={() => setAudioPlayBlocked(false)}
              onLoadedMetadata={() => {
                if (audioRef.current) {
                  audioRef.current.playbackRate = playbackRate;
                }
              }}
              onCanPlay={() => setAudioLoadError(false)}
              onError={() => {
                if (!audioUseProxyFallback && isExternalNonDriveAudio) {
                  setAudioUseProxyFallback(true);
                  setAudioLoadError(false);
                } else {
                  setAudioLoadError(true);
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
                  audioRef.current.play().then(() => setAudioPlayBlocked(false)).catch(() => {});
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
                  setAudioLoadError(false);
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
          onClick={() => setMobileTab('content')}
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
          onClick={() => setMobileTab('questions')}
          className={`flex-1 min-h-[38px] py-1.5 px-1.5 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
            mobileTab === 'questions'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span>📝 Câu hỏi</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
            mobileTab === 'questions' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-700'
          }`}>
            {currentSkillAnsweredCount}/40
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('split')}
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
          onClick={() => setMobileTab('navigator')}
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
      {isTimeExpired && !resultRecord && (
        <div className="bg-amber-50 border-b border-amber-300 px-3 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
          <div className="text-xs font-black text-amber-950 flex items-center gap-2">
            <span>⏰ Đã hết giờ làm bài — Bài làm đã được khóa.</span>
          </div>
          {submitError && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => executeSubmit(true)}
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
              onClick={() => executeSubmit(isTimeExpired)}
              className="min-h-[36px] px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Đang thử lại...' : '🔄 Thử Nộp Bài Lại'}
            </button>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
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
        <div className={`w-full lg:w-[44%] xl:w-[46%] min-h-0 flex flex-col overflow-hidden relative bg-white rounded-2xl md:rounded-3xl border border-slate-200/80 shadow-xs ${
          mobileTab === 'split'
            ? 'flex-[9_9_0%] lg:flex-none lg:h-full flex'
            : mobileTab === 'content'
            ? 'h-full lg:h-full flex'
            : 'hidden lg:flex lg:h-full'
        }`}>
          {/* THANH HEADER ĐIỀU KHIỂN ĐỀ THI: CHỌN PART / PASSAGE HOẶC CHUYỂN ĐỔI PDF */}
          <div className="p-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
              {(activeSkill === 'LISTENING' ? [1, 2, 3, 4] : [1, 2, 3]).map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => {
                    setActivePassageId(num);
                    setLeftTab('passage');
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
                onClick={() => setLeftTab(leftTab === 'pdf' ? 'passage' : 'pdf')}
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
                <InteractivePdfViewer
                  pdfUrl={examData.pdfUrl}
                  storageKey={pdfHighlightKey}
                />
              </div>
            ) : (currentPassage && (currentPassage.content || currentPassage.imageUrl || currentPassage.title || currentPassage.instruction)) ? (
              <TextHighlightViewer
                content={currentPassage.content}
                title={currentPassage.title}
                instruction={currentPassage.instruction}
                imageUrl={currentPassage.imageUrl}
                storageKey={getTextHighlightKey(activeSkill, activePassageId)}
                onImageClick={(url) => setPreviewImageUrl(url)}
              />
            ) : examData.pdfUrl ? (
              // Nếu chưa có text của passage nhưng có PDF URL -> tự động hiển thị PDF đề thi luôn!
              <div className="w-full h-full overflow-hidden">
                <InteractivePdfViewer
                  pdfUrl={examData.pdfUrl}
                  storageKey={pdfHighlightKey}
                />
              </div>
            ) : (
              <div className="w-full h-full p-6 flex flex-col justify-between overflow-y-auto custom-scrollbar">
                <div className="space-y-4">
                  <div className="p-5 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl border border-blue-200/80 space-y-2 text-center">
                    <span className="text-3xl">🎧</span>
                    <h4 className="font-black text-slate-800 text-sm">
                      {activeSkill === 'LISTENING' ? 'IELTS Academic Listening' : 'IELTS Academic Reading'}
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
                        <li>Sau khi hoàn thành phần Listening, bấm <strong className="text-purple-700">"Sang Reading ➔"</strong> để làm tiếp phần Đọc.</li>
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
        <div className={`w-full lg:w-[32%] xl:w-[33%] min-h-0 flex flex-col bg-white rounded-2xl md:rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs ${
          mobileTab === 'split'
            ? 'flex-[11_11_0%] lg:flex-none lg:h-full flex'
            : mobileTab === 'questions'
            ? 'h-full lg:h-full flex'
            : 'hidden lg:flex lg:h-full'
        }`}>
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
                    applyQuestionHighlight();
                  }}
                  onTouchCancel={() => {
                    toolbarInteractingRef.current = false;
                  }}
                  onClick={() => {
                    if (Date.now() - lastTouchEndAtRef.current < 400) return;
                    applyQuestionHighlight();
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
                  onClick={clearAllQuestionHighlights}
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
              style={{ left: `${Math.min(window.innerWidth - 160, Math.max(160, questionFloatingMenu.x))}px`, top: `${questionFloatingMenu.y}px` }}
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
                  applyQuestionHighlight();
                }}
                onTouchCancel={() => {
                  toolbarInteractingRef.current = false;
                }}
                onClick={() => {
                  if (Date.now() - lastTouchEndAtRef.current < 400) return;
                  applyQuestionHighlight();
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
                  setPendingQuestionHL([]);
                  setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
                }}
                onTouchCancel={() => {
                  toolbarInteractingRef.current = false;
                }}
                onClick={() => {
                  if (Date.now() - lastTouchEndAtRef.current < 400) return;
                  setPendingQuestionHL([]);
                  setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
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
            onTouchEnd={handleQuestionTouchEnd}
            className="flex-1 min-h-0 p-3 md:p-4 overflow-y-auto custom-scrollbar space-y-3 bg-slate-50/50 relative select-text"
          >
            {currentSkillQuestions.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs font-medium">
                Chưa có câu hỏi nào được khai báo cho phần thi này.
              </div>
            ) : (() => {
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
                const val = answers[answerKey] !== undefined ? answers[answerKey] : (answers[String(q.questionNumber)] || '');
                const isActive = activeQuestionNum === q.questionNumber;
                const isFlagged = !!reviewFlags[answerKey];
                const parsedQ = parseQuestionData(q.questionText);
                const partNum = q.questionNumber <= 10 ? 1 : q.questionNumber <= 20 ? 2 : q.questionNumber <= 30 ? 3 : 4;

                // Nhóm nhiều câu hỏi không phân biệt thứ tự (VD: Câu 21-23 chọn 3 trong A-F)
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

                    const letters = parsedQ.optionLetters && parsedQ.optionLetters.length > 0
                      ? parsedQ.optionLetters
                      : (parsedQ.options && Object.keys(parsedQ.options).length > 0)
                        ? Object.keys(parsedQ.options)
                        : ['A', 'B', 'C', 'D', 'E', 'F'];
                    const isGroupActive = groupQuestions.some((gq) => gq.questionNumber === activeQuestionNum);
                    const slotKeys = groupQuestions.map((gq) => `${gq.skill}_${gq.questionNumber}`);
                    const selectedLetters = slotKeys
                      .map((sk, i) => {
                        const sv = answers[sk] !== undefined ? answers[sk] : (answers[String(groupQuestions[i].questionNumber)] || '');
                        return sv.trim().toUpperCase();
                      })
                      .filter(Boolean);

                    const toggleGroupLetter = (letter: string) => {
                      if (isTimeExpired || submitting) return;
                      const existingIdx = slotKeys.findIndex((sk, i) => {
                        const sv = answers[sk] !== undefined ? answers[sk] : (answers[String(groupQuestions[i].questionNumber)] || '');
                        return sv.trim().toUpperCase() === letter;
                      });
                      if (existingIdx !== -1) {
                        handleAnswerChange(slotKeys[existingIdx], '');
                        return;
                      }
                      const emptyIdx = slotKeys.findIndex((sk, i) => {
                        const sv = answers[sk] !== undefined ? answers[sk] : (answers[String(groupQuestions[i].questionNumber)] || '');
                        return !sv.trim();
                      });
                      if (emptyIdx !== -1) {
                        handleAnswerChange(slotKeys[emptyIdx], letter);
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
                            isGroupActive ? 'border-purple-500 ring-2 ring-purple-100 shadow-sm' : 'border-purple-200 shadow-2xs'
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
                                  onRemoveRange={handleRemoveQuestionHighlight}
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
                              onClick={() => setPreviewImageUrl(normalizeImageUrl(parsedQ.imageUrl!))}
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

                        {/* Các lựa chọn A..F để bấm chọn nhanh */}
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
                                    if (sel && !sel.isCollapsed && sel.rangeCount > 0 && sel.toString().trim().length > 0) {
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
                                    isTimeExpired || submitting ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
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
                                      isSelected ? 'border-purple-600 bg-purple-600 text-white' : 'border-slate-300 bg-white'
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
                                      onRemoveRange={handleRemoveQuestionHighlight}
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

                        {/* Các ô đáp án đồng bộ theo từng câu (có thể tự gõ hoặc bấm chip ở trên) */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                          {groupQuestions.map((gq) => {
                            const gKey = `${gq.skill}_${gq.questionNumber}`;
                            const gVal = answers[gKey] !== undefined ? answers[gKey] : (answers[String(gq.questionNumber)] || '');
                            return (
                              <div key={gKey} id={`q_box_${gKey}`} className="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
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
                                  onFocus={() => setActiveQuestionNum(gq.questionNumber)}
                                  onChange={(e) => handleAnswerChange(gKey, e.target.value)}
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
                const promptText = formatPromptBlanks(parsedQ.prompt) || `Câu hỏi số ${q.questionNumber}`;

                return (
                  <React.Fragment key={answerKey}>
                    {partDivider}
                    <div
                      id={`q_box_${answerKey}`}
                      onClick={() => setActiveQuestionNum(q.questionNumber)}
                      className={`p-3.5 bg-white rounded-2xl border transition-all ${
                        isActive ? 'border-blue-500 ring-2 ring-blue-100 shadow-sm' : 'border-slate-200/90 shadow-2xs'
                      }`}
                    >
                    {/* Header câu hỏi: Số câu badge tròn + Nội dung + Nút gắn cờ Review */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-xs font-black shrink-0 mt-0.5">
                          {q.questionNumber}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          {(parsedQ.type === 'TFNG' || parsedQ.type === 'YNNG') && (
                            <span className={`inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                              parsedQ.type === 'YNNG'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-sky-50 text-sky-700 border-sky-200'
                            }`}>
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
                              onRemoveRange={handleRemoveQuestionHighlight}
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReviewFlags((prev) => ({ ...prev, [answerKey]: !prev[answerKey] }));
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

                    {/* Hình ảnh bản đồ/sơ đồ gắn riêng theo câu hỏi (nếu có) */}
                    {parsedQ.imageUrl && (
                      <div className="my-2.5 p-2 bg-slate-50 border border-slate-200 rounded-xl inline-block">
                        <img
                          src={normalizeImageUrl(parsedQ.imageUrl)}
                          alt={`Minh họa câu ${q.questionNumber}`}
                          className="max-h-56 max-w-full rounded-lg object-contain cursor-zoom-in hover:opacity-95 bg-slate-100"
                          onClick={() => setPreviewImageUrl(normalizeImageUrl(parsedQ.imageUrl!))}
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
                          onClick={() => setPreviewImageUrl(normalizeImageUrl(parsedQ.imageUrl!))}
                        >
                          🔍 Nhấp để phóng to bản đồ/sơ đồ
                        </span>
                      </div>
                    )}

                    {/* Khu vực chọn / điền đáp án theo dạng */}
                    <div className="pt-2.5">
                      {parsedQ.type === 'MULTIPLE_CHOICE' ? (
                        <div className="space-y-1.5">
                          {(() => {
                            const mcKeys: string[] = (parsedQ.optionLetters && parsedQ.optionLetters.length > 0)
                              ? parsedQ.optionLetters
                              : (parsedQ.options && Object.keys(parsedQ.options).length > 0)
                                ? Object.keys(parsedQ.options)
                                : ['A', 'B', 'C', 'D'];
                            return mcKeys.map((optKey) => {
                              const optText = parsedQ.options?.[optKey] || `Lựa chọn ${optKey}`;
                              const optItemId = `${answerKey}_opt_${optKey}`;
                              const isSelected = (val || '').trim().toUpperCase() === optKey.toUpperCase();
                              return (
                                <label
                                  key={optKey}
                                  onClick={(e) => {
                                    const sel = window.getSelection();
                                    if (sel && !sel.isCollapsed && sel.rangeCount > 0 && sel.toString().trim().length > 0) {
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
                                    isTimeExpired || submitting ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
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
                                    onChange={() => handleAnswerChange(answerKey, optKey)}
                                  />
                                  <div
                                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 text-[9px] font-bold transition-all select-none ${
                                      isSelected ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white'
                                    }`}
                                  >
                                    {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                                  </div>
                                  <div className="flex-1 text-xs text-slate-800 leading-relaxed select-text">
                                    <strong className="mr-1.5 font-bold">{optKey}.</strong>
                                    <HighlightableText
                                      itemId={optItemId}
                                      text={optText}
                                      ranges={questionHighlights[optItemId]}
                                      onRemoveRange={handleRemoveQuestionHighlight}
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
                              const currentTokens = (val || '').toUpperCase().split(/[,&+;\s]+/).filter(Boolean);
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
                                    const lettersOrder = parsedQ.optionLetters || ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
                                    const ordered = lettersOrder.filter((l) => nextSet.has(l));
                                    handleAnswerChange(answerKey, ordered.join(', '));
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
                            onChange={(e) => handleAnswerChange(answerKey, e.target.value)}
                            onFocus={() => setActiveQuestionNum(q.questionNumber)}
                            className="w-full px-3 py-2 text-base lg:text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-purple-600 transition-all disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                          />
                        </div>
                      ) : parsedQ.type === 'TFNG' || parsedQ.type === 'YNNG' ? (
                        <div className="flex flex-wrap gap-2">
                          {(parsedQ.type === 'YNNG'
                            ? ['YES', 'NO', 'NOT GIVEN']
                            : ['TRUE', 'FALSE', 'NOT GIVEN']
                          ).map((choice) => {
                            const isSelected = (val || '').trim().toUpperCase() === choice;
                            return (
                              <button
                                type="button"
                                key={choice}
                                disabled={isTimeExpired || submitting}
                                onClick={() => handleAnswerChange(answerKey, choice)}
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
                          onChange={(e) => handleAnswerChange(answerKey, e.target.value)}
                          onFocus={() => setActiveQuestionNum(q.questionNumber)}
                          className="w-full px-3 py-2 text-base lg:text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-600 transition-all disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                        />
                      )}
                    </div>
                  </div>
                  </React.Fragment>
                );
              });
            })()}
          </div>
        </div>

        {/* CỘT 3 (PHẢI): ĐỒNG HỒ, NỘP BÀI & BẢNG ĐIỀU HƯỚNG CÂU HỎI THEO PASSAGE */}
        <div className={`w-full lg:w-[24%] xl:w-[21%] h-full min-h-0 flex flex-col bg-white rounded-2xl md:rounded-3xl border border-slate-200/80 p-3 md:p-4 shadow-xs overflow-hidden shrink-0 ${
          mobileTab === 'navigator' ? 'flex' : 'hidden lg:flex'
        }`}>
          {/* ĐỒNG HỒ & NÚT NỘP BÀI */}
          <div className="pb-3 border-b border-slate-100 space-y-2.5 shrink-0">
            <div>
              <span className="text-[11px] font-bold text-slate-400 block mb-0.5">Thời gian còn lại:</span>
              <span className={`font-mono text-2xl md:text-3xl font-black block tracking-wider ${
                isWarningTime ? 'text-rose-600 animate-pulse' : 'text-slate-900'
              }`}>
                {formatSeconds(timeLeft)}
              </span>
            </div>

            {/* Nút nộp bài */}
            {isBoth && currentStage === 'LISTENING' && timeLeft > 0 ? (
              <button
                onClick={handleCompleteListeningAndSwitchToReading}
                className="w-full min-h-[44px] py-2.5 bg-purple-600 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-purple-600/20 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Nộp Listening & Sang Reading</span>
                <span>➔</span>
              </button>
            ) : (
              <button
                onClick={() => handleSubmit(false)}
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

            {/* Thông tin lưu bài */}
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
                      const isFilled = !!answers[answerKey] || !!answers[String(q.questionNumber)];
                      const isActive = activeQuestionNum === q.questionNumber;
                      const isFlagged = !!reviewFlags[answerKey];

                      return (
                        <button
                          key={answerKey}
                          type="button"
                          onClick={() => handleSelectQuestion(q.questionNumber)}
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

      {/* LIGHTBOX MODAL PHÓNG TO HÌNH ẢNH BẢN ĐỒ / SƠ ĐỒ */}
      {previewImageUrl && (
        <div
          onClick={() => setPreviewImageUrl(null)}
          className="fixed inset-0 z-60 bg-black/85 flex items-center justify-center p-4 cursor-zoom-out animate-[fadeIn_0.15s_ease-out]"
        >
          <div className="relative max-w-5xl max-h-[92vh] flex flex-col items-center">
            <button
              onClick={() => setPreviewImageUrl(null)}
              className="absolute -top-10 right-0 text-white font-black text-xs bg-white/20 hover:bg-white/40 px-3 py-1 rounded-full cursor-pointer"
            >
              ✕ Đóng ảnh
            </button>
            <img
              src={normalizeImageUrl(previewImageUrl)}
              alt="Map Enlarged"
              className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl border border-white/20 bg-slate-900"
              onError={(e) => {
                const img = e.currentTarget;
                const driveId = getGoogleDriveFileId(previewImageUrl);
                if (driveId && !img.dataset.fallbackTried) {
                  img.dataset.fallbackTried = 'true';
                  img.src = `https://drive.google.com/thumbnail?id=${driveId}&sz=w1600`;
                }
              }}
            />
          </div>
        </div>
      )}
      {renderConfirmModal()}
      {renderNoticeBanner()}
    </div>
  );
}
