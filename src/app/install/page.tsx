'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarCheck2,
  RefreshCw,
  Search,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sun,
  Moon,
  MapPin,
  Phone,
  Building2,
  UserCheck,
  Inbox,
  Users,
  Briefcase,
  SlidersHorizontal,
  ExternalLink,
  CalendarDays,
  Trash2,
  X,
} from 'lucide-react';
import { CalendarDaySummary } from '@/components/InstallCalendarMicroView';
import InstallDeptCalendar, {
  InstallDeptCalendarTicket,
} from '@/components/InstallDeptCalendar';
import InstallTicketModal from '@/components/InstallTicketModal';
import {
  InstallerRecord,
  getInstallerAvailabilityForDate,
  shiftMatches,
} from '@/lib/installers/availability';
import { getWarehouseStatusMeta } from '@/lib/warehouse/helpers';
import {
  getInstallTicketColorStyle,
  parseTicketMeta,
  TICKET_TYPE_BADGE,
  TicketType,
} from '@/lib/installers/ticketMeta';

interface InstallTicketRow {
  id: string;
  job_id: string;
  status: string;
  material_eta: string | null;
  site_available_range: string | null;
  site_open_days: string[] | null;
  work_shift: string;
  requested_install_date: string;
  confirmed_install_date: string | null;
  is_priority: boolean;
  priority_reason: string | null;
  site_access_notes: string | null;
  estimated_duration_days: number;
  crew_size_needed: number | null;
  submitted_by: string | null;
  submitted_at: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  install_dept_notes: string | null;
  assigned_crew: string | null;
  assigned_installer_ids?: string[] | null;
  job?: {
    id: string;
    job_number: string | null;
    project_name: string;
    client_name: string | null;
    client_company: string | null;
    client_phone: string | null;
    client_email: string | null;
    address_street: string | null;
    address_city: string | null;
    address_state: string | null;
    address_zip: string | null;
    project_manager: string | null;
    warehouse_status?: string | null;
    warehouse_location?: string | null;
  };
}

export default function InstallDepartmentDashboardPage() {
  const [tickets, setTickets] = useState<InstallTicketRow[]>([]);
  const [calendarTickets, setCalendarTickets] = useState<InstallDeptCalendarTicket[]>([]);
  const [canManageInstall, setCanManageInstall] = useState<boolean>(false);
  const [roleLoaded, setRoleLoaded] = useState<boolean>(false);
  const [installers, setInstallers] = useState<InstallerRecord[]>([]);
  const [calendarSummary, setCalendarSummary] = useState<
    Record<string, CalendarDaySummary>
  >({});
  const [defaultDailyLimit, setDefaultDailyLimit] = useState<number>(3);
  const [limitInput, setLimitInput] = useState<string>('3');
  const [isSavingLimit, setIsSavingLimit] = useState(false);

  const [selectedCalDate, setSelectedCalDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [overrideLimitInput, setOverrideLimitInput] = useState<string>('');
  const [overrideNoteInput, setOverrideNoteInput] = useState<string>('');
  const [isSavingOverride, setIsSavingOverride] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pending' | 'priority' | 'confirmed' | 'all'>(
    'pending'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Per-ticket draft confirmation state
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        confirmedDate: string;
        assignedCrew: string;
        installDeptNotes: string;
        assignedInstallerIds: string[];
      }
    >
  >({});
  const [savingTicketId, setSavingTicketId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [activeModalTicketId, setActiveModalTicketId] = useState<string | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [meRes, ticketsRes] = await Promise.all([
        fetch('/api/me'),
        fetch('/api/install-tickets'),
      ]);
      const meData = await meRes.json().catch(() => ({}));
      const roles: string[] = Array.isArray(meData?.profile?.roles) ? meData.profile.roles : [];
      const isManager = roles.includes('admin') || roles.includes('install_coordinator');
      setCanManageInstall(isManager);
      setRoleLoaded(true);

      const data = await ticketsRes.json();

      if (isManager) {
        const installersRes = await fetch('/api/installers');
        const instData = await installersRes.json().catch(() => ({}));
        if (installersRes.ok) {
          setInstallers(instData.installers || []);
        }
      } else {
        setInstallers([]);
      }

      if (ticketsRes.ok) {
        const list: InstallTicketRow[] = data.tickets || [];
        setTickets(list);
        setCalendarTickets(Array.isArray(data.calendarTickets) ? data.calendarTickets : []);
        setCalendarSummary(data.calendarSummary || {});
        const limit = data.defaultDailyLimit ?? 3;
        setDefaultDailyLimit(limit);
        setLimitInput(String(limit));

        if (isManager) {
          // Seed drafts
          const nextDrafts: Record<
            string,
            {
              confirmedDate: string;
              assignedCrew: string;
              installDeptNotes: string;
              assignedInstallerIds: string[];
            }
          > = {};
          for (const t of list) {
            nextDrafts[t.id] = {
              confirmedDate: t.confirmed_install_date || t.requested_install_date || '',
              assignedCrew: t.assigned_crew || '',
              installDeptNotes: t.install_dept_notes || '',
              assignedInstallerIds: Array.isArray(t.assigned_installer_ids)
                ? t.assigned_installer_ids
                : [],
            };
          }
          setDrafts(nextDrafts);
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const info = calendarSummary[selectedCalDate];
    setOverrideLimitInput(info ? String(info.limit) : String(defaultDailyLimit));
    setOverrideNoteInput(info?.overrideNote || '');
  }, [selectedCalDate, calendarSummary, defaultDailyLimit]);

  const handleSaveDefaultLimit = async () => {
    setIsSavingLimit(true);
    try {
      const res = await fetch('/api/install-calendar/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultDailyLimit: Number(limitInput) || 3 }),
      });
      if (res.ok) {
        setFeedbackMsg('Default daily job limit updated.');
        setTimeout(() => setFeedbackMsg(null), 2500);
        await loadData();
      }
    } finally {
      setIsSavingLimit(false);
    }
  };

  const handleSaveDayOverride = async (removeOverride = false) => {
    if (!selectedCalDate) return;
    setIsSavingOverride(true);
    try {
      const res = await fetch('/api/install-calendar/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          overrideDate: selectedCalDate,
          maxJobs: Number(overrideLimitInput),
          note: overrideNoteInput,
          removeOverride,
        }),
      });
      if (res.ok) {
        setFeedbackMsg(
          removeOverride
            ? `Removed custom override for ${selectedCalDate}.`
            : `Updated capacity for ${selectedCalDate}.`
        );
        setTimeout(() => setFeedbackMsg(null), 2500);
        await loadData();
      }
    } finally {
      setIsSavingOverride(false);
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    nextStatus: 'confirmed' | 'completed' | 'cancelled' | 'pending'
  ) => {
    const draft = drafts[ticketId];
    setSavingTicketId(ticketId);
    try {
      const res = await fetch(`/api/install-tickets/${ticketId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          confirmedInstallDate:
            nextStatus === 'confirmed' || nextStatus === 'completed'
              ? draft?.confirmedDate || null
              : null,
          assignedCrew: draft?.assignedCrew || null,
          assignedInstallerIds: draft?.assignedInstallerIds || [],
          installDeptNotes: draft?.installDeptNotes || null,
          confirmedBy: nextStatus === 'confirmed' ? 'Install Dept' : undefined,
        }),
      });
      if (res.ok) {
        setFeedbackMsg(
          nextStatus === 'confirmed'
            ? `Install confirmed for ${draft?.confirmedDate || 'selected date'}!`
            : `Ticket marked as ${nextStatus}.`
        );
        setTimeout(() => setFeedbackMsg(null), 3000);
        await loadData();
      }
    } finally {
      setSavingTicketId(null);
    }
  };

  const handleDeleteTicket = async (ticket: { id: string; requested_install_date: string; job?: { project_name?: string } }) => {
    const label = ticket.job?.project_name || 'this ticket';
    if (!confirm(`Delete ticket for "${label}" (${ticket.requested_install_date})?`)) return;
    setSavingTicketId(ticket.id);
    try {
      const res = await fetch(`/api/install-tickets/${ticket.id}`, { method: 'DELETE' });
      if (res.ok) {
        if (activeModalTicketId === ticket.id) setActiveModalTicketId(null);
        setFeedbackMsg(`Ticket for "${label}" deleted.`);
        setTimeout(() => setFeedbackMsg(null), 3000);
        await loadData();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Failed to delete ticket.');
      }
    } finally {
      setSavingTicketId(null);
    }
  };

  const handleMoveTicket = async (ticketId: string, newDate: string) => {
    const target = tickets.find((t) => t.id === ticketId);
    if (!target) return;

    // Optimistic update: keep originally requested_install_date intact and only move confirmed_install_date
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId ? { ...t, confirmed_install_date: newDate } : t
      )
    );

    setSavingTicketId(ticketId);
    try {
      const res = await fetch(`/api/install-tickets/${ticketId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: target.status,
          confirmedInstallDate: newDate,
        }),
      });
      if (res.ok) {
        setFeedbackMsg(
          `Scheduled ${target.job?.job_number || target.job?.project_name || 'job'} for ${newDate} (requested: ${target.requested_install_date}).`
        );
        setTimeout(() => setFeedbackMsg(null), 3000);
        await loadData();
      } else {
        await loadData();
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Failed to reschedule ticket.');
      }
    } finally {
      setSavingTicketId(null);
    }
  };

  const handleSaveTicketModal = async (payload: {
    ticketId: string;
    scheduledDate: string;
    publishToCalendar: boolean;
    assignedCrew: string;
    assignedInstallerIds: string[];
    installDeptNotes: string;
    depositRequired: boolean;
    depositPaid: boolean;
    moveEarlierIfPossible: boolean;
    ticketType: TicketType;
  }) => {
    const nextStatus = payload.publishToCalendar ? 'confirmed' : 'pending';
    setSavingTicketId(payload.ticketId);
    try {
      const res = await fetch(`/api/install-tickets/${payload.ticketId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          confirmedInstallDate: payload.scheduledDate || null,
          assignedCrew: payload.assignedCrew || null,
          assignedInstallerIds: payload.assignedInstallerIds || [],
          installDeptNotes: payload.installDeptNotes || null,
          confirmedBy: payload.publishToCalendar ? 'Install Dept' : undefined,
          ticketMetaUpdates: {
            ticketType: payload.ticketType,
            depositRequired: payload.depositRequired,
            depositPaid: payload.depositPaid,
            moveEarlierIfPossible: payload.moveEarlierIfPossible,
          },
        }),
      });
      if (res.ok) {
        setFeedbackMsg(
          payload.publishToCalendar
            ? `Published to Install Calendar for ${payload.scheduledDate}!`
            : `Saved updates (pending for ${payload.scheduledDate}).`
        );
        setTimeout(() => setFeedbackMsg(null), 3000);
        setActiveModalTicketId(null);
        await loadData();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Failed to save ticket updates.');
      }
    } finally {
      setSavingTicketId(null);
    }
  };

  const activeModalTicket = useMemo(
    () => tickets.find((t) => t.id === activeModalTicketId) || null,
    [tickets, activeModalTicketId]
  );

  const counts = useMemo(() => {
    const pending = tickets.filter((t) => t.status === 'pending' || t.status === 'rescheduled');
    const priority = pending.filter((t) => t.is_priority);
    const confirmed = tickets.filter((t) => t.status === 'confirmed');
    return {
      pending: pending.length,
      priority: priority.length,
      confirmed: confirmed.length,
      all: tickets.length,
    };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    let list = tickets;
    if (activeTab === 'pending') {
      list = list.filter((t) => t.status === 'pending' || t.status === 'rescheduled');
    } else if (activeTab === 'priority') {
      list = list.filter(
        (t) => (t.status === 'pending' || t.status === 'rescheduled') && t.is_priority
      );
    } else if (activeTab === 'confirmed') {
      list = list.filter((t) => t.status === 'confirmed');
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((t) => {
      const hay = [
        t.job?.job_number,
        t.job?.project_name,
        t.job?.client_company,
        t.job?.client_name,
        t.job?.project_manager,
        t.assigned_crew,
        t.priority_reason,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [tickets, activeTab, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold uppercase tracking-wider">
            <CalendarCheck2 className="w-4 h-4" />
            <span>Installation Department</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight flex items-center gap-2.5 flex-wrap">
            <span>
              {canManageInstall
                ? 'Install Scheduling & Dispatch Dashboard'
                : 'Install Calendar (Read-Only)'}
            </span>
            {roleLoaded && !canManageInstall && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-black uppercase tracking-wider">
                View Only
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            {canManageInstall
              ? 'Review incoming installation tickets from Project Managers, check daily crew capacity, evaluate priority override requests, and confirm final install dates.'
              : 'Read-only view of all scheduled and requested install, delivery, and field measurement dates across the company.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageInstall && (
            <>
              <Link
                href="/install/submissions"
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition flex items-center gap-1.5 border border-white/15"
              >
                <span>Field Submissions</span>
              </Link>
              <Link
                href="/installers"
                className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-xs font-bold transition flex items-center gap-1.5 border border-emerald-400/30"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Installer Calendar</span>
              </Link>
            </>
          )}
          <Link
            href="/warehouse"
            className="px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-bold transition flex items-center gap-1.5 border border-amber-400/30"
          >
            <span>📦 Warehouse</span>
          </Link>
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/10"
            title="Refresh Install Calendar"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* KPI & Global Capacity Bar (Install Managers only) */}
      {canManageInstall && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-500">
            Pending Tickets
          </div>
          <div className="text-2xl font-black text-amber-600 mt-1">{counts.pending}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Awaiting confirmation</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-rose-600 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Priority / Important
          </div>
          <div className="text-2xl font-black text-rose-700 mt-1">{counts.priority}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Flagged with PM justification
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-emerald-700">
            Confirmed Scheduled
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{counts.confirmed}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Locked on calendar</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
          <div className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
            Daily Job Cap (Default)
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={50}
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm font-bold text-slate-900"
            />
            <button
              type="button"
              disabled={isSavingLimit}
              onClick={handleSaveDefaultLimit}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50"
            >
              {isSavingLimit ? 'Saving...' : 'Save Cap'}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Full-Width 7-Day Install Calendar (Editable for Managers, Read-Only for PMs/Others) */}
      <InstallDeptCalendar
        tickets={canManageInstall ? tickets : calendarTickets}
        calendarSummary={calendarSummary}
        defaultDailyLimit={defaultDailyLimit}
        selectedDate={selectedCalDate}
        onSelectDate={setSelectedCalDate}
        onClickTicket={canManageInstall ? (ticketId) => setActiveModalTicketId(ticketId) : undefined}
        onMoveTicket={canManageInstall ? handleMoveTicket : undefined}
        readOnly={!canManageInstall}
      />

      {/* Selected Day Capacity Override + Installer Availability Strip (Managers only) */}
      {canManageInstall && selectedCalDate && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Day Override Controls */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-2.5 text-xs">
            <div className="font-bold text-slate-800">
              Adjust Capacity for {selectedCalDate}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Max Jobs
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={overrideLimitInput}
                  onChange={(e) => setOverrideLimitInput(e.target.value)}
                  className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white font-bold"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Day Note (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Crew training, Holiday..."
                  value={overrideNoteInput}
                  onChange={(e) => setOverrideNoteInput(e.target.value)}
                  className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSavingOverride}
                onClick={() => handleSaveDayOverride(false)}
                className="flex-1 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
              >
                Save Day Limit
              </button>
              <button
                type="button"
                disabled={isSavingOverride}
                onClick={() => handleSaveDayOverride(true)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Installer Availability for Selected Calendar Day */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-teal-600" />
                Installers on {selectedCalDate}
              </span>
              <Link
                href="/installers"
                className="text-[11px] font-bold text-teal-700 hover:underline"
              >
                Manage →
              </Link>
            </div>
            {installers.length === 0 ? (
              <div className="text-[11px] text-slate-500 italic">
                No installers added yet.{' '}
                <Link href="/installers" className="text-teal-700 underline font-semibold">
                  Add installers
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                {installers.map((inst) => {
                  const avail = getInstallerAvailabilityForDate(inst, selectedCalDate);
                  const bookedJobs = (inst.assignments || []).filter(
                    (a) => a.date === selectedCalDate
                  );
                  return (
                    <div
                      key={inst.id}
                      className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-[11px] ${
                        bookedJobs.length > 1
                          ? 'bg-amber-50 border-amber-300'
                          : bookedJobs.length > 0
                          ? 'bg-blue-50 border-blue-200'
                          : avail.available
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-900 flex items-center justify-between gap-1">
                          <span className="truncate">
                            {inst.name}{' '}
                            <span className="text-[9px] font-semibold uppercase px-1 py-0.2 rounded bg-white/80 border border-slate-200 text-slate-600">
                              {inst.employment_type === 'subcontractor' ? 'Sub' : 'Emp'}
                            </span>
                          </span>
                          {bookedJobs.length > 1 && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-200 text-amber-950 text-[9px] font-black uppercase shrink-0">
                              {bookedJobs.length} jobs
                            </span>
                          )}
                        </div>
                        {bookedJobs.length > 0 ? (
                          <div
                            className={`text-[10px] font-semibold truncate ${
                              bookedJobs.length > 1 ? 'text-amber-900' : 'text-blue-800'
                            }`}
                            title={bookedJobs.map((b) => b.jobNumber || b.projectName).join(', ')}
                          >
                            {bookedJobs.map((b) => b.jobNumber || b.projectName).join(', ')}
                          </div>
                        ) : avail.available ? (
                          <div className="text-[10px] text-emerald-800">
                            {avail.shift} Shift
                            {avail.start && avail.end ? ` (${avail.start}-${avail.end})` : ''}
                          </div>
                        ) : (
                          <div className="text-[10px]">Off / Unavailable</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-Width Incoming Install Tickets Queue (Managers only) */}
      {canManageInstall && (
      <div className="space-y-4">
          {/* Filter Tabs + Search */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'pending', label: `Pending (${counts.pending})` },
                  { id: 'priority', label: `Priority (${counts.priority})` },
                  { id: 'confirmed', label: `Confirmed (${counts.confirmed})` },
                  { id: 'all', label: `All (${counts.all})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    activeTab === tab.id
                      ? tab.id === 'priority'
                        ? 'bg-rose-600 text-white'
                        : 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search job, PM, contractor..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
              Loading install tickets...
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
              No install tickets match the current filter.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredTickets.map((ticket) => {
                const draft = drafts[ticket.id] || {
                  confirmedDate:
                    ticket.confirmed_install_date || ticket.requested_install_date || '',
                  assignedCrew: ticket.assigned_crew || '',
                  installDeptNotes: ticket.install_dept_notes || '',
                  assignedInstallerIds: Array.isArray(ticket.assigned_installer_ids)
                    ? ticket.assigned_installer_ids
                    : [],
                };

                const targetDayInfo = draft.confirmedDate
                  ? calendarSummary[draft.confirmedDate]
                  : undefined;
                const targetLimit = targetDayInfo?.limit ?? defaultDailyLimit;
                const targetConfirmed = targetDayInfo?.confirmedCount ?? 0;
                const isTargetFull = targetConfirmed >= targetLimit;

                const fullAddr = [
                  ticket.job?.address_street,
                  ticket.job?.address_city,
                  ticket.job?.address_state,
                  ticket.job?.address_zip,
                ]
                  .filter(Boolean)
                  .join(', ');

                return (
                  <div
                    key={ticket.id}
                    className={`bg-white rounded-2xl border p-5 shadow-sm space-y-4 ${
                      ticket.is_priority && ticket.status === 'pending'
                        ? 'border-rose-300 ring-1 ring-rose-200'
                        : 'border-slate-200'
                    }`}
                  >
                    {/* Top row */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-mono font-bold">
                            {ticket.job?.job_number || 'NO JOB #'}
                          </span>
                          {ticket.is_priority && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-black inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              IMPORTANT / PRIORITY
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                              ticket.status === 'confirmed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : ticket.status === 'completed'
                                ? 'bg-blue-100 text-blue-800'
                                : ticket.status === 'cancelled'
                                ? 'bg-slate-200 text-slate-600'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {ticket.status}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 ${
                              ticket.work_shift === 'Night'
                                ? 'bg-indigo-900 text-indigo-100'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {ticket.work_shift === 'Night' ? (
                              <Moon className="w-3 h-3" />
                            ) : (
                              <Sun className="w-3 h-3" />
                            )}
                            {ticket.work_shift} Work
                          </span>
                          {(() => {
                            const { meta: tMeta } = parseTicketMeta(ticket.site_access_notes);
                            if (!tMeta) return null;
                            return (
                              <>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                                  getInstallTicketColorStyle(tMeta, ticket.status).pillClass
                                }`}
                              >
                                {tMeta.ticketType}
                              </span>
                              {tMeta.depositRequired && !tMeta.depositPaid && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-900 border border-teal-300">
                                  Deposit Req.
                                </span>
                              )}
                                {tMeta.moveEarlierIfPossible && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                                    Move Earlier OK
                                  </span>
                                )}
                                {tMeta.clearanceTestingRequired && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                                    Clearance / Testing Req.
                                  </span>
                                )}
                                {tMeta.phasedJob && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                                    Phased Job
                                  </span>
                                )}
                                {tMeta.depositPaid && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    Deposit Paid
                                  </span>
                                )}
                              </>
                            );
                          })()}
                          {(() => {
                            const whMeta = getWarehouseStatusMeta(ticket.job?.warehouse_status);
                            return (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${whMeta.badgeClass}`}
                              >
                                {whMeta.label}
                                {ticket.job?.warehouse_location
                                  ? ` • ${ticket.job.warehouse_location}`
                                  : ''}
                              </span>
                            );
                          })()}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveModalTicketId(ticket.id)}
                            className="text-left text-base font-black text-slate-900 hover:text-indigo-700 hover:underline cursor-pointer"
                          >
                            {ticket.job?.project_name || 'Untitled Job'}
                          </button>
                          <Link
                            href={`/jobs/${ticket.job_id}`}
                            className="text-xs text-blue-700 font-bold hover:underline inline-flex items-center gap-0.5"
                          >
                            <span>Open Job</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          {ticket.job?.client_company && (
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="w-3.5 h-3.5 text-slate-400" />
                              {ticket.job.client_company}
                            </span>
                          )}
                          {ticket.job?.client_name && (
                            <span>
                              POC: <strong>{ticket.job.client_name}</strong>
                              {ticket.job.client_phone ? ` (${ticket.job.client_phone})` : ''}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5 text-teal-600" />
                            PM: <strong>{ticket.job?.project_manager || ticket.submitted_by || 'Unassigned'}</strong>
                          </span>
                        </div>
                        {fullAddr && (
                          <div className="text-xs text-slate-500 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            <span>{fullAddr}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-start gap-2.5 shrink-0">
                        <div className="text-right text-xs space-y-0.5">
                          <div className="text-[10px] uppercase font-bold text-slate-400">
                            Requested Date
                          </div>
                          <div className="text-sm font-black text-slate-900">
                            {ticket.requested_install_date}
                          </div>
                          {ticket.confirmed_install_date &&
                            ticket.confirmed_install_date !== ticket.requested_install_date && (
                              <div className="text-[11px] font-bold text-indigo-700">
                                Scheduled: {ticket.confirmed_install_date}
                              </div>
                            )}
                          <div className="text-[11px] text-slate-500">
                            Est. {ticket.estimated_duration_days} day(s)
                            {ticket.crew_size_needed ? ` • ${ticket.crew_size_needed} crew` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={savingTicketId === ticket.id}
                          onClick={() => handleDeleteTicket(ticket)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition disabled:opacity-40"
                          title="Delete ticket"
                          aria-label="Delete ticket"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Priority Reason Banner */}
                    {ticket.is_priority && ticket.priority_reason && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                        <span className="font-black uppercase text-[10px] tracking-wider block text-rose-700 mb-0.5">
                          Why This Day Is Required (PM Priority Note)
                        </span>
                        {ticket.priority_reason}
                      </div>
                    )}

                    {/* Site Details Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Site Open Days
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {(ticket.site_open_days || []).map((d) => (
                            <span
                              key={d}
                              className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-semibold text-slate-700 text-[11px]"
                            >
                              {d}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Material ETA &amp; Site Window
                        </div>
                        <div className="text-slate-700">
                          ETA: <strong>{ticket.material_eta || 'TBD'}</strong>
                        </div>
                        <div className="text-slate-600">
                          Window: {ticket.site_available_range || 'Not specified'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Site Access &amp; PM Notes
                        </div>
                        {(() => {
                          const { meta: tMeta, plainNotes } = parseTicketMeta(ticket.site_access_notes);
                          if (!tMeta) {
                            return (
                              <div className="text-slate-700 whitespace-pre-wrap">
                                {plainNotes || 'None'}
                              </div>
                            );
                          }
                          return (
                            <div className="space-y-1.5 text-[11px] text-slate-700">
                              {tMeta.generalInstructions && (
                                <div>
                                  <strong>Instructions:</strong> {tMeta.generalInstructions}
                                </div>
                              )}
                              {tMeta.schedulingContact && (
                                <div>
                                  <strong>Scheduling Contact:</strong> {tMeta.schedulingContact}
                                </div>
                              )}
                              {tMeta.customerEmail && (
                                <div>
                                  <strong>Customer Email:</strong>{' '}
                                  <a
                                    href={`mailto:${tMeta.customerEmail}`}
                                    className="text-blue-700 hover:underline"
                                  >
                                    {tMeta.customerEmail}
                                  </a>
                                </div>
                              )}
                              {(tMeta.workOrderDocs?.length || 0) > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {tMeta.workOrderDocs!.map((d, idx) => (
                                    <a
                                      key={`wo-${idx}`}
                                      href={d.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 font-bold text-[10px] hover:underline"
                                    >
                                      WO/DT: {d.filename}
                                    </a>
                                  ))}
                                </div>
                              )}
                              {(tMeta.drawingDocs?.length || 0) > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {tMeta.drawingDocs!.map((d, idx) => (
                                    <a
                                      key={`drw-${idx}`}
                                      href={d.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-800 font-semibold text-[10px] hover:underline"
                                    >
                                      Drawing: {d.filename}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Assign Installers from Installer Calendar */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase text-slate-600 flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-teal-600" />
                          Assign Installers for {draft.confirmedDate || 'Selected Date'} (
                          {ticket.work_shift} Shift)
                        </span>
                        <Link
                          href="/installers"
                          className="text-[10px] font-bold text-teal-700 hover:underline"
                        >
                          Open Installer Calendar →
                        </Link>
                      </div>

                      {installers.length === 0 ? (
                        <div className="text-[11px] text-slate-500 italic">
                          No installers configured yet.{' '}
                          <Link href="/installers" className="text-teal-700 underline font-semibold">
                            Add employees or subcontractors
                          </Link>
                          .
                        </div>
                      ) : (() => {
                        const selectedInstallers = draft.assignedInstallerIds
                          .map((id) => installers.find((i) => i.id === id))
                          .filter((i): i is InstallerRecord => Boolean(i));

                        const availableOptions = installers.filter((inst) => {
                          if (!inst.is_active) return false;
                          if (draft.assignedInstallerIds.includes(inst.id)) return false;
                          const avail = draft.confirmedDate
                            ? getInstallerAvailabilityForDate(inst, draft.confirmedDate)
                            : { available: true, shift: 'Both' as const };
                          return (
                            avail.available &&
                            shiftMatches(avail.shift, ticket.work_shift)
                          );
                        });

                        return (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value=""
                              onChange={(e) => {
                                const instId = e.target.value;
                                if (!instId || draft.assignedInstallerIds.includes(instId)) return;
                                setDrafts((prev) => ({
                                  ...prev,
                                  [ticket.id]: {
                                    ...draft,
                                    assignedInstallerIds: [...draft.assignedInstallerIds, instId],
                                  },
                                }));
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500 min-w-[230px]"
                            >
                              <option value="">
                                {availableOptions.length > 0
                                  ? `+ Select available installer (${availableOptions.length})...`
                                  : 'No other available installers'}
                              </option>
                              {availableOptions.map((inst) => {
                                const otherJobs = (inst.assignments || []).filter(
                                  (a) => a.date === draft.confirmedDate && a.ticketId !== ticket.id
                                );
                                return (
                                  <option key={inst.id} value={inst.id}>
                                    {inst.name} ({inst.employment_type === 'subcontractor' ? 'Sub' : 'Emp'})
                                    {otherJobs.length > 0
                                      ? ` — Also on: ${otherJobs.map((b) => b.jobNumber || b.projectName).join(', ')}`
                                      : ''}
                                  </option>
                                );
                              })}
                            </select>

                            {selectedInstallers.map((inst) => {
                              const otherJobs = (inst.assignments || []).filter(
                                (a) => a.date === draft.confirmedDate && a.ticketId !== ticket.id
                              );
                              return (
                                <span
                                  key={inst.id}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border shadow-2xs ${
                                    otherJobs.length > 0
                                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                                      : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                                  }`}
                                >
                                  <span className="font-bold">{inst.name}</span>
                                  <span
                                    className={`text-[9px] uppercase font-semibold ${
                                      otherJobs.length > 0 ? 'text-amber-800' : 'text-indigo-600'
                                    }`}
                                  >
                                    ({inst.employment_type === 'subcontractor' ? 'Sub' : 'Emp'})
                                  </span>
                                  {otherJobs.length > 0 && (
                                    <span className="px-1.5 py-0.2 rounded bg-amber-200 text-amber-950 text-[9px] font-black">
                                      Also: {otherJobs.map((b) => b.jobNumber || b.projectName).join(', ')}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextIds = draft.assignedInstallerIds.filter(
                                        (id) => id !== inst.id
                                      );
                                      setDrafts((prev) => ({
                                        ...prev,
                                        [ticket.id]: { ...draft, assignedInstallerIds: nextIds },
                                      }));
                                    }}
                                    className="ml-0.5 p-0.5 rounded hover:bg-black/10 transition"
                                    title={`Remove ${inst.name}`}
                                    aria-label={`Remove ${inst.name}`}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Install Dept Confirmation Controls */}
                    <div className="pt-2 border-t border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-2.5 items-end text-xs">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Confirm Date{' '}
                          <span
                            className={
                              isTargetFull
                                ? 'text-rose-600 font-black'
                                : 'text-emerald-700 font-bold'
                            }
                          >
                            ({targetConfirmed}/{targetLimit}
                            {isTargetFull ? ' FULL' : ''})
                          </span>
                        </label>
                        <input
                          type="date"
                          value={draft.confirmedDate}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: { ...draft, confirmedDate: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Assigned Crew / Lead
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Crew A - Mike"
                          value={draft.assignedCrew}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: { ...draft, assignedCrew: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Install Dept Notes
                        </label>
                        <input
                          type="text"
                          placeholder="Notes back to PM..."
                          value={draft.installDeptNotes}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: { ...draft, installDeptNotes: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingTicketId === ticket.id || !draft.confirmedDate}
                          onClick={() => handleUpdateTicket(ticket.id, 'confirmed')}
                          className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50"
                        >
                          {ticket.status === 'confirmed' ? 'Update' : 'Confirm'}
                        </button>
                        {ticket.status === 'confirmed' && (
                          <button
                            type="button"
                            disabled={savingTicketId === ticket.id}
                            onClick={() => handleUpdateTicket(ticket.id, 'completed')}
                            className="py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold"
                          >
                            Done
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </div>
      )}

      {/* Ticket Detail & Publish to Install Calendar Modal (Managers only) */}
      {canManageInstall && (
      <InstallTicketModal
        ticket={activeModalTicket}
        installers={installers}
        calendarSummary={calendarSummary}
        defaultDailyLimit={defaultDailyLimit}
        isSaving={Boolean(activeModalTicket && savingTicketId === activeModalTicket.id)}
        onClose={() => setActiveModalTicketId(null)}
        onSave={handleSaveTicketModal}
        onMarkCompleted={async (ticketId) => {
          await handleUpdateTicket(ticketId, 'completed');
          setActiveModalTicketId(null);
        }}
        onDelete={handleDeleteTicket}
      />
      )}
    </div>
  );
}
