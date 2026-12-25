import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  bookingService,
  type AvailableSlot,
  type SupportBooking,
  type TestEvent,
  type TestEventRegistration
} from '../../services/bookingService';
import { authService } from '../../services/authService';
import EventLeaderboardModal from '../../components/booking/EventLeaderboardModal';
import {
  downloadCombinedAnswerSheetPdf,
  downloadExamAudioFile,
  downloadExamPaperPdfFile,
  exportAnswerSheetCsv,
  extractPdfDownloadError
} from '../../utils/answerSheetExport';

const SKILLS = [
  { key: 'SPEAKING', label: 'Speaking (Nói)', emoji: '🗣️' },
  { key: 'WRITING', label: 'Writing (Viết)', emoji: '✍️' },
  { key: 'READING', label: 'Reading (Đọc)', emoji: '📖' },
  { key: 'LISTENING', label: 'Listening (Nghe)', emoji: '🎧' },
  { key: 'VOCABULARY', label: 'Từ vựng & Ngữ pháp', emoji: '📚' },
  { key: 'GENERAL', label: 'Giải đáp thắc mắc chung', emoji: '💡' }
];

export default function BookingHub() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Tab: 'support' | 'events' derived directly from URL query ?tab=events|support
  const activeTab: 'support' | 'events' =
    searchParams.get('tab') === 'events' ? 'events' : 'support';
  const [isAdmin, setIsAdmin] = useState(false);

  const handleTabChange = (tab: 'support' | 'events') => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', tab);
    setSearchParams(nextParams, { replace: true });
  };
  const [currentUser, setCurrentUser] = useState<any>(null);

  const formatLocalDate = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // Format ngày thi rõ ràng (có thứ trong tuần, viết hoa, không bị lệch múi giờ UTC)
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
    const dd = String(d).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    return `${weekday}, ${dd}/${mm}/${y}`;
  };

  // --- STATE TAB SUPPORT ---
  const [selectedDate, setSelectedDate] = useState<string>(
    () => formatLocalDate(new Date())
  );
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [myBookings, setMyBookings] = useState<SupportBooking[]>([]);

  // Modal đặt lịch 30p
  const [bookingModalSlot, setBookingModalSlot] = useState<AvailableSlot | null>(null);
  const [isCustomTimeMode, setIsCustomTimeMode] = useState(false);
  const [customStartTime, setCustomStartTime] = useState('16:00');
  const [selectedSkill, setSelectedSkill] = useState('SPEAKING');
  const [studentNote, setStudentNote] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);

  // --- STATE TAB EVENTS ---
  const [events, setEvents] = useState<TestEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [myRegistrations, setMyRegistrations] = useState<TestEventRegistration[]>([]);
  const [registeringShift, setRegisteringShift] = useState<any | null>(null);
  const [submittingReg, setSubmittingReg] = useState(false);
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');

  // --- STATE BẢNG XẾP HẠNG ĐỢT THI ---
  const [selectedLeaderboardEvent, setSelectedLeaderboardEvent] = useState<TestEvent | null>(null);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);

  // Thông báo Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Khởi tạo thông tin người dùng
  useEffect(() => {
    const fetchUser = async () => {
      try {
        const profile: any = await authService.getProfile();
        const user = profile?.data?.data || profile?.data || profile;
        setCurrentUser(user);
        const role = (user.role || '').toUpperCase();
        if (role === 'ROLE_ADMIN' || role === 'ADMIN') {
          setIsAdmin(true);
        }
        if (user.fullName || user.username) {
          setRegFullName(user.fullName || user.username);
        }
        if (user.phone) {
          setRegPhone(user.phone);
        }
      } catch (err) {
        console.error('Lỗi khi lấy thông tin người dùng:', err);
      }
    };
    fetchUser();
  }, []);

  // Tải dữ liệu khi chuyển Tab hoặc đổi ngày
  useEffect(() => {
    if (activeTab === 'support') {
      fetchSlots();
      fetchMyBookings();
    } else if (activeTab === 'events') {
      fetchEvents();
      fetchMyRegistrations();
    }
  }, [selectedDate, activeTab]);

  const fetchSlots = async () => {
    setLoadingSlots(true);
    try {
      const data = await bookingService.getAvailableSlots(selectedDate);
      setSlots(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Lỗi tải danh sách khung giờ:', err);
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const fetchMyBookings = async () => {
    try {
      const data = await bookingService.getMyBookings();
      setMyBookings(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Lỗi tải lịch sử đặt ca hỗ trợ:', err);
      setMyBookings([]);
    }
  };

  const fetchEvents = async () => {
    setLoadingEvents(true);
    try {
      const data = await bookingService.getOpenEvents();
      setEvents(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Lỗi tải sự kiện thi thử:', err);
      setEvents([]);
    } finally {
      setLoadingEvents(false);
    }
  };

  const fetchMyRegistrations = async () => {
    try {
      const data = await bookingService.getMyRegistrations();
      setMyRegistrations(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Lỗi tải danh sách ca thi đã đăng ký:', err);
      setMyRegistrations([]);
    }
  };

  // Hành động Admin Reset bài thi của chính mình
  const handleAdminResetMyExam = async (shiftId: number) => {
    if (!window.confirm('Reset lượt thi của bạn trong ca này để làm bài lại từ đầu?')) return;
    try {
      await bookingService.resetMyExam(shiftId);
      showToast('Đã reset lượt thi của bạn thành công! Bạn có thể vào phòng thi lại.', 'success');
      fetchMyRegistrations();
      fetchEvents();
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể reset lượt thi.', 'error');
    }
  };

  // Tải báo cáo đối chiếu bài làm và đáp án chuẩn
  const [downloadingAction, setDownloadingAction] = useState<{
    regId: number;
    type: 'exam-pdf' | 'answer-pdf' | 'audio' | 'csv';
  } | null>(null);

  const handleDownloadReport = async (regId: number, type: 'exam-pdf' | 'answer-pdf' | 'audio' | 'csv') => {
    try {
      setDownloadingAction({ regId, type });
      const res = await bookingService.getMyExamResult(regId);
      if (!res.allowReview) {
        showToast('Kỳ thi này chưa mở xem/tải đề & đáp án chi tiết.', 'error');
        return;
      }
      if (type === 'exam-pdf') {
        await downloadExamPaperPdfFile(res);
      } else if (type === 'answer-pdf') {
        await downloadCombinedAnswerSheetPdf(res);
      } else if (type === 'audio') {
        await downloadExamAudioFile(res);
      } else {
        exportAnswerSheetCsv(res);
      }
    } catch (err: any) {
      const msg = await extractPdfDownloadError(err, 'Không thể tải báo cáo bài thi lúc này.');
      showToast(msg, 'error');
    } finally {
      setDownloadingAction(null);
    }
  };

  // --- ACTIONS SUPPORT ---
  const calculateEndTime = (startTime: string) => {
    try {
      const [h, m] = startTime.split(':').map(Number);
      const total = h * 60 + m + 30;
      const endH = Math.floor(total / 60);
      const endM = total % 60;
      return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
    } catch {
      return '';
    }
  };

  const handleOpenBookingModal = (slot: AvailableSlot) => {
    if (!slot.available) return;
    setIsCustomTimeMode(false);
    setBookingModalSlot(slot);
    if (slot.isGroup && slot.skill) {
      setSelectedSkill(slot.skill);
    }
    setStudentNote('');
  };

  const handleOpenCustomBookingModal = () => {
    setIsCustomTimeMode(true);
    const start = customStartTime || '16:00';
    const end = calculateEndTime(start);
    setBookingModalSlot({
      startTime: start,
      endTime: end,
      available: true,
      bookedByMe: false
    });
    setStudentNote('');
  };

  const isSelectedDateSunday = (() => {
    if (!selectedDate) return false;
    const [y, m, d] = selectedDate.split('-').map(Number);
    const day = new Date(y, m - 1, d).getDay();
    return day === 0;
  })();

  const handleConfirmBooking = async () => {
    if (!bookingModalSlot) return;
    const start = isCustomTimeMode ? customStartTime : bookingModalSlot.startTime;
    const end = isCustomTimeMode ? calculateEndTime(customStartTime) : bookingModalSlot.endTime;

    if (isSelectedDateSunday && start > '18:00') {
      showToast('Chủ Nhật chỉ được đặt ca hỗ trợ đến 18:30 (ca cuối 18:00 - 18:30)!', 'error');
      return;
    }

    setSubmittingBooking(true);
    try {

      await bookingService.bookSupportSession({
        bookingDate: selectedDate,
        startTime: start,
        endTime: end,
        skill: selectedSkill,
        studentNote: studentNote,
        availabilityId: bookingModalSlot.availabilityId,
        preferredTaId: bookingModalSlot.taId
      });
      showToast('Đặt ca hỗ trợ 30 phút thành công! Trợ giảng sẽ chuẩn bị hỗ trợ bạn.', 'success');
      setBookingModalSlot(null);
      await Promise.all([fetchSlots(), fetchMyBookings()]);
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể đặt ca hỗ trợ. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    } finally {
      setSubmittingBooking(false);
    }
  };

  const handleCancelBooking = async (id: number) => {
    if (!window.confirm('Bạn có chắc chắn muốn hủy ca hỗ trợ này không?')) return;
    try {
      await bookingService.cancelBooking(id);
      showToast('Đã hủy ca hỗ trợ thành công', 'success');
      await Promise.all([fetchSlots(), fetchMyBookings()]);
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể hủy ca hỗ trợ. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    }
  };

  const handleDeleteBooking = async (id: number) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa ca này khỏi lịch sử không?')) return;
    try {
      await bookingService.deleteBooking(id);
      showToast('Đã xóa ca hỗ trợ thành công', 'success');
      await Promise.all([fetchSlots(), fetchMyBookings()]);
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể xóa ca hỗ trợ. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    }
  };

  // --- ACTIONS EVENTS ---
  const handleOpenRegisterShift = (shift: any) => {
    setRegisteringShift(shift);
  };

  const handleConfirmRegisterShift = async () => {
    if (!registeringShift) return;
    setSubmittingReg(true);
    try {
      await bookingService.registerShift({
        shiftId: registeringShift.id,
        fullName: regFullName,
        phone: regPhone
      });
      showToast('Đăng ký ca thi thành công! Hãy đến đúng giờ nhé.', 'success');
      setRegisteringShift(null);
      await Promise.all([fetchEvents(), fetchMyRegistrations()]);
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể đăng ký ca thi. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleCancelReg = async (id: number) => {
    if (!window.confirm('Bạn có chắc muốn hủy đăng ký ca thi này không?')) return;
    try {
      await bookingService.cancelRegistration(id);
      showToast('Đã hủy đăng ký ca thi', 'success');
      await Promise.all([fetchEvents(), fetchMyRegistrations()]);
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể hủy đăng ký ca thi. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    }
  };



  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans pb-20">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-5 py-3 rounded-2xl shadow-xl border text-sm font-bold flex items-center gap-3 transition-all animate-bounce ${
            toast.type === 'success'
              ? 'bg-emerald-500 text-white border-emerald-600'
              : 'bg-rose-500 text-white border-rose-600'
          }`}
        >
          <span>{toast.type === 'success' ? '✅' : '⚠️'}</span>
          <span>{toast.message}</span>
        </div>
      )}

      {/* Top Header Bar */}
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-30 shadow-sm backdrop-blur-md bg-white/95">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-0 sm:min-h-18 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate(isAdmin ? '/admin' : '/dashboard')}
              className="p-2 sm:p-2.5 rounded-xl border border-slate-200/80 text-slate-500 hover:text-blue-600 hover:bg-blue-50/50 hover:border-blue-200 transition-all cursor-pointer font-bold text-xs flex items-center gap-1.5 shrink-0"
            >
              <span>←</span>
              <span className="hidden sm:inline">{isAdmin ? 'Admin Portal' : 'Dashboard'}</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-1.5 truncate">
                <span>🗓️</span>
                <span className="truncate">Lịch Hỗ Trợ & Thi Thử</span>
              </h1>
              <p className="text-[11px] font-semibold text-slate-500 hidden sm:block">
                Hệ thống đặt ca kèm 1-1 chuyên sâu và đăng ký thi thử IELTS tập trung
              </p>
            </div>
          </div>

          {/* Right Controls: Tab Switch + Test Admin Toggle */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200/70 text-xs font-bold w-full sm:w-auto">
              <button
                onClick={() => handleTabChange('support')}
                className={`flex-1 sm:flex-none px-3 sm:px-3.5 py-1.5 rounded-xl transition-all cursor-pointer text-center whitespace-nowrap ${
                  activeTab === 'support'
                    ? 'bg-white text-blue-600 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🤝 Ca Hỗ Trợ 30p
              </button>
              <button
                onClick={() => handleTabChange('events')}
                className={`flex-1 sm:flex-none px-3 sm:px-3.5 py-1.5 rounded-xl transition-all cursor-pointer text-center whitespace-nowrap ${
                  activeTab === 'events'
                    ? 'bg-white text-blue-600 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🎯 Sự Kiện & Thi Test
              </button>
            </div>

            {isAdmin && (
              <button
                onClick={() => navigate('/admin')}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-all cursor-pointer shrink-0"
                title="Đến trang quản trị hệ thống"
              >
                <span>⚙️</span>
                <span>Admin Portal →</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* ========================================================================= */}
        {/* TAB 1: ĐẶT CA HỖ TRỢ 30 PHÚT                                            */}
        {/* ========================================================================= */}
        {activeTab === 'support' && (
          <div className="space-y-8 animate-fadeIn">
            {/* Banner giới thiệu */}
            <div className="bg-blue-600 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white p-6 sm:p-8 rounded-3xl shadow-sm relative overflow-hidden">
              <div className="relative z-10 max-w-2xl space-y-2">
                <span className="px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-[11px] font-black uppercase tracking-wider">
                  ⚡ Kèm 1-1 Học Viên Chủ Động
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                  Tự Chọn Giờ Rảnh - Trợ Giảng Sẽ Có Mặt
                </h2>
                <p className="text-xs sm:text-sm text-blue-100 font-medium">
                  Mỗi ca hỗ trợ kéo dài <strong>30 phút</strong>. Hãy chuẩn bị trước câu hỏi, bài viết hoặc phần nói bạn cần được chỉnh sửa để đạt hiệu quả cao nhất.
                </p>
              </div>
              <div className="absolute -right-6 -bottom-10 text-9xl opacity-15 select-none pointer-events-none">
                💬
              </div>
            </div>

            {/* Thanh chọn ngày & Lọc khung giờ */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-bold">
                  📅
                </div>
                <div>
                  <label className="text-[11px] font-black uppercase text-slate-400 tracking-wider block">
                    Chọn ngày bạn muốn được hỗ trợ
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    min={formatLocalDate(new Date())}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="text-sm font-black text-slate-900 border border-slate-200 rounded-xl px-3 py-1.5 mt-0.5 outline-none focus:border-blue-600 bg-slate-50 cursor-pointer"
                  />
                </div>
              </div>

              {/* Chú giải trạng thái */}
              <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-500">
                <div className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-md bg-emerald-500 ring-2 ring-emerald-200"></span>
                  <span>Còn trống</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-md bg-indigo-500 ring-2 ring-indigo-200"></span>
                  <span>Nhóm (tối đa 5 bạn)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-md bg-slate-300 ring-2 ring-slate-200"></span>
                  <span>Đã kín chỗ</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-md bg-amber-400 ring-2 ring-amber-200"></span>
                  <span>Ca của bạn</span>
                </div>
              </div>
            </div>

            {/* Grid các khung giờ 30 phút */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <span>⏰</span> Ca Hỗ Trợ Ngày {new Date(selectedDate).toLocaleDateString('vi-VN')}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Học viên chỉ có thể đăng ký vào các ca có Trợ giảng trực rảnh.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200/60">
                    {slots.filter((s) => s.available).length} ca có sẵn
                  </span>
                </div>
              </div>

              {loadingSlots ? (
                <div className="py-16 text-center">
                  <div className="inline-block w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-xs font-bold text-slate-400 mt-3">Đang kiểm tra lịch trống...</p>
                </div>
              ) : slots.length === 0 ? (
                <div className="p-10 text-center bg-white rounded-2xl border border-dashed border-slate-300 text-slate-500 space-y-2">
                  <span className="text-3xl block">☕</span>
                  <p className="font-black text-sm text-slate-800">Ngày này chưa có Trợ giảng mở lịch trực.</p>
                  <p className="text-xs text-slate-500 font-medium max-w-md mx-auto">
                    Vui lòng chọn ngày khác (ví dụ: Thứ 2, Thứ 4, Thứ 6, Thứ 7 hoặc Chủ Nhật) để xem các ca hỗ trợ đang mở nhé!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {slots.map((slot, index) => {
                    if (slot.bookedByMe) {
                      return (
                        <div
                          key={index}
                          className="bg-amber-50/80 border-2 border-amber-400 p-3.5 rounded-2xl shadow-sm text-center space-y-1.5 relative"
                        >
                          <span className="absolute top-2 right-2 text-xs font-black text-amber-600">
                            ⭐
                          </span>
                          <p className="text-xs font-bold text-amber-800 uppercase tracking-wide">
                            Ca của bạn
                          </p>
                          <p className="text-base font-black text-slate-900">
                            {slot.startTime} - {slot.endTime}
                          </p>
                          {slot.assignedTaName && (
                            <p className="text-[11px] font-bold text-slate-600 truncate">
                              👤 {slot.assignedTaName}
                            </p>
                          )}
                          {slot.skill && (
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                              {slot.skill} {slot.isGroup && `(${slot.currentRegistered}/5)`}
                            </span>
                          )}
                          <button
                            onClick={() => slot.bookingId && handleCancelBooking(slot.bookingId)}
                            className="w-full py-1 text-[11px] font-black text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-all cursor-pointer mt-1"
                          >
                            Hủy ca này
                          </button>
                        </div>
                      );
                    }

                    if (!slot.available) {
                      return (
                        <div
                          key={index}
                          className="bg-slate-100/70 border border-slate-200 p-3.5 rounded-2xl text-center space-y-1.5 opacity-60 cursor-not-allowed"
                        >
                          <p className="text-[11px] font-bold text-slate-400">Đã kín chỗ</p>
                          <p className="text-sm font-black text-slate-500">
                            {slot.startTime} - {slot.endTime}
                          </p>
                          {slot.assignedTaName && (
                            <p className="text-[10px] font-semibold text-slate-400 truncate">
                              👤 {slot.assignedTaName}
                            </p>
                          )}
                          <span className="inline-block text-[10px] font-bold text-slate-400 bg-slate-200 px-2 py-0.5 rounded-md">
                            🔒 Khóa {slot.isGroup && '(Đủ 5/5)'}
                          </span>
                        </div>
                      );
                    }

                    const isGroupJoinable = slot.isGroup && slot.currentRegistered && slot.currentRegistered > 0;

                    return (
                      <button
                        key={index}
                        onClick={() => handleOpenBookingModal(slot)}
                        className={`border-2 p-3.5 rounded-2xl text-center space-y-1.5 transition-all cursor-pointer group ${
                          isGroupJoinable
                            ? 'bg-indigo-50/30 border-indigo-400/80 hover:border-indigo-600 hover:bg-indigo-50/70 hover:shadow-md'
                            : 'bg-white border-emerald-400/80 hover:border-emerald-600 hover:bg-emerald-50/40 hover:shadow-md'
                        }`}
                      >
                        {isGroupJoinable ? (
                          <span className="inline-block text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full group-hover:bg-indigo-600 group-hover:text-white transition-all">
                            👥 Nhóm ({slot.currentRegistered}/5)
                          </span>
                        ) : (
                          <span className="inline-block text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full group-hover:bg-emerald-600 group-hover:text-white transition-all">
                            🟢 Còn trống
                          </span>
                        )}
                        <p className="text-base font-black text-slate-900 group-hover:text-blue-600 transition-all">
                          {slot.startTime} - {slot.endTime}
                        </p>
                        {slot.assignedTaName && (
                          <p className="text-[11px] font-bold text-slate-600 truncate">
                            👤 {slot.assignedTaName}
                          </p>
                        )}
                        <p className={`text-[11px] font-bold ${isGroupJoinable ? 'text-indigo-600' : 'text-emerald-600'}`}>
                          {isGroupJoinable ? `Ghép ${slot.skill} (còn ${5 - (slot.currentRegistered || 0)}) →` : 'Đặt 30 phút →'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Mục: Lịch sử ca hỗ trợ của học viên */}
            <div className="space-y-4 pt-6 border-t border-slate-200">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <span>📋</span> Lịch Sử Ca Kèm Của Bạn ({myBookings.length})
              </h3>

              {myBookings.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-2xl border border-slate-200/80 text-slate-400 font-bold text-xs">
                  Bạn chưa đăng ký ca hỗ trợ nào. Hãy chọn một khung giờ phía trên để bắt đầu!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {myBookings.map((b) => (
                    <div
                      key={b.id}
                      className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3 relative hover:shadow-md transition-all"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                            {new Date(b.bookingDate).toLocaleDateString('vi-VN')}
                          </span>
                          <h4 className="text-base font-black text-slate-900">
                            {b.startTime} - {b.endTime}
                          </h4>
                        </div>
                        <span
                          className={`text-[10px] font-black px-2.5 py-1 rounded-full ${
                            b.status === 'COMPLETED'
                              ? 'bg-blue-100 text-blue-700'
                              : b.status === 'CANCELLED'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {b.status === 'COMPLETED'
                            ? '✅ Đã hoàn thành'
                            : b.status === 'CANCELLED'
                            ? '❌ Đã hủy'
                            : '⏳ Sắp diễn ra'}
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-slate-600 bg-slate-50 p-2.5 rounded-xl space-y-1">
                        <p>
                          <strong className="text-slate-900">Kỹ năng:</strong>{' '}
                          {SKILLS.find((s) => s.key === b.skill)?.label || b.skill}
                        </p>
                        {b.studentNote && (
                          <p className="text-slate-500 italic">
                            &quot;{b.studentNote}&quot;
                          </p>
                        )}
                        {b.assignedTaName && (
                          <p className="text-blue-600 font-bold">
                            Trợ giảng: {b.assignedTaName}
                          </p>
                        )}
                      </div>

                      {/* Đánh giá & Nhận xét của Trợ giảng */}
                      {b.status === 'COMPLETED' && (
                        <div className="pt-2 border-t border-slate-100 space-y-2">
                          {b.score !== null && b.score !== undefined && (
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-500">Điểm đánh giá:</span>
                              <span className="text-sm font-black text-blue-600 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-100">
                                ⭐ {b.score} / 9.0
                              </span>
                            </div>
                          )}
                          {b.taComment && (
                            <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200/60 text-xs text-amber-900">
                              <p className="font-bold text-[10px] uppercase text-amber-700 mb-1">
                                💬 Lời dặn từ Trợ giảng:
                              </p>
                              <p className="italic leading-relaxed">{b.taComment}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {b.status === 'CONFIRMED' && (
                        <button
                          onClick={() => handleCancelBooking(b.id)}
                          className="w-full py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer border border-rose-200"
                        >
                          Hủy ca này
                        </button>
                      )}
                      {b.status === 'CANCELLED' && (
                        <button
                          onClick={() => handleDeleteBooking(b.id)}
                          className="w-full py-1.5 text-[11px] font-bold text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer border border-dashed border-slate-200 hover:border-rose-200"
                        >
                          🗑️ Xóa khỏi lịch sử
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: SỰ KIỆN & THI TEST TRỰC TIẾP                                      */}
        {/* ========================================================================= */}
        {activeTab === 'events' && (
          <div className="space-y-8 animate-fadeIn">
            {/* Banner giới thiệu */}
            <div className="bg-indigo-600 bg-gradient-to-r from-indigo-600 via-purple-600 to-blue-600 text-white p-6 sm:p-8 rounded-3xl shadow-sm relative overflow-hidden">
              <div className="relative z-10 max-w-2xl space-y-2">
                <span className="px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-[11px] font-black uppercase tracking-wider">
                  🎯 IELTS Mock Test & Workshop
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                  Kỳ Thi Thử & Sự Kiện Trực Tiếp
                </h2>
                <p className="text-xs sm:text-sm text-indigo-100 font-medium">
                  Trải nghiệm áp lực phòng thi thật, chấm điểm 4 kỹ năng theo thang chuẩn IELTS và nhận phản hồi chi tiết từ đội ngũ Giảng viên.
                </p>
              </div>
              <div className="absolute -right-6 -bottom-10 text-9xl opacity-15 select-none pointer-events-none">
                🏆
              </div>
            </div>

            {/* Danh sách sự kiện mở */}
            <div className="space-y-4">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <span>🔥</span> Các Kỳ Thi Thử Sắp Diễn Ra ({events.length})
              </h3>

              {loadingEvents ? (
                <div className="py-16 text-center">
                  <div className="inline-block w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-xs font-bold text-slate-400 mt-3">Đang tải sự kiện...</p>
                </div>
              ) : events.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 font-bold text-sm">
                  Hiện chưa có đợt thi thử nào mở đăng ký. Hãy quay lại sau nhé!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {events.map((ev) => (
                    <div
                      key={ev.id}
                      className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-5 hover:shadow-md transition-all flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {ev.examFormat === 'ONLINE' ? (
                              <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                🌐 Thi Online
                              </span>
                            ) : (
                              <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                🏫 Thi Trực Tiếp
                              </span>
                            )}
                            {ev.skillType && (
                              <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                {ev.skillType === 'LISTENING' ? '🎧 Listening' : ev.skillType === 'READING' ? '📖 Reading' : '🎧📖 Cả 2 kỹ năng'}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-black text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded-full shrink-0">
                            Đang mở đăng ký
                          </span>
                        </div>

                        <h4 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">{ev.title}</h4>

                        {/* DÒNG ĐỎ TO VIẾT HOA HIỂN THỊ NGÀY THI NỔI BẬT CHO HỌC SINH */}
                        <div className="bg-red-50 border-2 border-red-300 rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 shadow-2xs">
                          <span className="text-xl shrink-0">📅</span>
                          <div className="min-w-0">
                            <p className="text-sm sm:text-base font-black text-red-600 uppercase tracking-wide leading-snug">
                              NGÀY THI: {formatExamDateBanner(ev.eventDate)}
                            </p>
                            {ev.registrationDeadline && (
                              <p className="text-[11px] font-extrabold text-red-500 uppercase mt-0.5">
                                HẠN CHÓT ĐĂNG KÝ: {new Date(ev.registrationDeadline).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}
                              </p>
                            )}
                          </div>
                        </div>

                        {ev.description && (
                          <p className="text-xs text-slate-500 font-medium leading-relaxed">
                            {ev.description}
                          </p>
                        )}

                        <div className="flex items-center justify-between gap-4 text-xs font-bold text-slate-600 pt-2 border-t border-slate-100 flex-wrap">
                          <span className="flex items-center gap-1.5">
                            <span>📍</span> {ev.location}
                          </span>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedLeaderboardEvent(ev);
                              setShowLeaderboardModal(true);
                            }}
                            className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs hover:shadow-xs"
                          >
                            <span>🏆 Bảng Xếp Hạng</span>
                          </button>
                        </div>
                      </div>

                      {/* Danh sách các ca thi (Shifts) */}
                      <div className="space-y-2.5 pt-2">
                        <p className="text-[11px] font-black uppercase text-slate-400 tracking-wider">
                          Chọn ca thi bạn muốn tham gia:
                        </p>
                        <div className="space-y-2">
                          {ev.shifts &&
                            ev.shifts.map((shift) => {
                              const isFull = shift.currentRegistered >= shift.maxCapacity;
                              const percent = Math.min(
                                100,
                                Math.round((shift.currentRegistered / shift.maxCapacity) * 100)
                              );
                              const myReg = myRegistrations.find(
                                (r) => r.shift?.id === shift.id && r.status !== 'CANCELLED'
                              );
                              const isAlreadyRegistered = !!myReg;
                              const isFinished = myReg?.status === 'ATTENDED' || myReg?.status === 'SUBMITTED';
                              const isInProgress = myReg?.status === 'IN_PROGRESS';

                              return (
                                <div
                                  key={shift.id}
                                  className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                                      {shift.shiftName} ({shift.startTime} - {shift.endTime})
                                    </p>
                                    <div className="flex items-center gap-2 mt-1.5">
                                      <div className="w-24 sm:w-28 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                                        <div
                                          className={`h-full ${
                                            isFull ? 'bg-rose-500' : 'bg-indigo-600'
                                          }`}
                                          style={{ width: `${percent}%` }}
                                        ></div>
                                      </div>
                                      <span className="text-[11px] font-bold text-slate-500">
                                        {shift.currentRegistered}/{shift.maxCapacity} chỗ
                                      </span>
                                    </div>
                                  </div>

                                  {isAlreadyRegistered ? (
                                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
                                      {isFinished ? (
                                        <span className="text-[11px] font-black text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1.5 rounded-xl">
                                          ✅ Đã có điểm {myReg?.overallScore !== null && myReg?.overallScore !== undefined ? `(${myReg.overallScore}⭐)` : ''}
                                        </span>
                                      ) : isInProgress ? (
                                        <span className="text-[11px] font-black text-purple-700 bg-purple-50 border border-purple-200 px-2.5 py-1.5 rounded-xl">
                                          ⏳ Đang làm dở
                                        </span>
                                      ) : (
                                        <span className="text-[11px] font-black text-emerald-600 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xl">
                                          ✓ Đã đăng ký
                                        </span>
                                      )}
                                      {ev.examFormat === 'ONLINE' && (
                                        <button
                                          onClick={() => navigate(`/exam/${shift.id}`)}
                                          className={`flex-1 sm:flex-none justify-center px-3.5 py-2 sm:py-1.5 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-sm flex items-center gap-1.5 ${
                                            isFinished
                                              ? 'bg-emerald-600 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700'
                                              : isInProgress
                                              ? 'bg-purple-600 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 animate-pulse'
                                              : 'bg-blue-600 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 animate-pulse'
                                          }`}
                                        >
                                          <span>{isFinished ? '📊 Xem kết quả' : isInProgress ? '📝 Tiếp tục thi' : 'Vào phòng thi'}</span>
                                          <span>➔</span>
                                        </button>
                                      )}
                                      {isAdmin && (
                                        <button
                                          onClick={() => handleAdminResetMyExam(shift.id)}
                                          className="p-2 sm:p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold rounded-xl border border-amber-200 transition-all cursor-pointer"
                                          title="Admin: Reset lượt thi của tôi trong ca này"
                                        >
                                          🔄
                                        </button>
                                      )}
                                    </div>
                                  ) : isFull ? (
                                    <span className="text-[11px] font-bold text-slate-400 bg-slate-200 px-3 py-1.5 rounded-xl shrink-0 self-start sm:self-center">
                                      Hết chỗ
                                    </span>
                                  ) : (
                                    <button
                                      onClick={() => handleOpenRegisterShift(shift)}
                                      className="w-full sm:w-auto px-4 py-2 sm:py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 shadow-sm text-center"
                                    >
                                      Đăng ký ca
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Mục: Vé Dự Thi & Kết Quả Thi Của Bạn */}
            <div className="space-y-4 pt-6 border-t border-slate-200">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <span>🎫</span> Vé Dự Thi & Kết Quả Của Bạn ({myRegistrations.length})
              </h3>

              {myRegistrations.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-2xl border border-slate-200/80 text-slate-400 font-bold text-xs">
                  Bạn chưa đăng ký ca thi nào.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {myRegistrations.map((reg) => {
                    const matchedEvent = events.find((e) => e.shifts?.some((s) => s.id === reg.shift?.id));
                    const ticketEventTitle = reg.shift?.eventTitle || matchedEvent?.title;
                    const ticketEventDate = reg.shift?.eventDate || matchedEvent?.eventDate;
                    const isOnlineExam = (reg.shift?.examFormat || matchedEvent?.examFormat) === 'ONLINE';
                    const isListeningEvent = ['LISTENING', 'BOTH'].includes(
                      (reg.shift?.skillType || matchedEvent?.skillType || '').toUpperCase()
                    );
                    return (
                    <div
                      key={reg.id}
                      className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3.5 hover:shadow-md transition-all"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          {ticketEventTitle && (
                            <p className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                              {ticketEventTitle}
                            </p>
                          )}
                          <span className="inline-block text-[10px] font-black uppercase text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                            Ca: {reg.shift?.shiftName}
                          </span>
                          <h4 className="text-base font-black text-slate-900">
                            ⏰ {reg.shift?.startTime} - {reg.shift?.endTime}
                          </h4>
                          <p className="text-xs font-semibold text-slate-500">
                            Thí sinh: <strong className="text-slate-800">{reg.fullName}</strong>
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 ${
                            reg.status === 'ATTENDED'
                              ? 'bg-blue-100 text-blue-700'
                              : reg.status === 'CANCELLED'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {reg.status === 'ATTENDED'
                            ? '✅ Đã dự thi'
                            : reg.status === 'CANCELLED'
                            ? '❌ Đã hủy'
                            : '🎟️ Vé hợp lệ'}
                        </span>
                      </div>

                      {ticketEventDate && (
                        <div className="bg-red-50 border-2 border-red-300 rounded-xl px-3 py-2 flex items-center gap-2">
                          <span className="text-base shrink-0">📅</span>
                          <p className="text-xs sm:text-sm font-black text-red-600 uppercase tracking-wide leading-snug">
                            NGÀY THI: {formatExamDateBanner(ticketEventDate)}
                          </p>
                        </div>
                      )}

                      {/* Bảng điểm chi tiết nếu đã có điểm */}
                      {reg.status === 'ATTENDED' && reg.overallScore !== null && reg.overallScore !== undefined && (
                        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-3.5 rounded-2xl border border-blue-200/60 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-blue-900 uppercase">
                              Overall Band Score:
                            </span>
                            <span className="text-lg font-black text-blue-700 bg-white px-3 py-0.5 rounded-xl shadow-sm border border-blue-200">
                              🏆 {reg.overallScore}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2 text-center pt-2 border-t border-blue-200/50">
                            <div className="bg-white p-1.5 rounded-xl shadow-sm border border-slate-100">
                              <p className="text-[9px] font-bold text-slate-400">Listening</p>
                              <p className="text-xs font-black text-slate-800">{reg.scoreListening ?? '-'}</p>
                            </div>
                            <div className="bg-white p-1.5 rounded-xl shadow-sm border border-slate-100">
                              <p className="text-[9px] font-bold text-slate-400">Reading</p>
                              <p className="text-xs font-black text-slate-800">{reg.scoreReading ?? '-'}</p>
                            </div>
                            <div className="bg-white p-1.5 rounded-xl shadow-sm border border-slate-100">
                              <p className="text-[9px] font-bold text-slate-400">Writing</p>
                              <p className="text-xs font-black text-slate-800">{reg.scoreWriting ?? '-'}</p>
                            </div>
                            <div className="bg-white p-1.5 rounded-xl shadow-sm border border-slate-100">
                              <p className="text-[9px] font-bold text-slate-400">Speaking</p>
                              <p className="text-xs font-black text-slate-800">{reg.scoreSpeaking ?? '-'}</p>
                            </div>
                          </div>
                          {reg.feedback && (
                            <p className="text-xs text-slate-600 italic pt-1 leading-relaxed">
                              <strong className="text-slate-900">Nhận xét:</strong> {reg.feedback}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Hành động ca thi */}
                      {((reg.shift?.id && (isOnlineExam ? (reg.status === 'REGISTERED' || reg.status === 'IN_PROGRESS') : reg.status === 'REGISTERED'))
                        || (isOnlineExam && reg.shift?.id && (reg.status === 'ATTENDED' || reg.status === 'SUBMITTED'))) && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        {reg.shift?.id && (reg.status === 'REGISTERED' || reg.status === 'IN_PROGRESS') && (isOnlineExam || reg.status === 'REGISTERED') && (
                          <div className="flex items-center gap-2">
                            {isOnlineExam && (
                              <button
                                onClick={() => navigate(`/exam/${reg.shift.id}`)}
                                className="flex-1 py-2.5 px-3 bg-blue-600 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-black rounded-xl shadow-sm hover:shadow transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <span>🚀</span>
                                <span>Vào Phòng Thi Online</span>
                              </button>
                            )}
                            {reg.status === 'REGISTERED' && (
                              <button
                                onClick={() => handleCancelReg(reg.id)}
                                className={`py-2.5 px-3 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer border border-rose-200 ${!isOnlineExam ? 'w-full' : ''}`}
                              >
                                Hủy ca
                              </button>
                            )}
                          </div>
                        )}

                        {isOnlineExam && reg.shift?.id && (reg.status === 'ATTENDED' || reg.status === 'SUBMITTED') && (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => navigate(`/exam/${reg.shift.id}`)}
                                className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-black rounded-xl border border-slate-200/80 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <span>📝</span>
                                <span>Xem Chi Tiết Bài Làm</span>
                              </button>
                              {isAdmin && (
                                <button
                                  onClick={() => handleAdminResetMyExam(reg.shift.id)}
                                  className="py-2.5 px-3 bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold rounded-xl border border-amber-200 transition-all cursor-pointer"
                                  title="Admin: Reset để thi lại từ đầu"
                                >
                                  🔄 Reset
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                onClick={() => handleDownloadReport(reg.id, 'exam-pdf')}
                                disabled={downloadingAction?.regId === reg.id}
                                className="flex-1 min-w-[110px] py-2 px-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold rounded-xl border border-indigo-200 transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Tải file PDF Đề Thi"
                              >
                                <span>📘</span>
                                <span>
                                  {downloadingAction?.regId === reg.id && downloadingAction?.type === 'exam-pdf'
                                    ? 'Đang tải...'
                                    : 'Đề Thi (PDF)'}
                                </span>
                              </button>
                              {isListeningEvent && (
                                <button
                                  onClick={() => handleDownloadReport(reg.id, 'audio')}
                                  disabled={downloadingAction?.regId === reg.id}
                                  className="flex-1 min-w-[110px] py-2 px-2.5 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold rounded-xl border border-purple-200 transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                  title="Tải file Audio đề thi Listening (MP3)"
                                >
                                  <span>🎧</span>
                                  <span>
                                    {downloadingAction?.regId === reg.id && downloadingAction?.type === 'audio'
                                      ? 'Đang tải...'
                                      : 'Audio (MP3)'}
                                  </span>
                                </button>
                              )}
                              <button
                                onClick={() => handleDownloadReport(reg.id, 'answer-pdf')}
                                disabled={downloadingAction?.regId === reg.id}
                                className="flex-1 min-w-[115px] py-2 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold rounded-xl border border-emerald-200 transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Tải file PDF Đáp Án & Bài Làm"
                              >
                                <span>📄</span>
                                <span>
                                  {downloadingAction?.regId === reg.id && downloadingAction?.type === 'answer-pdf'
                                    ? 'Đang tạo...'
                                    : 'Đáp Án (PDF)'}
                                </span>
                              </button>
                              <button
                                onClick={() => handleDownloadReport(reg.id, 'csv')}
                                disabled={downloadingAction?.regId === reg.id}
                                className="py-2 px-3 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold rounded-xl border border-blue-200 transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Tải file Excel (CSV)"
                              >
                                <span>📊</span>
                                <span>CSV</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      </main>

      {/* ========================================================================= */}
      {/* MODAL 1: XÁC NHẬN ĐẶT CA HỖ TRỢ 30 PHÚT                                  */}
      {/* ========================================================================= */}
      {bookingModalSlot && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5 animate-scaleUp">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <span>🗓️</span> Xác Nhận Đặt Ca Hỗ Trợ
              </h3>
              <button
                onClick={() => setBookingModalSlot(null)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {isCustomTimeMode ? (
              <div className="bg-gradient-to-br from-blue-50 to-indigo-50 p-4 rounded-2xl border border-blue-200/80 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-blue-900">
                    Ngày: <span className="font-black">{new Date(selectedDate).toLocaleDateString('vi-VN')}</span>
                  </p>
                  <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                    ⚡ Tự chọn giờ linh động
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="text-[10px] font-black uppercase text-blue-900 tracking-wider block mb-1">
                      Giờ bắt đầu:
                    </label>
                    <input
                      type="time"
                      min="16:00"
                      max={isSelectedDateSunday ? "18:00" : "21:00"}
                      value={customStartTime}
                      onChange={(e) => setCustomStartTime(e.target.value)}
                      className="w-full text-sm font-black text-slate-900 bg-white border border-blue-200 rounded-xl px-3 py-1.5 outline-none focus:border-blue-600 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black uppercase text-blue-900 tracking-wider block mb-1">
                      Giờ kết thúc (+30p):
                    </label>
                    <div className="text-sm font-black text-slate-800 bg-white/90 border border-blue-200 rounded-xl px-3 py-1.5">
                      {calculateEndTime(customStartTime)}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-blue-700 font-medium">
                  🕒 Giờ làm việc Trợ giảng:{' '}
                  {isSelectedDateSunday ? (
                    <>Chủ Nhật mở từ <strong>16:00 đến 18:30</strong> (ca cuối là <strong>18:00 - 18:30</strong>).</>
                  ) : (
                    <>Thứ Hai - Thứ Bảy mở từ <strong>16:00 đến 21:30</strong> (ca cuối là <strong>21:00 - 21:30</strong>).</>
                  )}
                </p>
              </div>
            ) : (
              <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 space-y-1.5 text-xs">
                <p className="font-bold text-blue-900">
                  Ngày: <span className="font-black">{new Date(selectedDate).toLocaleDateString('vi-VN')}</span>
                </p>
                <p className="font-bold text-blue-900">
                  Khung giờ: <span className="font-black">{bookingModalSlot.startTime} - {bookingModalSlot.endTime} (30 phút)</span>
                </p>
                {bookingModalSlot.assignedTaName && (
                  <p className="font-bold text-indigo-700 flex items-center gap-1 pt-1 border-t border-blue-100">
                    <span>👤 Trợ giảng phụ trách:</span> <span className="font-black">{bookingModalSlot.assignedTaName}</span>
                  </p>
                )}
                {bookingModalSlot.note && (
                  <p className="text-[11px] text-slate-600 italic">
                    📝 {bookingModalSlot.note}
                  </p>
                )}
                {bookingModalSlot.isGroup && bookingModalSlot.skill && (
                  <div className="pt-2">
                    <span className="inline-block text-[11px] font-black text-indigo-700 bg-indigo-100 px-2.5 py-1 rounded-lg">
                      👥 Buổi ghép nhóm kỹ năng {bookingModalSlot.skill} ({bookingModalSlot.currentRegistered}/5 học viên)
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-slate-700 block">
                  Kỹ năng bạn muốn được hỗ trợ:
                </label>
                <span className="text-[10px] font-bold text-slate-400">
                  R, L, W: Nhóm tối đa 5 bạn
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SKILLS.map((sk) => {
                  const isLockedByGroup = !isCustomTimeMode && Boolean(bookingModalSlot.isGroup && bookingModalSlot.skill && bookingModalSlot.skill !== sk.key);
                  const isGroupSkillType = ['READING', 'LISTENING', 'WRITING'].includes(sk.key);

                  return (
                    <button
                      key={sk.key}
                      type="button"
                      disabled={isLockedByGroup}
                      onClick={() => setSelectedSkill(sk.key)}
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all flex items-center justify-between ${
                        isLockedByGroup
                          ? 'opacity-40 border-slate-200 bg-slate-100 cursor-not-allowed'
                          : selectedSkill === sk.key
                          ? 'border-blue-600 bg-blue-50/80 text-blue-700 font-black cursor-pointer'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700 cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span>{sk.emoji}</span>
                        <span className="truncate">{sk.label}</span>
                      </span>
                      {isGroupSkillType && (
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 shrink-0">
                          Nhóm
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-black text-slate-700 block">
                Ghi chú / Câu hỏi gửi trước cho Trợ giảng (không bắt buộc):
              </label>
              <textarea
                value={studentNote}
                onChange={(e) => setStudentNote(e.target.value)}
                placeholder="Ví dụ: Em muốn được sửa bài Writing Task 2 phần phản hồi ý kiến..."
                rows={3}
                className="w-full text-xs font-medium border border-slate-200 rounded-xl p-3 outline-none focus:border-blue-600 bg-slate-50"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setBookingModalSlot(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={submittingBooking}
                onClick={handleConfirmBooking}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black text-xs hover:opacity-95 cursor-pointer shadow-sm disabled:opacity-50"
              >
                {submittingBooking ? 'Đang xác nhận...' : 'Xác Nhận Đặt Ca'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: ĐĂNG KÝ CA THI SỰ KIỆN                                          */}
      {/* ========================================================================= */}
      {registeringShift && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5 animate-scaleUp">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <span>🎯</span> Đăng Ký Ca Thi Thử
              </h3>
              <button
                onClick={() => setRegisteringShift(null)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 space-y-1 text-xs">
              <p className="font-bold text-indigo-900">
                Ca thi: <span className="font-black">{registeringShift.shiftName}</span>
              </p>
              <p className="font-bold text-indigo-900">
                Thời gian: <span className="font-black">{registeringShift.startTime} - {registeringShift.endTime}</span>
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Họ và tên thí sinh:</label>
                <input
                  type="text"
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl p-2.5 outline-none focus:border-indigo-600 bg-slate-50 font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Số điện thoại liên hệ:</label>
                <input
                  type="text"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="0912345678"
                  className="w-full border border-slate-200 rounded-xl p-2.5 outline-none focus:border-indigo-600 bg-slate-50 font-bold"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRegisteringShift(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={submittingReg}
                onClick={handleConfirmRegisterShift}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-black text-xs hover:opacity-95 cursor-pointer shadow-sm disabled:opacity-50"
              >
                {submittingReg ? 'Đang xử lý...' : 'Xác Nhận Giữ Chỗ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Bảng Xếp Hạng Đợt Thi */}
      {selectedLeaderboardEvent && (
        <EventLeaderboardModal
          isOpen={showLeaderboardModal}
          onClose={() => {
            setShowLeaderboardModal(false);
            setSelectedLeaderboardEvent(null);
          }}
          eventId={selectedLeaderboardEvent.id}
          isAdmin={isAdmin}
          shifts={selectedLeaderboardEvent.shifts}
        />
      )}

    </div>
  );
}
