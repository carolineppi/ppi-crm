'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, GripVertical, CalendarDays } from 'lucide-react';
import { CalendarDaySummary } from '@/components/InstallCalendarMicroView';
import {
  getInstallTicketColorStyle,
  parseTicketMeta,
} from '@/lib/installers/ticketMeta';

export interface InstallDeptCalendarTicket {
  id: string;
  job_id: string;
  status: string;
  work_shift?: string;
  requested_install_date: string;
  confirmed_install_date: string | null;
  is_priority: boolean;
  site_access_notes?: string | null;
  ticketMeta?: {
    ticketType: 'Install' | 'Delivery' | 'Field Measurement';
    depositRequired?: boolean;
    depositPaid?: boolean;
    moveEarlierIfPossible?: boolean;
  } | null;
  estimated_duration_days?: number;
  assigned_crew?: string | null;
  job?: {
    id: string;
    job_number: string | null;
    project_name: string;
    client_company?: string | null;
    project_manager?: string | null;
    warehouse_status?: string | null;
  };
}

interface InstallDeptCalendarProps {
  tickets: InstallDeptCalendarTicket[];
  calendarSummary: Record<string, CalendarDaySummary>;
  defaultDailyLimit: number;
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  onClickTicket?: (ticketId: string) => void;
  onMoveTicket?: (ticketId: string, newDate: string) => Promise<void> | void;
  readOnly?: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatYmd(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export default function InstallDeptCalendar({
  tickets,
  calendarSummary,
  defaultDailyLimit,
  selectedDate,
  onSelectDate,
  onClickTicket,
  onMoveTicket,
  readOnly = false,
}: InstallDeptCalendarProps) {
  const todayStr = useMemo(() => {
    const now = new Date();
    return formatYmd(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const initialDate = useMemo(() => {
    if (selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      const [y, m] = selectedDate.split('-').map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, []);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [draggingTicketId, setDraggingTicketId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const ticketsByDate = useMemo(() => {
    const map: Record<string, InstallDeptCalendarTicket[]> = {};
    for (const t of tickets) {
      if (t.status === 'cancelled') continue;
      const dateStr = t.confirmed_install_date || t.requested_install_date;
      if (!dateStr) continue;
      if (!map[dateStr]) map[dateStr] = [];
      map[dateStr].push(t);
    }
    for (const dateStr of Object.keys(map)) {
      map[dateStr].sort((a, b) => {
        const aConf = a.status === 'confirmed' || a.status === 'completed' ? 0 : 1;
        const bConf = b.status === 'confirmed' || b.status === 'completed' ? 0 : 1;
        if (aConf !== bConf) return aConf - bConf;
        if (a.is_priority !== b.is_priority) return a.is_priority ? -1 : 1;
        return (a.job?.job_number || '').localeCompare(b.job?.job_number || '');
      });
    }
    return map;
  }, [tickets]);

  const cells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      list.push({ day: null, dateStr: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      list.push({ day: d, dateStr: formatYmd(viewYear, viewMonth, d) });
    }
    while (list.length % 7 !== 0) {
      list.push({ day: null, dateStr: null });
    }
    return list;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    onSelectDate(todayStr);
  };

  const handleDropOnDate = async (e: React.DragEvent, dateStr: string) => {
    e.preventDefault();
    if (readOnly || !onMoveTicket) return;
    const ticketId = e.dataTransfer.getData('text/plain') || draggingTicketId;
    setDragOverDate(null);
    setDraggingTicketId(null);
    if (!ticketId) return;
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const currentDate = ticket.confirmed_install_date || ticket.requested_install_date;
    if (currentDate === dateStr) return;
    onSelectDate(dateStr);
    await onMoveTicket(ticketId, dateStr);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Calendar Header Toolbar */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-black text-slate-900 tracking-tight min-w-[155px]">
              {monthLabel}
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goPrevMonth}
              className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <span className="text-[11px] text-slate-500 hidden xl:inline">
            {readOnly
              ? 'Read-only schedule • Shows where jobs are currently requested or confirmed'
              : 'Drag any job to reschedule • Click a job to view details & Publish to Install Calendar'}
          </span>
        </div>

        {/* Color Legend (Pale = Requested / Unconfirmed, Dark = Published / Confirmed) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10px] font-bold text-slate-700">
          {[
            { label: 'Install', pale: 'bg-emerald-100 border-emerald-300', dark: 'bg-emerald-700 border-emerald-800' },
            { label: 'Delivery', pale: 'bg-rose-100 border-rose-300', dark: 'bg-rose-700 border-rose-800' },
            { label: 'Field Meas.', pale: 'bg-slate-200 border-slate-300', dark: 'bg-slate-700 border-slate-800' },
            { label: 'Move Earlier', pale: 'bg-blue-100 border-blue-300', dark: 'bg-blue-700 border-blue-800' },
            { label: 'Deposit Req.', pale: 'bg-teal-100 border-teal-300', dark: 'bg-teal-700 border-teal-800' },
          ].map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1">
              <span className={`w-3 h-3 rounded-sm border ${item.pale}`} title="Requested (Unconfirmed)" />
              <span className={`w-3 h-3 rounded-sm border ${item.dark}`} title="Published (Confirmed)" />
              <span>{item.label}</span>
            </span>
          ))}
          <span className="text-slate-400 font-semibold">(Pale = Pending • Dark = Published)</span>
        </div>
      </div>

      {/* 7-Day Weekday Headers */}
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-100/70">
        {WEEKDAYS.map((day, idx) => (
          <div
            key={day}
            className={`px-2 py-2 text-center text-[11px] font-extrabold uppercase tracking-wider ${
              idx === 0 || idx === 6 ? 'text-slate-400' : 'text-slate-600'
            } ${idx > 0 ? 'border-l border-slate-200' : ''}`}
          >
            {day}
          </div>
        ))}
      </div>

      {/* 7-Day Month Grid */}
      <div className="grid grid-cols-7">
        {cells.map((cell, idx) => {
          const isLeftEdge = idx % 7 === 0;
          const isTopRow = idx < 7;

          if (!cell.day || !cell.dateStr) {
            return (
              <div
                key={`empty-${idx}`}
                className={`min-h-[120px] bg-slate-50/70 ${!isLeftEdge ? 'border-l border-slate-200' : ''} ${
                  !isTopRow ? 'border-t border-slate-200' : ''
                }`}
              />
            );
          }

          const dateStr = cell.dateStr;
          const dayTickets = ticketsByDate[dateStr] || [];
          const info = calendarSummary[dateStr];
          const confirmed = info?.confirmedCount ?? 0;
          const limit = info?.limit ?? defaultDailyLimit;
          const isFull = confirmed >= limit && limit > 0;
          const isSelected = selectedDate === dateStr;
          const isToday = todayStr === dateStr;
          const isDragOver = dragOverDate === dateStr;
          const isWeekend = idx % 7 === 0 || idx % 7 === 6;

          return (
            <div
              key={dateStr}
              onClick={() => onSelectDate(dateStr)}
              onDragOver={(e) => {
                if (readOnly) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverDate !== dateStr) setDragOverDate(dateStr);
              }}
              onDragLeave={() => {
                if (readOnly) return;
                if (dragOverDate === dateStr) setDragOverDate(null);
              }}
              onDrop={(e) => {
                if (readOnly) return;
                handleDropOnDate(e, dateStr);
              }}
              className={`min-h-[128px] p-1.5 flex flex-col gap-1 transition-colors cursor-pointer ${
                !isLeftEdge ? 'border-l border-slate-200' : ''
              } ${!isTopRow ? 'border-t border-slate-200' : ''} ${
                isDragOver
                  ? 'bg-indigo-50 ring-2 ring-inset ring-indigo-500'
                  : isSelected
                    ? 'bg-blue-50/40 ring-1 ring-inset ring-blue-400'
                    : isWeekend
                      ? 'bg-slate-50/60 hover:bg-slate-100/60'
                      : 'bg-white hover:bg-slate-50/70'
              }`}
            >
              {/* Day Number & Capacity */}
              <div className="flex items-center justify-between gap-1 px-0.5">
                <span
                  className={`inline-flex items-center justify-center text-xs font-extrabold leading-none ${
                    isToday
                      ? 'w-6 h-6 rounded-full bg-indigo-600 text-white shadow-xs'
                      : isWeekend
                        ? 'text-slate-400'
                        : 'text-slate-800'
                  }`}
                >
                  {cell.day}
                </span>
                <div className="flex items-center gap-1">
                  {info?.overrideNote && (
                    <span
                      className="text-[9px] text-amber-700 font-bold max-w-[60px] truncate"
                      title={info.overrideNote}
                    >
                      {info.overrideNote}
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black leading-none ${
                      isFull
                        ? 'bg-rose-100 text-rose-800'
                        : confirmed > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                    title={`${confirmed} published / ${limit} daily cap`}
                  >
                    {confirmed}/{limit}
                  </span>
                </div>
              </div>

              {/* Job Pills */}
              <div className="space-y-1 flex-1 min-w-0">
                {dayTickets.map((t) => {
                  const meta = t.ticketMeta ?? parseTicketMeta(t.site_access_notes).meta;
                  const style = getInstallTicketColorStyle(meta, t.status);
                  const jobNum = t.job?.job_number || '';
                  const projName = t.job?.project_name || 'Untitled Job';
                  const isDragging = draggingTicketId === t.id;

                  return (
                    <div
                      key={t.id}
                      draggable={!readOnly}
                      onDragStart={(e) => {
                        if (readOnly) return;
                        e.stopPropagation();
                        setDraggingTicketId(t.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', t.id);
                      }}
                      onDragEnd={() => {
                        if (readOnly) return;
                        setDraggingTicketId(null);
                        setDragOverDate(null);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDate(dateStr);
                        if (!readOnly && onClickTicket) {
                          onClickTicket(t.id);
                        }
                      }}
                      title={`${jobNum ? `[${jobNum}] ` : ''}${projName} — ${style.label} (${
                        style.isConfirmed ? 'Published' : 'Pending'
                      })${
                        !readOnly &&
                        t.confirmed_install_date &&
                        t.confirmed_install_date !== t.requested_install_date
                          ? ` • Req: ${t.requested_install_date}`
                          : ''
                      }${!readOnly && t.assigned_crew ? ` • ${t.assigned_crew}` : ''}`}
                      className={`group rounded-md border px-1.5 py-1 text-[10px] leading-tight select-none transition shadow-2xs ${
                        readOnly ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                      } ${style.pillClass} ${isDragging ? 'opacity-40 scale-95' : ''}`}
                    >
                      <div className="flex items-start gap-1 min-w-0">
                        {!readOnly && (
                          <GripVertical className="w-2.5 h-2.5 shrink-0 mt-0.5 opacity-40 group-hover:opacity-90" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-mono font-black tracking-tight truncate">
                            {jobNum || 'JOB'}
                            {t.is_priority ? ' ★' : ''}
                          </div>
                          <div className="font-semibold truncate opacity-95">
                            {projName}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
