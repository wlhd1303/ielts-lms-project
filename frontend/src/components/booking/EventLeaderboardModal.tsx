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
    if (Number.isNaN(score)) return 'bg-[#F3EFE7] text-[#5C6470] border-[#DED6C6]';
    if (score >= 8.0) return 'bg-[#FCF5E6] text-[#8A4B11] border-[#E8CF96]';
    if (score >= 7.0) return 'bg-[#E9F4F0] text-[#146C53] border-[#BBDAD0]';
    if (score >= 6.0) return 'bg-[#ECF2FA] text-[#1E4D8C] border-[#C3D4EC]';
    return 'bg-[#F3EFE7] text-[#3E3A32] border-[#DCD3C2]';
  };

  return (
    <div className="editorial-scope fixed inset-0 z-50 flex items-center justify-center p-2 md:p-5 bg-[#0F182A]/75 backdrop-blur-xs animate-fadeIn">
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-60 px-5 py-2.5 bg-[#16243D] text-[#FAF8F4] font-semibold text-xs md:text-sm rounded-2xl shadow-xl border border-[#E3B86A]/40 inline-flex items-center gap-2 animate-slideUp">
          <SparkleIcon className="w-4 h-4 text-[#E3B86A]" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="bg-[#FAF8F4] w-full max-w-4xl h-[92vh] max-h-[860px] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-[#DED6C6] animate-scaleUp">
        {/* OXFORD NAVY HEADER */}
        <div className="px-5 py-4 md:px-7 md:py-5 bg-[#16243D] text-[#FAF8F4] flex items-center justify-between gap-4 shrink-0 border-b border-[#B46212]/40">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 md:w-12 md:h-12 rounded-2xl bg-[#E3B86A]/15 border border-[#E3B86A]/40 flex items-center justify-center text-[#E3B86A] shrink-0">
              <TrophyIcon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.12em] bg-[#E3B86A]/15 text-[#F1D59B] border border-[#E3B86A]/35">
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
                        ? 'bg-[#146C53]/30 text-[#9FE0CA] border-[#146C53]/50'
                        : 'bg-[#B46212]/25 text-[#F4D0A4] border-[#B46212]/45'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        data.isPublic ? 'bg-[#4ADE80]' : 'bg-[#F59E0B]'
                      }`}
                    />
                    {data.isPublic ? 'Đã công bố' : 'Đang tạm ẩn'}
                  </span>
                )}
              </div>
              <h2 className="font-editorial text-lg md:text-xl font-bold text-white mt-1 line-clamp-1">
                {data?.eventTitle || 'Bảng Xếp Hạng Kỳ Thi Thử'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-[#D4DCEA] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Đóng bảng xếp hạng"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* ADMIN ACTION TOOLBAR */}
        {isAdmin && data && (
          <div className="px-5 py-3 bg-[#F3EFE7] border-b border-[#E5DFD3] flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-bold text-[#646B78] uppercase tracking-[0.12em]">
                Điều hành:
              </span>
              <button
                type="button"
                onClick={handleToggleVisibility}
                disabled={actionLoading}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 ${
                  data.isPublic
                    ? 'bg-[#A62C3B] hover:bg-[#8E2431] text-white'
                    : 'bg-[#146C53] hover:bg-[#105743] text-white'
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
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-[#16243D] border border-[#DED6C6] hover:bg-[#FAF8F4] transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                title="Chấm lại toàn bộ thí sinh theo đáp án đúng mới nhất"
              >
                <RefreshIcon className="w-3.5 h-3.5" />
                <span>Chấm lại toàn bộ</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={actionLoading}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#146C53] hover:bg-[#105743] text-white transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <DownloadIcon className="w-3.5 h-3.5" />
                <span>Xuất CSV</span>
              </button>
            </div>
          </div>
        )}

        {/* INLINE CONFIRMATION BANNER */}
        {pendingConfirmAction === 'regrade' && (
          <div className="px-5 py-3 bg-[#FCF2E6] border-b border-[#ECCBA2] flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <span className="text-xs font-semibold text-[#8A4B11] inline-flex items-center gap-2">
              <AlertTriangleIcon className="w-4 h-4 shrink-0" />
              Chấm lại toàn bộ bài thi của đợt này theo đáp án mới nhất?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirmAction(null)}
                disabled={actionLoading}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-[#5C6470] border border-[#E5DFD3] hover:bg-[#FAF8F4] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeRegradeAll}
                disabled={actionLoading}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#16243D] hover:bg-[#1E3254] text-white cursor-pointer"
              >
                Xác nhận chấm lại
              </button>
            </div>
          </div>
        )}

        {/* INLINE ACTION ERROR BANNER */}
        {actionError && (
          <div className="px-5 py-2.5 bg-[#FBECEE] border-b border-[#EBC3C9] flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[#A62C3B] inline-flex items-center gap-1.5">
              <AlertTriangleIcon className="w-3.5 h-3.5 shrink-0" />
              {actionError}
            </span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs font-bold text-[#A62C3B] hover:opacity-75 p-1 rounded-lg cursor-pointer"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* FILTERS & SEARCH */}
        <div className="px-5 py-3 bg-white border-b border-[#EAE4D9] flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-[#F3EFE7] p-1 rounded-xl border border-[#E5DFD3]">
              <button
                type="button"
                onClick={() => setSelectedShiftId(undefined)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  selectedShiftId === undefined
                    ? 'bg-[#16243D] text-[#FAF8F4]'
                    : 'text-[#5C6470] hover:text-[#16243D]'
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
                      ? 'bg-[#16243D] text-[#FAF8F4]'
                      : 'text-[#5C6470] hover:text-[#16243D]'
                  }`}
                >
                  {sh.shiftName}
                </button>
              ))}
            </div>

            {data?.skillType === 'BOTH' && (
              <div className="flex items-center gap-1 bg-[#F3EFE7] p-1 rounded-xl border border-[#E5DFD3]">
                {(['OVERALL', 'READING', 'LISTENING'] as const).map((sk) => (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => setSelectedSkill(sk)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedSkill === sk
                        ? 'bg-white text-[#16243D] shadow-2xs border border-[#E5DFD3]'
                        : 'text-[#5C6470] hover:text-[#16243D] border border-transparent'
                    }`}
                  >
                    {sk === 'OVERALL' ? 'Overall' : sk === 'READING' ? 'Reading' : 'Listening'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative flex-1 min-w-[190px] max-w-xs">
            <SearchIcon className="w-3.5 h-3.5 text-[#8A909B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm tên thí sinh..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF8F4] focus:bg-white border border-[#DED6C6] rounded-xl outline-none focus:border-[#16243D] font-medium text-[#16243D]"
            />
          </div>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-6 custom-scrollbar">
          {loading ? (
            <div className="h-64 flex flex-col items-center justify-center space-y-3">
              <div className="w-9 h-9 border-3 border-[#16243D] border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-semibold text-[#5C6470]">Đang tổng hợp điểm số và xếp hạng...</p>
            </div>
          ) : error ? (
            <div className="p-6 bg-[#FBECEE] border border-[#EBC3C9] rounded-2xl text-center space-y-3">
              <AlertTriangleIcon className="w-8 h-8 text-[#A62C3B] mx-auto" />
              <p className="text-xs font-semibold text-[#A62C3B]">{error}</p>
              <button
                type="button"
                onClick={fetchLeaderboard}
                className="px-4 py-1.5 bg-[#A62C3B] text-white rounded-xl text-xs font-bold hover:bg-[#8E2431] transition-all cursor-pointer"
              >
                Tải lại
              </button>
            </div>
          ) : !data?.isPublic && !isAdmin ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#FCF2E6] border border-[#ECCBA2] text-[#B46212] flex items-center justify-center">
                <LockIcon className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="font-editorial text-xl font-bold text-[#16243D]">
                  Bảng Xếp Hạng Đang Được Cập Nhật
                </h3>
                <p className="text-xs text-[#646B78] leading-relaxed">
                  Ban giám khảo đang tổng hợp kết quả bài thi của các ca. Bảng xếp hạng chính thức sẽ được công bố ngay sau khi hoàn tất.
                </p>
              </div>

              {data?.myRank && (
                <div className="editorial-card p-4 rounded-2xl text-left w-full max-w-sm space-y-2">
                  <div className="text-[10px] font-bold text-[#8A909B] uppercase tracking-wider">
                    Bài thi của bạn
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#16243D]">{data.myRank.fullName}</span>
                    <span className="font-editorial font-tabular px-3 py-1 bg-[#16243D] text-[#F1D59B] font-bold rounded-xl text-sm">
                      Band {getScoreDisplay(data.myRank)}
                    </span>
                  </div>
                  <div className="text-xs text-[#5C6470] font-tabular">
                    Đúng: <strong className="text-[#16243D]">{data.myRank.correctCount}/{data.myRank.totalQuestions || 40}</strong> · {data.myRank.durationMinutes} phút
                  </div>
                </div>
              )}
            </div>
          ) : (data?.rankings?.length || 0) > 0 && filteredRankings.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center p-6 space-y-2 editorial-card rounded-2xl">
              <SearchIcon className="w-8 h-8 text-[#B8B0A0]" />
              <h4 className="font-editorial text-base font-bold text-[#16243D]">
                Không tìm thấy thí sinh phù hợp
              </h4>
              <p className="text-xs text-[#7A818E] max-w-xs">
                Vui lòng thử lại với họ tên hoặc tên tài khoản khác.
              </p>
            </div>
          ) : filteredRankings.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center p-6 space-y-2 editorial-card rounded-2xl">
              <AwardIcon className="w-8 h-8 text-[#B8B0A0]" />
              <h4 className="font-editorial text-base font-bold text-[#16243D]">
                Chưa có thí sinh nộp bài
              </h4>
              <p className="text-xs text-[#7A818E] max-w-xs">
                Chưa có kết quả bài làm nào được ghi nhận cho ca thi hoặc bộ lọc đã chọn.
              </p>
            </div>
          ) : (
            <>
              {/* SUMMARY STATS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="editorial-card p-3.5 rounded-2xl">
                  <div className="text-[10px] font-bold text-[#8A909B] uppercase tracking-wider">
                    Thí sinh nộp bài
                  </div>
                  <div className="font-editorial font-tabular text-2xl font-bold text-[#16243D] mt-1 leading-none">
                    {data?.totalParticipants || 0}
                  </div>
                </div>
                <div className="editorial-card p-3.5 rounded-2xl">
                  <div className="text-[10px] font-bold text-[#146C53] uppercase tracking-wider">
                    Điểm cao nhất
                  </div>
                  <div className="font-editorial font-tabular text-2xl font-bold text-[#146C53] mt-1 leading-none">
                    {data?.highestScore?.toFixed(1) || '0.0'}
                  </div>
                </div>
                <div className="editorial-card p-3.5 rounded-2xl">
                  <div className="text-[10px] font-bold text-[#1E4D8C] uppercase tracking-wider">
                    Điểm trung bình
                  </div>
                  <div className="font-editorial font-tabular text-2xl font-bold text-[#1E4D8C] mt-1 leading-none">
                    {data?.averageScore?.toFixed(1) || '0.0'}
                  </div>
                </div>
                <div className="rounded-2xl p-3.5 bg-[#16243D] text-white">
                  <div className="text-[10px] font-bold text-[#E3B86A] uppercase tracking-wider">
                    Kỹ năng xếp hạng
                  </div>
                  <div className="font-editorial text-xl font-bold text-white mt-1 leading-none">
                    {selectedSkill}
                  </div>
                </div>
              </div>

              {/* ARCHITECTURAL EDITORIAL PODIUM */}
              {data?.topThree && data.topThree.length > 0 && !searchTerm.trim() && (
                <div className="editorial-card rounded-3xl p-5 md:p-6 bg-white">
                  <div className="text-center mb-5">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9A530E] bg-[#FCF5E6] px-3.5 py-1 rounded-full border border-[#E8CF96]">
                      <AwardIcon className="w-3.5 h-3.5" />
                      Bục Vinh Danh Xuất Sắc
                    </span>
                  </div>

                  <div className="flex items-end justify-center gap-3 md:gap-5 max-w-xl mx-auto">
                    {/* #2 SILVER */}
                    {data.topThree[1] && (
                      <div className="flex-1 flex flex-col items-center">
                        <div className="w-12 h-12 rounded-2xl bg-[#EEF1F5] border-2 border-[#B8C2D1] text-[#334155] flex items-center justify-center font-editorial font-bold text-lg shadow-xs">
                          2
                        </div>
                        <div className="mt-2.5 text-center w-full">
                          <div className="text-xs font-bold text-[#16243D] line-clamp-1">
                            {data.topThree[1].fullName}
                          </div>
                          <div className="font-editorial font-tabular text-base font-bold text-[#475569]">
                            {getScoreDisplay(data.topThree[1])}
                          </div>
                          <div className="font-tabular text-[10px] text-[#7A818E]">
                            {data.topThree[1].correctCount}/{data.topThree[1].totalQuestions || 40} · {data.topThree[1].durationMinutes}p
                          </div>
                        </div>
                        <div className="w-full h-18 md:h-22 mt-2.5 rounded-t-2xl bg-[#F3F5F8] border-t-4 border-t-[#94A3B8] border-x border-[#E2E8F0] flex items-center justify-center font-editorial text-xl font-bold text-[#64748B]">
                          II
                        </div>
                      </div>
                    )}

                    {/* #1 GOLD */}
                    {data.topThree[0] && (
                      <div className="flex-1 flex flex-col items-center">
                        <div className="w-14 h-14 rounded-2xl bg-[#16243D] border-2 border-[#E3B86A] text-[#F1D59B] flex items-center justify-center shadow-[0_8px_20px_-6px_rgba(22,36,61,0.45)]">
                          <TrophyIcon className="w-7 h-7" />
                        </div>
                        <div className="mt-2.5 text-center w-full">
                          <div className="text-xs md:text-sm font-bold text-[#16243D] line-clamp-1">
                            {data.topThree[0].fullName}
                          </div>
                          <div className="font-editorial font-tabular text-xl font-bold text-[#9A530E]">
                            Band {getScoreDisplay(data.topThree[0])}
                          </div>
                          <div className="font-tabular text-[10px] text-[#646B78]">
                            {data.topThree[0].correctCount}/{data.topThree[0].totalQuestions || 40} · {data.topThree[0].durationMinutes}p
                          </div>
                        </div>
                        <div className="w-full h-26 md:h-30 mt-2.5 rounded-t-2xl bg-[#FCF5E6] border-t-4 border-t-[#B46212] border-x border-[#E8CF96] flex items-center justify-center font-editorial text-3xl font-bold text-[#9A530E]">
                          I
                        </div>
                      </div>
                    )}

                    {/* #3 BRONZE */}
                    {data.topThree[2] && (
                      <div className="flex-1 flex flex-col items-center">
                        <div className="w-12 h-12 rounded-2xl bg-[#F8EFE6] border-2 border-[#C79367] text-[#8A4B11] flex items-center justify-center font-editorial font-bold text-lg shadow-xs">
                          3
                        </div>
                        <div className="mt-2.5 text-center w-full">
                          <div className="text-xs font-bold text-[#16243D] line-clamp-1">
                            {data.topThree[2].fullName}
                          </div>
                          <div className="font-editorial font-tabular text-base font-bold text-[#8A4B11]">
                            {getScoreDisplay(data.topThree[2])}
                          </div>
                          <div className="font-tabular text-[10px] text-[#7A818E]">
                            {data.topThree[2].correctCount}/{data.topThree[2].totalQuestions || 40} · {data.topThree[2].durationMinutes}p
                          </div>
                        </div>
                        <div className="w-full h-14 md:h-16 mt-2.5 rounded-t-2xl bg-[#F7EFE8] border-t-4 border-t-[#B87C4B] border-x border-[#E6D3C1] flex items-center justify-center font-editorial text-lg font-bold text-[#9C6539]">
                          III
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* RANKINGS TABLE */}
              <div className="editorial-card rounded-2xl overflow-hidden">
                <div className="px-4 py-3 bg-[#FAF8F4] border-b border-[#EAE4D9] flex items-center justify-between flex-wrap gap-2">
                  <h4 className="text-xs font-bold text-[#16243D] uppercase tracking-wider">
                    Danh sách toàn bộ thí sinh ({filteredRankings.length})
                  </h4>
                  <span className="text-[10px] text-[#7A818E] font-medium">
                    Ưu tiên: Điểm số → Số câu đúng → Thời gian nộp
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#EAE4D9] text-[#646B78] text-[10px] font-bold uppercase tracking-wider bg-[#F6F3EC]">
                        <th className="py-2.5 px-3 text-center w-14">Hạng</th>
                        <th className="py-2.5 px-3">Thí sinh</th>
                        <th className="py-2.5 px-3">Ca thi</th>
                        <th className="py-2.5 px-3 text-center">Câu đúng</th>
                        <th className="py-2.5 px-3 text-center">Thời gian</th>
                        <th className="py-2.5 px-4 text-right">Band Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EBE1]">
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
                                ? 'bg-[#ECF2FA]/75 font-semibold border-l-4 border-l-[#1E4D8C]'
                                : isTop1
                                ? 'bg-[#FCF5E6]/50 hover:bg-[#FCF5E6]/80'
                                : 'hover:bg-[#FAF8F4]'
                            }`}
                          >
                            <td className="py-3 px-3 text-center">
                              {isTop1 ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#16243D] text-[#F1D59B] font-editorial font-bold text-xs">
                                  1
                                </span>
                              ) : isTop2 ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#CBD5E1] text-[#1E293B] font-editorial font-bold text-xs">
                                  2
                                </span>
                              ) : isTop3 ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#C79367] text-white font-editorial font-bold text-xs">
                                  3
                                </span>
                              ) : (
                                <span className="font-tabular font-semibold text-[#7A818E]">
                                  #{item.rank}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-full bg-[#EFEAE0] text-[#16243D] font-editorial font-bold text-xs flex items-center justify-center shrink-0">
                                  {item.fullName ? item.fullName.charAt(0).toUpperCase() : 'U'}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-[#16243D] flex items-center gap-1.5">
                                    <span className="truncate">{item.fullName}</span>
                                    {isMe && (
                                      <span className="px-1.5 py-0.5 bg-[#1E4D8C] text-white text-[9px] font-bold rounded">
                                        BẠN
                                      </span>
                                    )}
                                  </div>
                                  {isAdmin && (item.phone || item.email) && (
                                    <div className="text-[10px] text-[#7A818E] font-tabular truncate">
                                      {item.phone}
                                      {item.phone && item.email ? ' · ' : ''}
                                      {item.email}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 bg-[#FAF8F4] border border-[#E5DFD3] text-[#5C6470] rounded-md text-[11px] font-medium">
                                {item.shiftName}
                              </span>
                            </td>

                            <td className="py-3 px-3 text-center font-tabular font-semibold text-[#16243D]">
                              {item.correctCount}/{item.totalQuestions || 40}
                            </td>

                            <td className="py-3 px-3 text-center font-tabular text-[#646B78]">
                              {item.durationMinutes}p
                            </td>

                            <td className="py-3 px-4 text-right">
                              <span
                                className={`font-editorial font-tabular px-2.5 py-0.5 rounded-lg border font-bold text-xs inline-block ${getBandBadge(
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
                <div className="editorial-card rounded-2xl p-4 md:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-[#16243D] uppercase tracking-wider inline-flex items-center gap-1.5">
                      <AlertTriangleIcon className="w-4 h-4 text-[#A62C3B]" />
                      <span>Phân tích câu hỏi có tỉ lệ sai cao nhất</span>
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {data.topHardestQuestions.map((q) => (
                      <div
                        key={`${q.skill}_${q.questionNumber}`}
                        className="p-3 bg-[#FEF8F9] border border-[#EBC3C9] rounded-xl space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#16243D]">
                            {q.skill} · Câu #{q.questionNumber}
                          </span>
                          <span className="font-tabular px-2 py-0.5 bg-[#A62C3B] text-white font-bold text-[10px] rounded-full">
                            {q.wrongRate}% sai
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#F5D6DB] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#A62C3B]"
                            style={{ width: `${Math.min(100, q.wrongRate)}%` }}
                          />
                        </div>
                        <div className="text-[10px] text-[#7A818E] font-tabular">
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
          <div className="px-5 py-3 bg-[#16243D] text-[#FAF8F4] flex items-center justify-between gap-3 shrink-0 border-t border-[#B46212]/40">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#E3B86A]/15 text-[#E3B86A] flex items-center justify-center shrink-0">
                <AwardIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[10px] text-[#D6C39A] font-bold uppercase tracking-wider">
                  Vị trí của bạn
                </div>
                <div className="text-xs md:text-sm font-bold text-white font-tabular truncate">
                  Hạng #{data.myRank.rank} / {data.totalParticipants} · {data.myRank.correctCount}/{data.myRank.totalQuestions || 40} câu đúng · {data.myRank.durationMinutes}p
                </div>
              </div>
            </div>

            <div className="font-editorial font-tabular px-3 py-1 bg-[#E3B86A] text-[#16243D] rounded-xl text-xs font-bold shrink-0">
              Band {getScoreDisplay(data.myRank)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EventLeaderboardModal;
