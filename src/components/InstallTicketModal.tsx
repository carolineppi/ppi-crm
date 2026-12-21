'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  X,
  ExternalLink,
  MapPin,
  Building2,
  UserCheck,
  AlertTriangle,
  Sun,
  Moon,
  Users,
  Trash2,
  CheckCircle2,
  CalendarCheck2,
} from 'lucide-react';
import {
  InstallerRecord,
  getInstallerAvailabilityForDate,
  shiftMatches,
} from '@/lib/installers/availability';
import { getWarehouseStatusMeta } from '@/lib/warehouse/helpers';
import {
  getInstallTicketColorStyle,
  parseTicketMeta,
  TicketType,
} from '@/lib/installers/ticketMeta';
import { CalendarDaySummary } from '@/components/InstallCalendarMicroView';

export interface InstallTicketModalRow {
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
  confirmed_by: string | null;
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

interface InstallTicketModalProps {
  ticket: InstallTicketModalRow | null;
  installers: InstallerRecord[];
  calendarSummary: Record<string, CalendarDaySummary>;
  defaultDailyLimit: number;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: {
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
  }) => Promise<void>;
  onMarkCompleted: (ticketId: string) => Promise<void>;
  onDelete: (ticket: InstallTicketModalRow) => Promise<void>;
}

export default function InstallTicketModal({
  ticket,
  installers,
  calendarSummary,
  defaultDailyLimit,
  isSaving,
  onClose,
  onSave,
  onMarkCompleted,
  onDelete,
}: InstallTicketModalProps) {
  const [scheduledDate, setScheduledDate] = useState('');
  const [publishToCalendar, setPublishToCalendar] = useState(false);
  const [assignedCrew, setAssignedCrew] = useState('');
  const [assignedInstallerIds, setAssignedInstallerIds] = useState<string[]>([]);
  const [installDeptNotes, setInstallDeptNotes] = useState('');
  const [ticketType, setTicketType] = useState<TicketType>('Install');
  const [depositRequired, setDepositRequired] = useState(false);
  const [depositPaid, setDepositPaid] = useState(false);
  const [moveEarlierIfPossible, setMoveEarlierIfPossible] = useState(false);

  useEffect(() => {
    if (!ticket) return;
    const { meta } = parseTicketMeta(ticket.site_access_notes);
    setScheduledDate(ticket.confirmed_install_date || ticket.requested_install_date || '');
    setPublishToCalendar(ticket.status === 'confirmed' || ticket.status === 'completed');
    setAssignedCrew(ticket.assigned_crew || '');
    setAssignedInstallerIds(
      Array.isArray(ticket.assigned_installer_ids) ? ticket.assigned_installer_ids : []
    );
    setInstallDeptNotes(ticket.install_dept_notes || '');
    setTicketType(meta?.ticketType || 'Install');
    setDepositRequired(Boolean(meta?.depositRequired));
    setDepositPaid(Boolean(meta?.depositPaid));
    setMoveEarlierIfPossible(Boolean(meta?.moveEarlierIfPossible));
  }, [ticket]);

  if (!ticket) return null;

  const { meta: parsedMeta, plainNotes } = parseTicketMeta(ticket.site_access_notes);
  const previewStyle = getInstallTicketColorStyle(
    {
      ticketType,
      depositRequired,
      depositPaid,
      moveEarlierIfPossible,
    },
    publishToCalendar ? 'confirmed' : 'pending'
  );
  const whMeta = getWarehouseStatusMeta(ticket.job?.warehouse_status);

  const fullAddr = [
    ticket.job?.address_street,
    ticket.job?.address_city,
    ticket.job?.address_state,
    ticket.job?.address_zip,
  ]
    .filter(Boolean)
    .join(', ');

  const targetDayInfo = scheduledDate ? calendarSummary[scheduledDate] : undefined;
  const targetLimit = targetDayInfo?.limit ?? defaultDailyLimit;
  const targetConfirmed = targetDayInfo?.confirmedCount ?? 0;
  const isTargetFull = targetConfirmed >= targetLimit;

  const selectedInstallers = assignedInstallerIds
    .map((id) => installers.find((i) => i.id === id))
    .filter((i): i is InstallerRecord => Boolean(i));

  const availableOptions = installers.filter((inst) => {
    if (!inst.is_active) return false;
    if (assignedInstallerIds.includes(inst.id)) return false;
    const avail = scheduledDate
      ? getInstallerAvailabilityForDate(inst, scheduledDate)
      : { available: true, shift: 'Both' as const };
    return (
      avail.available &&
      shiftMatches(avail.shift, ticket.work_shift)
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduledDate) return;
    await onSave({
      ticketId: ticket.id,
      scheduledDate,
      publishToCalendar,
      assignedCrew,
      assignedInstallerIds,
      installDeptNotes,
      depositRequired,
      depositPaid,
      moveEarlierIfPossible,
      ticketType,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[92vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Color-Coded Header */}
        <div className={`px-5 py-4 border-b flex items-start justify-between gap-3 ${previewStyle.pillClass}`}>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-black/20 font-mono text-xs font-black">
                {ticket.job?.job_number || 'NO JOB #'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/25 text-[10px] font-black uppercase">
                {previewStyle.label}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/25 text-[10px] font-black uppercase">
                {publishToCalendar ? 'Published' : 'Unconfirmed / Pending'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold inline-flex items-center gap-1">
                {ticket.work_shift === 'Night' ? (
                  <Moon className="w-3 h-3" />
                ) : (
                  <Sun className="w-3 h-3" />
                )}
                {ticket.work_shift} Work
              </span>
            </div>
            <h2 className="text-lg font-black truncate">
              {ticket.job?.project_name || 'Untitled Job'}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => onDelete(ticket)}
              className="p-1.5 rounded-lg bg-black/10 hover:bg-black/25 transition cursor-pointer"
              title="Delete ticket"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-black/10 hover:bg-black/25 transition cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4 text-xs flex-1">
          {/* Job Info Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="space-y-1 text-slate-600">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {ticket.job?.client_company && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <strong className="text-slate-900">{ticket.job.client_company}</strong>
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
                <div className="flex items-center gap-1 text-slate-500">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{fullAddr}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${whMeta.badgeClass}`}>
                {whMeta.label}
                {ticket.job?.warehouse_location ? ` • ${ticket.job.warehouse_location}` : ''}
              </span>
              <Link
                href={`/jobs/${ticket.job_id}`}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-blue-700 font-bold inline-flex items-center gap-1"
              >
                <span>Open Job</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          {ticket.is_priority && ticket.priority_reason && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-black text-[10px] uppercase text-rose-700">
                  PM Priority Justification
                </div>
                <div>{ticket.priority_reason}</div>
              </div>
            </div>
          )}

          {/* Publish to Install Calendar Prominent Toggle */}
          <label
            className={`flex items-start gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition ${
              publishToCalendar
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                : 'bg-amber-50 border-amber-300 text-amber-950 hover:border-amber-400'
            }`}
          >
            <input
              type="checkbox"
              checked={publishToCalendar}
              onChange={(e) => setPublishToCalendar(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-emerald-600 cursor-pointer"
            />
            <div className="flex-1">
              <div className="font-black text-sm flex items-center gap-1.5">
                <CalendarCheck2 className="w-4 h-4" />
                <span>Publish to Install Calendar</span>
              </div>
              <div className="text-[11px] opacity-85 mt-0.5">
                {publishToCalendar
                  ? 'Confirmed! This job appears in the darker confirmed color on the Install Calendar.'
                  : 'Check this box once the date is approved to confirm and darken this job on the calendar.'}
              </div>
            </div>
          </label>

          {/* Scheduling Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Scheduled Date{' '}
                <span className={isTargetFull ? 'text-rose-600 font-black' : 'text-emerald-700'}>
                  ({targetConfirmed}/{targetLimit}
                  {isTargetFull ? ' FULL' : ''})
                </span>
              </label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              />
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span>
                  Originally Requested:{' '}
                  <strong className="text-slate-700">{ticket.requested_install_date}</strong>
                </span>
                {scheduledDate !== ticket.requested_install_date && (
                  <button
                    type="button"
                    onClick={() => setScheduledDate(ticket.requested_install_date)}
                    className="text-indigo-700 font-bold hover:underline cursor-pointer"
                  >
                    Reset to requested
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Ticket Type
              </label>
              <select
                value={ticketType}
                onChange={(e) => setTicketType(e.target.value as TicketType)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="Install">Install (Green)</option>
                <option value="Delivery">Delivery (Red)</option>
                <option value="Field Measurement">Field Measurement (Gray)</option>
              </select>
            </div>
          </div>

          {/* Color Priority Flags */}
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-900 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={depositRequired}
                onChange={(e) => setDepositRequired(e.target.checked)}
              />
              <span>Deposit Required (Teal)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={depositPaid}
                onChange={(e) => setDepositPaid(e.target.checked)}
              />
              <span>Deposit Paid</span>
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 bg-blue-50 text-blue-900 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={moveEarlierIfPossible}
                onChange={(e) => setMoveEarlierIfPossible(e.target.checked)}
              />
              <span>Move Earlier if Possible (Blue)</span>
            </label>
          </div>

          {/* Assign Installers */}
          <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase text-slate-600 flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-teal-600" />
                Assign Available Installers ({scheduledDate || 'Select date'})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value=""
                onChange={(e) => {
                  const instId = e.target.value;
                  if (!instId || assignedInstallerIds.includes(instId)) return;
                  setAssignedInstallerIds((prev) => [...prev, instId]);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 min-w-[210px]"
              >
                <option value="">
                  {availableOptions.length > 0
                    ? `+ Select available installer (${availableOptions.length})...`
                    : 'No other available installers'}
                </option>
                {availableOptions.map((inst) => {
                  const otherJobs = (inst.assignments || []).filter(
                    (a) => a.date === scheduledDate && a.ticketId !== ticket.id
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
                  (a) => a.date === scheduledDate && a.ticketId !== ticket.id
                );
                return (
                  <span
                    key={inst.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                      otherJobs.length > 0
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                    }`}
                  >
                    <span className="font-bold">{inst.name}</span>
                    {otherJobs.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-200 text-amber-950 text-[9px] font-black">
                        Also: {otherJobs.map((b) => b.jobNumber || b.projectName).join(', ')}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setAssignedInstallerIds((prev) => prev.filter((id) => id !== inst.id))
                      }
                      className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                      title={`Remove ${inst.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Assigned Crew / Lead
              </label>
              <input
                type="text"
                value={assignedCrew}
                onChange={(e) => setAssignedCrew(e.target.value)}
                placeholder="e.g. Crew A - Mike"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Install Dept Notes (to PM)
              </label>
              <input
                type="text"
                value={installDeptNotes}
                onChange={(e) => setInstallDeptNotes(e.target.value)}
                placeholder="Notes back to PM..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>
          </div>

          {/* Read-only PM Request Details */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-slate-700">
            <div>
              <div>
                <strong>Requested Date:</strong> {ticket.requested_install_date}
              </div>
              <div>
                <strong>Duration / Crew:</strong> {ticket.estimated_duration_days} day(s)
                {ticket.crew_size_needed ? ` • ${ticket.crew_size_needed} crew` : ''}
              </div>
              <div>
                <strong>Material ETA:</strong> {ticket.material_eta || 'TBD'}
              </div>
              <div>
                <strong>Site Window:</strong> {ticket.site_available_range || 'Not specified'}
              </div>
              <div>
                <strong>Open Days:</strong> {(ticket.site_open_days || []).join(', ') || 'Mon–Fri'}
              </div>
            </div>
            <div className="space-y-1">
              {parsedMeta?.generalInstructions && (
                <div>
                  <strong>Instructions:</strong> {parsedMeta.generalInstructions}
                </div>
              )}
              {parsedMeta?.schedulingContact && (
                <div>
                  <strong>Scheduling Contact:</strong> {parsedMeta.schedulingContact}
                </div>
              )}
              {parsedMeta?.customerEmail && (
                <div>
                  <strong>Customer Email:</strong>{' '}
                  <a
                    href={`mailto:${parsedMeta.customerEmail}`}
                    className="text-blue-700 hover:underline"
                  >
                    {parsedMeta.customerEmail}
                  </a>
                </div>
              )}
              {!parsedMeta && plainNotes && (
                <div>
                  <strong>Notes:</strong> {plainNotes}
                </div>
              )}
              {(parsedMeta?.workOrderDocs?.length || 0) > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {parsedMeta!.workOrderDocs!.map((d, i) => (
                    <a
                      key={`wo-${i}`}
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
              {(parsedMeta?.drawingDocs?.length || 0) > 0 && (
                <div className="flex flex-wrap gap-1">
                  {parsedMeta!.drawingDocs!.map((d, i) => (
                    <a
                      key={`drw-${i}`}
                      href={d.url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-800 font-semibold text-[10px] hover:underline"
                    >
                      Drawing: {d.filename}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <div>
              {ticket.status === 'confirmed' && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => onMarkCompleted(ticket.id)}
                  className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Mark Completed</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || !scheduledDate}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                {isSaving
                  ? 'Saving...'
                  : publishToCalendar
                    ? 'Save & Publish'
                    : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
