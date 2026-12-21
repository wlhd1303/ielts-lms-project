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
  if (!ev.isPublished) return '#F59E0B'; // amber-500 — Draft
  if (ev.status === 'CLOSED' || ev.status === 'COMPLETED') return '#94A3B8'; // slate-400
  if (ev.examFormat !== 'ONLINE') return '#94A3B8'; // slate-400 — Offline
  if (ev.skillType === 'LISTENING') return '#10B981'; // emerald-500
  if (ev.skillType === 'BOTH') return '#4F46E5'; // indigo-600
  return '#2563EB'; // blue-600 — Reading
}

function getSkillBadge(ev: TestEvent) {
  if (ev.examFormat !== 'ONLINE') {
    return {
      label: 'Offline',
      className: 'bg-slate-100 text-slate-700 border-slate-200',
      Icon: BuildingIcon,
    };
  }
  if (ev.skillType === 'LISTENING') {
    return {
      label: 'Online · Listening',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: HeadphonesIcon,
    };
  }
  if (ev.skillType === 'BOTH') {
    return {
      label: 'Online · 2 Kỹ năng',
      className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      Icon: LayersIcon,
    };
  }
  return {
    label: 'Online · Reading',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
    Icon: BookOpenIcon,
  };
}

function getCapacityBarColor(ratio: number) {
  if (ratio >= 0.9) return 'bg-rose-500';
  if (ratio >= 0.65) return 'bg-amber-500';
  return 'bg-emerald-500';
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
          totalCapacity += sh.maxCapacity ?? 0;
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
    <div className="studio-scope space-y-5 animate-studio-in">
      {/* MASTHEAD & KPI STRIP */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 md:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              <span>Quản lý kỳ thi thử</span>
            </span>
            <h3 className="text-2xl font-extrabold text-slate-900 tracking-tight leading-tight">
              Điều hành Kỳ Thi Thử IELTS
            </h3>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Quản lý lịch thi, trạng thái công khai, mức độ sẵn sàng của đề thi và tỷ lệ lấp đầy từng ca thi trong một bảng điều phối thống nhất.
            </p>
          </div>

          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-600/20 transition-all active:scale-[0.98] cursor-pointer shrink-0"
          >
            <PlusIcon className="w-4 h-4" />
            <span>Tạo kỳ thi mới</span>
          </button>
        </div>

        {/* 4 Studio KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onChangePublishFilter('ALL')}
            className={`studio-card rounded-2xl p-4 text-left transition-all cursor-pointer ${
              eventPublishFilter === 'ALL' ? 'ring-2 ring-blue-500/25 border-blue-400' : 'hover:border-blue-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>Tổng số đợt thi</span>
              <span className="p-1.5 rounded-lg bg-blue-50 text-blue-600">
                <CalendarIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="font-tabular text-3xl font-extrabold text-slate-900 mt-2 leading-none">
              {summary.total}
            </div>
            <div className="text-[11px] text-slate-500 mt-2 font-medium">
              {summary.totalShifts} ca thi đang cấu hình
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangePublishFilter('PUBLISHED')}
            className={`studio-card rounded-2xl p-4 text-left transition-all cursor-pointer ${
              eventPublishFilter === 'PUBLISHED' ? 'ring-2 ring-emerald-500/25 border-emerald-400' : 'hover:border-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Đang công khai
              </span>
              <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                <EyeIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="font-tabular text-3xl font-extrabold text-emerald-600 mt-2 leading-none">
              {summary.published}
            </div>
            <div className="text-[11px] text-slate-500 mt-2 font-medium">
              Mở đăng ký & phòng thi
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangePublishFilter('DRAFT')}
            className={`studio-card rounded-2xl p-4 text-left transition-all cursor-pointer ${
              eventPublishFilter === 'DRAFT' ? 'ring-2 ring-amber-500/25 border-amber-400' : 'hover:border-amber-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-amber-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Bản nháp / Tạm ẩn
              </span>
              <span className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
                <EyeOffIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="font-tabular text-3xl font-extrabold text-amber-600 mt-2 leading-none">
              {summary.draft}
            </div>
            <div className="text-[11px] text-slate-500 mt-2 font-medium">
              Chỉ hiển thị cho quản trị viên
            </div>
          </button>

          <div className="studio-card rounded-2xl p-4 text-left">
            <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-700">
              <span>Tổng thí sinh đăng ký</span>
              <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                <UsersIcon className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-2">
              <span className="font-tabular text-3xl font-extrabold text-slate-900 leading-none">
                {summary.totalRegistered}
              </span>
              <span className="font-tabular text-xs font-semibold text-slate-400">
                / {summary.totalCapacity} chỗ
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500 bg-indigo-600"
                  style={{ width: `${summary.occupancyPct}%` }}
                />
              </div>
              <span className="font-tabular text-[10px] font-bold text-indigo-600">
                {summary.occupancyPct}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* UNIFIED FILTER & SEARCH BAR */}
      <div className="studio-card rounded-2xl p-3.5 md:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status segmented control */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70 overflow-x-auto max-w-full">
            {(
              [
                { key: 'ALL', label: 'Tất cả', count: summary.total, dot: 'bg-blue-600' },
                { key: 'PUBLISHED', label: 'Công khai', count: summary.published, dot: 'bg-emerald-500' },
                { key: 'DRAFT', label: 'Bản nháp', count: summary.draft, dot: 'bg-amber-500' },
                { key: 'CLOSED', label: 'Đã kết thúc', count: summary.closed, dot: 'bg-slate-400' },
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
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`} />
                  <span>{tab.label}</span>
                  <span
                    className={`font-tabular text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                      active ? 'bg-slate-100 text-slate-800' : 'text-slate-400'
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
            <SearchIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên kỳ thi, địa điểm..."
              className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:bg-white rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
                aria-label="Xóa tìm kiếm"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Secondary skill & format chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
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
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-200 hover:text-blue-700'
                }`}
              >
                {sk.label}
              </button>
            ))}

            <span className="w-px h-4 bg-slate-200 mx-1.5 hidden sm:inline-block" />

            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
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
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-200 hover:text-blue-700'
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
              className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* EVENTS GRID */}
      {filteredEvents.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <h4 className="text-lg font-extrabold text-slate-900">
            Chưa có kỳ thi nào khớp bộ lọc
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Không tìm thấy đợt thi phù hợp với trạng thái, kỹ năng hoặc từ khóa bạn đang chọn. Hãy đặt lại bộ lọc hoặc tạo một kỳ thi mới.
          </p>
          <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
            {hasActiveSubFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            )}
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm shadow-blue-600/20 transition-colors cursor-pointer inline-flex items-center gap-1.5"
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
            const eventTotalCap = shifts.reduce((acc, s) => acc + (s.maxCapacity ?? 0), 0);

            const hasPdf = Boolean(ev.pdfUrl?.trim());
            const hasAudio = Boolean(ev.audioUrl?.trim());
            const hasPassage = Boolean(ev.passageText?.trim());
            const hasPublicLb = ev.isLeaderboardPublic === true;

            return (
              <article
                key={ev.id}
                className="studio-card studio-card-hover rounded-3xl overflow-hidden flex flex-col justify-between relative"
              >
                {/* Thin semantic accent top bar */}
                <div className="h-[3px] w-full" style={{ backgroundColor: accentColor }} />

                <div className="p-5 space-y-4 flex-1">
                  {/* Top: Calendar Stamp + Title + Badges */}
                  <div className="flex items-start gap-4">
                    {/* Two-tone Calendar Pill */}
                    <div className="w-[62px] shrink-0 rounded-2xl bg-slate-50 border border-slate-200 overflow-hidden text-center shadow-2xs">
                      <div
                        className="text-[9px] font-bold uppercase tracking-[0.12em] text-white py-1"
                        style={{ backgroundColor: accentColor }}
                      >
                        {stamp.month}
                      </div>
                      <div className="py-1.5">
                        <div className="font-tabular text-2xl font-extrabold text-slate-900 leading-none">
                          {stamp.day}
                        </div>
                        <div className="text-[10px] font-bold text-slate-500 mt-1 tracking-wide">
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
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              ev.isPublished ? 'bg-emerald-500' : 'bg-amber-500'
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
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {ev.status === 'COMPLETED' ? 'Hoàn thành' : 'Đã khóa'}
                          </span>
                        )}

                        {isOnline && typeof ev.durationMinutes === 'number' && ev.durationMinutes > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold font-tabular bg-slate-50 text-slate-600 border border-slate-200">
                            <ClockIcon className="w-2.5 h-2.5" />
                            {ev.durationMinutes}p
                          </span>
                        )}
                      </div>

                      <h4 className="text-[17px] font-extrabold text-slate-900 leading-snug line-clamp-2">
                        {ev.title}
                      </h4>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-medium">
                        <span className="inline-flex items-center gap-1 min-w-0">
                          {isOnline ? (
                            <LaptopIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <MapPinIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className="truncate">{ev.location || (isOnline ? 'Phòng thi trực tuyến' : 'Chưa cập nhật')}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-tabular text-slate-600">
                          <UsersIcon className="w-3.5 h-3.5 text-slate-400" />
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
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        <FileTextIcon className="w-2.5 h-2.5" />
                        <span>{hasPdf ? 'Có PDF đề' : 'Chưa có PDF'}</span>
                      </span>

                      {(ev.skillType === 'LISTENING' || ev.skillType === 'BOTH') && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            hasAudio
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          <AudioWaveIcon className="w-2.5 h-2.5" />
                          <span>{hasAudio ? 'Có Audio' : 'Thiếu Audio'}</span>
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          hasPassage
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        <BookOpenIcon className="w-2.5 h-2.5" />
                        <span>{hasPassage ? 'Có nội dung bài' : 'Chưa nhập bài'}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          hasPublicLb
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        <TrophyIcon className="w-2.5 h-2.5" />
                        <span>{hasPublicLb ? 'BXH công khai' : 'BXH đang ẩn'}</span>
                      </span>
                    </div>
                  )}

                  {/* Shifts Occupancy List */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                        Ca thi ({shifts.length})
                      </span>
                      {ev.registrationDeadline && (
                        <span className="text-[10px] font-medium text-slate-500 font-tabular">
                          Hạn ĐK: {ev.registrationDeadline.substring(0, 16).replace('T', ' ')}
                        </span>
                      )}
                    </div>

                    {shifts.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-2">Chưa có ca thi nào được thiết lập.</p>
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
                              className="group flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-slate-50/80 hover:bg-blue-50/50 border border-slate-200/70 transition-colors"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-bold text-slate-900">
                                    {sh.shiftName}
                                  </span>
                                  <span className="font-tabular text-[10px] font-semibold text-slate-600 px-1.5 py-0.5 rounded bg-white border border-slate-200">
                                    {sh.startTime} – {sh.endTime}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 max-w-[160px] h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${getCapacityBarColor(ratio)}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="font-tabular text-[10px] font-bold text-slate-600">
                                    {reg}/{cap}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onViewShiftStudents(sh)}
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-600 text-slate-700 hover:text-white border border-slate-200 hover:border-blue-600 text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center gap-1 shrink-0"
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
                <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-200/70 flex items-center justify-between gap-2 flex-wrap">
                  {/* Primary left group */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isOnline && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenExamConfig(ev)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
                          title="Soạn đề thi, bài đọc, audio & đáp án"
                        >
                          <FileEditIcon className="w-3.5 h-3.5" />
                          <span>Soạn đề</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToScoreboard(ev.id)}
                          className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
                          title="Mở bảng điểm thi Online của đợt thi này"
                        >
                          <BarChartIcon className="w-3.5 h-3.5" />
                          <span>Bảng điểm</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenLeaderboard(ev)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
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
                          ? 'bg-white hover:bg-amber-50 text-amber-700 border-slate-200 hover:border-amber-200'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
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
                      className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                      title="Nhân bản kỳ thi sang bản nháp mới"
                      aria-label="Nhân bản kỳ thi"
                    >
                      <CopyIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEdit(ev)}
                      className="p-1.5 rounded-lg bg-white hover:bg-blue-50 text-slate-500 hover:text-blue-600 border border-slate-200 hover:border-blue-200 transition-colors cursor-pointer"
                      title="Chỉnh sửa thông tin & ca thi"
                      aria-label="Chỉnh sửa kỳ thi"
                    >
                      <PencilIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDelete(ev.id, ev.title)}
                      className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 hover:border-rose-200 transition-colors cursor-pointer"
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
