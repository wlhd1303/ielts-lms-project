import React, { useMemo, useState } from 'react';
import type { TestEvent, TestEventRegistration } from '../../../services/bookingService';
import {
  AwardIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  EyeIcon,
  FileEditIcon,
  RefreshIcon,
  RotateCcwIcon,
  SearchIcon,
  TrophyIcon,
  UsersIcon,
} from './ExamIcons';

interface OnlineExamScoreboardSectionProps {
  adminEvents: TestEvent[];
  selectedExamEventId: number | '';
  onSelectExamEventId: (id: number) => void;
  registrations: TestEventRegistration[];
  loadingRegistrations: boolean;
  resettingRegId: number | null;
  onRefresh: () => void;
  onOpenEditEvent: (ev: TestEvent) => void;
  onOpenLeaderboard: (ev: TestEvent) => void;
  onOpenExamConfig: (ev: TestEvent) => void;
  onViewDetail: (regId: number) => void;
  onResetStudent: (regId: number, fullName: string) => void;
  onOpenScoreStudent: (reg: TestEventRegistration) => void;
}

const AVATAR_TONES = [
  'bg-blue-600 text-white',
  'bg-emerald-700 text-white',
  'bg-indigo-600 text-white',
  'bg-violet-600 text-white',
  'bg-amber-400 text-slate-900',
  'bg-cyan-700 text-white',
];

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

function getAvatarTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function getBandTierBadge(score: number): string {
  if (score >= 8.0) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (score >= 7.0) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (score >= 6.0) return 'bg-sky-50 text-sky-700 border-sky-200';
  if (score >= 5.0) return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function isSubmittedReg(r: TestEventRegistration): boolean {
  return r.status === 'ATTENDED' || r.status === 'SUBMITTED' || Boolean(r.examSubmittedAt);
}

export default function OnlineExamScoreboardSection({
  adminEvents,
  selectedExamEventId,
  onSelectExamEventId,
  registrations,
  loadingRegistrations,
  resettingRegId,
  onRefresh,
  onOpenEditEvent,
  onOpenLeaderboard,
  onOpenExamConfig,
  onViewDetail,
  onResetStudent,
  onOpenScoreStudent,
}: OnlineExamScoreboardSectionProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [shiftFilter, setShiftFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUBMITTED' | 'IN_PROGRESS' | 'REGISTERED' | 'CANCELLED'>('ALL');

  const currentEvent = useMemo(
    () => (selectedExamEventId ? adminEvents.find((e) => e.id === Number(selectedExamEventId)) : undefined),
    [adminEvents, selectedExamEventId]
  );

  const quickOnlineEvents = useMemo(() => {
    const online = adminEvents.filter((e) => e.examFormat === 'ONLINE');
    const source = online.length > 0 ? online : adminEvents;
    return source.slice(0, 4);
  }, [adminEvents]);

  const shiftOptions = useMemo(() => {
    const map = new Map<string, string>();
    (currentEvent?.shifts || []).forEach((s) => {
      if (s.shiftName) map.set(String(s.id), s.shiftName);
    });
    registrations.forEach((r) => {
      if (r.shift?.id && r.shift?.shiftName) {
        map.set(String(r.shift.id), r.shift.shiftName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [currentEvent, registrations]);

  const metrics = useMemo(() => {
    const total = registrations.length;
    const submittedList = registrations.filter(isSubmittedReg);
    const submitted = submittedList.length;
    const inProgress = registrations.filter((r) => r.status === 'IN_PROGRESS').length;
    const cancelled = registrations.filter((r) => r.status === 'CANCELLED').length;
    const registered = total - submitted - inProgress - cancelled;

    const scoredList = submittedList
      .map((r) => {
        if (typeof r.overallScore === 'number' && Number.isFinite(r.overallScore)) return r.overallScore;
        if (typeof r.scoreReading === 'number' && Number.isFinite(r.scoreReading)) return r.scoreReading;
        if (typeof r.scoreListening === 'number' && Number.isFinite(r.scoreListening)) return r.scoreListening;
        return null;
      })
      .filter((v): v is number => v !== null);

    const avgScore =
      scoredList.length > 0
        ? (scoredList.reduce((acc, v) => acc + v, 0) / scoredList.length).toFixed(1)
        : '—';
    const maxScore =
      scoredList.length > 0 ? Math.max(...scoredList).toFixed(1) : '—';
    const completionPct = total > 0 ? Math.round((submitted / total) * 100) : 0;

    // Band Distribution (5 IELTS Tiers)
    const buckets = [
      { label: '< 5.0', count: 0, color: 'bg-rose-500' },
      { label: '5.0–5.5', count: 0, color: 'bg-amber-500' },
      { label: '6.0–6.5', count: 0, color: 'bg-sky-500' },
      { label: '7.0–7.5', count: 0, color: 'bg-emerald-500' },
      { label: '8.0+', count: 0, color: 'bg-indigo-600' },
    ];
    scoredList.forEach((s) => {
      if (s < 5.0) buckets[0].count++;
      else if (s < 6.0) buckets[1].count++;
      else if (s < 7.0) buckets[2].count++;
      else if (s < 8.0) buckets[3].count++;
      else buckets[4].count++;
    });
    const maxBucket = Math.max(1, ...buckets.map((b) => b.count));

    return {
      total,
      submitted,
      inProgress,
      registered: Math.max(0, registered),
      cancelled,
      avgScore,
      maxScore,
      completionPct,
      scoredCount: scoredList.length,
      buckets,
      maxBucket,
    };
  }, [registrations]);

  const filteredRegistrations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registrations.filter((reg) => {
      if (shiftFilter !== 'ALL' && String(reg.shift?.id || '') !== shiftFilter) return false;

      if (statusFilter === 'SUBMITTED' && !isSubmittedReg(reg)) return false;
      if (statusFilter === 'IN_PROGRESS' && reg.status !== 'IN_PROGRESS') return false;
      if (statusFilter === 'CANCELLED' && reg.status !== 'CANCELLED') return false;
      if (
        statusFilter === 'REGISTERED' &&
        (isSubmittedReg(reg) || reg.status === 'IN_PROGRESS' || reg.status === 'CANCELLED')
      ) {
        return false;
      }

      if (q) {
        const hay = `${reg.fullName || ''} ${reg.email || ''} ${reg.phone || ''} ${reg.shift?.shiftName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [registrations, shiftFilter, statusFilter, searchTerm]);

  const handleSelectEvent = (id: number) => {
    setShiftFilter('ALL');
    setStatusFilter('ALL');
    setSearchTerm('');
    onSelectExamEventId(id);
  };

  return (
    <div className="studio-scope space-y-5 animate-studio-in">
      {/* SELECTOR & COMMAND BAR */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 md:p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="space-y-2.5 flex-1 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
              <span>Bảng điểm & Chấm thi</span>
            </span>
            <h3 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Thi Online & Bảng Điểm Thí Sinh
            </h3>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={selectedExamEventId}
                onChange={(e) => handleSelectEvent(Number(e.target.value))}
                className="px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 rounded-xl text-xs font-bold text-slate-900 outline-none min-w-[260px] max-w-full cursor-pointer transition-all"
              >
                <option value="" disabled>
                  -- Chọn kỳ thi để xem bảng điểm --
                </option>
                {adminEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.examFormat || 'OFFLINE'} · {ev.eventDate})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onRefresh}
                disabled={!selectedExamEventId || loadingRegistrations}
                className="p-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-600 hover:text-blue-600 border border-slate-200 transition-colors cursor-pointer disabled:opacity-40"
                title="Tải lại bảng điểm"
                aria-label="Tải lại bảng điểm"
              >
                <RefreshIcon className={`w-4 h-4 ${loadingRegistrations ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {currentEvent && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenEditEvent(currentEvent)}
                className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span>Đổi lịch thi</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenLeaderboard(currentEvent)}
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-bold shadow-sm shadow-amber-400/25 transition-all active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5"
              >
                <TrophyIcon className="w-3.5 h-3.5" />
                <span>Điều hành BXH</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenExamConfig(currentEvent)}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm shadow-blue-600/25 transition-all active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5"
              >
                <FileEditIcon className="w-3.5 h-3.5" />
                <span>Soạn / Cấu hình đề</span>
              </button>
            </div>
          )}
        </div>

        {/* Quick-select event pills */}
        {quickOnlineEvents.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Chuyển nhanh:
            </span>
            {quickOnlineEvents.map((ev) => {
              const active = Number(selectedExamEventId) === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => handleSelectEvent(ev.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border max-w-[220px] truncate ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-200 hover:text-blue-700'
                  }`}
                  title={ev.title}
                >
                  {ev.title}
                </button>
              );
            })}
          </div>
        )}

        {/* Selected event metadata bar */}
        {currentEvent && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
              Ngày thi: <strong className="font-tabular text-slate-800">{currentEvent.eventDate}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <AwardIcon className="w-3.5 h-3.5 text-slate-400" />
              Kỹ năng: <strong className="text-slate-800">{currentEvent.skillType || 'READING'}</strong>
            </span>
            {typeof currentEvent.durationMinutes === 'number' && currentEvent.durationMinutes > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <ClockIcon className="w-3.5 h-3.5 text-slate-400" />
                Thời lượng: <strong className="font-tabular text-slate-800">{currentEvent.durationMinutes} phút</strong>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  currentEvent.isPublished ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {currentEvent.isPublished ? 'Đang công khai' : 'Đang tạm ẩn (Nháp)'}
            </span>
          </div>
        )}
      </div>

      {/* MAIN BODY */}
      {!selectedExamEventId ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-14 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <TrophyIcon className="w-6 h-6" />
          </div>
          <h4 className="text-lg font-extrabold text-slate-900">
            Chọn một kỳ thi để bắt đầu theo dõi
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Xem phân bố điểm Band IELTS, trạng thái làm bài theo thời gian thực và chi tiết từng câu trả lời của thí sinh.
          </p>
        </div>
      ) : (
        <>
          {/* KPI + BAND DISTRIBUTION BENTO ROW */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* 4 KPI cards (7 cols on xl) */}
            <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div className="studio-card rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>Đăng ký</span>
                  <UsersIcon className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <div className="font-tabular text-3xl font-extrabold text-slate-900 mt-2 leading-none">
                  {metrics.total}
                </div>
                <div className="text-[10px] font-medium text-slate-500 mt-2">
                  {metrics.registered} chưa vào thi
                </div>
              </div>

              <div className="studio-card rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between text-[11px] font-semibold text-amber-700">
                  <span>Đang làm bài</span>
                  <span
                    className={`w-2 h-2 rounded-full bg-amber-500 ${
                      metrics.inProgress > 0 ? 'animate-pulse' : 'opacity-40'
                    }`}
                  />
                </div>
                <div className="font-tabular text-3xl font-extrabold text-amber-600 mt-2 leading-none">
                  {metrics.inProgress}
                </div>
                <div className="text-[10px] font-medium text-slate-500 mt-2">
                  Phiên thi đang mở
                </div>
              </div>

              <div className="studio-card rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700">
                  <span>Đã nộp bài</span>
                  <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
                </div>
                <div className="font-tabular text-3xl font-extrabold text-emerald-600 mt-2 leading-none">
                  {metrics.submitted}
                </div>
                <div className="text-[10px] font-bold font-tabular text-emerald-600/80 mt-2">
                  {metrics.completionPct}% hoàn thành
                </div>
              </div>

              <div className="rounded-2xl p-4 bg-blue-600 bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex flex-col justify-between shadow-lg shadow-blue-600/20">
                <div className="flex items-center justify-between text-[11px] font-semibold text-blue-100">
                  <span>Band TB</span>
                  <AwardIcon className="w-3.5 h-3.5 text-amber-300" />
                </div>
                <div className="font-tabular text-3xl font-extrabold text-white mt-2 leading-none">
                  {metrics.avgScore}
                </div>
                <div className="text-[10px] font-medium text-blue-100 mt-2 font-tabular">
                  Cao nhất: <strong className="text-white">{metrics.maxScore}</strong>
                </div>
              </div>
            </div>

            {/* Band Score Distribution Chart (5 cols on xl) */}
            <div className="xl:col-span-5 studio-card rounded-2xl p-4 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-900 block">
                    Phổ điểm Band IELTS
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Phân bổ theo {metrics.scoredCount} bài đã có điểm
                  </span>
                </div>
                <span className="font-tabular text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-slate-600">
                  5 nhóm
                </span>
              </div>

              <div className="space-y-1.5">
                {metrics.buckets.map((bucket) => {
                  const widthPct = metrics.scoredCount > 0 ? Math.round((bucket.count / metrics.maxBucket) * 100) : 0;
                  return (
                    <div key={bucket.label} className="flex items-center gap-2.5 text-[11px]">
                      <span className="font-tabular font-bold text-slate-600 w-14 shrink-0">
                        {bucket.label}
                      </span>
                      <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${bucket.color}`}
                          style={{ width: `${bucket.count > 0 ? Math.max(8, widthPct) : 0}%` }}
                        />
                      </div>
                      <span className="font-tabular font-bold text-slate-900 w-6 text-right shrink-0">
                        {bucket.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* FILTERABLE SCOREBOARD TABLE */}
          <div className="studio-card rounded-3xl overflow-hidden">
            {/* Table Toolbar */}
            <div className="p-4 md:px-6 bg-slate-50/70 border-b border-slate-200/80 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h4 className="text-lg font-extrabold text-slate-900">
                    Danh sách điểm thí sinh{' '}
                    <span className="font-tabular text-sm font-semibold text-slate-400">
                      ({filteredRegistrations.length}/{registrations.length})
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Đối chiếu số câu đúng, Band Score quy đổi và điều phối thi lại cho từng thí sinh.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {shiftOptions.length > 0 && (
                    <select
                      value={shiftFilter}
                      onChange={(e) => setShiftFilter(e.target.value)}
                      className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 cursor-pointer"
                    >
                      <option value="ALL">Tất cả ca thi</option>
                      {shiftOptions.map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="relative">
                    <SearchIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Tìm tên, email, SĐT..."
                      className="pl-8 pr-7 py-1.5 bg-white border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none w-52 transition-all"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Status Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'ALL', label: 'Tất cả', count: metrics.total },
                    { key: 'SUBMITTED', label: 'Đã nộp bài', count: metrics.submitted },
                    { key: 'IN_PROGRESS', label: 'Đang làm bài', count: metrics.inProgress },
                    { key: 'REGISTERED', label: 'Chưa vào thi', count: metrics.registered },
                    { key: 'CANCELLED', label: 'Đã hủy', count: metrics.cancelled },
                  ] as const
                ).map((pill) => {
                  const active = statusFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setStatusFilter(pill.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-blue-200 hover:text-blue-700'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`font-tabular text-[10px] ${
                          active ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Table Content */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-500 uppercase text-[10px] font-bold tracking-[0.08em] border-b border-slate-200/80">
                    <th className="py-3 px-4 md:pl-6">Thí sinh</th>
                    <th className="py-3 px-3">Ca thi</th>
                    <th className="py-3 px-3">Trạng thái</th>
                    <th className="py-3 px-3 text-center">Listening</th>
                    <th className="py-3 px-3 text-center">Reading</th>
                    <th className="py-3 px-3 text-center">Overall</th>
                    <th className="py-3 px-3">Thời gian nộp</th>
                    <th className="py-3 px-4 md:pr-6 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingRegistrations ? (
                    <tr>
                      <td colSpan={8} className="py-14 text-center">
                        <div className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-500">
                          <span className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                          Đang tải bảng điểm thí sinh...
                        </div>
                      </td>
                    </tr>
                  ) : filteredRegistrations.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                        {registrations.length === 0
                          ? 'Chưa có thí sinh nào đăng ký tham gia kỳ thi này.'
                          : 'Không có thí sinh nào khớp với bộ lọc hiện tại.'}
                      </td>
                    </tr>
                  ) : (
                    filteredRegistrations.map((reg) => {
                      const submitted = isSubmittedReg(reg);
                      const inProgress = reg.status === 'IN_PROGRESS';
                      const cancelled = reg.status === 'CANCELLED';

                      return (
                        <tr
                          key={reg.id}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-3.5 px-4 md:pl-6">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0 shadow-2xs ${getAvatarTone(
                                  reg.fullName || 'U'
                                )}`}
                              >
                                {getInitials(reg.fullName || 'U')}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">
                                  {reg.fullName}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {reg.email || reg.phone || '(Không có liên hệ)'}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-semibold text-slate-800 text-[11px]">
                              {reg.shift?.shiftName || '—'}
                            </span>
                            {reg.shift?.startTime && (
                              <span className="font-tabular text-[10px] text-slate-400 block mt-0.5">
                                {reg.shift.startTime} – {reg.shift.endTime}
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-3">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                submitted
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : inProgress
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : cancelled
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  submitted
                                    ? 'bg-emerald-500'
                                    : inProgress
                                    ? 'bg-amber-500 animate-pulse'
                                    : cancelled
                                    ? 'bg-rose-500'
                                    : 'bg-slate-400'
                                }`}
                              />
                              {submitted
                                ? 'Đã nộp bài'
                                : inProgress
                                ? 'Đang làm bài'
                                : cancelled
                                ? 'Đã hủy'
                                : 'Chưa vào thi'}
                            </span>
                          </td>

                          <td className="py-3.5 px-3 text-center">
                            {reg.scoreListening !== null && reg.scoreListening !== undefined ? (
                              <div>
                                <span className="font-tabular font-bold text-emerald-600 text-sm">
                                  {reg.scoreListening.toFixed(1)}
                                </span>
                                <span className="font-tabular text-[10px] text-slate-400 block">
                                  {reg.listeningCorrectCount || 0}/40
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 text-center">
                            {reg.scoreReading !== null && reg.scoreReading !== undefined ? (
                              <div>
                                <span className="font-tabular font-bold text-blue-600 text-sm">
                                  {reg.scoreReading.toFixed(1)}
                                </span>
                                <span className="font-tabular text-[10px] text-slate-400 block">
                                  {reg.readingCorrectCount || 0}/40
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 text-center">
                            {reg.overallScore !== null && reg.overallScore !== undefined ? (
                              <span
                                className={`inline-block font-tabular font-extrabold text-sm px-2.5 py-0.5 rounded-lg border ${getBandTierBadge(
                                  reg.overallScore
                                )}`}
                              >
                                {reg.overallScore.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 font-tabular text-[11px] text-slate-500 whitespace-nowrap">
                            {reg.examSubmittedAt
                              ? new Date(reg.examSubmittedAt).toLocaleString('vi-VN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  day: '2-digit',
                                  month: '2-digit',
                                })
                              : '—'}
                          </td>

                          <td className="py-3.5 px-4 md:pr-6 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {reg.studentAnswers && (
                                <button
                                  type="button"
                                  onClick={() => onViewDetail(reg.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-semibold transition-colors cursor-pointer text-[11px] inline-flex items-center gap-1"
                                  title="Xem chi tiết bài làm 40 câu"
                                >
                                  <EyeIcon className="w-3 h-3" />
                                  <span>Xem bài</span>
                                </button>
                              )}
                              {!cancelled && (
                                <button
                                  type="button"
                                  disabled={resettingRegId === reg.id}
                                  onClick={() => onResetStudent(reg.id, reg.fullName)}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-semibold transition-colors cursor-pointer text-[11px] inline-flex items-center gap-1 disabled:opacity-50"
                                  title="Cho thí sinh thi lại từ đầu"
                                >
                                  <RotateCcwIcon className="w-3 h-3" />
                                  <span>{resettingRegId === reg.id ? '...' : 'Thi lại'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenScoreStudent(reg)}
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold transition-colors cursor-pointer text-[11px]"
                                title="Sửa điểm hoặc thêm nhận xét"
                              >
                                Chấm điểm
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
