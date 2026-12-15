'use client';

import React, { useState, useMemo } from 'react';
import { EmployeeJoinedData } from '@/types/payroll';

interface EmployeePayrollTableProps {
  initialEmployees: EmployeeJoinedData[];
  onOpenAddModal?: () => void;
  onOpenCsvModal?: () => void;
  onSelectEmployee?: (emp: EmployeeJoinedData) => void;
  onSyncTSheets?: () => void;
  isSyncingTSheets?: boolean;
}

export default function EmployeePayrollTable({
  initialEmployees,
  onOpenAddModal,
  onOpenCsvModal,
  onSelectEmployee,
  onSyncTSheets,
  isSyncingTSheets = false,
}: EmployeePayrollTableProps) {
  const [employees, setEmployees] = useState<EmployeeJoinedData[]>(initialEmployees);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'On Leave' | 'Terminated'>('all');
  const [benefitsFilter, setBenefitsFilter] = useState<'all' | '401k' | 'health' | 'both'>('all');
  const [sortField, setSortField] = useState<'name' | 'hireDate' | 'rate'>('name');
  const [sortAsc, setSortAsc] = useState(true);

  // Sync if initialEmployees changes
  React.useEffect(() => {
    setEmployees(initialEmployees);
  }, [initialEmployees]);

  // Filtering and sorting
  const filteredEmployees = useMemo(() => {
    return employees
      .filter((emp) => {
        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = emp.full_name.toLowerCase().includes(q);
          const matchStatus = emp.status.toLowerCase().includes(q);
          if (!matchName && !matchStatus) return false;
        }

        // Status filter
        if (statusFilter !== 'all' && emp.status !== statusFilter) {
          return false;
        }

        // Benefits filter
        if (benefitsFilter === '401k' && !emp.benefits?.has_401k) return false;
        if (benefitsFilter === 'health' && !emp.benefits?.has_health_insurance) return false;
        if (
          benefitsFilter === 'both' &&
          (!emp.benefits?.has_401k || !emp.benefits?.has_health_insurance)
        ) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortField === 'name') {
          const comp = a.last_name.localeCompare(b.last_name);
          return sortAsc ? comp : -comp;
        }
        if (sortField === 'hireDate') {
          const d1 = a.date_of_hire || '';
          const d2 = b.date_of_hire || '';
          const comp = d1.localeCompare(d2);
          return sortAsc ? comp : -comp;
        }
        if (sortField === 'rate') {
          const r1 = a.current_rate?.base_hourly_rate || 0;
          const r2 = b.current_rate?.base_hourly_rate || 0;
          return sortAsc ? r1 - r2 : r2 - r1;
        }
        return 0;
      });
  }, [employees, searchQuery, statusFilter, benefitsFilter, sortField, sortAsc]);

  const toggleSort = (field: 'name' | 'hireDate' | 'rate') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  // KPI Calculations
  const activeCount = employees.filter((e) => e.status === 'Active').length;
  const enrolled401kCount = employees.filter((e) => e.benefits?.has_401k).length;
  const enrolledHealthCount = employees.filter((e) => e.benefits?.has_health_insurance).length;
  const avgHourlyRate = employees.length
    ? employees.reduce((acc, e) => acc + (e.current_rate?.base_hourly_rate || 0), 0) /
      employees.length
    : 0;

  return (
    <div className="space-y-6 text-[#142543]">
      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total Personnel */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Personnel</span>
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center text-sm font-bold">
              <i className="fa-solid fa-users text-xs"></i>
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#142543]">{employees.length}</span>
            <span className="text-xs text-emerald-600 font-semibold font-mono">
              ({activeCount} Active)
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Normalized employees table</p>
        </div>

        {/* Metric 2: Average Base Rate */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Average Base Rate</span>
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center text-sm font-bold">
              <i className="fa-solid fa-dollar-sign text-xs"></i>
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-emerald-600 font-mono">
              ${avgHourlyRate.toFixed(2)}
            </span>
            <span className="text-xs text-slate-400">/hr</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">From active payroll_rates table</p>
        </div>

        {/* Metric 3: 401(k) Participation */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">401(k) Plan Enrolled</span>
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center text-sm font-bold">
              <i className="fa-solid fa-piggy-bank text-xs"></i>
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#142543]">{enrolled401kCount}</span>
            <span className="text-xs text-slate-400">
              ({employees.length ? Math.round((enrolled401kCount / employees.length) * 100) : 0}%)
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">From fringe_benefits.has_401k</p>
        </div>

        {/* Metric 4: Health Insurance */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Health Coverage</span>
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center text-sm font-bold">
              <i className="fa-solid fa-shield-heart text-xs"></i>
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#142543]">{enrolledHealthCount}</span>
            <span className="text-xs text-slate-400">
              ({employees.length ? Math.round((enrolledHealthCount / employees.length) * 100) : 0}%)
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">From fringe_benefits.has_health_insurance</p>
        </div>
      </div>

      {/* Filter and Action Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 shadow-xs">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none text-xs">
            <i className="fa-solid fa-magnifying-glass"></i>
          </span>
          <input
            type="text"
            placeholder="Search employee by name or status..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl pl-9 pr-4 py-2 text-xs text-[#142543] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] transition"
          />
        </div>

        {/* Filter Dropdowns & Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-xs text-[#142543] focus:outline-none focus:border-[#2563EB] cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="On Leave">On Leave</option>
            <option value="Terminated">Terminated</option>
          </select>

          {/* Benefits Filter */}
          <select
            value={benefitsFilter}
            onChange={(e: any) => setBenefitsFilter(e.target.value)}
            className="bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-xs text-[#142543] focus:outline-none focus:border-[#2563EB] cursor-pointer"
          >
            <option value="all">All Fringe Enrollments</option>
            <option value="401k">Enrolled in 401(k)</option>
            <option value="health">Enrolled in Health</option>
            <option value="both">Both 401(k) & Health</option>
          </select>

          {/* Sync from T-Sheets Button Slot */}
          {onSyncTSheets && (
            <button
              onClick={onSyncTSheets}
              disabled={isSyncingTSheets}
              className="bg-[#2563EB] hover:bg-blue-600 disabled:opacity-50 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              title="Sync latest roster and IDs directly from T-Sheets REST API"
            >
              <i className={`fa-solid fa-arrows-rotate ${isSyncingTSheets ? 'animate-spin' : ''}`}></i>
              <span>{isSyncingTSheets ? 'Syncing...' : 'Sync T-Sheets'}</span>
            </button>
          )}

          {/* Import CSV Button Slot */}
          {onOpenCsvModal && (
            <button
              onClick={onOpenCsvModal}
              className="bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 font-bold px-3.5 py-2 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              title="Import Cleaned_Employees.csv"
            >
              <i className="fa-solid fa-file-csv text-[#2563EB] text-xs"></i>
              <span>Import CSV</span>
            </button>
          )}

          {/* Add New Employee Button Slot */}
          {onOpenAddModal && (
            <button
              onClick={onOpenAddModal}
              className="bg-[#2563EB] hover:bg-blue-600 text-white font-bold px-4 py-2 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-user-plus text-xs"></i>
              <span>Add New Employee</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Master Data Table */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[#142543] font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th
                  onClick={() => toggleSort('name')}
                  className="py-3.5 px-4 cursor-pointer hover:text-[#2563EB] transition select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Employee Name</span>
                    {sortField === 'name' && (
                      <span className="text-[#2563EB]">{sortAsc ? '▲' : '▼'}</span>
                    )}
                  </div>
                </th>
                <th className="py-3.5 px-4">Status</th>
                <th
                  onClick={() => toggleSort('hireDate')}
                  className="py-3.5 px-4 cursor-pointer hover:text-[#2563EB] transition select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Date of Hire</span>
                    {sortField === 'hireDate' && (
                      <span className="text-[#2563EB]">{sortAsc ? '▲' : '▼'}</span>
                    )}
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('rate')}
                  className="py-3.5 px-4 text-right cursor-pointer hover:text-[#2563EB] transition select-none"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Current Base Rate</span>
                    {sortField === 'rate' && (
                      <span className="text-[#2563EB]">{sortAsc ? '▲' : '▼'}</span>
                    )}
                  </div>
                </th>
                <th className="py-3.5 px-4 text-center">401(k) Plan</th>
                <th className="py-3.5 px-4 text-center">Health Insurance</th>
                <th className="py-3.5 px-4 text-right">Effective Date</th>
                <th className="py-3.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 select-text">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <div className="max-w-sm mx-auto space-y-2">
                      <i className="fa-solid fa-users text-3xl block text-slate-300"></i>
                      <div className="font-semibold text-slate-600">No Employees Found</div>
                      <p className="text-[11px] text-slate-400">
                        {employees.length === 0
                          ? 'Run the Supabase SQL schema script to populate the employees, payroll_rates, and fringe_benefits tables.'
                          : 'No employees matched your search and filter criteria.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp, idx) => {
                  const empId = String(emp.employee_id || (emp as any).id || '');
                  const has401k = emp.benefits?.has_401k ?? false;
                  const hasHealth = emp.benefits?.has_health_insurance ?? false;
                  const baseRate = emp.current_rate?.base_hourly_rate;
                  const firstInitial = (emp.first_name?.[0] || emp.full_name?.[0] || '?').toUpperCase();
                  const lastInitial = (emp.last_name?.[0] || '').toUpperCase();

                  return (
                    <tr
                      key={empId || `${emp.full_name || 'emp'}-${idx}`}
                      className="hover:bg-slate-50 transition group"
                    >
                      {/* Name Column with initials avatar */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-[#2563EB] font-bold flex items-center justify-center text-xs group-hover:border-[#2563EB] transition">
                            {firstInitial}
                            {lastInitial}
                          </div>
                          <div>
                            <div className="font-bold text-[#142543] group-hover:text-[#2563EB] transition">
                              {emp.full_name || `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || 'Unnamed Employee'}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                              <span>{empId ? `ID: ${empId.slice(0, 8)}...` : 'ID: —'}</span>
                              {emp.tsheets_user_id && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-50 text-[#2563EB] border border-blue-200">
                                  T-Sheets #{emp.tsheets_user_id}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Status Column */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            emp.status === 'Active'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : emp.status === 'On Leave'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              emp.status === 'Active'
                                ? 'bg-emerald-500'
                                : emp.status === 'On Leave'
                                ? 'bg-amber-500'
                                : 'bg-slate-400'
                            }`}
                          ></span>
                          <span>{emp.status}</span>
                        </span>
                      </td>

                      {/* Date of Hire */}
                      <td className="py-3.5 px-4 font-mono text-slate-600">
                        {emp.date_of_hire || (
                          <span className="text-slate-400 italic">Not set</span>
                        )}
                      </td>

                      {/* Base Hourly Rate */}
                      <td className="py-3.5 px-4 text-right font-mono">
                        {baseRate !== undefined && baseRate !== null ? (
                          <div>
                            <span className="font-bold text-emerald-600 text-sm">
                              ${baseRate.toFixed(2)}
                            </span>
                            <span className="text-slate-400 text-[10px]">/hr</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">Unconfigured</span>
                        )}
                      </td>

                      {/* 401(k) Badge */}
                      <td className="py-3.5 px-4 text-center">
                        {has401k ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-blue-50 text-[#2563EB] border border-blue-200 text-[11px] font-bold shadow-xs">
                              <span>✓</span>
                              <span>Enrolled</span>
                            </span>
                            {emp.current_rate?.four_zero_one_k_rate ? (
                              <span className="text-[10px] text-[#2563EB] font-mono font-semibold mt-0.5">
                                ${emp.current_rate.four_zero_one_k_rate.toFixed(2)}/hr
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200 text-[10px]">
                            Opted Out
                          </span>
                        )}
                      </td>

                      {/* Health Insurance Badge */}
                      <td className="py-3.5 px-4 text-center">
                        {hasHealth ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-blue-50 text-[#2563EB] border border-blue-200 text-[11px] font-bold shadow-xs">
                              <span>✓</span>
                              <span>Covered</span>
                            </span>
                            {emp.current_rate?.health_insurance_rate ? (
                              <span className="text-[10px] text-[#2563EB] font-mono font-semibold mt-0.5">
                                ${emp.current_rate.health_insurance_rate.toFixed(2)}/hr
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200 text-[10px]">
                            Not Covered
                          </span>
                        )}
                      </td>

                      {/* Effective Date of Rate */}
                      <td className="py-3.5 px-4 text-right font-mono text-slate-500 text-[11px]">
                        {emp.current_rate?.effective_date || '—'}
                      </td>

                      {/* Action View & Edit Profile */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() => onSelectEmployee && onSelectEmployee(emp)}
                          className="px-3 py-1 rounded-xl bg-slate-50 hover:bg-[#2563EB] text-[#142543] hover:text-white text-xs font-bold transition flex items-center gap-1 mx-auto border border-slate-200 shadow-xs cursor-pointer"
                        >
                          <i className="fa-solid fa-pen-to-square text-xs"></i>
                          <span>Details &amp; Edit</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer */}
        <div className="p-4 bg-[#F8FAFC] border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
          <div>
            Showing <strong className="text-[#142543]">{filteredEmployees.length}</strong> of{' '}
            <strong className="text-[#142543]">{employees.length}</strong> joined personnel records
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Active Rate
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#2563EB]"></span> 401(k) Participant
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-500"></span> Health Enrolled
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
