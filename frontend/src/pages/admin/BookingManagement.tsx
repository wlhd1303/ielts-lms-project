import React, { useState, useEffect, useMemo } from 'react';
import {
  bookingService,
  type SupportBooking,
  type TestEvent,
  type TestEventRegistration,
  type TaAvailabilitySlot
} from '../../services/bookingService';
import EventExamConfigModal from './EventExamConfigModal';
import StudentExamDetailModal from './StudentExamDetailModal';
import EventLeaderboardModal from '../../components/booking/EventLeaderboardModal';
import { exportAnswerSheetPdf, exportAnswerSheetCsv } from '../../utils/answerSheetExport';

export default function BookingManagement() {
  const [activeSection, setActiveSection] = useState<'support' | 'ta_schedule' | 'events' | 'online_exam'>('support');
  const [adminBookings, setAdminBookings] = useState<SupportBooking[]>([]);
  const [adminEvents, setAdminEvents] = useState<TestEvent[]>([]);
  const [loading, setLoading] = useState(false);

  // --- LỊCH RẢNH TRỢ GIẢNG THEO TUẦN (TA AVAILABILITY) ---
  const formatLocalDate = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const getMondayOfDate = (dateObj: Date): string => {
    const d = new Date(dateObj);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.getFullYear(), d.getMonth(), diff);
    return formatLocalDate(monday);
  };

  const [selectedWeekStart, setSelectedWeekStart] = useState<string>(() => getMondayOfDate(new Date()));
  const [selectedTaFilter, setSelectedTaFilter] = useState<string>('ALL');
  const [taScheduleSlots, setTaScheduleSlots] = useState<TaAvailabilitySlot[]>([]);
  const [loadingTaSchedule, setLoadingTaSchedule] = useState(false);
  const [availableTas, setAvailableTas] = useState<Array<{ id: string; name: string }>>([
    { id: 'khanh', name: 'Trợ giảng Khanh' }
  ]);

  // Modal Thêm ca rảnh
  const [showAddSlotModal, setShowAddSlotModal] = useState(false);
  const [slotTaId, setSlotTaId] = useState('khanh');
  const [slotTaName, setSlotTaName] = useState('Trợ giảng Khanh');
  const [slotDate, setSlotDate] = useState(selectedWeekStart);
  const [slotStartTime, setSlotStartTime] = useState('17:30');
  const [slotEndTime, setSlotEndTime] = useState('18:00');
  const [slotSkill, setSlotSkill] = useState('ALL');
  const [slotCapacity, setSlotCapacity] = useState(1);
  const [slotNote, setSlotNote] = useState('');
  const [submittingSlot, setSubmittingSlot] = useState(false);
  const [seedingKhanhLoading, setSeedingKhanhLoading] = useState(false);

  // --- BỘ LỌC VÀ HIỂN THỊ CA HỖ TRỢ (SUPPORT BOOKINGS FILTERING) ---
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'ALL' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [bookingTimeFilter, setBookingTimeFilter] = useState<'ALL' | 'TODAY' | 'TOMORROW' | 'THIS_WEEK' | 'NEXT_WEEK' | 'CUSTOM'>('ALL');
  const [bookingCustomDate, setBookingCustomDate] = useState<string>('');
  const [bookingTaFilter, setBookingTaFilter] = useState<string>('ALL');
  const [bookingSkillFilter, setBookingSkillFilter] = useState<string>('ALL');
  const [bookingSearch, setBookingSearch] = useState<string>('');
  const [bookingViewMode, setBookingViewMode] = useState<'CARDS' | 'TABLE'>('CARDS');

  // Helper dates (ISO strings YYYY-MM-DD)
  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const tomorrowIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const thisWeekMondayIso = useMemo(() => {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const thisWeekSundayIso = useMemo(() => {
    const [y, m, d] = thisWeekMondayIso.split('-').map(Number);
    const date = new Date(y, m - 1, d + 6);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }, [thisWeekMondayIso]);

  const nextWeekMondayIso = useMemo(() => {
    const [y, m, d] = thisWeekMondayIso.split('-').map(Number);
    const date = new Date(y, m - 1, d + 7);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }, [thisWeekMondayIso]);

  const nextWeekSundayIso = useMemo(() => {
    const [y, m, d] = nextWeekMondayIso.split('-').map(Number);
    const date = new Date(y, m - 1, d + 6);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }, [nextWeekMondayIso]);

  // Thống kê nhanh số ca
  const bookingStats = useMemo(() => {
    let total = adminBookings.length;
    let confirmed = 0;
    let completed = 0;
    let cancelled = 0;
    let todayCount = 0;
    let tomorrowCount = 0;
    let thisWeekCount = 0;
    let nextWeekCount = 0;

    adminBookings.forEach((b) => {
      if (b.status === 'COMPLETED') completed++;
      else if (b.status === 'CANCELLED') cancelled++;
      else confirmed++;

      if (b.bookingDate === todayIso) todayCount++;
      if (b.bookingDate === tomorrowIso) tomorrowCount++;
      if (b.bookingDate >= thisWeekMondayIso && b.bookingDate <= thisWeekSundayIso) thisWeekCount++;
      if (b.bookingDate >= nextWeekMondayIso && b.bookingDate <= nextWeekSundayIso) nextWeekCount++;
    });

    return { total, confirmed, completed, cancelled, todayCount, tomorrowCount, thisWeekCount, nextWeekCount };
  }, [adminBookings, todayIso, tomorrowIso, thisWeekMondayIso, thisWeekSundayIso, nextWeekMondayIso, nextWeekSundayIso]);

  // Lọc ca hỗ trợ theo đa điều kiện
  const filteredSupportBookings = useMemo(() => {
    return adminBookings.filter((b) => {
      // 1. Trạng thái
      if (bookingStatusFilter === 'CONFIRMED') {
        if (b.status === 'COMPLETED' || b.status === 'CANCELLED') return false;
      } else if (bookingStatusFilter === 'COMPLETED') {
        if (b.status !== 'COMPLETED') return false;
      } else if (bookingStatusFilter === 'CANCELLED') {
        if (b.status !== 'CANCELLED') return false;
      }

      // 2. Thời gian
      if (bookingTimeFilter === 'TODAY') {
        if (b.bookingDate !== todayIso) return false;
      } else if (bookingTimeFilter === 'TOMORROW') {
        if (b.bookingDate !== tomorrowIso) return false;
      } else if (bookingTimeFilter === 'THIS_WEEK') {
        if (b.bookingDate < thisWeekMondayIso || b.bookingDate > thisWeekSundayIso) return false;
      } else if (bookingTimeFilter === 'NEXT_WEEK') {
        if (b.bookingDate < nextWeekMondayIso || b.bookingDate > nextWeekSundayIso) return false;
      } else if (bookingTimeFilter === 'CUSTOM' && bookingCustomDate) {
        if (b.bookingDate !== bookingCustomDate) return false;
      }

      // 3. Trợ giảng
      if (bookingTaFilter !== 'ALL') {
        const matchesTa = (b.assignedTaId && b.assignedTaId.toLowerCase() === bookingTaFilter.toLowerCase()) ||
                          (b.assignedTaName && b.assignedTaName.toLowerCase().includes(bookingTaFilter.toLowerCase()));
        if (!matchesTa) return false;
      }

      // 4. Kỹ năng
      if (bookingSkillFilter !== 'ALL') {
        if (b.skill !== bookingSkillFilter) return false;
      }

      // 5. Từ khóa tìm kiếm
      if (bookingSearch.trim()) {
        const q = bookingSearch.toLowerCase();
        const studentName = (b.user?.fullName || '').toLowerCase();
        const username = (b.user?.username || '').toLowerCase();
        const note = (b.studentNote || '').toLowerCase();
        const ta = (b.assignedTaName || '').toLowerCase();
        if (!studentName.includes(q) && !username.includes(q) && !note.includes(q) && !ta.includes(q)) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      if (a.bookingDate !== b.bookingDate) {
        return a.bookingDate.localeCompare(b.bookingDate);
      }
      return (a.startTime || '').localeCompare(b.startTime || '');
    });
  }, [adminBookings, bookingStatusFilter, bookingTimeFilter, bookingCustomDate, bookingTaFilter, bookingSkillFilter, bookingSearch, todayIso, tomorrowIso, thisWeekMondayIso, thisWeekSundayIso, nextWeekMondayIso, nextWeekSundayIso]);

  // Phân nhóm theo ngày cho Card View
  const groupedSupportBookings = useMemo(() => {
    const map: Record<string, SupportBooking[]> = {};
    filteredSupportBookings.forEach((b) => {
      const dateKey = b.bookingDate || 'Chưa xác định ngày';
      if (!map[dateKey]) map[dateKey] = [];
      map[dateKey].push(b);
    });
    return map;
  }, [filteredSupportBookings]);

  const formatVietnameseDateHeader = (isoDate: string) => {
    if (!isoDate || isoDate === 'Chưa xác định ngày') return 'Chưa xác định ngày';
    const parts = isoDate.split('-').map(Number);
    if (parts.length !== 3) return isoDate;
    const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
    const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dayName = dayNames[dateObj.getDay()];
    const dd = String(parts[2]).padStart(2, '0');
    const mm = String(parts[1]).padStart(2, '0');
    const yyyy = parts[0];
    return `${dayName}, ${dd}/${mm}/${yyyy}`;
  };

  const getAvatarGradient = (name: string) => {
    const colors = [
      'from-blue-500 to-indigo-600',
      'from-emerald-500 to-teal-600',
      'from-violet-500 to-purple-600',
      'from-rose-500 to-pink-600',
      'from-amber-500 to-orange-600',
      'from-cyan-500 to-blue-600'
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const idx = Math.abs(hash) % colors.length;
    return colors[idx];
  };

  // Modal Admin Đánh giá/Chấm điểm ca hỗ trợ 30p
  const [evaluatingBooking, setEvaluatingBooking] = useState<SupportBooking | null>(null);
  const [evalScore, setEvalScore] = useState<string>('');
  const [evalComment, setEvalComment] = useState<string>('');
  const [evalTaName, setEvalTaName] = useState<string>('');
  const [evalPresent, setEvalPresent] = useState<boolean>(true);

  // Bộ lọc trạng thái công khai của kỳ thi
  const [eventPublishFilter, setEventPublishFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT' | 'CLOSED'>('ALL');
  const [togglingPublishEventId, setTogglingPublishEventId] = useState<number | null>(null);
  const [duplicatingEventId, setDuplicatingEventId] = useState<number | null>(null);

  // Modal Admin Tạo Event mới
  const [showCreateEventModal, setShowCreateEventModal] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventDate, setNewEventDate] = useState('');
  const [newEventLocation, setNewEventLocation] = useState('');
  const [newEventDeadline, setNewEventDeadline] = useState('');
  const [newEventExamFormat, setNewEventExamFormat] = useState<'OFFLINE' | 'ONLINE'>('ONLINE');
  const [newEventSkillType, setNewEventSkillType] = useState<'LISTENING' | 'READING' | 'BOTH'>('READING');
  const [newEventDuration, setNewEventDuration] = useState<number>(60);
  const [newEventIsPublished, setNewEventIsPublished] = useState<boolean>(true);
  const [shiftsInput, setShiftsInput] = useState([
    { shiftName: 'Ca Sáng', startTime: '08:30', endTime: '11:30', maxCapacity: 20 },
    { shiftName: 'Ca Chiều', startTime: '14:00', endTime: '17:00', maxCapacity: 20 }
  ]);

  // Modal Admin Chỉnh sửa Event
  const [editingEvent, setEditingEvent] = useState<TestEvent | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editStatus, setEditStatus] = useState<'OPEN' | 'CLOSED' | 'COMPLETED'>('OPEN');
  const [editExamFormat, setEditExamFormat] = useState<'OFFLINE' | 'ONLINE'>('ONLINE');
  const [editSkillType, setEditSkillType] = useState<'LISTENING' | 'READING' | 'BOTH'>('READING');
  const [editDuration, setEditDuration] = useState<number>(60);
  const [editIsPublished, setEditIsPublished] = useState<boolean>(true);
  const [editShifts, setEditShifts] = useState<any[]>([]);
  const [submittingEditEvent, setSubmittingEditEvent] = useState(false);

  // State Quản lý Đề Thi & Bảng Điểm Online
  const [configExamEvent, setConfigExamEvent] = useState<TestEvent | null>(null);
  const [selectedLeaderboardEvent, setSelectedLeaderboardEvent] = useState<TestEvent | null>(null);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);
  const [selectedExamEventId, setSelectedExamEventId] = useState<number | ''>('');
  const [viewingRegistrationId, setViewingRegistrationId] = useState<number | null>(null);
  const [onlineRegistrations, setOnlineRegistrations] = useState<TestEventRegistration[]>([]);
  const [loadingOnlineRegistrations, setLoadingOnlineRegistrations] = useState(false);

  // Modal xem danh sách thí sinh ca thi
  const [selectedShiftForStudents, setSelectedShiftForStudents] = useState<any | null>(null);
  const [shiftStudents, setShiftStudents] = useState<TestEventRegistration[]>([]);
  const [loadingShiftStudents, setLoadingShiftStudents] = useState(false);
  const [resettingRegId, setResettingRegId] = useState<number | null>(null);
  const [scoringReg, setScoringReg] = useState<TestEventRegistration | null>(null);
  const [scoreL, setScoreL] = useState('');
  const [scoreR, setScoreR] = useState('');
  const [scoreW, setScoreW] = useState('');
  const [scoreS, setScoreS] = useState('');
  const [scoreOverall, setScoreOverall] = useState('');
  const [scoreFeedback, setScoreFeedback] = useState('');

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Helper mô tả giờ thân thiện (Sáng / Chiều / Tối) để tránh Admin nhầm lẫn 03:00 và 15:00
  const getTimeDescription = (timeStr: string) => {
    if (!timeStr) return '';
    const [hStr, mStr] = timeStr.split(':');
    const h = parseInt(hStr, 10);
    if (isNaN(h)) return '';
    if (h >= 12 && h < 18) {
      return `${h > 12 ? h - 12 : 12}:${mStr} Chiều`;
    } else if (h >= 18) {
      return `${h - 12}:${mStr} Tối`;
    } else if (h === 0) {
      return `12:${mStr} Đêm`;
    } else if (h < 6) {
      return `${h}:${mStr} Sáng sớm`;
    } else {
      return `${h}:${mStr} Sáng`;
    }
  };

  const isEarlyMorning = (timeStr: string) => {
    if (!timeStr) return false;
    const h = parseInt(timeStr.split(':')[0], 10);
    return !isNaN(h) && h >= 1 && h <= 6;
  };

  const convertToPm = (timeStr: string) => {
    if (!timeStr) return timeStr;
    const [hStr, mStr] = timeStr.split(':');
    const h = parseInt(hStr, 10);
    if (!isNaN(h) && h < 12) {
      return `${String(h + 12).padStart(2, '0')}:${mStr}`;
    }
    return timeStr;
  };

  const fetchAdminData = async () => {
    setLoading(true);
    try {
      const [bData, eData] = await Promise.all([
        bookingService.getAllSupportBookingsAdmin(),
        bookingService.getAllEventsAdmin()
      ]);
      setAdminBookings(Array.isArray(bData) ? bData : []);
      setAdminEvents(Array.isArray(eData) ? eData : []);
    } catch (err: any) {
      console.error('Lỗi khi tải dữ liệu admin:', err);
      setAdminBookings([]);
      setAdminEvents([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchTeachingAssistantsList = async () => {
    try {
      const tas = await bookingService.getTeachingAssistants();
      const list = [{ id: 'khanh', name: 'Trợ giảng Khanh' }];
      if (Array.isArray(tas)) {
        tas.forEach((t: any) => {
          if (t.id && !list.some((item) => item.id === t.id)) {
            list.push({ id: t.id, name: t.fullName || t.name || t.id });
          }
        });
      }
      setAvailableTas(list);
    } catch (err) {
      console.error('Lỗi tải danh sách TA:', err);
    }
  };

  const fetchTaSchedule = async () => {
    setLoadingTaSchedule(true);
    try {
      const data = await bookingService.getWeeklySchedule(
        selectedWeekStart,
        selectedTaFilter !== 'ALL' ? selectedTaFilter : undefined
      );
      setTaScheduleSlots(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Lỗi khi tải lịch rảnh trợ giảng:', err);
      setTaScheduleSlots([]);
    } finally {
      setLoadingTaSchedule(false);
    }
  };

  useEffect(() => {
    fetchAdminData();
    fetchTeachingAssistantsList();
  }, []);

  useEffect(() => {
    if (activeSection === 'ta_schedule') {
      fetchTaSchedule();
    }
  }, [activeSection, selectedWeekStart, selectedTaFilter]);

  const handlePrevWeek = () => {
    const [y, m, d] = selectedWeekStart.split('-').map(Number);
    const prev = new Date(y, m - 1, d - 7);
    setSelectedWeekStart(formatLocalDate(prev));
  };

  const handleNextWeek = () => {
    const [y, m, d] = selectedWeekStart.split('-').map(Number);
    const next = new Date(y, m - 1, d + 7);
    setSelectedWeekStart(formatLocalDate(next));
  };

  const handleCurrentWeek = () => {
    setSelectedWeekStart(getMondayOfDate(new Date()));
  };

  const handleSeedKhanh = async () => {
    if (!window.confirm(`Khởi tạo tự động 35 ca tuần từ ${selectedWeekStart} cho Trợ giảng Khanh?\n- T2, T4, T6, T7: 17:30 - 21:30 (ca cuối 21:00)\n- CN: 17:00 - 18:30 (ca cuối 18:00 - 18:30)\n- T3, T5: Nghỉ`)) return;
    setSeedingKhanhLoading(true);
    try {
      const res = await bookingService.seedKhanhSchedule(selectedWeekStart);
      showToast(`Đã tạo thành công ${res.length} ca rảnh tuần cho Trợ giảng Khanh!`, 'success');
      await fetchTaSchedule();
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể tạo lịch cho Khanh', 'error');
    } finally {
      setSeedingKhanhLoading(false);
    }
  };

  const handleCopyWeek = async () => {
    const [y, m, d] = selectedWeekStart.split('-').map(Number);
    const toD = new Date(y, m - 1, d + 7);
    const targetWeekStr = formatLocalDate(toD);

    const taIdToCopy = selectedTaFilter !== 'ALL' ? selectedTaFilter : 'khanh';
    const taNameToCopy = availableTas.find((t) => t.id === taIdToCopy)?.name || 'Trợ giảng Khanh';

    if (!window.confirm(`Sao chép toàn bộ lịch rảnh của "${taNameToCopy}" từ tuần (${selectedWeekStart}) sang tuần kế tiếp (${targetWeekStr})?`)) return;

    try {
      const res = await bookingService.copyWeeklySchedule({
        taId: taIdToCopy,
        taName: taNameToCopy,
        fromWeekStartDate: selectedWeekStart,
        toWeekStartDate: targetWeekStr
      });
      showToast(`Đã sao chép thành công ${res.length} ca sang tuần ${targetWeekStr}!`, 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể sao chép lịch', 'error');
    }
  };

  const handleDeleteSlot = async (slotId: number) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa ca rảnh này không?')) return;
    try {
      await bookingService.deleteAvailabilitySlot(slotId);
      showToast('Đã xóa ca rảnh thành công!', 'success');
      fetchTaSchedule();
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể xóa ca rảnh', 'error');
    }
  };

  const handleCreateSlot = async () => {
    setSubmittingSlot(true);
    try {
      const [slotY, slotM, slotD] = slotDate.split('-').map(Number);
      const chosenDate = new Date(slotY, slotM - 1, slotD);
      const targetMonday = getMondayOfDate(chosenDate);

      const isSunday = chosenDate.getDay() === 0;
      if (isSunday && slotEndTime > '18:30') {
        showToast('Chủ Nhật chỉ được mở ca rảnh đến 18:30 (ca cuối 18:00 - 18:30)!', 'error');
        setSubmittingSlot(false);
        return;
      }

      await bookingService.saveWeeklySchedule({
        taId: slotTaId,
        taName: slotTaName,
        weekStartDate: targetMonday,
        slots: [
          {
            availableDate: slotDate,
            startTime: slotStartTime,
            endTime: slotEndTime,
            skill: slotSkill,
            maxCapacity: slotCapacity,
            note: slotNote,
            status: 'OPEN'
          }
        ]
      });
      showToast('Đã thêm ca rảnh thành công!', 'success');
      setShowAddSlotModal(false);

      if (selectedWeekStart !== targetMonday) {
        setSelectedWeekStart(targetMonday);
      } else {
        fetchTaSchedule();
      }
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể thêm ca rảnh', 'error');
    } finally {
      setSubmittingSlot(false);
    }
  };

  // --- ACTIONS CHẤM ĐIỂM CA HỖ TRỢ ---
  const handleOpenEvaluate = (b: SupportBooking) => {
    setEvaluatingBooking(b);
    setEvalScore(b.score !== null && b.score !== undefined ? String(b.score) : '');
    setEvalComment(b.taComment || '');
    setEvalTaName(b.assignedTaName || '');
    setEvalPresent(b.isPresent !== false);
  };

  const handleSaveEvaluate = async () => {
    if (!evaluatingBooking) return;
    try {
      await bookingService.evaluateSupportBookingAdmin(evaluatingBooking.id, {
        isPresent: evalPresent,
        score: evalScore ? parseFloat(evalScore) : undefined,
        taComment: evalComment,
        assignedTaName: evalTaName
      });
      showToast('Đã lưu kết quả điểm danh & nhận xét cho học viên!', 'success');
      setEvaluatingBooking(null);
      fetchAdminData();
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể lưu đánh giá. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    }
  };

  const handleCancelSupportBooking = async (b: SupportBooking) => {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy ca hỗ trợ này (${b.bookingDate} ${b.startTime}-${b.endTime})? Hành động này sẽ tự động cập nhật và đồng bộ sang hệ thống bên kia.`)) return;
    try {
      await bookingService.cancelSupportBookingAdmin(b.id);
      showToast('Đã hủy ca hỗ trợ và đồng bộ sang hệ thống quản lý thành công!', 'success');
      fetchAdminData();
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể hủy ca hỗ trợ.';
      showToast(errorMsg, 'error');
    }
  };

  const handleDeleteSupportBooking = async (b: SupportBooking) => {
    if (!window.confirm(`Bạn có chắc chắn muốn XÓA VĨNH VIỄN ca hỗ trợ này (${b.bookingDate} ${b.startTime}-${b.endTime})? Dữ liệu trên cả hai hệ thống sẽ bị xóa hoàn toàn.`)) return;
    try {
      await bookingService.deleteSupportBookingAdmin(b.id);
      showToast('Đã xóa vĩnh viễn ca hỗ trợ và đồng bộ sang hệ thống quản lý thành công!', 'success');
      fetchAdminData();
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể xóa ca hỗ trợ.';
      showToast(errorMsg, 'error');
    }
  };

  const fetchOnlineRegistrations = async (eventId: number) => {
    setLoadingOnlineRegistrations(true);
    try {
      const data = await bookingService.getEventRegistrationsAdmin(eventId);
      setOnlineRegistrations(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Lỗi khi tải danh sách thí sinh thi online:', err);
      setOnlineRegistrations([]);
    } finally {
      setLoadingOnlineRegistrations(false);
    }
  };

  useEffect(() => {
    if (selectedExamEventId) {
      fetchOnlineRegistrations(Number(selectedExamEventId));
    } else {
      setOnlineRegistrations([]);
    }
  }, [selectedExamEventId]);

  // --- ACTIONS TẠO KỲ THI THỬ MỚI ---
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await bookingService.createEventAdmin({
        title: newEventTitle,
        description: newEventDesc,
        eventDate: newEventDate,
        location: newEventLocation,
        registrationDeadline: newEventDeadline ? newEventDeadline + ':00' : undefined,
        examFormat: newEventExamFormat,
        skillType: newEventExamFormat === 'ONLINE' ? newEventSkillType : undefined,
        durationMinutes: newEventExamFormat === 'ONLINE' ? newEventDuration : undefined,
        isPublished: newEventIsPublished,
        shifts: shiftsInput
      });
      showToast('Tạo kỳ thi thử mới thành công!', 'success');
      setShowCreateEventModal(false);
      setNewEventTitle('');
      setNewEventDesc('');
      setNewEventDate('');
      setNewEventLocation('');
      setNewEventDeadline('');
      setNewEventExamFormat('ONLINE');
      setNewEventSkillType('READING');
      setNewEventDuration(60);
      setNewEventIsPublished(true);
      fetchAdminData();
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể tạo kỳ thi. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    }
  };

  // --- ACTIONS XEM THÍ SINH & CHẤM ĐIỂM THI THỬ ---
  const handleViewShiftStudents = async (shift: any) => {
    setSelectedShiftForStudents(shift);
    setLoadingShiftStudents(true);
    try {
      const data = await bookingService.getShiftStudentsAdmin(shift.id);
      setShiftStudents(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Lỗi khi tải danh sách thí sinh:', err);
      setShiftStudents([]);
    } finally {
      setLoadingShiftStudents(false);
    }
  };

  // --- ACTIONS CHỈNH SỬA & XÓA KỲ THI THỬ ---
  const handleOpenEditEvent = (ev: TestEvent) => {
    setEditingEvent(ev);
    setEditTitle(ev.title);
    setEditDesc(ev.description || '');
    setEditDate(ev.eventDate);
    setEditLocation(ev.location);
    setEditDeadline(ev.registrationDeadline ? ev.registrationDeadline.substring(0, 16) : '');
    setEditStatus((ev.status as any) || 'OPEN');
    setEditExamFormat(ev.examFormat || 'ONLINE');
    setEditSkillType(ev.skillType || 'READING');
    setEditDuration(ev.durationMinutes || 60);
    setEditIsPublished(ev.isPublished ?? true);
    setEditShifts(
      ev.shifts && ev.shifts.length > 0
        ? ev.shifts.map((s) => ({
            id: s.id,
            shiftName: s.shiftName,
            startTime: s.startTime,
            endTime: s.endTime,
            maxCapacity: s.maxCapacity
          }))
        : [
            { shiftName: 'Ca Sáng', startTime: '08:30', endTime: '11:30', maxCapacity: 20 },
            { shiftName: 'Ca Chiều', startTime: '14:00', endTime: '17:00', maxCapacity: 20 }
          ]
    );
  };

  const handleSaveEditEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    setSubmittingEditEvent(true);
    try {
      await bookingService.updateEventAdmin(editingEvent.id, {
        title: editTitle,
        description: editDesc,
        eventDate: editDate,
        location: editLocation,
        registrationDeadline: editDeadline ? editDeadline + ':00' : undefined,
        status: editStatus,
        examFormat: editExamFormat,
        skillType: editExamFormat === 'ONLINE' ? editSkillType : undefined,
        durationMinutes: editExamFormat === 'ONLINE' ? editDuration : undefined,
        isPublished: editIsPublished,
        shifts: editShifts
      });
      showToast('Cập nhật đợt thi thử thành công!', 'success');
      setEditingEvent(null);
      fetchAdminData();
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể cập nhật đợt thi. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    } finally {
      setSubmittingEditEvent(false);
    }
  };

  // --- ACTIONS ẨN / HIỆN (PUBLISH TOGGLE) & NHÂN BẢN (DUPLICATE) KỲ THI ---
  const handleTogglePublishEvent = async (ev: TestEvent) => {
    const nextState = !Boolean(ev.isPublished);
    const confirmMsg = nextState
      ? `Công khai kỳ thi "${ev.title}"? Học viên sẽ nhìn thấy kỳ thi trên hệ thống và có thể vào phòng thi/đăng ký.`
      : `Tạm ẩn kỳ thi "${ev.title}"? Kỳ thi sẽ chuyển về dạng Bản nháp và học viên không thể nhìn thấy hoặc làm bài.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setTogglingPublishEventId(ev.id);
      const res = await bookingService.togglePublishEventAdmin(ev.id, nextState);
      setAdminEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, isPublished: res.isPublished } : item))
      );
      showToast(res.message || 'Đã cập nhật trạng thái công khai!', 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Lỗi khi cập nhật trạng thái công khai.', 'error');
    } finally {
      setTogglingPublishEventId(null);
    }
  };

  const handleDuplicateEvent = async (ev: TestEvent) => {
    if (!window.confirm(`Nhân bản kỳ thi "${ev.title}"? Bản sao sẽ được tạo dưới dạng Bản nháp (Đang ẩn) và reset số lượng đăng ký.`)) return;

    try {
      setDuplicatingEventId(ev.id);
      const cloned = await bookingService.duplicateEventAdmin(ev.id);
      setAdminEvents((prev) => [cloned, ...prev]);
      showToast(`Đã nhân bản kỳ thi: "${cloned.title}"! Bản sao đang ở trạng thái Bản nháp để bạn chỉnh sửa.`, 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Lỗi khi nhân bản kỳ thi.', 'error');
    } finally {
      setDuplicatingEventId(null);
    }
  };

  // Bộ lọc danh sách kỳ thi Admin
  const filteredAdminEvents = useMemo(() => {
    return adminEvents.filter((ev) => {
      const isPub = ev.isPublished === true;
      const isOpen = ev.status === 'OPEN';
      if (eventPublishFilter === 'PUBLISHED') return isPub && isOpen;
      if (eventPublishFilter === 'DRAFT') return !isPub;
      if (eventPublishFilter === 'CLOSED') return ev.status === 'CLOSED' || ev.status === 'COMPLETED';
      return true;
    });
  }, [adminEvents, eventPublishFilter]);

  const handleDeleteEvent = async (eventId: number, title: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa kỳ thi "${title}" không? Toàn bộ ca thi và danh sách thí sinh đăng ký sẽ bị xóa.`)) {
      return;
    }
    try {
      await bookingService.deleteEventAdmin(eventId);
      showToast('Đã xóa kỳ thi thử thành công!', 'success');
      fetchAdminData();
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể xóa kỳ thi. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    }
  };

  const handleAddEditShift = () => {
    setEditShifts((prev) => [
      ...prev,
      { shiftName: `Ca ${prev.length + 1}`, startTime: '08:30', endTime: '11:30', maxCapacity: 20 }
    ]);
  };

  const handleRemoveEditShift = (index: number) => {
    if (editShifts.length <= 1) {
      showToast('Phải có ít nhất 1 ca thi trong đợt thi!', 'error');
      return;
    }
    setEditShifts((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateEditShiftField = (index: number, field: string, value: any) => {
    setEditShifts((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleOpenScoreStudent = (st: TestEventRegistration) => {
    setScoringReg(st);
    setScoreL(st.scoreListening !== null && st.scoreListening !== undefined ? String(st.scoreListening) : '');
    setScoreR(st.scoreReading !== null && st.scoreReading !== undefined ? String(st.scoreReading) : '');
    setScoreW(st.scoreWriting !== null && st.scoreWriting !== undefined ? String(st.scoreWriting) : '');
    setScoreS(st.scoreSpeaking !== null && st.scoreSpeaking !== undefined ? String(st.scoreSpeaking) : '');
    setScoreOverall(st.overallScore !== null && st.overallScore !== undefined ? String(st.overallScore) : '');
    setScoreFeedback(st.feedback || '');
  };

  const handleSaveStudentScore = async () => {
    if (!scoringReg) return;
    try {
      await bookingService.updateStudentScoreAdmin(scoringReg.id, {
        scoreListening: scoreL ? parseFloat(scoreL) : undefined,
        scoreReading: scoreR ? parseFloat(scoreR) : undefined,
        scoreWriting: scoreW ? parseFloat(scoreW) : undefined,
        scoreSpeaking: scoreS ? parseFloat(scoreS) : undefined,
        overallScore: scoreOverall ? parseFloat(scoreOverall) : undefined,
        feedback: scoreFeedback
      });
      showToast('Đã lưu bảng điểm và nhận xét cho thí sinh!', 'success');
      setScoringReg(null);
      if (selectedShiftForStudents) {
        handleViewShiftStudents(selectedShiftForStudents);
      }
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Không thể lưu điểm thi. Vui lòng thử lại!';
      showToast(errorMsg, 'error');
    }
  };

  const handleResetStudentRegistration = async (regId: number, fullName: string) => {
    if (resettingRegId !== null) return;
    if (!window.confirm(`Bạn có chắc muốn cho thí sinh "${fullName}" thi lại? Dữ liệu bài làm dở dang hoặc đã hết giờ của ca này sẽ được xóa để bạn ấy làm lại.`)) {
      return;
    }
    setResettingRegId(regId);
    try {
      await bookingService.resetRegistrationAdmin(regId);
      showToast(`Đã reset thành công lượt thi cho "${fullName}"! Thí sinh có thể vào thi lại.`, 'success');
      if (selectedShiftForStudents) {
        await handleViewShiftStudents(selectedShiftForStudents);
      }
      if (selectedExamEventId) {
        await fetchOnlineRegistrations(Number(selectedExamEventId));
      }
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể reset lượt thi.', 'error');
    } finally {
      setResettingRegId(null);
    }
  };

  // Kiểm tra xem hạn chót đăng ký có sớm hơn giờ kết thúc ca muộn nhất không
  const getLatestShiftEndTime = (shiftsList: Array<{ endTime?: string; startTime?: string }>) => {
    let latest = '';
    for (const s of shiftsList) {
      const candidate = (s.endTime || s.startTime || '').trim().substring(0, 5);
      if (candidate && candidate > latest) {
        latest = candidate;
      }
    }
    return latest;
  };

  const isDeadlineBeforeLatestShift = (eventDateStr: string, deadlineStr: string, shiftsList: Array<{ endTime?: string; startTime?: string }>) => {
    if (!eventDateStr || !deadlineStr) return false;
    const latestEnd = getLatestShiftEndTime(shiftsList);
    if (!latestEnd) return false;
    const latestShiftDateTime = `${eventDateStr}T${latestEnd}`;
    return deadlineStr.substring(0, 16) < latestShiftDateTime;
  };

  const handleResetAllInShift = async (shiftId: number, shiftName: string) => {
    if (!window.confirm(`⚠️ CẢNH BÁO: Bạn có chắc chắn muốn RESET toàn bộ lượt thi cho tất cả thí sinh trong ca "${shiftName}"?\nTất cả thí sinh trong ca này sẽ được làm lại từ đầu.`)) {
      return;
    }
    try {
      await bookingService.resetAllShiftRegistrationsAdmin(shiftId);
      showToast(`Đã reset toàn bộ thí sinh trong ca "${shiftName}" thành công!`, 'success');
      if (selectedShiftForStudents) {
        handleViewShiftStudents(selectedShiftForStudents);
      }
      if (selectedExamEventId) {
        fetchOnlineRegistrations(Number(selectedExamEventId));
      }
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể reset ca thi.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-[70] px-5 py-3 rounded-2xl shadow-xl border text-sm font-bold flex items-center gap-3 transition-all animate-slideUp ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-emerald-600/20'
              : 'bg-rose-600 text-white border-rose-500 shadow-rose-600/20'
          }`}
        >
          <span>{toast.type === 'success' ? '✓' : '⚠️'}</span>
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header Điều Khiển Admin */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm">
        <div>
          <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <span>📅</span> Quản Lý Đặt Lịch & Thi Thử IELTS
          </h3>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Duyệt ca hỗ trợ 30p, gán trợ giảng, tạo đợt thi thử và chấm điểm thí sinh
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setActiveSection('support')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSection === 'support' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              💬 Ca Hỗ Trợ 1-1 ({adminBookings.length})
            </button>
            <button
              onClick={() => setActiveSection('ta_schedule')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSection === 'ta_schedule' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              📅 Lịch Rảnh Trợ Giảng
            </button>
            <button
              onClick={() => setActiveSection('events')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSection === 'events' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🏆 Kỳ Thi Thử ({adminEvents.length})
            </button>
            <button
              onClick={() => {
                setActiveSection('online_exam');
                if (!selectedExamEventId && adminEvents.length > 0) {
                  const onlineEv = adminEvents.find((e) => e.examFormat === 'ONLINE') || adminEvents[0];
                  setSelectedExamEventId(onlineEv.id);
                }
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSection === 'online_exam' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🎯 Thi Online & Bảng Điểm
            </button>
          </div>

          {activeSection === 'ta_schedule' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setSlotDate(selectedWeekStart);
                  setShowAddSlotModal(true);
                }}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
              >
                <span>➕</span> Mở Ca Rảnh
              </button>
            </div>
          )}

          {activeSection === 'events' && (
            <button
              onClick={() => setShowCreateEventModal(true)}
              className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
            >
              <span>➕</span> Tạo Kỳ Thi Mới
            </button>
          )}
        </div>
      </div>

      {/* SECTION 1: QUẢN LÝ CA HỖ TRỢ 30 PHÚT */}
      {activeSection === 'support' && (
        <div className="space-y-4">
          {/* 1. THỐNG KÊ NHANH (KPI METRIC CARDS) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Card 1: Tất cả ca */}
            <button
              onClick={() => setBookingStatusFilter('ALL')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                bookingStatusFilter === 'ALL'
                  ? 'bg-blue-50/70 border-blue-400 shadow-xs ring-2 ring-blue-500/20'
                  : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between text-slate-500 text-xs font-bold mb-1">
                <span>Tất cả ca hỗ trợ</span>
                <span className="p-1.5 bg-slate-100 rounded-lg text-slate-700">💬</span>
              </div>
              <div className="text-2xl font-black text-slate-900">{bookingStats.total}</div>
              <div className="text-[11px] text-slate-400 font-semibold mt-1">Toàn bộ dữ liệu hệ thống</div>
            </button>

            {/* Card 2: Đã đăng ký (Sắp tới) */}
            <button
              onClick={() => setBookingStatusFilter('CONFIRMED')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                bookingStatusFilter === 'CONFIRMED'
                  ? 'bg-emerald-50/70 border-emerald-400 shadow-xs ring-2 ring-emerald-500/20'
                  : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between text-emerald-700 text-xs font-bold mb-1">
                <span>Đã đăng ký (Sắp tới)</span>
                <span className="p-1.5 bg-emerald-100 rounded-lg text-emerald-800">🟢</span>
              </div>
              <div className="text-2xl font-black text-emerald-600">{bookingStats.confirmed}</div>
              <div className="text-[11px] text-emerald-600/80 font-semibold mt-1">Học viên chờ hỗ trợ</div>
            </button>

            {/* Card 3: Đã hoàn thành */}
            <button
              onClick={() => setBookingStatusFilter('COMPLETED')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                bookingStatusFilter === 'COMPLETED'
                  ? 'bg-indigo-50/70 border-indigo-400 shadow-xs ring-2 ring-indigo-500/20'
                  : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between text-indigo-700 text-xs font-bold mb-1">
                <span>Đã hoàn thành</span>
                <span className="p-1.5 bg-indigo-100 rounded-lg text-indigo-800">🔵</span>
              </div>
              <div className="text-2xl font-black text-indigo-600">{bookingStats.completed}</div>
              <div className="text-[11px] text-indigo-600/80 font-semibold mt-1">Đã hỗ trợ & hoàn tất</div>
            </button>

            {/* Card 4: Đã hủy */}
            <button
              onClick={() => setBookingStatusFilter('CANCELLED')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                bookingStatusFilter === 'CANCELLED'
                  ? 'bg-rose-50/70 border-rose-400 shadow-xs ring-2 ring-rose-500/20'
                  : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between text-rose-700 text-xs font-bold mb-1">
                <span>Đã hủy</span>
                <span className="p-1.5 bg-rose-100 rounded-lg text-rose-800">🔴</span>
              </div>
              <div className="text-2xl font-black text-rose-600">{bookingStats.cancelled}</div>
              <div className="text-[11px] text-rose-600/80 font-semibold mt-1">Ca bị hủy hoặc vắng</div>
            </button>
          </div>

          {/* 2. THANH BỘ LỌC ĐA NĂNG (FILTER & CONTROL BAR) */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3.5">
            {/* Hàng 1: Bộ Lọc Thời Gian (Time Filter Tabs) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1">
                  <span>📅</span> Xem theo:
                </span>
                <button
                  onClick={() => {
                    setBookingTimeFilter('ALL');
                    setBookingCustomDate('');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    bookingTimeFilter === 'ALL'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/70'
                  }`}
                >
                  Tất cả ({bookingStats.total})
                </button>
                <button
                  onClick={() => {
                    setBookingTimeFilter('TODAY');
                    setBookingCustomDate('');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    bookingTimeFilter === 'TODAY'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/70'
                  }`}
                >
                  ⚡ Hôm nay ({bookingStats.todayCount})
                </button>
                <button
                  onClick={() => {
                    setBookingTimeFilter('TOMORROW');
                    setBookingCustomDate('');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    bookingTimeFilter === 'TOMORROW'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/70'
                  }`}
                >
                  Ngày mai ({bookingStats.tomorrowCount})
                </button>
                <button
                  onClick={() => {
                    setBookingTimeFilter('THIS_WEEK');
                    setBookingCustomDate('');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    bookingTimeFilter === 'THIS_WEEK'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/70'
                  }`}
                >
                  Tuần này ({bookingStats.thisWeekCount})
                </button>
                <button
                  onClick={() => {
                    setBookingTimeFilter('NEXT_WEEK');
                    setBookingCustomDate('');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    bookingTimeFilter === 'NEXT_WEEK'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/70'
                  }`}
                >
                  Tuần sau ({bookingStats.nextWeekCount})
                </button>
              </div>

              {/* Ô Chọn ngày cụ thể */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500">Chọn ngày:</span>
                <input
                  type="date"
                  value={bookingCustomDate}
                  onChange={(e) => {
                    setBookingCustomDate(e.target.value);
                    if (e.target.value) setBookingTimeFilter('CUSTOM');
                  }}
                  className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {bookingTimeFilter === 'CUSTOM' && (
                  <button
                    onClick={() => {
                      setBookingCustomDate('');
                      setBookingTimeFilter('ALL');
                    }}
                    className="text-xs text-rose-600 hover:underline cursor-pointer font-bold"
                  >
                    Xóa
                  </button>
                )}
              </div>
            </div>

            {/* Hàng 2: Trạng thái + Dropdown TA / Kỹ năng + Tìm kiếm + Chế độ xem */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                {/* Status Pills */}
                <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                  <button
                    onClick={() => setBookingStatusFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      bookingStatusFilter === 'ALL' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tất cả
                  </button>
                  <button
                    onClick={() => setBookingStatusFilter('CONFIRMED')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      bookingStatusFilter === 'CONFIRMED' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-emerald-700'
                    }`}
                  >
                    🟢 Đã đăng ký
                  </button>
                  <button
                    onClick={() => setBookingStatusFilter('COMPLETED')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      bookingStatusFilter === 'COMPLETED' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-indigo-700'
                    }`}
                  >
                    🔵 Hoàn thành
                  </button>
                  <button
                    onClick={() => setBookingStatusFilter('CANCELLED')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      bookingStatusFilter === 'CANCELLED' ? 'bg-white text-rose-700 shadow-2xs' : 'text-slate-600 hover:text-rose-700'
                    }`}
                  >
                    🔴 Đã hủy
                  </button>
                </div>

                {/* Dropdown Trợ giảng */}
                <select
                  value={bookingTaFilter}
                  onChange={(e) => setBookingTaFilter(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="ALL">Tất cả Trợ giảng</option>
                  {availableTas.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>

                {/* Dropdown Kỹ năng */}
                <select
                  value={bookingSkillFilter}
                  onChange={(e) => setBookingSkillFilter(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="ALL">Tất cả Kỹ năng</option>
                  <option value="SPEAKING">Speaking (Nói)</option>
                  <option value="WRITING">Writing (Viết)</option>
                  <option value="READING">Reading (Đọc)</option>
                  <option value="LISTENING">Listening (Nghe)</option>
                  <option value="VOCABULARY">Từ vựng & Ngữ pháp</option>
                  <option value="GENERAL">Giải đáp chung</option>
                </select>
              </div>

              {/* Tìm kiếm & Đổi Chế độ hiển thị & Nút Làm mới */}
              <div className="flex items-center gap-2">
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
                  <input
                    type="text"
                    placeholder="Tìm học viên, username, ghi chú..."
                    value={bookingSearch}
                    onChange={(e) => setBookingSearch(e.target.value)}
                    className="pl-8 pr-6 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 w-44 md:w-56"
                  />
                  {bookingSearch && (
                    <button
                      onClick={() => setBookingSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                  <button
                    onClick={() => setBookingViewMode('CARDS')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      bookingViewMode === 'CARDS' ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="Xem dạng thẻ theo ngày"
                  >
                    <span>📅</span> Thẻ Ngày
                  </button>
                  <button
                    onClick={() => setBookingViewMode('TABLE')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      bookingViewMode === 'TABLE' ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="Xem dạng bảng"
                  >
                    <span>📋</span> Bảng
                  </button>
                </div>

                <button
                  onClick={fetchAdminData}
                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                  title="Làm mới dữ liệu"
                >
                  🔄
                </button>
              </div>
            </div>
          </div>

          {/* 3. NỘI DUNG HIỂN THỊ CA HỖ TRỢ */}
          {filteredSupportBookings.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200/80 shadow-xs text-center space-y-3">
              <div className="text-4xl">☕</div>
              <h5 className="text-sm font-black text-slate-800">Không tìm thấy ca hỗ trợ nào</h5>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Không có buổi hỗ trợ nào khớp với các tiêu chí lọc hiện tại. Hãy thử thay đổi khung thời gian hoặc xóa bộ lọc.
              </p>
              <button
                onClick={() => {
                  setBookingStatusFilter('ALL');
                  setBookingTimeFilter('ALL');
                  setBookingCustomDate('');
                  setBookingTaFilter('ALL');
                  setBookingSkillFilter('ALL');
                  setBookingSearch('');
                }}
                className="px-4 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Đặt lại tất cả bộ lọc
              </button>
            </div>
          ) : bookingViewMode === 'CARDS' ? (
            /* --- CHẾ ĐỘ XEM THẺ THEO NHÓM NGÀY (GROUPED BY DATE CARDS) --- */
            <div className="space-y-6">
              {Object.entries(groupedSupportBookings).map(([dateKey, bookingsForDate]) => (
                <div key={dateKey} className="space-y-3">
                  {/* Header Phân Nhóm Ngày */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-100/90 rounded-2xl border border-slate-200/80">
                    <div className="flex items-center gap-2">
                      <span className="text-base">📅</span>
                      <span className="text-xs md:text-sm font-black text-slate-800">
                        {formatVietnameseDateHeader(dateKey)}
                      </span>
                      {dateKey === todayIso && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-600 text-white shadow-xs">
                          ⚡ Hôm nay
                        </span>
                      )}
                      {dateKey === tomorrowIso && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 text-indigo-700">
                          Ngày mai
                        </span>
                      )}
                      {dateKey < todayIso && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">
                          Đã qua
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                      <span className="bg-white px-2.5 py-1 rounded-xl border border-slate-200 shadow-2xs">
                        {bookingsForDate.length} ca hỗ trợ
                      </span>
                    </div>
                  </div>

                  {/* Lưới Thẻ Ca Trong Ngày */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {bookingsForDate.map((b) => {
                      const isCompleted = b.status === 'COMPLETED';
                      const isCancelled = b.status === 'CANCELLED';
                      const studentName = b.user?.fullName || b.user?.username || 'Học viên';
                      const studentInitial = studentName.charAt(0).toUpperCase();

                      return (
                        <div
                          key={b.id}
                          className={`p-4 rounded-2xl border transition-all duration-200 flex flex-col justify-between ${
                            isCancelled
                              ? 'bg-rose-50/40 border-rose-200/80 opacity-75'
                              : isCompleted
                              ? 'bg-slate-50/80 border-slate-200/80 hover:border-blue-300 hover:shadow-xs'
                              : 'bg-white border-blue-200/80 hover:border-blue-400 hover:shadow-md ring-1 ring-blue-50/50'
                          }`}
                        >
                          <div>
                            {/* Card Top: Khung giờ & Trạng thái */}
                            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                              <div className="flex items-center gap-1.5 font-black text-slate-900 text-xs">
                                <span className="text-blue-600">⏰</span>
                                <span className="bg-slate-100 px-2 py-0.5 rounded-lg font-mono font-bold">
                                  {b.startTime} - {b.endTime}
                                </span>
                              </div>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 ${
                                  isCompleted
                                    ? 'bg-blue-100 text-blue-700'
                                    : isCancelled
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {isCompleted ? '✓ Đã hoàn thành' : isCancelled ? '✕ Đã hủy' : '● Đã đăng ký'}
                              </span>
                            </div>

                            {/* Thông tin học viên */}
                            <div className="flex items-start gap-3 mt-3">
                              <div className={`w-9 h-9 rounded-xl bg-gradient-to-tr ${getAvatarGradient(studentName)} text-white font-black text-sm flex items-center justify-center shrink-0 shadow-xs`}>
                                {studentInitial}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-black text-slate-900 text-xs truncate" title={studentName}>
                                  {studentName}
                                </div>
                                <div className="text-[10px] font-medium text-slate-400 truncate">
                                  @{b.user?.username || 'user'}
                                </div>
                              </div>
                            </div>

                            {/* Kỹ năng & Trợ giảng & Điểm */}
                            <div className="flex flex-wrap items-center gap-1.5 mt-3">
                              <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md font-black text-[10px] border border-blue-100">
                                🎯 {b.skill}
                              </span>
                              <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-bold text-[10px] border border-slate-200">
                                👤 {b.assignedTaName || 'Chưa gán trợ giảng'}
                              </span>
                              {b.score !== null && b.score !== undefined && (
                                <span className="bg-amber-50 text-amber-800 px-2 py-0.5 rounded-md font-black text-[10px] border border-amber-200 flex items-center gap-0.5">
                                  ⭐ {b.score} điểm
                                </span>
                              )}
                            </div>

                            {/* Ghi chú của học viên */}
                            {b.studentNote && (
                              <div className="mt-2.5 p-2 bg-slate-50 rounded-xl border border-slate-100 text-[11px] text-slate-600">
                                <span className="font-bold text-slate-700">💬 Ghi chú:</span> {b.studentNote}
                              </div>
                            )}

                            {/* Nhận xét của trợ giảng */}
                            {b.taComment && (
                              <div className="mt-2 p-2 bg-emerald-50/60 rounded-xl border border-emerald-100 text-[11px] text-emerald-800">
                                <span className="font-bold text-emerald-900">📝 Nhận xét:</span> {b.taComment}
                              </div>
                            )}
                          </div>

                          {/* Nút hành động */}
                          <div className="flex items-center justify-end gap-1.5 pt-3 mt-3 border-t border-slate-100">
                            <button
                              onClick={() => handleOpenEvaluate(b)}
                              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-lg cursor-pointer transition-colors text-[11px] flex items-center gap-1"
                            >
                              <span>⭐</span> {b.score !== null && b.score !== undefined ? 'Sửa điểm' : 'Chấm điểm'}
                            </button>
                            {!isCancelled && (
                              <button
                                onClick={() => handleCancelSupportBooking(b)}
                                className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold rounded-lg cursor-pointer transition-colors text-[11px]"
                                title="Hủy ca hỗ trợ này"
                              >
                                Hủy ca
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteSupportBooking(b)}
                              className="px-2 py-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 font-bold rounded-lg cursor-pointer transition-colors text-[11px]"
                              title="Xóa vĩnh viễn"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* --- CHẾ ĐỘ XEM DẠNG BẢNG (TABLE VIEW) --- */
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-400 uppercase text-[10px] font-black border-b border-slate-100">
                  <tr>
                    <th className="p-3.5">Học viên</th>
                    <th className="p-3.5">Ngày & Giờ</th>
                    <th className="p-3.5">Kỹ năng</th>
                    <th className="p-3.5">Ghi chú học viên</th>
                    <th className="p-3.5">Trợ giảng</th>
                    <th className="p-3.5">Điểm / Nhận xét</th>
                    <th className="p-3.5">Trạng thái</th>
                    <th className="p-3.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSupportBookings.map((b) => {
                    const studentName = b.user?.fullName || b.user?.username || 'Học viên';
                    const studentInitial = studentName.charAt(0).toUpperCase();

                    return (
                      <tr key={b.id} className="hover:bg-slate-50/60 font-semibold transition-colors">
                        <td className="p-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-7 h-7 rounded-lg bg-gradient-to-tr ${getAvatarGradient(studentName)} text-white font-black text-xs flex items-center justify-center shrink-0`}>
                              {studentInitial}
                            </div>
                            <div>
                              <div className="font-black text-slate-900">{studentName}</div>
                              <div className="text-[10px] font-medium text-slate-400">@{b.user?.username || ''}</div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5">
                          <div className="font-bold text-slate-800">{formatVietnameseDateHeader(b.bookingDate)}</div>
                          <div className="text-[10px] text-blue-600 font-bold font-mono">{b.startTime} - {b.endTime}</div>
                        </td>
                        <td className="p-3.5">
                          <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md font-bold text-[10px] border border-blue-100">
                            {b.skill}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-600 max-w-xs truncate" title={b.studentNote || ''}>
                          {b.studentNote || <span className="text-slate-300 italic">Không có</span>}
                        </td>
                        <td className="p-3.5 text-slate-700 font-bold">
                          {b.assignedTaName || 'Chưa gán'}
                        </td>
                        <td className="p-3.5">
                          {b.score !== null && b.score !== undefined ? (
                            <span className="font-black text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                              ⭐ {b.score}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[10px]">Chưa chấm</span>
                          )}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                              b.status === 'COMPLETED'
                                ? 'bg-blue-100 text-blue-700'
                                : b.status === 'CANCELLED'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {b.status === 'COMPLETED' ? 'Đã hoàn thành' : b.status === 'CANCELLED' ? 'Đã hủy' : 'Đã đăng ký'}
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenEvaluate(b)}
                              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-600 font-bold rounded-lg cursor-pointer transition-colors text-[11px]"
                              title="Chấm điểm & Nhận xét"
                            >
                              Chấm điểm
                            </button>
                            {b.status !== 'CANCELLED' && (
                              <button
                                onClick={() => handleCancelSupportBooking(b)}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold rounded-lg cursor-pointer transition-colors text-[11px]"
                                title="Hủy ca"
                              >
                                Hủy
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteSupportBooking(b)}
                              className="px-2.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 font-bold rounded-lg cursor-pointer transition-colors text-[11px]"
                              title="Xóa vĩnh viễn"
                            >
                              Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION: QUẢN LÝ LỊCH RẢNH TRỢ GIẢNG THEO TUẦN (TA AVAILABILITY) */}
      {activeSection === 'ta_schedule' && (() => {
        const [startY, startM, startD] = selectedWeekStart.split('-').map(Number);
        const dayNames = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];
        const weekDays = [0, 1, 2, 3, 4, 5, 6].map((offset) => {
          const d = new Date(startY, startM - 1, startD + offset);
          const iso = formatLocalDate(d);
          const dayNum = d.getDate();
          const monthNum = d.getMonth() + 1;
          return {
            offset,
            dayName: dayNames[offset],
            dateIso: iso,
            dateFormatted: `${dayNum < 10 ? '0' + dayNum : dayNum}/${monthNum < 10 ? '0' + monthNum : monthNum}`
          };
        });

        return (
          <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
            {/* Thanh Điều Hướng & Bộ Lọc Tuần */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                  <button
                    onClick={handlePrevWeek}
                    className="px-3 py-1.5 hover:bg-white rounded-lg text-xs font-bold text-slate-700 transition-all cursor-pointer"
                    title="Tuần trước"
                  >
                    ◀ Tuần trước
                  </button>
                  <button
                    onClick={handleCurrentWeek}
                    className="px-3 py-1.5 hover:bg-white rounded-lg text-xs font-bold text-slate-700 transition-all cursor-pointer"
                  >
                    Tuần này
                  </button>
                  <button
                    onClick={handleNextWeek}
                    className="px-3 py-1.5 hover:bg-white rounded-lg text-xs font-bold text-slate-700 transition-all cursor-pointer"
                    title="Tuần kế tiếp"
                  >
                    Tuần sau ▶
                  </button>
                </div>

                <span className="text-xs font-black text-slate-800 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/80">
                  📅 {weekDays[0].dateFormatted} — {weekDays[6].dateFormatted} ({selectedWeekStart})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                  <span>👤 Lọc Trợ giảng:</span>
                  <select
                    value={selectedTaFilter}
                    onChange={(e) => setSelectedTaFilter(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value="ALL">Tất cả Trợ giảng</option>
                    {availableTas.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleCopyWeek}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer flex items-center gap-1"
                  title="Sao chép toàn bộ lịch tuần này sang tuần sau"
                >
                  <span>📋</span> Sao Chép Sang Tuần Sau
                </button>

                <button
                  onClick={fetchTaSchedule}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Làm mới lịch"
                >
                  🔄
                </button>
              </div>
            </div>

            {/* Lưới Lịch 7 Ngày */}
            {loadingTaSchedule ? (
              <div className="py-12 text-center text-slate-400 font-bold text-xs flex items-center justify-center gap-2">
                <span className="animate-spin text-base">⏳</span> Đang tải lịch rảnh trợ giảng...
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
                {weekDays.map((day) => {
                  const daySlots = taScheduleSlots.filter((s) => s.availableDate === day.dateIso);
                  const isToday = day.dateIso === new Date().toISOString().split('T')[0];

                  return (
                    <div
                      key={day.dateIso}
                      className={`rounded-2xl border flex flex-col min-h-[320px] transition-all ${
                        isToday ? 'border-blue-400 bg-blue-50/20 shadow-xs' : 'border-slate-200/80 bg-slate-50/50'
                      }`}
                    >
                      {/* Header Ngày */}
                      <div className={`p-3 border-b text-center rounded-t-2xl ${
                        isToday ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-800'
                      }`}>
                        <div className="text-xs font-black">{day.dayName}</div>
                        <div className={`text-[11px] font-bold mt-0.5 ${isToday ? 'text-blue-100' : 'text-slate-500'}`}>
                          {day.dateFormatted}
                        </div>
                        <div className="mt-1">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${
                            daySlots.length > 0 ? (isToday ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700') : 'bg-slate-200/80 text-slate-500'
                          }`}>
                            {daySlots.length} ca
                          </span>
                        </div>
                      </div>

                      {/* Danh Sách Slot */}
                      <div className="p-2 flex-1 space-y-2 overflow-y-auto max-h-[460px] custom-scrollbar">
                        {daySlots.length === 0 ? (
                          <div className="py-8 text-center text-slate-400 text-xs font-bold italic">
                            ☕ Nghỉ / Chưa mở ca
                          </div>
                        ) : (
                          daySlots.map((slot) => {
                            const isOpen = slot.status === 'OPEN';
                            const isFull = slot.status === 'FULL';

                            return (
                              <div
                                key={slot.id}
                                className={`p-2.5 rounded-xl border text-xs space-y-1.5 transition-all shadow-2xs group relative ${
                                  isFull
                                    ? 'bg-purple-50/60 border-purple-200/80 text-purple-900'
                                    : isOpen
                                    ? 'bg-white border-emerald-200/80 text-slate-800 hover:border-emerald-300'
                                    : 'bg-slate-100 border-slate-200 text-slate-500'
                                }`}
                              >
                                <div className="flex items-center justify-between font-black text-xs">
                                  <span className="flex items-center gap-1 text-slate-900">
                                    <span>⏰</span> {slot.startTime} - {slot.endTime}
                                  </span>
                                  <button
                                    onClick={() => slot.id && handleDeleteSlot(slot.id)}
                                    className="opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-rose-600 p-0.5 rounded cursor-pointer"
                                    title="Xóa ca rảnh này"
                                  >
                                    ✕
                                  </button>
                                </div>

                                <div className="text-[11px] font-bold text-slate-600 truncate flex items-center gap-1">
                                  <span>👤</span> {slot.taName}
                                </div>

                                <div className="flex flex-wrap items-center gap-1 pt-1">
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                    isFull
                                      ? 'bg-purple-100 text-purple-700'
                                      : isOpen
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}>
                                    {isFull ? 'Đầy chỗ' : isOpen ? 'Còn trống' : slot.status}
                                  </span>

                                  {slot.skill && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                                      {slot.skill === 'ALL' ? 'Tất cả kỹ năng' : slot.skill}
                                    </span>
                                  )}

                                  {slot.maxCapacity > 1 && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-600">
                                      Nhóm (TĐ {slot.maxCapacity})
                                    </span>
                                  )}
                                </div>

                                {slot.note && (
                                  <div className="text-[10px] text-slate-500 italic truncate" title={slot.note}>
                                    📝 {slot.note}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Nút Thêm Ca Ngày Này */}
                      <div className="p-2 border-t border-slate-100 bg-white/50 rounded-b-2xl">
                        <button
                          onClick={() => {
                            setSlotDate(day.dateIso);
                            setShowAddSlotModal(true);
                          }}
                          className="w-full py-1.5 text-center text-xs font-bold text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <span>+</span> Thêm ca
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* SECTION 2: QUẢN LÝ CÁC KỲ THI THỬ & CA THI */}
      {activeSection === 'events' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
          {/* Header & Tabs Lọc Trạng Thái Công Khai */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-1.5 p-1 bg-slate-100/90 rounded-xl overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setEventPublishFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  eventPublishFilter === 'ALL' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả ({adminEvents.length})
              </button>
              <button
                type="button"
                onClick={() => setEventPublishFilter('PUBLISHED')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  eventPublishFilter === 'PUBLISHED' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>🟢</span> Đang công khai ({adminEvents.filter((e) => e.isPublished && e.status === 'OPEN').length})
              </button>
              <button
                type="button"
                onClick={() => setEventPublishFilter('DRAFT')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  eventPublishFilter === 'DRAFT' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>🔒</span> Bản nháp / Tạm ẩn ({adminEvents.filter((e) => !e.isPublished).length})
              </button>
              <button
                type="button"
                onClick={() => setEventPublishFilter('CLOSED')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  eventPublishFilter === 'CLOSED' ? 'bg-white text-slate-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>🏁</span> Đã kết thúc ({adminEvents.filter((e) => e.status === 'CLOSED' || e.status === 'COMPLETED').length})
              </button>
            </div>

            <button
              onClick={() => {
                setNewEventIsPublished(true);
                setShowCreateEventModal(true);
              }}
              className="px-3.5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              <span>➕</span> Tạo Kỳ Thi Mới
            </button>
          </div>

          {filteredAdminEvents.length === 0 ? (
            <div className="p-12 text-center text-slate-400 font-bold text-xs bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
              Không có kỳ thi nào phù hợp với bộ lọc đã chọn.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredAdminEvents.map((ev) => (
                <div key={ev.id} className="p-5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3 hover:border-slate-300 transition-all shadow-2xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                          ev.isPublished
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        }`}>
                          {ev.isPublished ? '🟢 Đang công khai' : '🔒 Bản nháp (Đang ẩn)'}
                        </span>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded ${
                          ev.status === 'OPEN' ? 'bg-emerald-100 text-emerald-700' :
                          ev.status === 'COMPLETED' ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'
                        }`}>
                          {ev.status || 'OPEN'}
                        </span>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded ${
                          ev.examFormat === 'ONLINE' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {ev.examFormat === 'ONLINE' ? `💻 ONLINE (${ev.skillType || 'READING'})` : '🏛️ OFFLINE'}
                        </span>
                      </div>

                      <h5 className="font-black text-slate-900 text-sm leading-snug">{ev.title}</h5>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded bg-white text-slate-700 border mt-1 inline-block">
                        📅 Ngày thi: {ev.eventDate}
                      </span>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleTogglePublishEvent(ev)}
                          disabled={togglingPublishEventId === ev.id}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-all cursor-pointer flex items-center gap-1 shadow-2xs ${
                            ev.isPublished
                              ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                              : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-300'
                          }`}
                          title={ev.isPublished ? 'Tạm ẩn kỳ thi (chuyển sang Bản nháp)' : 'Công khai kỳ thi cho học viên'}
                        >
                          {togglingPublishEventId === ev.id ? '...' : ev.isPublished ? '🔒 Tạm Ẩn' : '👁️ Công Khai'}
                        </button>
                        <button
                          onClick={() => handleDuplicateEvent(ev)}
                          disabled={duplicatingEventId === ev.id}
                          className="px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
                          title="Nhân bản (sao chép) kỳ thi này sang bản nháp mới"
                        >
                          {duplicatingEventId === ev.id ? '...' : '📋 Nhân Bản'}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {ev.examFormat === 'ONLINE' && (
                          <>
                            <button
                              onClick={() => {
                                setSelectedLeaderboardEvent(ev);
                                setShowLeaderboardModal(true);
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-lg transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
                              title="Xem & điều hành Bảng Xếp Hạng đợt thi"
                            >
                              🏆 BXH
                            </button>
                            <button
                              onClick={() => setConfigExamEvent(ev)}
                              className="px-2.5 py-1 text-[11px] font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/60 rounded-lg transition-colors cursor-pointer"
                              title="Upload đề thi & bảng đáp án"
                            >
                              📝 Soạn Đề
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => handleOpenEditEvent(ev)}
                          className="px-2.5 py-1 text-[11px] font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/60 rounded-lg transition-colors cursor-pointer"
                          title="Chỉnh sửa thông tin kỳ thi"
                        >
                          ✏️ Sửa
                        </button>
                        <button
                          onClick={() => handleDeleteEvent(ev.id, ev.title)}
                          className="px-2.5 py-1 text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/60 rounded-lg transition-colors cursor-pointer"
                          title="Xóa kỳ thi này"
                        >
                          🗑️ Xóa
                        </button>
                      </div>
                    </div>
                  </div>
                <p className="text-xs text-slate-500 font-medium">{ev.location}</p>

                <div className="space-y-1.5 pt-2">
                  <p className="text-[10px] font-black uppercase text-slate-400">Danh sách các ca thi:</p>
                  {ev.shifts &&
                    ev.shifts.map((sh) => (
                      <div
                        key={sh.id}
                        className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800">{sh.shiftName}</span>
                          <span className="text-slate-400 text-[10px] ml-2">
                            ({sh.startTime} - {sh.endTime})
                          </span>
                        </div>
                        <button
                          onClick={() => handleViewShiftStudents(sh)}
                          className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                        >
                          Xem thí sinh ({sh.currentRegistered}/{sh.maxCapacity}) →
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      {/* SECTION 3: QUẢN LÝ THI ONLINE & BẢNG ĐIỂM */}
      {activeSection === 'online_exam' && (
        <div className="space-y-6">
          {/* Thanh chọn đợt thi Online & Action Soạn đề */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Bước 1: Chọn Kỳ Thi Online
              </span>
              <div className="flex items-center gap-3">
                <select
                  value={selectedExamEventId}
                  onChange={(e) => setSelectedExamEventId(Number(e.target.value))}
                  className="p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-600 w-72"
                >
                  <option value="" disabled>-- Chọn Kỳ Thi Online --</option>
                  {adminEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.examFormat || 'OFFLINE'} - {ev.eventDate})
                    </option>
                  ))}
                </select>

                <button
                  onClick={() => selectedExamEventId && fetchOnlineRegistrations(Number(selectedExamEventId))}
                  className="p-2.5 text-slate-500 hover:text-blue-600 bg-slate-100 hover:bg-blue-50 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                  title="Tải lại bảng điểm"
                >
                  🔄
                </button>
              </div>
            </div>

            {selectedExamEventId && (() => {
              const currentEv = adminEvents.find((e) => e.id === Number(selectedExamEventId));
              return (
                <div className="flex items-center gap-2.5 flex-wrap">
                  {currentEv && (
                    <>
                      <button
                        onClick={() => handleOpenEditEvent(currentEv)}
                        className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold border border-slate-200 transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                        title="Đổi ngày thi, thời gian các ca thi hoặc thông tin kỳ thi"
                      >
                        <span>📅</span>
                        <span>Đổi Ngày & Giờ Thi</span>
                      </button>

                      <button
                        onClick={() => {
                          setSelectedLeaderboardEvent(currentEv);
                          setShowLeaderboardModal(true);
                        }}
                        className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs font-black shadow-md shadow-amber-500/20 transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                      >
                        <span>🏆</span>
                        <span>Điều Hành Bảng Xếp Hạng</span>
                      </button>

                      <button
                        onClick={() => setConfigExamEvent(currentEv)}
                        className="px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-blue-600/20 transition-all active:scale-95 cursor-pointer flex items-center gap-2"
                      >
                        <span>📝</span>
                        <span>Soạn / Cấu Hình Đề Thi</span>
                      </button>
                    </>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Chi tiết sự kiện & Bảng điểm thí sinh */}
          {selectedExamEventId ? (() => {
            const currentEv = adminEvents.find((e) => e.id === Number(selectedExamEventId));
            const submittedCount = onlineRegistrations.filter((r) => r.status === 'ATTENDED' || r.status === 'SUBMITTED' || r.examSubmittedAt).length;
            const inProgressCount = onlineRegistrations.filter((r) => r.status === 'IN_PROGRESS').length;
            const averageScore = submittedCount > 0
              ? (onlineRegistrations.reduce((acc, r) => acc + (r.overallScore || 0), 0) / submittedCount).toFixed(1)
              : '0.0';

            return (
              <div className="space-y-4">
                {/* Thống kê nhanh */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Tổng thí sinh đăng ký</span>
                    <p className="text-2xl font-black text-slate-900 mt-1">{onlineRegistrations.length}</p>
                  </div>
                  <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
                    <span className="text-[10px] font-bold uppercase text-amber-500">Đang làm bài</span>
                    <p className="text-2xl font-black text-amber-600 mt-1">{inProgressCount}</p>
                  </div>
                  <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
                    <span className="text-[10px] font-bold uppercase text-emerald-500">Đã nộp bài</span>
                    <p className="text-2xl font-black text-emerald-600 mt-1">{submittedCount}</p>
                  </div>
                  <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
                    <span className="text-[10px] font-bold uppercase text-blue-500">Điểm trung bình (Overall)</span>
                    <p className="text-2xl font-black text-blue-600 mt-1">{averageScore}</p>
                  </div>
                </div>

                {/* Bảng danh sách thí sinh */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                        <span>🎓</span> Bảng Điểm Thí Sinh Thi Online ({onlineRegistrations.length})
                      </h4>
                      <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                        Theo dõi tiến độ, số câu đúng và Band Score quy đổi của từng học viên
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-400 uppercase text-[10px] font-black border-b">
                        <tr>
                          <th className="p-3">Thí sinh</th>
                          <th className="p-3">Ca thi</th>
                          <th className="p-3">Trạng thái</th>
                          <th className="p-3 text-center">Listening Band</th>
                          <th className="p-3 text-center">Reading Band</th>
                          <th className="p-3 text-center">Overall</th>
                          <th className="p-3">Thời gian nộp</th>
                          <th className="p-3 text-right">Hành động</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {loadingOnlineRegistrations ? (
                          <tr>
                            <td colSpan={8} className="p-8 text-center text-slate-400 font-bold">
                              Đang tải dữ liệu thí sinh...
                            </td>
                          </tr>
                        ) : onlineRegistrations.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-8 text-center text-slate-400 italic">
                              Chưa có thí sinh nào đăng ký tham gia kỳ thi này.
                            </td>
                          </tr>
                        ) : (
                          onlineRegistrations.map((reg) => (
                            <tr key={reg.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="p-3">
                                <span className="font-black text-slate-900 block">{reg.fullName}</span>
                                <span className="text-[11px] text-slate-400">{reg.email || reg.phone || '(Không có liên hệ)'}</span>
                              </td>
                              <td className="p-3">
                                <span className="font-bold text-slate-700">{reg.shift?.shiftName}</span>
                                <span className="text-[10px] text-slate-400 block">
                                  {reg.shift?.startTime} - {reg.shift?.endTime}
                                </span>
                              </td>
                              <td className="p-3">
                                <span
                                  className={`px-2.5 py-1 rounded-md text-[10px] font-black ${
                                    reg.status === 'ATTENDED' || reg.status === 'SUBMITTED'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : reg.status === 'IN_PROGRESS'
                                      ? 'bg-amber-100 text-amber-800 animate-pulse'
                                      : reg.status === 'CANCELLED'
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {reg.status === 'ATTENDED' || reg.status === 'SUBMITTED'
                                    ? '✓ ĐÃ NỘP BÀI'
                                    : reg.status === 'IN_PROGRESS'
                                    ? '⏳ ĐANG LÀM BÀI'
                                    : reg.status === 'CANCELLED'
                                    ? '✕ ĐÃ HỦY'
                                    : 'CHƯA VÀO'}
                                </span>
                              </td>
                              <td className="p-3 text-center">
                                {reg.scoreListening !== null && reg.scoreListening !== undefined ? (
                                  <div>
                                    <span className="font-black text-emerald-600 text-sm">{reg.scoreListening.toFixed(1)}</span>
                                    <span className="text-[9px] text-slate-400 block">({reg.listeningCorrectCount || 0}/40)</span>
                                  </div>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="p-3 text-center">
                                {reg.scoreReading !== null && reg.scoreReading !== undefined ? (
                                  <div>
                                    <span className="font-black text-blue-600 text-sm">{reg.scoreReading.toFixed(1)}</span>
                                    <span className="text-[9px] text-slate-400 block">({reg.readingCorrectCount || 0}/40)</span>
                                  </div>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="p-3 text-center">
                                {reg.overallScore !== null && reg.overallScore !== undefined ? (
                                  <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-mono font-black text-xs">
                                    {reg.overallScore.toFixed(1)}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="p-3 text-slate-500 text-[11px] font-medium">
                                {reg.examSubmittedAt ? (
                                  new Date(reg.examSubmittedAt).toLocaleString('vi-VN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    day: '2-digit',
                                    month: '2-digit'
                                  })
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="p-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {reg.studentAnswers && (
                                    <button
                                      onClick={() => setViewingRegistrationId(reg.id)}
                                      className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg transition-colors cursor-pointer text-[11px]"
                                      title="Xem chi tiết 40 câu hỏi và câu trả lời của thí sinh"
                                    >
                                      👁️ Xem bài làm
                                    </button>
                                  )}
                                  {reg.status !== 'CANCELLED' && (
                                    <button
                                      disabled={resettingRegId === reg.id}
                                      onClick={() => handleResetStudentRegistration(reg.id, reg.fullName)}
                                      className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold rounded-lg transition-colors cursor-pointer text-[11px] disabled:opacity-50"
                                      title="Cho phép thí sinh làm lại bài thi từ đầu (xóa bài dở dang/hết giờ)"
                                    >
                                      {resettingRegId === reg.id ? '⏳ Đang reset...' : '🔄 Cho thi lại'}
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleOpenScoreStudent(reg)}
                                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg transition-colors cursor-pointer text-[11px]"
                                    title="Sửa điểm hoặc thêm nhận xét"
                                  >
                                    ✏️ Chấm điểm
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })() : (
            <div className="p-12 text-center text-slate-400 text-xs font-bold bg-white rounded-2xl border">
              Vui lòng chọn một kỳ thi Online để quản lý đề thi và xem bảng điểm.
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: CHẤM ĐIỂM & ĐÁNH GIÁ CA HỖ TRỢ */}
      {evaluatingBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-6 shadow-2xl border border-slate-100 space-y-4 animate-scaleUp">
            <h3 className="text-base font-black text-slate-900">
              📝 Đánh Giá Ca Hỗ Trợ #{evaluatingBooking.id}
            </h3>

            <div className="space-y-3 text-xs">
              <div className="flex items-center gap-3">
                <label className="font-bold text-slate-700">Điểm danh:</label>
                <button
                  type="button"
                  onClick={() => setEvalPresent(!evalPresent)}
                  className={`px-3 py-1 rounded-lg font-black cursor-pointer ${
                    evalPresent ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {evalPresent ? '✓ Có mặt' : '✕ Vắng mặt'}
                </button>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Tên Trợ giảng phụ trách:</label>
                <input
                  type="text"
                  value={evalTaName}
                  onChange={(e) => setEvalTaName(e.target.value)}
                  className="w-full border rounded-xl p-2 outline-none font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Điểm đánh giá (thang 9.0):</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="9.0"
                  value={evalScore}
                  onChange={(e) => setEvalScore(e.target.value)}
                  placeholder="Ví dụ: 7.0"
                  className="w-full border rounded-xl p-2 outline-none font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Lời dặn / Nhận xét của Trợ giảng:</label>
                <textarea
                  value={evalComment}
                  onChange={(e) => setEvalComment(e.target.value)}
                  rows={3}
                  placeholder="Ghi chú nhận xét điểm mạnh và điểm cần cải thiện của học viên..."
                  className="w-full border rounded-xl p-2 outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEvaluatingBooking(null)}
                className="flex-1 py-2 rounded-xl border text-xs font-bold cursor-pointer hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveEvaluate}
                className="flex-1 py-2 rounded-xl bg-blue-600 text-white text-xs font-black cursor-pointer shadow-sm hover:bg-blue-700"
              >
                Lưu Đánh Giá
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: TẠO SỰ KIỆN THI MỚI */}
      {showCreateEventModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateEvent}
            className="bg-white w-full max-w-lg rounded-2xl p-6 shadow-2xl border border-slate-100 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-black text-slate-900">➕ Tạo Kỳ Thi Thử Mới</h3>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Tên kỳ thi: *</label>
                <input
                  type="text"
                  required
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  placeholder="Ví dụ: IELTS Mock Test Tháng 10"
                  className="w-full border rounded-xl p-2.5 font-bold outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Mô tả kỳ thi:</label>
                <textarea
                  value={newEventDesc}
                  onChange={(e) => setNewEventDesc(e.target.value)}
                  rows={2}
                  className="w-full border rounded-xl p-2 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Ngày thi: *</label>
                  <input
                    type="date"
                    required
                    value={newEventDate}
                    onChange={(e) => setNewEventDate(e.target.value)}
                    className="w-full border rounded-xl p-2 font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Địa điểm: *</label>
                  <input
                    type="text"
                    required
                    value={newEventLocation}
                    onChange={(e) => setNewEventLocation(e.target.value)}
                    placeholder="Phòng Lab 2"
                    className="w-full border rounded-xl p-2 font-bold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Hạn chót đăng ký:</label>
                <input
                  type="datetime-local"
                  value={newEventDeadline}
                  onChange={(e) => setNewEventDeadline(e.target.value)}
                  className="w-full border rounded-xl p-2 font-bold outline-none"
                />
              </div>

              <div className="flex items-center gap-2.5 p-3 bg-blue-50/70 rounded-xl border border-blue-200">
                <input
                  type="checkbox"
                  id="newEventIsPublished"
                  checked={newEventIsPublished}
                  onChange={(e) => setNewEventIsPublished(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                />
                <label htmlFor="newEventIsPublished" className="text-xs font-bold text-slate-800 cursor-pointer">
                  Công khai kỳ thi ngay lập tức (Bỏ chọn nếu muốn lưu dạng Bản nháp / Tạm ẩn)
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-blue-50/60 rounded-xl border border-blue-200/70">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Hình thức:</label>
                  <select
                    value={newEventExamFormat}
                    onChange={(e) => setNewEventExamFormat(e.target.value as any)}
                    className="w-full border rounded-lg p-1.5 bg-white font-bold"
                  >
                    <option value="ONLINE">💻 Online</option>
                    <option value="OFFLINE">🏛️ Offline</option>
                  </select>
                </div>
                {newEventExamFormat === 'ONLINE' && (
                  <>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Kỹ năng:</label>
                      <select
                        value={newEventSkillType}
                        onChange={(e) => setNewEventSkillType(e.target.value as any)}
                        className="w-full border rounded-lg p-1.5 bg-white font-bold text-blue-700"
                      >
                        <option value="READING">📖 Reading</option>
                        <option value="LISTENING">🎧 Listening</option>
                        <option value="BOTH">🎯 Cả hai</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Thời lượng (p):</label>
                      <input
                        type="number"
                        min={10}
                        max={180}
                        value={newEventDuration}
                        onChange={(e) => setNewEventDuration(Number(e.target.value))}
                        className="w-full border rounded-lg p-1.5 bg-white font-mono font-bold"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="pt-2 border-t space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-black text-slate-900">⏰ Khung giờ các ca thi (Shifts):</p>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Học viên được mở đề trong suốt khung giờ ca thi. Các ca trong cùng kỳ thi được tính chung 1 Bảng Xếp Hạng.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShiftsInput([...shiftsInput, { shiftName: `Ca ${shiftsInput.length + 1}`, startTime: '18:00', endTime: '20:00', maxCapacity: 20 }])}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 cursor-pointer"
                  >
                    + Thêm ca
                  </button>
                </div>

                <div className="space-y-2">
                  {shiftsInput.map((sh, idx) => (
                    <div key={idx} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                        <input
                          type="text"
                          required
                          value={sh.shiftName}
                          onChange={(e) => {
                            const updated = [...shiftsInput];
                            updated[idx].shiftName = e.target.value;
                            setShiftsInput(updated);
                          }}
                          placeholder="Tên ca"
                          className="w-24 border rounded-lg p-1.5 text-xs font-bold bg-white"
                        />
                        <div className="flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border border-slate-200 flex-1">
                          <span className="text-[10px] text-slate-500 font-bold">Từ:</span>
                          <input
                            type="time"
                            required
                            value={sh.startTime}
                            onChange={(e) => {
                              const updated = [...shiftsInput];
                              updated[idx].startTime = e.target.value;
                              setShiftsInput(updated);
                            }}
                            className="border-none p-0 text-xs font-mono font-bold outline-none w-20 text-center"
                          />
                          <span className="text-slate-400">→</span>
                          <span className="text-[10px] text-slate-500 font-bold">Đến:</span>
                          <input
                            type="time"
                            required
                            value={sh.endTime}
                            onChange={(e) => {
                              const updated = [...shiftsInput];
                              updated[idx].endTime = e.target.value;
                              setShiftsInput(updated);
                            }}
                            className="border-none p-0 text-xs font-mono font-bold outline-none w-20 text-center"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-slate-500 font-bold">Max:</span>
                          <input
                            type="number"
                            required
                            min={1}
                            value={sh.maxCapacity}
                            onChange={(e) => {
                              const updated = [...shiftsInput];
                              updated[idx].maxCapacity = parseInt(e.target.value) || 20;
                              setShiftsInput(updated);
                            }}
                            placeholder="Sĩ số"
                            className="w-14 border rounded-lg p-1.5 text-xs font-bold bg-white text-center"
                          />
                        </div>
                        {shiftsInput.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setShiftsInput(shiftsInput.filter((_, i) => i !== idx))}
                            className="text-slate-400 hover:text-rose-600 p-1 text-sm font-bold cursor-pointer"
                            title="Xóa ca này"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
                        <span>🕒 Khung giờ: <strong>{getTimeDescription(sh.startTime)}</strong> đến <strong>{getTimeDescription(sh.endTime)}</strong></span>
                      </div>
                      {isEarlyMorning(sh.startTime) && (
                        <div className="flex items-center justify-between text-[11px] bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg">
                          <span>⚠️ Bạn đang chọn <strong>{sh.startTime} ({getTimeDescription(sh.startTime)})</strong>. Bạn có muốn đổi sang buổi chiều?</span>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = [...shiftsInput];
                              updated[idx].startTime = convertToPm(updated[idx].startTime);
                              updated[idx].endTime = convertToPm(updated[idx].endTime);
                              setShiftsInput(updated);
                            }}
                            className="ml-2 font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-blue-200 hover:bg-blue-50 cursor-pointer"
                          >
                            Đổi sang {convertToPm(sh.startTime)} chiều ➔
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {isDeadlineBeforeLatestShift(newEventDate, newEventDeadline, shiftsInput) && (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-[11px] text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>
                      ⚠️ <strong>Hạn chót đăng ký</strong> đang sớm hơn giờ kết thúc ca muộn nhất (<strong>{getLatestShiftEndTime(shiftsInput)}</strong>). Học viên ca tối có thể không đăng ký được!
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewEventDeadline(`${newEventDate}T${getLatestShiftEndTime(shiftsInput)}`)}
                      className="shrink-0 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-lg cursor-pointer"
                    >
                      Cập nhật hạn chót ➔ {getLatestShiftEndTime(shiftsInput)}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateEventModal(false)}
                className="flex-1 py-2 rounded-xl border text-xs font-bold cursor-pointer hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-xl bg-blue-600 text-white font-black text-xs cursor-pointer shadow-sm hover:bg-blue-700"
              >
                Tạo Kỳ Thi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2B: CHỈNH SỬA KỲ THI THỬ & CA THI */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditEvent}
            className="bg-white w-full max-w-lg rounded-2xl p-6 shadow-2xl border border-slate-100 space-y-4 max-h-[90vh] overflow-y-auto animate-scaleUp"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">✏️ Chỉnh Sửa Kỳ Thi Thử</h3>
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Tên kỳ thi: *</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Ví dụ: IELTS Mock Test Tháng 10"
                  className="w-full border rounded-xl p-2.5 font-bold outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Mô tả kỳ thi:</label>
                <textarea
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  rows={2}
                  className="w-full border rounded-xl p-2 outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Ngày thi: *</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full border rounded-xl p-2 font-bold outline-none focus:border-blue-600 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Địa điểm: *</label>
                  <input
                    type="text"
                    required
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    placeholder="Phòng Lab 2"
                    className="w-full border rounded-xl p-2 font-bold outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Hạn chót đăng ký:</label>
                  <input
                    type="datetime-local"
                    value={editDeadline}
                    onChange={(e) => setEditDeadline(e.target.value)}
                    className="w-full border rounded-xl p-2 font-bold outline-none focus:border-blue-600 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Trạng thái:</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as any)}
                    className="w-full border rounded-xl p-2 font-bold outline-none focus:border-blue-600 bg-white cursor-pointer"
                  >
                    <option value="OPEN">🟢 Đang mở đăng ký (OPEN)</option>
                    <option value="CLOSED">🔒 Khóa đăng ký (CLOSED)</option>
                    <option value="COMPLETED">✅ Hoàn thành (COMPLETED)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2.5 p-3 bg-blue-50/70 rounded-xl border border-blue-200">
                <input
                  type="checkbox"
                  id="editIsPublished"
                  checked={editIsPublished}
                  onChange={(e) => setEditIsPublished(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                />
                <label htmlFor="editIsPublished" className="text-xs font-bold text-slate-800 cursor-pointer">
                  Công khai kỳ thi cho học viên thấy ngay (Bỏ chọn nếu muốn tạm ẩn / lưu bản nháp)
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-blue-50/60 rounded-xl border border-blue-200/70">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Hình thức:</label>
                  <select
                    value={editExamFormat}
                    onChange={(e) => setEditExamFormat(e.target.value as any)}
                    className="w-full border rounded-lg p-1.5 bg-white font-bold"
                  >
                    <option value="ONLINE">💻 Online</option>
                    <option value="OFFLINE">🏛️ Offline</option>
                  </select>
                </div>
                {editExamFormat === 'ONLINE' && (
                  <>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Kỹ năng:</label>
                      <select
                        value={editSkillType}
                        onChange={(e) => setEditSkillType(e.target.value as any)}
                        className="w-full border rounded-lg p-1.5 bg-white font-bold text-blue-700"
                      >
                        <option value="READING">📖 Reading</option>
                        <option value="LISTENING">🎧 Listening</option>
                        <option value="BOTH">🎯 Cả hai</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Thời lượng (p):</label>
                      <input
                        type="number"
                        min={10}
                        max={180}
                        value={editDuration}
                        onChange={(e) => setEditDuration(Number(e.target.value))}
                        className="w-full border rounded-lg p-1.5 bg-white font-mono font-bold"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="pt-2 border-t space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-black text-slate-900">⏰ Khung giờ các ca thi (Shifts):</p>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Học viên được mở đề trong suốt khung giờ ca thi. Các ca trong cùng kỳ thi được tính chung 1 Bảng Xếp Hạng.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddEditShift}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 cursor-pointer"
                  >
                    + Thêm ca thi
                  </button>
                </div>

                <div className="space-y-2">
                  {editShifts.map((sh, idx) => (
                    <div key={idx} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                        <input
                          type="text"
                          required
                          value={sh.shiftName}
                          onChange={(e) => handleUpdateEditShiftField(idx, 'shiftName', e.target.value)}
                          placeholder="Tên ca"
                          className="w-24 border rounded-lg p-1.5 text-xs font-bold bg-white"
                        />
                        <div className="flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border border-slate-200 flex-1">
                          <span className="text-[10px] text-slate-500 font-bold">Từ:</span>
                          <input
                            type="time"
                            required
                            value={sh.startTime}
                            onChange={(e) => handleUpdateEditShiftField(idx, 'startTime', e.target.value)}
                            className="border-none p-0 text-xs font-mono font-bold outline-none w-20 text-center"
                          />
                          <span className="text-slate-400">→</span>
                          <span className="text-[10px] text-slate-500 font-bold">Đến:</span>
                          <input
                            type="time"
                            required
                            value={sh.endTime}
                            onChange={(e) => handleUpdateEditShiftField(idx, 'endTime', e.target.value)}
                            className="border-none p-0 text-xs font-mono font-bold outline-none w-20 text-center"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-slate-500 font-bold">Max:</span>
                          <input
                            type="number"
                            required
                            min={1}
                            value={sh.maxCapacity}
                            onChange={(e) => handleUpdateEditShiftField(idx, 'maxCapacity', parseInt(e.target.value) || 1)}
                            className="w-14 border rounded-lg p-1.5 text-xs font-bold bg-white text-center"
                          />
                        </div>
                        {editShifts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveEditShift(idx)}
                            className="text-slate-400 hover:text-rose-600 p-1 text-sm font-bold cursor-pointer"
                            title="Xóa ca này"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
                        <span>🕒 Khung giờ: <strong>{getTimeDescription(sh.startTime)}</strong> đến <strong>{getTimeDescription(sh.endTime)}</strong></span>
                      </div>
                      {isEarlyMorning(sh.startTime) && (
                        <div className="flex items-center justify-between text-[11px] bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg">
                          <span>⚠️ Bạn đang chọn <strong>{sh.startTime} ({getTimeDescription(sh.startTime)})</strong>. Bạn có muốn đổi sang buổi chiều?</span>
                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateEditShiftField(idx, 'startTime', convertToPm(sh.startTime));
                              handleUpdateEditShiftField(idx, 'endTime', convertToPm(sh.endTime));
                            }}
                            className="ml-2 font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-blue-200 hover:bg-blue-50 cursor-pointer"
                          >
                            Đổi sang {convertToPm(sh.startTime)} chiều ➔
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {isDeadlineBeforeLatestShift(editDate, editDeadline, editShifts) && (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-[11px] text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>
                      ⚠️ <strong>Hạn chót đăng ký</strong> đang sớm hơn giờ kết thúc ca muộn nhất (<strong>{getLatestShiftEndTime(editShifts)}</strong>). Học viên ca tối có thể không đăng ký được!
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditDeadline(`${editDate}T${getLatestShiftEndTime(editShifts)}`)}
                      className="shrink-0 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-lg cursor-pointer"
                    >
                      Cập nhật hạn chót ➔ {getLatestShiftEndTime(editShifts)}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer hover:bg-slate-50 text-slate-600"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={submittingEditEvent}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white font-black text-xs cursor-pointer shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {submittingEditEvent ? 'Đang lưu...' : 'Lưu Thay Đổi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: XEM DANH SÁCH THÍ SINH & NHẬP ĐIỂM THI */}
      {selectedShiftForStudents && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl rounded-2xl p-6 shadow-2xl border border-slate-100 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  👥 Danh Sách Thí Sinh: {selectedShiftForStudents.shiftName}
                </h3>
                <p className="text-xs text-slate-500 font-semibold">
                  Thời gian: {selectedShiftForStudents.startTime} - {selectedShiftForStudents.endTime} | Sĩ số: {shiftStudents.length}/{selectedShiftForStudents.maxCapacity}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {shiftStudents.length > 0 && (
                  <button
                    onClick={() => handleResetAllInShift(selectedShiftForStudents.id, selectedShiftForStudents.shiftName)}
                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl text-xs transition-colors cursor-pointer flex items-center gap-1"
                    title="Reset lượt thi cho toàn bộ thí sinh trong ca này để làm lại"
                  >
                    <span>🔄</span> Reset cả ca thi
                  </button>
                )}
                <button
                  onClick={() => setSelectedShiftForStudents(null)}
                  className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            {loadingShiftStudents ? (
              <p className="text-xs font-bold text-center py-8 text-slate-400">Đang tải thí sinh...</p>
            ) : shiftStudents.length === 0 ? (
              <p className="text-xs font-bold text-center py-8 text-slate-400">Chưa có thí sinh nào đăng ký ca này.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-[10px] font-black text-slate-400 border-b">
                    <tr>
                      <th className="p-2.5">Thí sinh</th>
                      <th className="p-2.5">SĐT</th>
                      <th className="p-2.5">Trạng thái</th>
                      <th className="p-2.5">Overall</th>
                      <th className="p-2.5 text-right">Nhập điểm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shiftStudents.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/60 font-semibold">
                        <td className="p-2.5 font-black text-slate-900">{st.fullName}</td>
                        <td className="p-2.5 text-slate-500">{st.phone || '-'}</td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              st.status === 'ATTENDED' || st.status === 'SUBMITTED'
                                ? 'bg-blue-100 text-blue-700'
                                : st.status === 'IN_PROGRESS'
                                ? 'bg-purple-100 text-purple-700'
                                : st.status === 'CANCELLED'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {st.status}
                          </span>
                        </td>
                        <td className="p-2.5 font-black text-blue-600">
                          {st.overallScore !== null && st.overallScore !== undefined ? `⭐ ${st.overallScore}` : '-'}
                        </td>
                        <td className="p-2.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {st.status !== 'CANCELLED' && (
                              <button
                                disabled={resettingRegId === st.id}
                                onClick={() => handleResetStudentRegistration(st.id, st.fullName)}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold rounded-lg cursor-pointer text-[11px] disabled:opacity-50"
                                title="Cho phép thí sinh làm lại từ đầu (xóa bài dở dang/hết giờ)"
                              >
                                {resettingRegId === st.id ? '⏳ Đang reset...' : '🔄 Thi lại'}
                              </button>
                            )}
                            <button
                              onClick={() => handleOpenScoreStudent(st)}
                              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg cursor-pointer text-[11px]"
                            >
                              Chấm điểm
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 4: CHẤM ĐIỂM 4 KỸ NĂNG CHO THÍ SINH */}
      {scoringReg && (
        <div className="fixed inset-0 z-60 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-6 shadow-2xl border border-slate-100 space-y-4 animate-scaleUp">
            <h3 className="text-base font-black text-slate-900">
              📊 Chấm Điểm Thí Sinh: {scoringReg.fullName}
            </h3>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Listening:</label>
                <input
                  type="number"
                  step="0.5"
                  value={scoreL}
                  onChange={(e) => setScoreL(e.target.value)}
                  className="w-full border rounded-xl p-2 outline-none font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Reading:</label>
                <input
                  type="number"
                  step="0.5"
                  value={scoreR}
                  onChange={(e) => setScoreR(e.target.value)}
                  className="w-full border rounded-xl p-2 outline-none font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Writing:</label>
                <input
                  type="number"
                  step="0.5"
                  value={scoreW}
                  onChange={(e) => setScoreW(e.target.value)}
                  className="w-full border rounded-xl p-2 outline-none font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Speaking:</label>
                <input
                  type="number"
                  step="0.5"
                  value={scoreS}
                  onChange={(e) => setScoreS(e.target.value)}
                  className="w-full border rounded-xl p-2 outline-none font-bold"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="font-black text-blue-900 block mb-1">Overall Band Score: *</label>
              <input
                type="number"
                step="0.5"
                value={scoreOverall}
                onChange={(e) => setScoreOverall(e.target.value)}
                placeholder="Ví dụ: 7.0"
                className="w-full border-2 border-blue-600 rounded-xl p-2 font-black text-blue-700 outline-none text-sm"
              />
            </div>

            <div className="text-xs">
              <label className="font-bold text-slate-700 block mb-1">Lời nhận xét / Phản hồi:</label>
              <textarea
                value={scoreFeedback}
                onChange={(e) => setScoreFeedback(e.target.value)}
                rows={2}
                className="w-full border rounded-xl p-2 outline-none"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setScoringReg(null)}
                className="flex-1 py-2 rounded-xl border text-xs font-bold cursor-pointer hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveStudentScore}
                className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black cursor-pointer hover:bg-indigo-700"
              >
                Lưu Điểm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CẤU HÌNH ĐỀ THI ONLINE (PDF, AUDIO, BÀI ĐỌC, 40 CÂU HỎI) */}
      {configExamEvent && (
        <EventExamConfigModal
          event={configExamEvent}
          onClose={() => setConfigExamEvent(null)}
          onSuccess={() => {
            fetchAdminData();
            if (selectedExamEventId) {
              fetchOnlineRegistrations(Number(selectedExamEventId));
            }
          }}
          showToast={showToast}
        />
      )}

      {/* MODAL XEM CHI TIẾT BÀI LÀM CỦA HỌC VIÊN */}
      {viewingRegistrationId && (
        <StudentExamDetailModal
          registrationId={viewingRegistrationId}
          onClose={() => setViewingRegistrationId(null)}
        />
      )}

      {/* MODAL THÊM CA RẢNH MỚI CHO TRỢ GIẢNG */}
      {showAddSlotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <span>➕</span> Mở Ca Rảnh Mới Cho Trợ Giảng
              </h3>
              <button
                onClick={() => setShowAddSlotModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Thẻ Mẫu Lịch Nhanh (Preset Template) */}
            <div className="p-3 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200/80 rounded-xl flex items-center justify-between gap-3">
              <div>
                <div className="font-black text-emerald-900 text-xs flex items-center gap-1">
                  <span>⚡</span> Áp dụng mẫu lịch nhanh ({selectedWeekStart})
                </div>
                <div className="text-[11px] text-emerald-700 font-medium leading-relaxed">
                  35 ca Trợ giảng Khanh: T2, T4, T6, T7 tối (17:30 - 21:30), CN (17:00 - 18:30), nghỉ T3 & T5.
                </div>
              </div>
              <button
                type="button"
                disabled={seedingKhanhLoading}
                onClick={async () => {
                  await handleSeedKhanh();
                  setShowAddSlotModal(false);
                }}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs shrink-0 cursor-pointer shadow-xs disabled:opacity-50"
              >
                {seedingKhanhLoading ? 'Đang tạo...' : 'Áp dụng ngay'}
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Trợ Giảng Phụ Trách</label>
                <select
                  value={slotTaId}
                  onChange={(e) => {
                    const sel = availableTas.find((t) => t.id === e.target.value);
                    setSlotTaId(e.target.value);
                    if (sel) setSlotTaName(sel.name);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  {availableTas.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ngày Trực</label>
                <input
                  type="date"
                  value={slotDate}
                  onChange={(e) => setSlotDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Giờ Bắt Đầu</label>
                  <select
                    value={slotStartTime}
                    onChange={(e) => {
                      const start = e.target.value;
                      setSlotStartTime(start);
                      const [h, m] = start.split(':').map(Number);
                      const total = h * 60 + m + 30;
                      const endH = Math.floor(total / 60);
                      const endM = total % 60;
                      setSlotEndTime(`${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`);
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 cursor-pointer"
                  >
                    {['16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Giờ Kết Thúc</label>
                  <input
                    type="text"
                    value={slotEndTime}
                    readOnly
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-bold text-slate-500 cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kỹ Năng Hỗ Trợ</label>
                  <select
                    value={slotSkill}
                    onChange={(e) => setSlotSkill(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 cursor-pointer"
                  >
                    <option value="ALL">Mọi kỹ năng</option>
                    <option value="SPEAKING">Speaking (Nói)</option>
                    <option value="WRITING">Writing (Viết)</option>
                    <option value="READING">Reading (Đọc)</option>
                    <option value="LISTENING">Listening (Nghe)</option>
                    <option value="VOCABULARY">Từ vựng & Ngữ pháp</option>
                    <option value="GENERAL">Giải đáp chung</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Sĩ Số Tối Đa</label>
                  <select
                    value={slotCapacity}
                    onChange={(e) => setSlotCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 cursor-pointer"
                  >
                    <option value={1}>1 Học viên (1-1)</option>
                    <option value={5}>5 Học viên (Nhóm R/L/W)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi Chú Ca Trực (Tùy chọn)</label>
                <input
                  type="text"
                  placeholder="VD: Online Google Meet / Trực tại P.102"
                  value={slotNote}
                  onChange={(e) => setSlotNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-semibold"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t">
              <button
                type="button"
                onClick={() => setShowAddSlotModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-xl text-xs transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submittingSlot}
                onClick={handleCreateSlot}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {submittingSlot ? 'Đang lưu...' : 'Lưu Ca Rảnh'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ĐIỀU HÀNH BẢNG XẾP HẠNG ĐỢT THI (ADMIN) */}
      {selectedLeaderboardEvent && (
        <EventLeaderboardModal
          isOpen={showLeaderboardModal}
          onClose={() => {
            setShowLeaderboardModal(false);
            setSelectedLeaderboardEvent(null);
          }}
          eventId={selectedLeaderboardEvent.id}
          isAdmin={true}
          shifts={selectedLeaderboardEvent.shifts}
        />
      )}
    </div>
  );
}
