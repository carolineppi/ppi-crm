'use client';

import React, { useState } from 'react';
import EmployeePayrollTable from '@/components/hr/EmployeePayrollTable';
import CsvUploadModal from '@/components/hr/CsvUploadModal';
import EmployeeDetailModal from '@/components/hr/EmployeeDetailModal';
import { EmployeeJoinedData, EmployeeDetailsSummary } from '@/types/payroll';
import { getStoredUser } from '@/lib/hr/auth';

interface EmployeePayrollDashboardProps {
  initialEmployees: EmployeeJoinedData[];
  onBackToDashboard?: () => void;
}

export default function EmployeePayrollDashboard({
  initialEmployees,
  onBackToDashboard,
}: EmployeePayrollDashboardProps) {
  const [employees, setEmployees] = useState<EmployeeJoinedData[]>(initialEmployees);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  // Sync with initialEmployees or fetch if empty
  React.useEffect(() => {
    if (initialEmployees && initialEmployees.length > 0) {
      setEmployees(initialEmployees);
    } else {
      setIsLoadingList(true);
      fetch('/api/hr/employees')
        .then((res) => res.json())
        .then((data) => {
          if (data.employees && data.employees.length > 0) {
            setEmployees(data.employees);
          }
        })
        .catch((err) => console.error('Error fetching employees:', err))
        .finally(() => setIsLoadingList(false));
    }
  }, [initialEmployees]);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncingTSheets, setIsSyncingTSheets] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);

  const fetchEmployeesList = async () => {
    setIsLoadingList(true);
    try {
      const res = await fetch('/api/hr/employees');
      const data = await res.json();
      if (data.employees) {
        setEmployees(data.employees);
      }
    } catch (err) {
      console.error('Error fetching employees:', err);
    } finally {
      setIsLoadingList(false);
    }
  };

  const handleSyncTSheets = async () => {
    setIsSyncingTSheets(true);
    showToast('warning', 'Connecting to T-Sheets API to sync authoritative users...');
    try {
      const res = await fetch('/api/hr/employees/sync-tsheets', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        showToast('success', 'Successfully synchronized employee roster from T-Sheets!');
        await fetchEmployeesList();
      } else {
        showToast('error', data.message || 'Failed to sync with T-Sheets.');
      }
    } catch (err: any) {
      showToast('error', err.message || 'Network error syncing with T-Sheets.');
    } finally {
      setIsSyncingTSheets(false);
    }
  };

  // Selected employee detail state
  const [selectedEmpSummary, setSelectedEmpSummary] = useState<EmployeeDetailsSummary | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  const showToast = (type: 'success' | 'error' | 'warning', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast(null);
    }, 5000);
  };

  const handleOpenEmployeeDetails = async (emp: EmployeeJoinedData) => {
    setIsLoadingDetails(true);
    setShowDetailModal(true);
    try {
      const res = await fetch(`/api/hr/employees/${emp.employee_id}`);
      const data = await res.json();
      if (data.status === 'success' && data.data) {
        setSelectedEmpSummary(data.data);
      } else {
        // Fallback local summary
        setSelectedEmpSummary({
          employee: emp,
          rate_history: emp.current_rate ? [emp.current_rate] : [],
          audit_logs: [],
          recent_jobs: [],
          last_paid_date: null,
          last_paid_amount: null,
          total_historical_hours: 0,
          total_historical_gross: 0,
        });
      }
    } catch {
      setSelectedEmpSummary({
        employee: emp,
        rate_history: emp.current_rate ? [emp.current_rate] : [],
        audit_logs: [],
        recent_jobs: [],
        last_paid_date: null,
        last_paid_amount: null,
        total_historical_hours: 0,
        total_historical_gross: 0,
      });
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const handleSaveEmployeeUpdates = async (updatedData: any) => {
    if (!selectedEmpSummary) return;
    const empId = selectedEmpSummary.employee.employee_id;

    const user = getStoredUser();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (user) {
      headers['x-user-id'] = user.id;
      headers['x-user-role'] = user.role;
      headers['x-user-name'] = user.name;
    }
    if (user?.accessToken) {
      headers['Authorization'] = `Bearer ${user.accessToken}`;
    }

    const res = await fetch(`/api/hr/employees/${empId}/update`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(updatedData),
    });

    const data = await res.json();
    if (!res.ok || data.status !== 'success') {
      throw new Error(data.message || 'Failed to update employee');
    }

    // Refresh updated employee in local table
    setEmployees((prev) =>
      prev.map((item) => {
        if (item.employee_id === empId) {
          return {
            ...item,
            first_name: updatedData.first_name || item.first_name,
            last_name: updatedData.last_name || item.last_name,
            full_name: `${updatedData.first_name || item.first_name} ${updatedData.last_name || item.last_name}`,
            date_of_hire: updatedData.date_of_hire !== undefined ? updatedData.date_of_hire : item.date_of_hire,
            status: updatedData.status || item.status,
            current_rate: {
              rate_id: item.current_rate?.rate_id || crypto.randomUUID(),
              base_hourly_rate: Number(updatedData.base_hourly_rate) || 0,
              vacation_rate: Number(updatedData.vacation_rate) || 0,
              holiday_rate: Number(updatedData.holiday_rate) || 0,
              profit_sharing_rate: updatedData.profit_sharing_rate ? Number(updatedData.profit_sharing_rate) : null,
              profit_share_rate: updatedData.profit_share_rate !== undefined ? updatedData.profit_share_rate : (updatedData.profit_sharing_rate ? Number(updatedData.profit_sharing_rate) : null),
              pto_rate: updatedData.pto_rate !== undefined ? Number(updatedData.pto_rate) : (Number(updatedData.vacation_rate || 0) + Number(updatedData.holiday_rate || 0)),
              four_zero_one_k_rate: updatedData.four_zero_one_k_rate !== undefined ? Number(updatedData.four_zero_one_k_rate) : 0,
              health_insurance_rate: updatedData.health_insurance_rate !== undefined ? Number(updatedData.health_insurance_rate) : 0,
              effective_date: new Date().toISOString().split('T')[0],
            },
            benefits: {
              benefit_id: item.benefits?.benefit_id || crypto.randomUUID(),
              has_401k: Boolean(updatedData.has_401k),
              has_health_insurance: Boolean(updatedData.has_health_insurance),
            },
          };
        }
        return item;
      })
    );

    // Refresh details modal summary
    handleOpenEmployeeDetails({
      ...selectedEmpSummary.employee,
      first_name: updatedData.first_name || selectedEmpSummary.employee.first_name,
      last_name: updatedData.last_name || selectedEmpSummary.employee.last_name,
      full_name: `${updatedData.first_name || selectedEmpSummary.employee.first_name} ${updatedData.last_name || selectedEmpSummary.employee.last_name}`,
      status: updatedData.status || selectedEmpSummary.employee.status,
      date_of_hire: updatedData.date_of_hire !== undefined ? updatedData.date_of_hire : selectedEmpSummary.employee.date_of_hire,
      current_rate: {
        rate_id: selectedEmpSummary.employee.current_rate?.rate_id || crypto.randomUUID(),
        base_hourly_rate: Number(updatedData.base_hourly_rate) || 0,
        vacation_rate: Number(updatedData.vacation_rate) || 0,
        holiday_rate: Number(updatedData.holiday_rate) || 0,
        profit_sharing_rate: updatedData.profit_sharing_rate ? Number(updatedData.profit_sharing_rate) : null,
        profit_share_rate: updatedData.profit_share_rate !== undefined ? updatedData.profit_share_rate : (updatedData.profit_sharing_rate ? Number(updatedData.profit_sharing_rate) : null),
        pto_rate: updatedData.pto_rate !== undefined ? Number(updatedData.pto_rate) : (Number(updatedData.vacation_rate || 0) + Number(updatedData.holiday_rate || 0)),
        four_zero_one_k_rate: updatedData.four_zero_one_k_rate !== undefined ? Number(updatedData.four_zero_one_k_rate) : 0,
        health_insurance_rate: updatedData.health_insurance_rate !== undefined ? Number(updatedData.health_insurance_rate) : 0,
        effective_date: new Date().toISOString().split('T')[0],
      },
      benefits: {
        benefit_id: selectedEmpSummary.employee.benefits?.benefit_id || crypto.randomUUID(),
        has_401k: Boolean(updatedData.has_401k),
        has_health_insurance: Boolean(updatedData.has_health_insurance),
      },
    });
  };

  // Form State for Add New Employee
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    date_of_hire: new Date().toISOString().split('T')[0],
    status: 'Active',
    base_hourly_rate: 32.5,
    vacation_rate: 1.5,
    holiday_rate: 1.25,
    profit_sharing_rate: '',
    has_401k: true,
    has_health_insurance: true,
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.first_name.trim() || !formData.last_name.trim()) {
      alert('Please enter both First and Last Name.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Optimistic or real insert into database
      const newEmployeeId = crypto.randomUUID();
      const newRateId = crypto.randomUUID();
      const newBenefitId = crypto.randomUUID();

      const newRecord: EmployeeJoinedData = {
        employee_id: newEmployeeId,
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        full_name: `${formData.first_name.trim()} ${formData.last_name.trim()}`,
        date_of_hire: formData.date_of_hire || null,
        status: formData.status,
        current_rate: {
          rate_id: newRateId,
          base_hourly_rate: Number(formData.base_hourly_rate) || 0,
          vacation_rate: Number(formData.vacation_rate) || 0,
          holiday_rate: Number(formData.holiday_rate) || 0,
          profit_sharing_rate: formData.profit_sharing_rate
            ? Number(formData.profit_sharing_rate)
            : null,
          effective_date: new Date().toISOString().split('T')[0],
        },
        benefits: {
          benefit_id: newBenefitId,
          has_401k: Boolean(formData.has_401k),
          has_health_insurance: Boolean(formData.has_health_insurance),
        },
      };

      // Attempt to save to Supabase via browser client if tables exist
      try {
        const { supabase } = await import('@/lib/hr/supabase');
        // Insert into employees
        const { error: empErr } = await (supabase as any).from('employees').insert({
          employee_id: newEmployeeId,
          first_name: formData.first_name.trim(),
          last_name: formData.last_name.trim(),
          date_of_hire: formData.date_of_hire || null,
          status: formData.status,
        });

        if (!empErr) {
          // Insert into payroll_rates
          await (supabase as any).from('payroll_rates').insert({
            rate_id: newRateId,
            employee_id: newEmployeeId,
            base_hourly_rate: Number(formData.base_hourly_rate) || 0,
            vacation_rate: Number(formData.vacation_rate) || 0,
            holiday_rate: Number(formData.holiday_rate) || 0,
            profit_sharing_rate: formData.profit_sharing_rate
              ? Number(formData.profit_sharing_rate)
              : null,
          });

          // Insert into fringe_benefits
          await (supabase as any).from('fringe_benefits').insert({
            benefit_id: newBenefitId,
            employee_id: newEmployeeId,
            has_401k: Boolean(formData.has_401k),
            has_health_insurance: Boolean(formData.has_health_insurance),
          });

          // Insert into unified workers table
          await (supabase as any).from('workers').insert({
            id: newEmployeeId,
            first_name: formData.first_name.trim(),
            last_name: formData.last_name.trim(),
            worker_type: 'in_house',
            date_of_hire: formData.date_of_hire || null,
            status: formData.status,
            is_active: formData.status === 'Active',
          });
        }
      } catch (saveErr) {
        console.warn('Direct client Supabase insert failed; updated local view:', saveErr);
      }

      setEmployees((prev) => [newRecord, ...prev]);
      setShowAddModal(false);
      setFormData({
        first_name: '',
        last_name: '',
        date_of_hire: new Date().toISOString().split('T')[0],
        status: 'Active',
        base_hourly_rate: 32.5,
        vacation_rate: 1.5,
        holiday_rate: 1.25,
        profit_sharing_rate: '',
        has_401k: true,
        has_health_insurance: true,
      });
    } catch (err: any) {
      alert(`Error creating employee: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-[#F1F4FD] text-[#142543] min-h-screen">
      {/* Top Banner / Navigation */}
      <div className="bg-white border-b border-slate-200 px-6 sm:px-8 py-5 shrink-0 sticky top-0 z-20 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] animate-pulse"></span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200 font-mono">
                Normalized Payroll Hub &bull; 3-Table Relational Schema
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-[#142543] flex items-center gap-3">
              <span>Employee Payroll Dashboard</span>
              <span className="text-xs font-mono font-normal text-slate-500 bg-[#F1F4FD] px-2.5 py-0.5 rounded-full border border-slate-200">
                employees &bull; payroll_rates &bull; fringe_benefits
              </span>
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Real-time joined master ledger reflecting employee records, wage determination schedules, 
              and active fringe benefit coverages (401k &amp; Health Insurance).
            </p>
          </div>

          <div className="flex items-center gap-3">
            {onBackToDashboard && (
              <button
                onClick={onBackToDashboard}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-[#142543] text-xs font-bold transition flex items-center gap-2 border border-slate-300 shadow-xs cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left text-xs"></i>
                <span>Operations Hub</span>
              </button>
            )}

            <button
              onClick={() => setShowCsvModal(true)}
              className="px-4 py-2 bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 font-bold rounded-xl text-xs transition shadow-xs flex items-center gap-2 cursor-pointer"
              title="Import Cleaned_Employees.csv to relationally populate employees, payroll_rates, and fringe_benefits"
            >
              <i className="fa-solid fa-file-csv text-[#2563EB] text-xs"></i>
              <span>Import CSV</span>
            </button>

            <button
              onClick={() => setShowAddModal(true)}
              className="px-4 py-2 bg-[#2563EB] hover:bg-blue-600 text-white font-bold rounded-xl text-xs transition shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-user-plus text-xs"></i>
              <span>Add New Employee</span>
            </button>
          </div>
        </div>
      </div>

      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed top-6 right-6 z-50 animate-fadeIn transition-all">
          <div
            className={`flex items-center gap-3 px-5 py-3 rounded-2xl shadow-2xl border text-xs font-semibold backdrop-blur-md ${
              toast.type === 'success'
                ? 'bg-emerald-950/90 text-emerald-200 border-emerald-600 shadow-emerald-950/50'
                : toast.type === 'warning'
                ? 'bg-amber-950/90 text-amber-200 border-amber-600 shadow-amber-950/50'
                : 'bg-rose-950/90 text-rose-200 border-rose-600 shadow-rose-950/50'
            }`}
          >
            <span className="text-base">
              {toast.type === 'success' ? 'âœ“' : toast.type === 'warning' ? 'âš ï¸' : 'âœ•'}
            </span>
            <span>{toast.message}</span>
            <button
              onClick={() => setToast(null)}
              className="ml-2 text-slate-400 hover:text-white font-bold"
            >
              âœ•
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto w-full p-6 sm:p-8 space-y-6 flex-1">
        {/* SQL Setup Notice Banner (Visible if 0 records loaded and not currently fetching) */}
        {!isLoadingList && employees.length === 0 && (
          <div className="p-5 rounded-2xl bg-gradient-to-r from-blue-950/60 to-indigo-950/60 border border-blue-800/80 shadow-xl space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center text-xl shrink-0 border border-blue-500/30">
                  âš¡
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Database Setup: Step 1 SQL Ready</h3>
                  <p className="text-xs text-blue-200/80 leading-relaxed mt-0.5">
                    The schema SQL migration script has been prepared at{' '}
                    <code className="bg-slate-900 px-1.5 py-0.5 rounded text-blue-300 font-mono">
                      supabase_schema_payroll.sql
                    </code>
                    . Execute it in your Supabase SQL Editor to initialize the{' '}
                    <span className="font-mono text-white">employees</span>,{' '}
                    <span className="font-mono text-white">payroll_rates</span>, and{' '}
                    <span className="font-mono text-white">fringe_benefits</span> tables with primary/foreign keys and RLS policies.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Master Table Client Component */}
        <EmployeePayrollTable
          initialEmployees={employees}
          onOpenAddModal={() => setShowAddModal(true)}
          onOpenCsvModal={() => setShowCsvModal(true)}
          onSelectEmployee={handleOpenEmployeeDetails}
          onSyncTSheets={handleSyncTSheets}
          isSyncingTSheets={isSyncingTSheets}
        />
      </div>

      {/* "Add New Employee" Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl max-w-lg w-full flex flex-col overflow-hidden my-auto text-[#142543]">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-[#F8FAFC]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center font-bold">
                  <i className="fa-solid fa-user-plus text-xs"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-[#142543]">Add New Employee Record</h3>
                  <p className="text-[11px] text-slate-500">
                    Inserts into employees, payroll_rates, and fringe_benefits
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-[#142543] text-lg font-bold p-1 cursor-pointer"
              >
                &times;
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleCreateEmployee} className="p-6 space-y-4">
              {/* Employee Demographics */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    First Name *
                  </label>
                  <input
                    type="text"
                    name="first_name"
                    required
                    value={formData.first_name}
                    onChange={handleInputChange}
                    placeholder="e.g. Carlos"
                    className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-xs text-[#142543] focus:outline-none focus:border-[#2563EB] font-sans"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Last Name *
                  </label>
                  <input
                    type="text"
                    name="last_name"
                    required
                    value={formData.last_name}
                    onChange={handleInputChange}
                    placeholder="e.g. Rivera"
                    className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-xs text-[#142543] focus:outline-none focus:border-[#2563EB] font-sans"
                  />
                </div>
              </div>

              {/* Hire Date & Status */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Date of Hire
                  </label>
                  <input
                    type="date"
                    name="date_of_hire"
                    value={formData.date_of_hire}
                    onChange={handleInputChange}
                    className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-xs text-[#142543] focus:outline-none focus:border-[#2563EB] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Employment Status
                  </label>
                  <select
                    name="status"
                    value={formData.status}
                    onChange={handleInputChange}
                    className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-3 py-2 text-xs text-[#142543] focus:outline-none focus:border-[#2563EB] cursor-pointer"
                  >
                    <option value="Active">Active</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Terminated">Terminated</option>
                  </select>
                </div>
              </div>

              {/* Payroll Rate Section */}
              <div className="pt-2 border-t border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB] font-mono">
                  Initial Payroll Rate Schedule
                </span>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Base Rate ($/hr)</label>
                    <input
                      type="number"
                      step="0.25"
                      name="base_hourly_rate"
                      value={formData.base_hourly_rate}
                      onChange={handleInputChange}
                      className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-[#142543] font-mono focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Vacation ($/hr)</label>
                    <input
                      type="number"
                      step="0.25"
                      name="vacation_rate"
                      value={formData.vacation_rate}
                      onChange={handleInputChange}
                      className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-[#142543] font-mono focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Holiday ($/hr)</label>
                    <input
                      type="number"
                      step="0.25"
                      name="holiday_rate"
                      value={formData.holiday_rate}
                      onChange={handleInputChange}
                      className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-[#142543] font-mono focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              </div>

              {/* Fringe Benefits Checkboxes */}
              <div className="pt-2 border-t border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#142543] font-mono">
                  Fringe Benefit Elections
                </span>
                <div className="space-y-2 mt-2">
                  <label className="flex items-center gap-2.5 cursor-pointer bg-[#F1F4FD] p-2.5 rounded-xl border border-slate-200">
                    <input
                      type="checkbox"
                      name="has_401k"
                      checked={formData.has_401k}
                      onChange={handleInputChange}
                      className="w-4 h-4 text-[#2563EB] rounded border-slate-300 focus:ring-[#2563EB]"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-[#142543]">401(k) Retirement Plan</span>
                      <p className="text-[10px] text-slate-500">
                        Employee enrolled in company retirement plan
                      </p>
                    </div>
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer bg-[#F1F4FD] p-2.5 rounded-xl border border-slate-200">
                    <input
                      type="checkbox"
                      name="has_health_insurance"
                      checked={formData.has_health_insurance}
                      onChange={handleInputChange}
                      className="w-4 h-4 text-[#2563EB] rounded border-slate-300 focus:ring-[#2563EB]"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-[#142543]">Health Insurance Coverage</span>
                      <p className="text-[10px] text-slate-500">
                        Enrolled in company medical / health plan
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-[#2563EB] hover:bg-blue-600 text-white font-bold rounded-xl text-xs transition shadow-xs flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Employee &rarr;</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Legacy Cleaned_Employees.csv Upload Modal */}
      <CsvUploadModal
        isOpen={showCsvModal}
        onClose={() => setShowCsvModal(false)}
        onSuccess={(imported) => {
          setEmployees((prev) => [...imported, ...prev]);
        }}
        onToast={showToast}
      />

      {/* Employee Details, Rate History, Jobs, & Audit Trail Modal */}
      <EmployeeDetailModal
        isOpen={showDetailModal}
        onClose={() => {
          setShowDetailModal(false);
          setSelectedEmpSummary(null);
        }}
        summary={selectedEmpSummary}
        isLoading={isLoadingDetails}
        onSaveUpdates={handleSaveEmployeeUpdates}
        onToast={showToast}
      />
    </div>
  );
}
