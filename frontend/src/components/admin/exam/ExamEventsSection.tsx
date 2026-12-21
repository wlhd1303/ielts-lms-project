import React, { useMemo, useState } from 'react';
import type { TestEvent, TestEventShift } from '../../../services/bookingService';
import {
  AudioWaveIcon,
  BarChartIcon,
  BookOpenIcon,
  BuildingIcon,
  CalendarIcon,
  ClockIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  FileEditIcon,
  FileTextIcon,
  HeadphonesIcon,
  LaptopIcon,
  LayersIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  TrophyIcon,
  UsersIcon,
} from './ExamIcons';

interface ExamEventsSectionProps {
  adminEvents: TestEvent[];
  eventPublishFilter: 'ALL' | 'PUBLISHED' | 'DRAFT' | 'CLOSED';
  onChangePublishFilter: (f: 'ALL' | 'PUBLISHED' | 'DRAFT' | 'CLOSED') => void;
  togglingPublishEventId: number | null;
  duplicatingEventId: number | null;
  onCreateNew: () => void;
  onTogglePublish: (ev: TestEvent) => void;
  onDuplicate: (ev: TestEvent) => void;
  onOpenLeaderboard: (ev: TestEvent) => void;
  onOpenExamConfig: (ev: TestEvent) => void;
  onOpenEdit: (ev: TestEvent) => void;
  onDelete: (eventId: number, title: string) => void;
  onViewShiftStudents: (shift: TestEventShift) => void;
  onJumpToScoreboard: (eventId: number) => void;
}

const WEEKDAYS_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function parseDateStamp(isoDate?: string) {
  if (!isoDate) {
    return { day: '--', month: '---', weekday: '---', year: '' };
  }
  const clean = isoDate.substring(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return { day: '--', month: clean, weekday: '', year: '' };
  }
  const [y, m, d] = parts;
  const dateObj = new Date(y, m - 1, d);
  if (
    m < 1 ||
    m > 12 ||
    dateObj.getFullYear() !== y ||
    dateObj.getMonth() !== m - 1 ||
    dateObj.getDate() !== d
  ) {
    return { day: '--', month: clean, weekday: '', year: '' };
  }
  return {
    day: String(d).padStart(2, '0'),
    month: `TH${String(m).padStart(2, '0')}`,
    weekday: WEEKDAYS_VI[dateObj.getDay()] || '',
    year: String(y),
  };
}

function getAccentBarColor(ev: TestEvent): string {
  if (!ev.isPublished) return '#B46212'; // Burnished Amber — Draft
  if (ev.status === 'CLOSED' || ev.status === 'COMPLETED') return '#64748B';
  if (ev.examFormat !== 'ONLINE') return '#475569';
  if (ev.skillType === 'LISTENING') return '#146C53'; // Forest Emerald
  if (ev.skillType === 'BOTH') return '#16243D'; // Oxford Navy
  return '#1E4D8C'; // Academic Royal Blue — Reading
}

function getSkillBadge(ev: TestEvent) {
  if (ev.examFormat !== 'ONLINE') {
    return {
      label: 'Offline',
      className: 'bg-[#F3EFE7] text-[#4B4438] border-[#DED6C6]',
      Icon: BuildingIcon,
    };
  }
  if (ev.skillType === 'LISTENING') {
    return {
      label: 'Online · Listening',
      className: 'bg-[#E9F4F0] text-[#146C53] border-[#BBDAD0]',
      Icon: HeadphonesIcon,
    };
  }
  if (ev.skillType === 'BOTH') {
    return {
      label: 'Online · 2 Kỹ năng',
      className: 'bg-[#EDF0F6] text-[#16243D] border-[#C8D0DF]',
      Icon: LayersIcon,
    };
  }
  return {
    label: 'Online · Reading',
    className: 'bg-[#ECF2FA] text-[#1E4D8C] border-[#C3D4EC]',
    Icon: BookOpenIcon,
  };
}

function getCapacityBarColor(ratio: number) {
  if (ratio >= 0.9) return 'bg-[#A62C3B]';
  if (ratio >= 0.65) return 'bg-[#B46212]';
  return 'bg-[#146C53]';
}

export default function ExamEventsSection({
  adminEvents,
  eventPublishFilter,
  onChangePublishFilter,
  togglingPublishEventId,
  duplicatingEventId,
  onCreateNew,
  onTogglePublish,
  onDuplicate,
  onOpenLeaderboard,
  onOpenExamConfig,
  onOpenEdit,
  onDelete,
  onViewShiftStudents,
  onJumpToScoreboard,
}: ExamEventsSectionProps) {
  const [skillFilter, setSkillFilter] = useState<'ALL' | 'READING' | 'LISTENING' | 'BOTH'>('ALL');
  const [formatFilter, setFormatFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const summary = useMemo(() => {
    let published = 0;
    let draft = 0;
    let closed = 0;
    let totalRegistered = 0;
    let totalCapacity = 0;
    let totalShifts = 0;

    adminEvents.forEach((ev) => {
      if (ev.isPublished && ev.status === 'OPEN') published++;
      if (!ev.isPublished) draft++;
      if (ev.status === 'CLOSED' || ev.status === 'COMPLETED') closed++;
      if (Array.isArray(ev.shifts)) {
        totalShifts += ev.shifts.length;
        ev.shifts.forEach((sh) => {
          totalRegistered += sh.currentRegistered || 0;
          totalCapacity += sh.maxCapacity || 0;
        });
      }
    });

    const occupancyPct = totalCapacity > 0 ? Math.min(100, Math.round((totalRegistered / totalCapacity) * 100)) : 0;
    return { total: adminEvents.length, published, draft, closed, totalRegistered, totalCapacity, totalShifts, occupancyPct };
  }, [adminEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adminEvents.filter((ev) => {
      const isPub = ev.isPublished === true;
      const isOpen = ev.status === 'OPEN';
      if (eventPublishFilter === 'PUBLISHED' && !(isPub && isOpen)) return false;
      if (eventPublishFilter === 'DRAFT' && isPub) return false;
      if (eventPublishFilter === 'CLOSED' && !(ev.status === 'CLOSED' || ev.status === 'COMPLETED')) return false;

      if (formatFilter !== 'ALL') {
        const fmt = ev.examFormat || 'OFFLINE';
        if (fmt !== formatFilter) return false;
      }

      if (skillFilter !== 'ALL') {
        if (ev.examFormat !== 'ONLINE' || (ev.skillType || 'READING') !== skillFilter) return false;
      }

      if (q) {
        const hay = `${ev.title || ''} ${ev.location || ''} ${ev.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [adminEvents, eventPublishFilter, formatFilter, skillFilter, searchQuery]);

  const hasActiveSubFilters = skillFilter !== 'ALL' || formatFilter !== 'ALL' || searchQuery.trim() !== '' || eventPublishFilter !== 'ALL';

  const resetAllFilters = () => {
    onChangePublishFilter('ALL');
    setSkillFilter('ALL');
    setFormatFilter('ALL');
    setSearchQuery('');
  };

  return (
    <div className="editorial-scope space-y-5 animate-editorial-in">
      {/* MASTHEAD & KPI STRIP */}
      <div className="editorial-paper rounded-3xl border p-5 md:p-6 space-y-5 shadow-[0_1px_2px_rgba(22,36,61,0.03)]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD3]">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#B46212]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#B46212]" />
              <span>Examination Desk · IELTS Mock Test</span>
            </div>
            <h3 className="font-editorial text-2xl md:text-[26px] font-bold text-[#16243D] tracking-tight leading-tight">
              Điều hành Kỳ Thi Thử IELTS
            </h3>
            <p className="text-xs text-[#5C6470] max-w-2xl leading-relaxed">
              Quản lý lịch thi, trạng thái công khai, mức độ sẵn sàng của đề thi và tỷ lệ lấp đầy từng ca thi trong một bảng điều phối thống nhất.
            </p>
          </div>

          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#16243D] hover:bg-[#1E3254] text-[#FAF8F4] rounded-xl text-xs font-bold tracking-wide shadow-[0_6px_16px_-6px_rgba(22,36,61,0.45)] transition-all active:scale-[0.98] cursor-pointer shrink-0"
          >
            <PlusIcon className="w-4 h-4" />
            <span>Tạo kỳ thi mới</span>
          </button>
        </div>

        {/* 4 Editorial KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onChangePublishFilter('ALL')}
            className={`editorial-card rounded-2xl p-4 text-left transition-all cursor-pointer ${
              eventPublishFilter === 'ALL' ? 'ring-2 ring-[#16243D]/15 border-[#16243D]/40' : 'hover:border-[#D2C9B8]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#646B78]">
              <span>Tổng số đợt thi</span>
              <span className="p-1.5 rounded-lg bg-[#F3EFE7] text-[#16243D]">
                <CalendarIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="font-editorial font-tabular text-3xl font-bold text-[#16243D] mt-2 leading-none">
              {summary.total}
            </div>
            <div className="text-[11px] text-[#7A818E] mt-2 font-medium">
              {summary.totalShifts} ca thi đang cấu hình
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangePublishFilter('PUBLISHED')}
            className={`editorial-card rounded-2xl p-4 text-left transition-all cursor-pointer ${
              eventPublishFilter === 'PUBLISHED' ? 'ring-2 ring-[#146C53]/20 border-[#146C53]/50' : 'hover:border-[#D2C9B8]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#146C53]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#146C53]" />
                Đang công khai
              </span>
              <span className="p-1.5 rounded-lg bg-[#E9F4F0] text-[#146C53]">
                <EyeIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="font-editorial font-tabular text-3xl font-bold text-[#146C53] mt-2 leading-none">
              {summary.published}
            </div>
            <div className="text-[11px] text-[#5C6470] mt-2 font-medium">
              Mở đăng ký & phòng thi
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangePublishFilter('DRAFT')}
            className={`editorial-card rounded-2xl p-4 text-left transition-all cursor-pointer ${
              eventPublishFilter === 'DRAFT' ? 'ring-2 ring-[#B46212]/20 border-[#B46212]/50' : 'hover:border-[#D2C9B8]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#9A530E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#B46212]" />
                Bản nháp / Tạm ẩn
              </span>
              <span className="p-1.5 rounded-lg bg-[#FCF2E6] text-[#B46212]">
                <EyeOffIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="font-editorial font-tabular text-3xl font-bold text-[#B46212] mt-2 leading-none">
              {summary.draft}
            </div>
            <div className="text-[11px] text-[#5C6470] mt-2 font-medium">
              Chỉ hiển thị cho quản trị viên
            </div>
          </button>

          <div className="editorial-card rounded-2xl p-4 text-left">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#646B78]">
              <span>Tổng thí sinh đăng ký</span>
              <span className="p-1.5 rounded-lg bg-[#ECF2FA] text-[#1E4D8C]">
                <UsersIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-2">
              <span className="font-editorial font-tabular text-3xl font-bold text-[#16243D] leading-none">
                {summary.totalRegistered}
              </span>
              <span className="font-tabular text-xs font-semibold text-[#8A909B]">
                / {summary.totalCapacity} chỗ
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-[#EFEAE0] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${getCapacityBarColor(
                    summary.totalCapacity > 0 ? summary.totalRegistered / summary.totalCapacity : 0
                  )}`}
                  style={{ width: `${summary.occupancyPct}%` }}
                />
              </div>
              <span className="font-tabular text-[10px] font-bold text-[#5C6470]">
                {summary.occupancyPct}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* UNIFIED FILTER & SEARCH BAR */}
      <div className="editorial-card rounded-2xl p-3.5 md:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status segmented control */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3EFE7] border border-[#E5DFD3] overflow-x-auto max-w-full">
            {(
              [
                { key: 'ALL', label: 'Tất cả', count: summary.total, dot: 'bg-[#16243D]' },
                { key: 'PUBLISHED', label: 'Công khai', count: summary.published, dot: 'bg-[#146C53]' },
                { key: 'DRAFT', label: 'Bản nháp', count: summary.draft, dot: 'bg-[#B46212]' },
                { key: 'CLOSED', label: 'Đã kết thúc', count: summary.closed, dot: 'bg-[#64748B]' },
              ] as const
            ).map((tab) => {
              const active = eventPublishFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onChangePublishFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#FFFFFF] text-[#16243D] shadow-[0_1px_3px_rgba(22,36,61,0.1)] border border-[#E5DFD3]'
                      : 'text-[#5C6470] hover:text-[#16243D] border border-transparent'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`} />
                  <span>{tab.label}</span>
                  <span
                    className={`font-tabular text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                      active ? 'bg-[#F3EFE7] text-[#16243D]' : 'text-[#8A909B]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search input */}
          <div className="relative w-full lg:w-72">
            <SearchIcon className="w-3.5 h-3.5 text-[#8A909B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên kỳ thi, địa điểm..."
              className="w-full pl-9 pr-8 py-2 bg-[#FAF8F4] border border-[#E5DFD3] focus:border-[#16243D] focus:bg-white rounded-xl text-xs font-medium text-[#16243D] placeholder:text-[#9AA0AC] outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A909B] hover:text-[#16243D] text-xs font-bold cursor-pointer"
                aria-label="Xóa tìm kiếm"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Secondary skill & format chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#EFEAE0]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A909B] mr-1">
              Kỹ năng:
            </span>
            {(
              [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'READING', label: 'Reading' },
                { key: 'LISTENING', label: 'Listening' },
                { key: 'BOTH', label: '2 Kỹ năng' },
              ] as const
            ).map((sk) => (
              <button
                key={sk.key}
                type="button"
                onClick={() => setSkillFilter(sk.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${
                  skillFilter === sk.key
                    ? 'bg-[#16243D] text-[#FAF8F4] border-[#16243D]'
                    : 'bg-[#FAF8F4] text-[#5C6470] border-[#E5DFD3] hover:border-[#C7BDA9]'
                }`}
              >
                {sk.label}
              </button>
            ))}

            <span className="w-px h-4 bg-[#E5DFD3] mx-1.5 hidden sm:inline-block" />

            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A909B] mr-1">
              Hình thức:
            </span>
            {(
              [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'ONLINE', label: 'Online' },
                { key: 'OFFLINE', label: 'Offline' },
              ] as const
            ).map((fmt) => (
              <button
                key={fmt.key}
                type="button"
                onClick={() => setFormatFilter(fmt.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${
                  formatFilter === fmt.key
                    ? 'bg-[#16243D] text-[#FAF8F4] border-[#16243D]'
                    : 'bg-[#FAF8F4] text-[#5C6470] border-[#E5DFD3] hover:border-[#C7BDA9]'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>

          {hasActiveSubFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-[11px] font-semibold text-[#A62C3B] hover:underline cursor-pointer"
            >
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* EVENTS GRID */}
      {filteredEvents.length === 0 ? (
        <div className="editorial-paper rounded-3xl border border-dashed border-[#D6CEBE] p-12 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F3EFE7] border border-[#E5DFD3] flex items-center justify-center text-[#16243D]">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <h4 className="font-editorial text-lg font-bold text-[#16243D]">
            Chưa có kỳ thi nào khớp bộ lọc
          </h4>
          <p className="text-xs text-[#646B78] max-w-md mx-auto leading-relaxed">
            Không tìm thấy đợt thi phù hợp với trạng thái, kỹ năng hoặc từ khóa bạn đang chọn. Hãy đặt lại bộ lọc hoặc tạo một kỳ thi mới.
          </p>
          <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
            {hasActiveSubFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 bg-white hover:bg-[#F3EFE7] text-[#16243D] border border-[#D8D0C0] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            )}
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 bg-[#16243D] hover:bg-[#1E3254] text-[#FAF8F4] rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>Tạo kỳ thi mới</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredEvents.map((ev) => {
            const stamp = parseDateStamp(ev.eventDate);
            const accentColor = getAccentBarColor(ev);
            const skillBadge = getSkillBadge(ev);
            const SkillIcon = skillBadge.Icon;
            const isOnline = ev.examFormat === 'ONLINE';
            const shifts = ev.shifts || [];
            const eventTotalReg = shifts.reduce((acc, s) => acc + (s.currentRegistered || 0), 0);
            const eventTotalCap = shifts.reduce((acc, s) => acc + (s.maxCapacity || 0), 0);

            const hasPdf = Boolean(ev.pdfUrl?.trim());
            const hasAudio = Boolean(ev.audioUrl?.trim());
            const hasPassage = Boolean(ev.passageText?.trim());
            const hasPublicLb = ev.isLeaderboardPublic === true;

            return (
              <article
                key={ev.id}
                className="editorial-card editorial-card-hover rounded-3xl overflow-hidden flex flex-col justify-between relative"
              >
                {/* Thin semantic accent top bar */}
                <div className="h-[3px] w-full" style={{ backgroundColor: accentColor }} />

                <div className="p-5 space-y-4 flex-1">
                  {/* Top: Calendar Stamp + Title + Badges */}
                  <div className="flex items-start gap-4">
                    {/* Editorial Calendar Stamp */}
                    <div className="w-[62px] shrink-0 rounded-2xl bg-[#FAF8F4] border border-[#E5DFD3] overflow-hidden text-center shadow-[0_1px_2px_rgba(22,36,61,0.04)]">
                      <div
                        className="text-[9px] font-bold uppercase tracking-[0.12em] text-white py-1"
                        style={{ backgroundColor: accentColor }}
                      >
                        {stamp.month}
                      </div>
                      <div className="py-1.5">
                        <div className="font-editorial font-tabular text-2xl font-bold text-[#16243D] leading-none">
                          {stamp.day}
                        </div>
                        <div className="text-[10px] font-bold text-[#7A818E] mt-1 tracking-wide">
                          {stamp.weekday}
                        </div>
                      </div>
                    </div>

                    {/* Title & Meta */}
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            ev.isPublished
                              ? 'bg-[#E9F4F0] text-[#146C53] border-[#BBDAD0]'
                              : 'bg-[#FCF2E6] text-[#9A530E] border-[#ECCBA2]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              ev.isPublished ? 'bg-[#146C53]' : 'bg-[#B46212]'
                            }`}
                          />
                          {ev.isPublished ? 'Công khai' : 'Bản nháp'}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${skillBadge.className}`}
                        >
                          <SkillIcon className="w-3 h-3" />
                          <span>{skillBadge.label}</span>
                        </span>

                        {ev.status && ev.status !== 'OPEN' && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              ev.status === 'COMPLETED'
                                ? 'bg-[#ECF2FA] text-[#1E4D8C] border-[#C3D4EC]'
                                : 'bg-[#F3EFE7] text-[#5C6470] border-[#DED6C6]'
                            }`}
                          >
                            {ev.status === 'COMPLETED' ? 'Hoàn thành' : 'Đã khóa'}
                          </span>
                        )}

                        {isOnline && typeof ev.durationMinutes === 'number' && ev.durationMinutes > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold font-tabular bg-[#FAF8F4] text-[#5C6470] border border-[#E5DFD3]">
                            <ClockIcon className="w-2.5 h-2.5" />
                            {ev.durationMinutes}p
                          </span>
                        )}
                      </div>

                      <h4 className="font-editorial text-[17px] font-bold text-[#16243D] leading-snug line-clamp-2">
                        {ev.title}
                      </h4>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#646B78] font-medium">
                        <span className="inline-flex items-center gap-1 min-w-0">
                          {isOnline ? (
                            <LaptopIcon className="w-3.5 h-3.5 text-[#8A909B] shrink-0" />
                          ) : (
                            <MapPinIcon className="w-3.5 h-3.5 text-[#8A909B] shrink-0" />
                          )}
                          <span className="truncate">{ev.location || (isOnline ? 'Phòng thi trực tuyến' : 'Chưa cập nhật')}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-tabular text-[#5C6470]">
                          <UsersIcon className="w-3.5 h-3.5 text-[#8A909B]" />
                          {eventTotalReg}/{eventTotalCap} thí sinh
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Exam Readiness Micro-Strip (ONLINE events) */}
                  {isOnline && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          hasPdf
                            ? 'bg-[#E9F4F0]/70 text-[#146C53] border-[#CBE2DA]'
                            : 'bg-[#FAF8F4] text-[#9AA0AC] border-[#EAE4D9]'
                        }`}
                      >
                        <FileTextIcon className="w-2.5 h-2.5" />
                        <span>{hasPdf ? 'Có PDF đề' : 'Chưa có PDF'}</span>
                      </span>

                      {(ev.skillType === 'LISTENING' || ev.skillType === 'BOTH') && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            hasAudio
                              ? 'bg-[#E9F4F0]/70 text-[#146C53] border-[#CBE2DA]'
                              : 'bg-[#FCF2E6] text-[#B46212] border-[#ECCBA2]'
                          }`}
                        >
                          <AudioWaveIcon className="w-2.5 h-2.5" />
                          <span>{hasAudio ? 'Có Audio' : 'Thiếu Audio'}</span>
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          hasPassage
                            ? 'bg-[#ECF2FA]/80 text-[#1E4D8C] border-[#C9D8EE]'
                            : 'bg-[#FAF8F4] text-[#9AA0AC] border-[#EAE4D9]'
                        }`}
                      >
                        <BookOpenIcon className="w-2.5 h-2.5" />
                        <span>{hasPassage ? 'Có nội dung bài' : 'Chưa nhập bài'}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          hasPublicLb
                            ? 'bg-[#FCF5E6] text-[#9A530E] border-[#E8D2A4]'
                            : 'bg-[#FAF8F4] text-[#8A909B] border-[#EAE4D9]'
                        }`}
                      >
                        <TrophyIcon className="w-2.5 h-2.5" />
                        <span>{hasPublicLb ? 'BXH công khai' : 'BXH đang ẩn'}</span>
                      </span>
                    </div>
                  )}

                  {/* Shifts Occupancy List */}
                  <div className="space-y-2 pt-2 border-t border-[#F0EBE1]">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8A909B]">
                        Ca thi ({shifts.length})
                      </span>
                      {ev.registrationDeadline && (
                        <span className="text-[10px] font-medium text-[#7A818E] font-tabular">
                          Hạn ĐK: {ev.registrationDeadline.substring(0, 16).replace('T', ' ')}
                        </span>
                      )}
                    </div>

                    {shifts.length === 0 ? (
                      <p className="text-xs text-[#9AA0AC] italic py-2">Chưa có ca thi nào được thiết lập.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {shifts.map((sh) => {
                          const cap = sh.maxCapacity ?? 0;
                          const reg = sh.currentRegistered || 0;
                          const ratio = cap > 0 ? Math.min(1, reg / cap) : 0;
                          const pct = Math.round(ratio * 100);
                          return (
                            <div
                              key={sh.id}
                              className="group flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#FAF8F4] hover:bg-[#F3EFE7] border border-[#ECE6DA] transition-colors"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-bold text-[#16243D]">
                                    {sh.shiftName}
                                  </span>
                                  <span className="font-tabular text-[10px] font-semibold text-[#646B78] px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3]">
                                    {sh.startTime} – {sh.endTime}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 max-w-[160px] h-1.5 rounded-full bg-[#E6E0D4] overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${getCapacityBarColor(ratio)}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="font-tabular text-[10px] font-bold text-[#5C6470]">
                                    {reg}/{cap}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onViewShiftStudents(sh)}
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#16243D] text-[#16243D] hover:text-white border border-[#DED6C6] hover:border-[#16243D] text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center gap-1 shrink-0"
                              >
                                <UsersIcon className="w-3 h-3" />
                                <span>Thí sinh</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Structured Footer Action Bar */}
                <div className="px-5 py-3 bg-[#FAF8F4] border-t border-[#EAE4D9] flex items-center justify-between gap-2 flex-wrap">
                  {/* Primary left group */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isOnline && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenExamConfig(ev)}
                          className="px-3 py-1.5 rounded-lg bg-[#16243D] hover:bg-[#223557] text-[#FAF8F4] text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
                          title="Soạn đề thi, bài đọc, audio & đáp án"
                        >
                          <FileEditIcon className="w-3.5 h-3.5" />
                          <span>Soạn đề</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToScoreboard(ev.id)}
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#ECF2FA] text-[#1E4D8C] border border-[#C9D8EE] text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
                          title="Mở bảng điểm thi Online của đợt thi này"
                        >
                          <BarChartIcon className="w-3.5 h-3.5" />
                          <span>Bảng điểm</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenLeaderboard(ev)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#FCF5E6] hover:bg-[#F7E8CA] text-[#9A530E] border border-[#E8D2A4] text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
                          title="Xem & điều hành Bảng Xếp Hạng"
                        >
                          <TrophyIcon className="w-3.5 h-3.5" />
                          <span>BXH</span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Secondary right group */}
                  <div className="flex items-center gap-1 ml-auto">
                    <button
                      type="button"
                      onClick={() => onTogglePublish(ev)}
                      disabled={togglingPublishEventId === ev.id}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 ${
                        ev.isPublished
                          ? 'bg-white hover:bg-[#FCF2E6] text-[#9A530E] border-[#E5DFD3] hover:border-[#ECCBA2]'
                          : 'bg-[#E9F4F0] hover:bg-[#D5ECE4] text-[#146C53] border-[#BBDAD0]'
                      }`}
                      title={ev.isPublished ? 'Tạm ẩn kỳ thi (chuyển sang Bản nháp)' : 'Công khai kỳ thi cho học viên'}
                    >
                      {ev.isPublished ? <EyeOffIcon className="w-3.5 h-3.5" /> : <EyeIcon className="w-3.5 h-3.5" />}
                      <span className="hidden sm:inline">
                        {togglingPublishEventId === ev.id ? '...' : ev.isPublished ? 'Ẩn' : 'Hiện'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicate(ev)}
                      disabled={duplicatingEventId === ev.id}
                      className="p-1.5 rounded-lg bg-white hover:bg-[#F3EFE7] text-[#5C6470] hover:text-[#16243D] border border-[#E5DFD3] transition-colors cursor-pointer disabled:opacity-50"
                      title="Nhân bản kỳ thi sang bản nháp mới"
                      aria-label="Nhân bản kỳ thi"
                    >
                      <CopyIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEdit(ev)}
                      className="p-1.5 rounded-lg bg-white hover:bg-[#ECF2FA] text-[#5C6470] hover:text-[#1E4D8C] border border-[#E5DFD3] hover:border-[#C3D4EC] transition-colors cursor-pointer"
                      title="Chỉnh sửa thông tin & ca thi"
                      aria-label="Chỉnh sửa kỳ thi"
                    >
                      <PencilIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDelete(ev.id, ev.title)}
                      className="p-1.5 rounded-lg bg-white hover:bg-[#FBECEE] text-[#7A818E] hover:text-[#A62C3B] border border-[#E5DFD3] hover:border-[#EBC3C9] transition-colors cursor-pointer"
                      title="Xóa kỳ thi"
                      aria-label="Xóa kỳ thi"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
