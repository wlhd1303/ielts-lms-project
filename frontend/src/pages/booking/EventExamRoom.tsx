import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  bookingService,
  type ExamAccessStatus,
  type StartExamResponse,
  type ExamSubmissionResult,
} from '../../services/bookingService';
import { getBackendBaseUrl } from '../../services/axiosClient';
import {
  parsePassageData,
  type PassageData,
  normalizeImageUrl,
  getGoogleDriveFileId,
  resolveExamAudioUrl
} from '../../types/eventExamTypes';
import {
  type HighlightRange,
  mergeRanges,
  getSelectionOffsets,
} from '../../components/exam/HighlightableText';
import ClassicIeltsExamWorkspace from '../../components/exam/layouts/ClassicIeltsExamWorkspace';
import LegacyEventExamWorkspace from '../../components/exam/layouts/LegacyEventExamWorkspace';
import {
  buildExamPartGroups,
  type ExamLayoutMode,
  type ExamMobileTab,
  type PendingQuestionHighlight,
} from '../../components/exam/layouts/examWorkspaceTypes';
import EventLeaderboardModal from '../../components/booking/EventLeaderboardModal';
import {
  downloadCombinedAnswerSheetPdf,
  downloadExamAudioFile,
  downloadExamPaperPdfFile,
  exportAnswerSheetCsv,
  extractPdfDownloadError
} from '../../utils/answerSheetExport';

const LAYOUT_MODE_STORAGE_KEY = 'event_exam_layout_mode';

export default function EventExamRoom() {
  const { shiftId } = useParams();
  const shiftIdNum = Number(shiftId);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [layoutMode, setLayoutMode] = useState<ExamLayoutMode>(() => {
    const queryLayout = searchParams.get('layout');
    if (queryLayout === 'legacy' || queryLayout === 'classic') {
      return queryLayout;
    }
    try {
      const saved = localStorage.getItem(LAYOUT_MODE_STORAGE_KEY);
      if (saved === 'legacy' || saved === 'classic') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'classic';
  });

  const pendingAudioRestoreRef = useRef<{
    currentTime: number;
    paused: boolean;
    playbackRate: number;
  } | null>(null);

  const handleChangeLayoutMode = useCallback((mode: ExamLayoutMode) => {
    const audioEl = audioRef.current;
    if (audioEl) {
      pendingAudioRestoreRef.current = {
        currentTime: Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : 0,
        paused: audioEl.paused,
        playbackRate: audioEl.playbackRate,
      };
    }
    setLayoutMode(mode);
    try {
      localStorage.setItem(LAYOUT_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('layout', mode);
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  }, []);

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
  const [mobileTab, setMobileTab] = useState<ExamMobileTab>('content');
  const [activeQuestionNum, setActiveQuestionNum] = useState<number | null>(null);
  const pendingScrollQuestionRef = useRef<{ num: number; focusInput?: boolean } | null>(null);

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

    let targetSkill: 'LISTENING' | 'READING' = 'READING';
    if (data.skillType === 'BOTH') {
      if (savedStage === 'READING') {
        setCurrentStage('READING');
        setCompletedListening(true);
        setLeftTab(defaultToPdf ? 'pdf' : 'passage');
        targetSkill = 'READING';
      } else {
        setCurrentStage('LISTENING');
        setCompletedListening(false);
        setLeftTab(defaultToPdf ? 'pdf' : 'passage');
        targetSkill = 'LISTENING';
      }
    } else if (data.skillType === 'LISTENING') {
      setCurrentStage('LISTENING');
      setLeftTab(defaultToPdf ? 'pdf' : 'passage');
      targetSkill = 'LISTENING';
    } else {
      setCurrentStage('READING');
      setLeftTab(defaultToPdf ? 'pdf' : 'passage');
      targetSkill = 'READING';
    }

    const parsed = parsePassageData(data.passageText);
    const skillQs = data.questions.filter((q) => q.skill === targetSkill);
    const groups = buildExamPartGroups(targetSkill, skillQs, parsed, {});
    if (groups.length > 0) {
      setActivePassageId(groups[0].id);
      setActiveQuestionNum(groups[0].questions[0]?.questionNumber ?? null);
    } else {
      setActivePassageId(1);
      setActiveQuestionNum(null);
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
    pendingAudioRestoreRef.current = null;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {
        // ignore
      }
    }
    setAudioPlayBlocked(false);
    setConfirmModal(null);
    setCompletedListening(true);
    setCurrentStage('READING');

    const parsed = parsePassageData(examData.passageText);
    const readingQs = examData.questions.filter((q) => q.skill === 'READING');
    const groups = buildExamPartGroups('READING', readingQs, parsed, answersRef.current);
    if (groups.length > 0) {
      setActivePassageId(groups[0].id);
      setActiveQuestionNum(groups[0].questions[0]?.questionNumber ?? null);
    } else {
      setActivePassageId(1);
      setActiveQuestionNum(null);
    }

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
    pendingAudioRestoreRef.current = null;
    setAudioUseProxyFallback(false);
    setAudioLoadError(false);
  }, [examData?.audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, examData?.audioUrl, currentStage, audioUseProxyFallback, layoutMode]);

  useEffect(() => {
    if (!examData || resultRecord) return;
    const isListeningStage =
      examData.skillType === 'LISTENING' ||
      (examData.skillType === 'BOTH' && currentStage === 'LISTENING');
    if (!isListeningStage) {
      pendingAudioRestoreRef.current = null;
      setAudioPlayBlocked(false);
      return;
    }
    const audioEl = audioRef.current;
    if (!audioEl) return;

    const snapshot = pendingAudioRestoreRef.current;
    if (snapshot) {
      let cleanedUp = false;
      const applyRestore = () => {
        if (cleanedUp) return;
        pendingAudioRestoreRef.current = null;
        const duration = Number.isFinite(audioEl.duration) ? audioEl.duration : Infinity;
        const safeTime = Math.max(0, Math.min(duration, snapshot.currentTime));
        try {
          if (safeTime > 0) {
            audioEl.currentTime = safeTime;
          }
        } catch {
          // ignore seek error if stream is non-seekable
        }
        audioEl.playbackRate = snapshot.playbackRate || playbackRate;
        if (snapshot.paused) {
          audioEl.pause();
          setAudioPlayBlocked(false);
        } else {
          const playPromise = audioEl.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              setAudioPlayBlocked(true);
            });
          }
        }
      };

      if (audioEl.readyState >= 1) {
        applyRestore();
        return;
      }
      audioEl.addEventListener('loadedmetadata', applyRestore, { once: true });
      return () => {
        cleanedUp = true;
        audioEl.removeEventListener('loadedmetadata', applyRestore);
      };
    }

    audioEl.playbackRate = playbackRate;
    const playPromise = audioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setAudioPlayBlocked(true);
      });
    }
  }, [examData, currentStage, resultRecord, layoutMode]);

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
      pendingAudioRestoreRef.current = null;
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

  // Deferred cross-part scroll & optional input focus after React renders the target Part
  useEffect(() => {
    const target = pendingScrollQuestionRef.current;
    if (!target || !examData) return;
    const rafId = window.requestAnimationFrame(() => {
      pendingScrollQuestionRef.current = null;
      const el = document.getElementById(`q_box_${effectiveSkill}_${target.num}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (target.focusInput) {
        const inputEl = document.querySelector<HTMLInputElement>(
          `[data-q-input="${target.num}"]`
        );
        if (inputEl && !inputEl.disabled) {
          inputEl.focus({ preventScroll: true });
        }
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [activePassageId, activeQuestionNum, mobileTab, layoutMode, currentStage, examData, effectiveSkill]);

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
                  navigate('/booking?tab=events');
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
            onClick={() => navigate('/booking?tab=events')}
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
                onClick={() => navigate('/booking?tab=events')}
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
            onClick={() => navigate('/booking?tab=events')}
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
              onClick={() => navigate('/booking?tab=events')}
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
            onClick={() => navigate('/booking?tab=events')}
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
              onClick={() => navigate('/booking?tab=events')}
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
  const activeSkill: 'LISTENING' | 'READING' = isBoth
    ? currentStage
    : examData.skillType === 'LISTENING'
    ? 'LISTENING'
    : 'READING';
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
    const val = answers[k1] !== undefined ? answers[k1] : (answers[k2] || '');
    if (val.trim() !== '') currentSkillAnsweredCount++;
  });

  const getPassageIdForQuestion = (num: number): number => {
    const groups = buildExamPartGroups(activeSkill, currentSkillQuestions, parsedPassages, answers);
    const found = groups.find((g) => g.questions.some((q) => q.questionNumber === num));
    if (found) return found.id;
    if (activeSkill === 'READING') {
      if (num <= 13) return 1;
      if (num <= 26) return 2;
      return 3;
    }
    if (num <= 10) return 1;
    if (num <= 20) return 2;
    if (num <= 30) return 3;
    return 4;
  };

  // Chọn câu hỏi từ Navigator / Bottom Bar / Card -> Đồng bộ Part & cuộn mượt khi cần
  const handleSelectQuestion = (num: number, focusInput = false) => {
    const targetPassageId = getPassageIdForQuestion(num);
    const crossingPart = targetPassageId !== activePassageId;
    setActiveQuestionNum(num);
    if (crossingPart) {
      setActivePassageId(targetPassageId);
    }

    const el = document.getElementById(`q_box_${activeSkill}_${num}`);
    const sheet = questionSheetRef.current;
    const isAlreadyVisibleInSheet = (() => {
      if (!el || !sheet) return false;
      const elRect = el.getBoundingClientRect();
      const sheetRect = sheet.getBoundingClientRect();
      return elRect.top >= sheetRect.top + 8 && elRect.bottom <= sheetRect.bottom - 8;
    })();

    if (crossingPart || focusInput || !isAlreadyVisibleInSheet) {
      pendingScrollQuestionRef.current = { num, focusInput };
    }

    if (layoutMode === 'legacy' && mobileTab === 'navigator') {
      setMobileTab('questions');
    } else if (mobileTab === 'content') {
      setMobileTab('questions');
    }
  };

  const handleNavigateRelative = (delta: -1 | 1) => {
    const sorted = [...currentSkillQuestions].sort((a, b) => a.questionNumber - b.questionNumber);
    if (sorted.length === 0) return;
    const idx = activeQuestionNum === null ? -1 : sorted.findIndex((q) => q.questionNumber === activeQuestionNum);
    const nextIdx = idx === -1 ? 0 : Math.max(0, Math.min(sorted.length - 1, idx + delta));
    const nextQ = sorted[nextIdx];
    if (nextQ) {
      handleSelectQuestion(nextQ.questionNumber, true);
    }
  };

  const handleSelectPassage = (passageId: number, activateFirstQuestion = false) => {
    setActivePassageId(passageId);
    setLeftTab('passage');
    if (activateFirstQuestion) {
      const groups = buildExamPartGroups(activeSkill, currentSkillQuestions, parsedPassages, answers);
      const grp = groups.find((g) => g.id === passageId);
      const firstNum = grp?.questions[0]?.questionNumber;
      if (firstNum !== undefined) {
        setActiveQuestionNum(firstNum);
        pendingScrollQuestionRef.current = { num: firstNum, focusInput: false };
      }
    }
  };

  const handleToggleFlag = (answerKey: string) => {
    setReviewFlags((prev) => ({ ...prev, [answerKey]: !prev[answerKey] }));
  };

  const workspaceProps = {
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
    getTextHighlightKey: (skill: string, passageNum: number) => getTextHighlightKey(skill, passageNum),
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
    layoutMode,
    formatSeconds,
    onLeaveRequest: () =>
      setConfirmModal({
        type: 'leave',
        title: 'Thoát phòng thi?',
        message: 'Thoát phòng thi? Đồng hồ vẫn sẽ tiếp tục chạy theo thời gian thực và đáp án của bạn đang được lưu tự động.',
        confirmLabel: 'Rời phòng thi',
        danger: true,
      }),
    onResetMyExam: handleResetMyExam,
    onSubmit: handleSubmit,
    onRetrySubmit: () => executeSubmit(isTimeExpired),
    onDismissSubmitError: () => setSubmitError(null),
    onSwitchToReading: handleCompleteListeningAndSwitchToReading,
    onAnswerChange: handleAnswerChange,
    onToggleFlag: handleToggleFlag,
    onSelectQuestion: handleSelectQuestion,
    onNavigateRelative: handleNavigateRelative,
    onSelectPassage: handleSelectPassage,
    onSetLeftTab: setLeftTab,
    onSetMobileTab: setMobileTab,
    onPreviewImage: (url: string) => setPreviewImageUrl(url),
    onSkipAudio: skipAudio,
    onSetPlaybackRate: setPlaybackRate,
    onSetAudioPlayBlocked: setAudioPlayBlocked,
    onSetAudioLoadError: setAudioLoadError,
    onSetAudioUseProxyFallback: setAudioUseProxyFallback,
    onQuestionTouchEnd: handleQuestionTouchEnd,
    onApplyQuestionHighlight: applyQuestionHighlight,
    onRemoveQuestionHighlight: handleRemoveQuestionHighlight,
    onClearAllQuestionHighlights: clearAllQuestionHighlights,
    onDismissQuestionFloatingMenu: () => {
      setPendingQuestionHL([]);
      setQuestionFloatingMenu((prev) => ({ ...prev, visible: false }));
    },
    onChangeLayoutMode: handleChangeLayoutMode,
  };

  return (
    <>
      {layoutMode === 'classic' ? (
        <ClassicIeltsExamWorkspace {...workspaceProps} />
      ) : (
        <LegacyEventExamWorkspace {...workspaceProps} />
      )}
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
    </>
  );
}
