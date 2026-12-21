import React, { useState, useEffect, useRef } from 'react';
import {
  bookingService,
  type EventLeaderboardData,
  type EventLeaderboardItem,
  type TestEventShift,
} from '../../services/bookingService';
import {
  AlertTriangleIcon,
  AwardIcon,
  CloseIcon,
  DownloadIcon,
  EyeIcon,
  LockIcon,
  RefreshIcon,
  SearchIcon,
  SparkleIcon,
  TrophyIcon,
} from '../admin/exam/ExamIcons';

interface EventLeaderboardModalProps {
  eventId: number;
  isOpen: boolean;
  onClose: () => void;
  isAdmin?: boolean;
  shifts?: TestEventShift[];
}

export const EventLeaderboardModal: React.FC<EventLeaderboardModalProps> = ({
  eventId,
  isOpen,
  onClose,
  isAdmin = false,
  shifts = [],
}) => {
  const [data, setData] = useState<EventLeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedShiftId, setSelectedShiftId] = useState<number | undefined>(undefined);
  const [selectedSkill, setSelectedSkill] = useState<string>('OVERALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<'regrade' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const prevOpenEventRef = useRef<string>('');

  const fetchLeaderboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await bookingService.getEventLeaderboard(eventId, selectedShiftId, selectedSkill);
      setData(res);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể tải bảng xếp hạng');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const key = isOpen && eventId ? `${eventId}` : '';
    if (!key) {
      prevOpenEventRef.current = '';
      setSelectedShiftId(undefined);
      setSelectedSkill('OVERALL');
      setSearchTerm('');
      setPendingConfirmAction(null);
      setActionError(null);
      setError(null);
      return;
    }
    if (prevOpenEventRef.current !== key) {
      prevOpenEventRef.current = key;
      if (selectedShiftId !== undefined || selectedSkill !== 'OVERALL' || searchTerm !== '') {
        setSelectedShiftId(undefined);
        setSelectedSkill('OVERALL');
        setSearchTerm('');
        setPendingConfirmAction(null);
        setActionError(null);
        setError(null);
        return;
      }
      setPendingConfirmAction(null);
      setActionError(null);
      setError(null);
    }
    void fetchLeaderboard();
  }, [isOpen, eventId, selectedShiftId, selectedSkill]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleToggleVisibility = async () => {
    if (!data) return;
    try {
      setActionLoading(true);
      setActionError(null);
      const nextState = !data.isPublic;
      const res = await bookingService.toggleLeaderboardVisibilityAdmin(eventId, nextState);
      setData((prev) => (prev ? { ...prev, isPublic: res.isPublic } : null));
      showToast(res.isPublic ? 'Đã công khai Bảng Xếp Hạng cho học viên.' : 'Đã tạm ẩn Bảng Xếp Hạng.');
    } catch (err: any) {
      setActionError('Lỗi cập nhật trạng thái: ' + (err?.response?.data?.message || err.message));
    } finally {
      setActionLoading(false);
    }
  };

  const executeRegradeAll = async () => {
    setPendingConfirmAction(null);
    try {
      setActionLoading(true);
      setActionError(null);
      const res = await bookingService.regradeAllAdmin(eventId);
      showToast(`Đã chấm lại thành công ${res.count} bài thi. Bảng điểm đã được cập nhật.`);
      await fetchLeaderboard();
    } catch (err: any) {
      setActionError('Lỗi chấm lại: ' + (err?.response?.data?.message || err.message));
    } finally {
      setActionLoading(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      setActionLoading(true);
      setActionError(null);
      const blob = await bookingService.exportLeaderboardCsvAdmin(eventId, selectedShiftId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Bang_Xep_Hang_Event_${eventId}_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 60000);
      showToast('Đã xuất file CSV thành công.');
    } catch (err: any) {
      setActionError('Lỗi xuất file CSV: ' + (err?.response?.data?.message || err.message));
    } finally {
      setActionLoading(false);
    }
  };

  if (!isOpen) return null;

  const effectiveShifts = shifts.length > 0 ? shifts : data?.shifts || [];

  const filteredRankings = (data?.rankings || []).filter((item) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      item.fullName?.toLowerCase().includes(term) ||
      item.username?.toLowerCase().includes(term) ||
      (item.phone && item.phone.includes(term))
    );
  });

  const formatScore = (val: number | null | undefined): string =>
    typeof val === 'number' && Number.isFinite(val) ? val.toFixed(1) : '-';

  const getScoreDisplay = (item: EventLeaderboardItem) => {
    if (selectedSkill === 'READING') return formatScore(item.scoreReading);
    if (selectedSkill === 'LISTENING') return formatScore(item.scoreListening);
    if (typeof item.overallScore === 'number' && Number.isFinite(item.overallScore)) {
      return item.overallScore.toFixed(1);
    }
    if (typeof item.scoreReading === 'number' && Number.isFinite(item.scoreReading)) {
      return item.scoreReading.toFixed(1);
    }
    if (typeof item.scoreListening === 'number' && Number.isFinite(item.scoreListening)) {
      return item.scoreListening.toFixed(1);
    }
    return '-';
  };

  const getBandBadge = (scoreStr: string) => {
    const score = Number(scoreStr);
    if (Number.isNaN(score)) return 'bg-slate-100 text-slate-600 border-slate-200';
    if (score >= 8.0) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    if (score >= 7.0) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (score >= 6.0) return 'bg-sky-50 text-sky-700 border-sky-200';
    if (score >= 5.0) return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-rose-50 text-rose-700 border-rose-200';
  };

  return (
    <div className="studio-scope fixed inset-0 z-50 flex items-center justify-center p-2 md:p-5 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-60 px-5 py-2.5 bg-slate-900 text-white font-semibold text-xs md:text-sm rounded-2xl shadow-xl border border-slate-700 inline-flex items-center gap-2 animate-slideUp">
          <SparkleIcon className="w-4 h-4 text-amber-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="bg-slate-50 w-full max-w-4xl h-[92vh] max-h-[860px] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 animate-scaleUp">
        {/* VIBRANT STUDIO HEADER */}
        <div className="px-5 py-4 md:px-7 md:py-5 bg-blue-600 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 md:w-12 md:h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-amber-300 shrink-0 shadow-inner">
              <TrophyIcon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/15 text-white border border-white/25">
                  {data?.skillType === 'BOTH'
                    ? 'IELTS 2 Kỹ Năng'
                    : data?.skillType === 'READING'
                    ? 'IELTS Reading'
                    : 'IELTS Listening'}
                </span>
                {data && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      data.isPublic
                        ? 'bg-emerald-500/25 text-emerald-100 border-emerald-300/40'
                        : 'bg-amber-500/25 text-amber-100 border-amber-300/40'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        data.isPublic ? 'bg-emerald-300' : 'bg-amber-300'
                      }`}
                    />
                    {data.isPublic ? 'Đã công bố' : 'Đang tạm ẩn'}
                  </span>
                )}
              </div>
              <h2 className="text-lg md:text-xl font-extrabold text-white mt-1 line-clamp-1 tracking-tight">
                {data?.eventTitle || 'Bảng Xếp Hạng Kỳ Thi Thử'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Đóng bảng xếp hạng"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* ADMIN ACTION TOOLBAR */}
        {isAdmin && data && (
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Điều hành:
              </span>
              <button
                type="button"
                onClick={handleToggleVisibility}
                disabled={actionLoading}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 shadow-xs ${
                  data.isPublic
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {data.isPublic ? (
                  <>
                    <LockIcon className="w-3.5 h-3.5" />
                    <span>Ẩn bảng điểm</span>
                  </>
                ) : (
                  <>
                    <EyeIcon className="w-3.5 h-3.5" />
                    <span>Công khai cho học viên</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirmAction('regrade')}
                disabled={actionLoading}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                title="Chấm lại toàn bộ thí sinh theo đáp án đúng mới nhất"
              >
                <RefreshIcon className="w-3.5 h-3.5" />
                <span>Chấm lại toàn bộ</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={actionLoading}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 shadow-xs"
              >
                <DownloadIcon className="w-3.5 h-3.5" />
                <span>Xuất CSV</span>
              </button>
            </div>
          </div>
        )}

        {/* INLINE CONFIRMATION BANNER */}
        {pendingConfirmAction === 'regrade' && (
          <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <span className="text-xs font-semibold text-amber-800 inline-flex items-center gap-2">
              <AlertTriangleIcon className="w-4 h-4 shrink-0" />
              Chấm lại toàn bộ bài thi của đợt này theo đáp án mới nhất?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirmAction(null)}
                disabled={actionLoading}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeRegradeAll}
                disabled={actionLoading}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                Xác nhận chấm lại
              </button>
            </div>
          </div>
        )}

        {/* INLINE ACTION ERROR BANNER */}
        {actionError && (
          <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5">
              <AlertTriangleIcon className="w-3.5 h-3.5 shrink-0" />
              {actionError}
            </span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs font-bold text-rose-700 hover:opacity-75 p-1 rounded-lg cursor-pointer"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* FILTERS & SEARCH */}
        <div className="px-5 py-3 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
              <button
                type="button"
                onClick={() => setSelectedShiftId(undefined)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  selectedShiftId === undefined
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả ca
              </button>
              {effectiveShifts.map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => setSelectedShiftId(sh.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    selectedShiftId === sh.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sh.shiftName}
                </button>
              ))}
            </div>

            {data?.skillType === 'BOTH' && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                {(['OVERALL', 'READING', 'LISTENING'] as const).map((sk) => (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => setSelectedSkill(sk)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedSkill === sk
                        ? 'bg-white text-blue-700 shadow-2xs border border-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900 border border-transparent'
                    }`}
                  >
                    {sk === 'OVERALL' ? 'Overall' : sk === 'READING' ? 'Reading' : 'Listening'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative flex-1 min-w-[190px] max-w-xs">
            <SearchIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm tên thí sinh..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 font-medium text-slate-900"
            />
          </div>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-6 custom-scrollbar bg-slate-50">
          {loading ? (
            <div className="h-64 flex flex-col items-center justify-center space-y-3">
              <div className="w-9 h-9 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-semibold text-slate-500">Đang tổng hợp điểm số và xếp hạng...</p>
            </div>
          ) : error ? (
            <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3">
              <AlertTriangleIcon className="w-8 h-8 text-rose-600 mx-auto" />
              <p className="text-xs font-semibold text-rose-700">{error}</p>
              <button
                type="button"
                onClick={fetchLeaderboard}
                className="px-4 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-all cursor-pointer"
              >
                Tải lại
              </button>
            </div>
          ) : !data?.isPublic && !isAdmin ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
                <LockIcon className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-xl font-extrabold text-slate-900">
                  Bảng Xếp Hạng Đang Được Cập Nhật
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Ban giám khảo đang tổng hợp kết quả bài thi của các ca. Bảng xếp hạng chính thức sẽ được công bố ngay sau khi hoàn tất.
                </p>
              </div>

              {data?.myRank && (
                <div className="studio-card p-4 rounded-2xl text-left w-full max-w-sm space-y-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Bài thi của bạn
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{data.myRank.fullName}</span>
                    <span className="font-tabular px-3 py-1 bg-blue-600 text-white font-bold rounded-xl text-sm">
                      Band {getScoreDisplay(data.myRank)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 font-tabular">
                    Đúng: <strong className="text-slate-900">{data.myRank.correctCount}/{data.myRank.totalQuestions || 40}</strong> · {data.myRank.durationMinutes} phút
                  </div>
                </div>
              )}
            </div>
          ) : (data?.rankings?.length || 0) > 0 && filteredRankings.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center p-6 space-y-2 studio-card rounded-2xl">
              <SearchIcon className="w-8 h-8 text-slate-300" />
              <h4 className="text-base font-extrabold text-slate-900">
                Không tìm thấy thí sinh phù hợp
              </h4>
              <p className="text-xs text-slate-500 max-w-xs">
                Vui lòng thử lại với họ tên hoặc tên tài khoản khác.
              </p>
            </div>
          ) : filteredRankings.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center p-6 space-y-2 studio-card rounded-2xl">
              <AwardIcon className="w-8 h-8 text-slate-300" />
              <h4 className="text-base font-extrabold text-slate-900">
                Chưa có thí sinh nộp bài
              </h4>
              <p className="text-xs text-slate-500 max-w-xs">
                Chưa có kết quả bài làm nào được ghi nhận cho ca thi hoặc bộ lọc đã chọn.
              </p>
            </div>
          ) : (
            <>
              {/* SUMMARY STATS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="studio-card p-3.5 rounded-2xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Thí sinh nộp bài
                  </div>
                  <div className="font-tabular text-2xl font-extrabold text-slate-900 mt-1 leading-none">
                    {data?.totalParticipants || 0}
                  </div>
                </div>
                <div className="studio-card p-3.5 rounded-2xl">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                    Điểm cao nhất
                  </div>
                  <div className="font-tabular text-2xl font-extrabold text-emerald-600 mt-1 leading-none">
                    {data?.highestScore?.toFixed(1) || '0.0'}
                  </div>
                </div>
                <div className="studio-card p-3.5 rounded-2xl">
                  <div className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                    Điểm trung bình
                  </div>
                  <div className="font-tabular text-2xl font-extrabold text-blue-600 mt-1 leading-none">
                    {data?.averageScore?.toFixed(1) || '0.0'}
                  </div>
                </div>
                <div className="rounded-2xl p-3.5 bg-blue-600 bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20">
                  <div className="text-[10px] font-bold text-blue-100 uppercase tracking-wider">
                    Kỹ năng xếp hạng
                  </div>
                  <div className="text-xl font-extrabold text-white mt-1 leading-none">
                    {selectedSkill}
                  </div>
                </div>
              </div>

              {/* LIVELY STUDIO PODIUM */}
              {data?.topThree && data.topThree.length > 0 && !searchTerm.trim() && (
                <div className="studio-card rounded-3xl p-5 md:p-6 bg-white">
                  <div className="text-center mb-5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-800 bg-amber-50 px-3.5 py-1 rounded-full border border-amber-200">
                      <AwardIcon className="w-3.5 h-3.5 text-amber-600" />
                      Top 3 Xuất Sắc
                    </span>
                  </div>

                  <div className="flex items-end justify-center gap-3 md:gap-5 max-w-xl mx-auto">
                    {/* #2 SILVER */}
                    {data.topThree[1] && (
                      <div className="flex-1 flex flex-col items-center">
                        <div className="w-12 h-12 rounded-2xl bg-slate-200 border-2 border-slate-300 text-slate-700 flex items-center justify-center font-extrabold text-lg shadow-xs">
                          2
                        </div>
                        <div className="mt-2.5 text-center w-full">
                          <div className="text-xs font-bold text-slate-900 line-clamp-1">
                            {data.topThree[1].fullName}
                          </div>
                          <div className="font-tabular text-base font-extrabold text-slate-600">
                            {getScoreDisplay(data.topThree[1])}
                          </div>
                          <div className="font-tabular text-[10px] text-slate-400">
                            {data.topThree[1].correctCount}/{data.topThree[1].totalQuestions || 40} · {data.topThree[1].durationMinutes}p
                          </div>
                        </div>
                        <div className="w-full h-18 md:h-22 mt-2.5 rounded-t-2xl bg-slate-100 border-t-4 border-t-slate-400 border-x border-slate-200 flex items-center justify-center font-tabular text-2xl font-extrabold text-slate-500">
                          2
                        </div>
                      </div>
                    )}

                    {/* #1 GOLD */}
                    {data.topThree[0] && (
                      <div className="flex-1 flex flex-col items-center">
                        <div className="w-14 h-14 rounded-2xl bg-amber-400 bg-gradient-to-tr from-amber-400 to-yellow-400 border-2 border-amber-300 text-slate-900 flex items-center justify-center shadow-lg shadow-amber-400/35">
                          <TrophyIcon className="w-7 h-7" />
                        </div>
                        <div className="mt-2.5 text-center w-full">
                          <div className="text-xs md:text-sm font-extrabold text-slate-900 line-clamp-1">
                            {data.topThree[0].fullName}
                          </div>
                          <div className="font-tabular text-xl font-extrabold text-amber-600">
                            Band {getScoreDisplay(data.topThree[0])}
                          </div>
                          <div className="font-tabular text-[10px] text-slate-500">
                            {data.topThree[0].correctCount}/{data.topThree[0].totalQuestions || 40} · {data.topThree[0].durationMinutes}p
                          </div>
                        </div>
                        <div className="w-full h-26 md:h-30 mt-2.5 rounded-t-2xl bg-amber-50 border-t-4 border-t-amber-400 border-x border-amber-200 flex items-center justify-center font-tabular text-4xl font-extrabold text-amber-600">
                          1
                        </div>
                      </div>
                    )}

                    {/* #3 CORAL-ORANGE */}
                    {data.topThree[2] && (
                      <div className="flex-1 flex flex-col items-center">
                        <div className="w-12 h-12 rounded-2xl bg-orange-100 border-2 border-orange-300 text-orange-700 flex items-center justify-center font-extrabold text-lg shadow-xs">
                          3
                        </div>
                        <div className="mt-2.5 text-center w-full">
                          <div className="text-xs font-bold text-slate-900 line-clamp-1">
                            {data.topThree[2].fullName}
                          </div>
                          <div className="font-tabular text-base font-extrabold text-orange-700">
                            {getScoreDisplay(data.topThree[2])}
                          </div>
                          <div className="font-tabular text-[10px] text-slate-400">
                            {data.topThree[2].correctCount}/{data.topThree[2].totalQuestions || 40} · {data.topThree[2].durationMinutes}p
                          </div>
                        </div>
                        <div className="w-full h-14 md:h-16 mt-2.5 rounded-t-2xl bg-orange-50 border-t-4 border-t-orange-400 border-x border-orange-200 flex items-center justify-center font-tabular text-xl font-extrabold text-orange-700">
                          3
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* RANKINGS TABLE */}
              <div className="studio-card rounded-2xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between flex-wrap gap-2">
                  <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                    Danh sách toàn bộ thí sinh ({filteredRankings.length})
                  </h4>
                  <span className="text-[10px] text-slate-500 font-medium">
                    Ưu tiên: Điểm số → Số câu đúng → Thời gian nộp
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-slate-500 text-[10px] font-bold uppercase tracking-wider bg-slate-50/60">
                        <th className="py-2.5 px-3 text-center w-14">Hạng</th>
                        <th className="py-2.5 px-3">Thí sinh</th>
                        <th className="py-2.5 px-3">Ca thi</th>
                        <th className="py-2.5 px-3 text-center">Câu đúng</th>
                        <th className="py-2.5 px-3 text-center">Thời gian</th>
                        <th className="py-2.5 px-4 text-right">Band Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRankings.map((item) => {
                        const isTop1 = item.rank === 1;
                        const isTop2 = item.rank === 2;
                        const isTop3 = item.rank === 3;
                        const isMe = item.isCurrentUser;
                        const scoreStr = getScoreDisplay(item);

                        return (
                          <tr
                            key={item.registrationId}
                            className={`transition-colors ${
                              isMe
                                ? 'bg-blue-50/80 font-semibold border-l-4 border-l-blue-600'
                                : isTop1
                                ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-3 px-3 text-center">
                              {isTop1 ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 text-slate-900 font-extrabold text-xs shadow-2xs">
                                  1
                                </span>
                              ) : isTop2 ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-extrabold text-xs">
                                  2
                                </span>
                              ) : isTop3 ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-orange-100 text-orange-700 font-extrabold text-xs">
                                  3
                                </span>
                              ) : (
                                <span className="font-tabular font-semibold text-slate-400">
                                  #{item.rank}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0">
                                  {item.fullName ? item.fullName.charAt(0).toUpperCase() : 'U'}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                    <span className="truncate">{item.fullName}</span>
                                    {isMe && (
                                      <span className="px-1.5 py-0.5 bg-blue-600 text-white text-[9px] font-bold rounded">
                                        BẠN
                                      </span>
                                    )}
                                  </div>
                                  {isAdmin && (item.phone || item.email) && (
                                    <div className="text-[10px] text-slate-400 font-tabular truncate">
                                      {item.phone}
                                      {item.phone && item.email ? ' · ' : ''}
                                      {item.email}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 bg-slate-50 border border-slate-200 text-slate-600 rounded-md text-[11px] font-medium">
                                {item.shiftName}
                              </span>
                            </td>

                            <td className="py-3 px-3 text-center font-tabular font-semibold text-slate-900">
                              {item.correctCount}/{item.totalQuestions || 40}
                            </td>

                            <td className="py-3 px-3 text-center font-tabular text-slate-500">
                              {item.durationMinutes}p
                            </td>

                            <td className="py-3 px-4 text-right">
                              <span
                                className={`font-tabular px-2.5 py-0.5 rounded-lg border font-extrabold text-xs inline-block ${getBandBadge(
                                  scoreStr
                                )}`}
                              >
                                Band {scoreStr}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* HARDEST QUESTIONS ANALYSIS */}
              {isAdmin && data?.topHardestQuestions && data.topHardestQuestions.length > 0 && (
                <div className="studio-card rounded-2xl p-4 md:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider inline-flex items-center gap-1.5">
                      <AlertTriangleIcon className="w-4 h-4 text-rose-500" />
                      <span>Phân tích câu hỏi có tỉ lệ sai cao nhất</span>
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {data.topHardestQuestions.map((q) => (
                      <div
                        key={`${q.skill}_${q.questionNumber}`}
                        className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {q.skill} · Câu #{q.questionNumber}
                          </span>
                          <span className="font-tabular px-2 py-0.5 bg-rose-600 text-white font-bold text-[10px] rounded-full">
                            {q.wrongRate}% sai
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-rose-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-rose-500"
                            style={{ width: `${Math.min(100, q.wrongRate)}%` }}
                          />
                        </div>
                        <div className="text-[10px] text-slate-500 font-tabular">
                          Sai {q.wrongCount}/{q.totalAttempts} thí sinh
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* STICKY MY RANK BAR */}
        {data?.myRank && data.isPublic && (
          <div className="px-5 py-3 bg-blue-600 bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-white/15 text-amber-300 flex items-center justify-center shrink-0">
                <AwardIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[10px] text-blue-100 font-bold uppercase tracking-wider">
                  Vị trí của bạn
                </div>
                <div className="text-xs md:text-sm font-bold text-white font-tabular truncate">
                  Hạng #{data.myRank.rank} / {data.totalParticipants} · {data.myRank.correctCount}/{data.myRank.totalQuestions || 40} câu đúng · {data.myRank.durationMinutes}p
                </div>
              </div>
            </div>

            <div className="font-tabular px-3 py-1 bg-white text-blue-700 rounded-xl text-xs font-extrabold shrink-0 shadow-xs">
              Band {getScoreDisplay(data.myRank)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EventLeaderboardModal;
