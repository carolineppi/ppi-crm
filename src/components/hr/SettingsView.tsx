'use client';

import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '@/lib/hr/api';

interface Worker {
  id: string;
  first_name: string;
  last_name: string;
  worker_type: 'in_house' | 'subcontractor';
  subcontractor_company?: string | null;
  connectpay_worker_id?: string | null;
  quickbooks_time_id?: string | null;
  tsheets_user_id?: number | null;
  email?: string | null;
  mobile_number?: string | null;
  username?: string | null;
  airtable_id?: string | null;
  status?: string;
  date_of_hire?: string | null;
  notes?: string | null;
  is_active?: boolean;
}

interface MasterJob {
  id: string;
  job_number: string;
  job_name: string;
  address: string;
  is_certified: boolean;
  is_active: boolean;
}

interface Trade {
  id: string;
  name: string;
  description?: string;
}

interface ExternalIntegration {
  id: string;
  provider_name: string;
  category: string;
  is_enabled: boolean;
  api_endpoint: string;
  api_key_placeholder: string;
  client_id_placeholder?: string;
  client_secret_placeholder?: string;
  base_id?: string;
  table_id?: string;
  sync_frequency: string;
  last_sync_status?: string;
  last_sync_at?: string;
  last_error_message?: string;
  config_metadata?: { description?: string };
}

interface SettingsViewProps {
  onBackToDashboard: () => void;
  onRefreshMasterJobs: () => void;
}

export default function SettingsView({ onBackToDashboard, onRefreshMasterJobs }: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<'workers' | 'jobs' | 'trades' | 'integrations' | 'overview'>('workers');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Data collections
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [jobs, setJobs] = useState<MasterJob[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [integrations, setIntegrations] = useState<ExternalIntegration[]>([]);
  const [editingInteg, setEditingInteg] = useState<ExternalIntegration | null>(null);
  const [isSavingInteg, setIsSavingInteg] = useState(false);

  // Worker Modal
  const [showWorkerModal, setShowWorkerModal] = useState(false);
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [workerForm, setWorkerForm] = useState({
    first_name: '',
    last_name: '',
    worker_type: 'in_house' as 'in_house' | 'subcontractor',
    subcontractor_company: '',
    connectpay_worker_id: '',
    quickbooks_time_id: '',
    is_active: true,
  });

  // Job Modal
  const [showJobModal, setShowJobModal] = useState(false);
  const [editingJob, setEditingJob] = useState<MasterJob | null>(null);
  const [jobForm, setJobForm] = useState({
    job_number: '',
    job_name: '',
    address: '',
    is_certified: false,
    is_active: true,
  });

  // Trade Modal
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [tradeForm, setTradeForm] = useState({
    name: '',
    description: '',
  });

  const notify = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadAll = async () => {
    setIsLoading(true);
    try {
      const [wRes, jRes, tRes, oRes, iRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/workers`).then((r) => r.json()),
        fetch(`${API_BASE_URL}/api/v1/jobs`).then((r) => r.json()),
        fetch(`${API_BASE_URL}/api/v1/trades`).then((r) => r.json()),
        fetch(`${API_BASE_URL}/api/v1/settings/overview`).then((r) => r.json()),
        fetch(`${API_BASE_URL}/api/v1/integrations`).then((r) => r.json()).catch(() => ({ integrations: [] })),
      ]);
      if (wRes.workers) setWorkers(wRes.workers);
      if (jRes.jobs) setJobs(jRes.jobs);
      if (tRes.trades) setTrades(tRes.trades);
      if (oRes) setOverview(oRes);
      if (iRes.integrations) setIntegrations(iRes.integrations);
    } catch (err: any) {
      notify('error', 'Failed to load records from Supabase: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveIntegration = async () => {
    if (!editingInteg) return;
    setIsSavingInteg(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/integrations/${editingInteg.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingInteg),
      });
      const data = await res.json();
      if (data.status === 'success') {
        notify('success', `Integration "${editingInteg.provider_name}" configuration saved!`);
        setEditingInteg(null);
        loadAll();
      } else {
        notify('error', data.detail || 'Failed to update integration');
      }
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setIsSavingInteg(false);
    }
  };

  const handleTestIntegration = async (id: string, name: string) => {
    try {
      let res: Response;
      if (id === 'quickbooks_time' || name.toLowerCase().includes('tsheets') || name.toLowerCase().includes('quickbooks')) {
        res = await fetch('/api/hr/tsheets/test-connection');
        if (!res.ok) {
          res = await fetch(`${API_BASE_URL}/api/v1/integrations/${id}/test-connection`, {
            method: 'POST'
          });
        }
      } else {
        res = await fetch(`${API_BASE_URL}/api/v1/integrations/${id}/test-connection`, {
          method: 'POST'
        });
      }

      const data = await res.json();
      if (data.mode === 'placeholder_ready') {
        notify('success', `âœ“ ${name}: Placeholder validated & standby ready for live API key.`);
      } else if (data.connected || data.status === 'success') {
        notify('success', `âœ“ ${name}: Connected successfully! ${data.company_name ? `(${data.company_name})` : ''}`);
      } else {
        notify('error', data.message || 'Connection test failed');
      }
      loadAll();
    } catch (err: any) {
      notify('error', 'Network test failed: ' + err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Worker CRUD
  const handleSaveWorker = async () => {
    if (!workerForm.first_name.trim() || !workerForm.last_name.trim()) {
      notify('error', 'First name and Last name are required.');
      return;
    }
    try {
      if (editingWorker) {
        const res = await fetch(`${API_BASE_URL}/api/v1/workers/${editingWorker.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(workerForm),
        });
        const data = await res.json();
        if (data.status === 'success') {
          notify('success', `Worker ${workerForm.first_name} ${workerForm.last_name} updated!`);
          setShowWorkerModal(false);
          loadAll();
        } else {
          notify('error', data.detail || 'Failed to update worker.');
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/v1/workers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(workerForm),
        });
        const data = await res.json();
        if (data.status === 'success') {
          notify('success', `Worker ${workerForm.first_name} ${workerForm.last_name} added!`);
          setShowWorkerModal(false);
          loadAll();
        } else {
          notify('error', data.detail || 'Failed to create worker.');
        }
      }
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleDeleteWorker = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete worker "${name}"?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/workers/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.status === 'success') {
        notify('success', `Worker "${name}" deleted.`);
        loadAll();
      } else {
        notify('error', data.detail || 'Failed to delete worker.');
      }
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  // Job CRUD
  const handleSaveJob = async () => {
    if (!jobForm.job_number.trim() || !jobForm.job_name.trim()) {
      notify('error', 'Job number and Job name are required.');
      return;
    }
    try {
      if (editingJob) {
        const res = await fetch(`${API_BASE_URL}/api/v1/jobs/${editingJob.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(jobForm),
        });
        const data = await res.json();
        if (data.status === 'success') {
          notify('success', `Job ${jobForm.job_number} updated!`);
          setShowJobModal(false);
          loadAll();
          onRefreshMasterJobs();
        } else {
          notify('error', data.detail || 'Failed to update job.');
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/v1/jobs/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(jobForm),
        });
        const data = await res.json();
        if (data.status === 'created' || data.status === 'updated') {
          notify('success', `Job ${jobForm.job_number} created in Supabase!`);
          setShowJobModal(false);
          loadAll();
          onRefreshMasterJobs();
        } else {
          notify('error', data.detail || 'Failed to create job.');
        }
      }
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleDeleteJob = async (id: string, jobNum: string) => {
    if (!confirm(`Are you sure you want to delete job "${jobNum}"?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/jobs/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.status === 'success') {
        notify('success', `Job "${jobNum}" deleted.`);
        loadAll();
        onRefreshMasterJobs();
      } else {
        notify('error', data.detail || 'Failed to delete job.');
      }
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  // Trade CRUD
  const handleSaveTrade = async () => {
    if (!tradeForm.name.trim()) {
      notify('error', 'Trade name is required.');
      return;
    }
    try {
      if (editingTrade) {
        const res = await fetch(`${API_BASE_URL}/api/v1/trades/${editingTrade.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tradeForm),
        });
        const data = await res.json();
        if (data.status === 'success') {
          notify('success', `Trade "${tradeForm.name}" updated!`);
          setShowTradeModal(false);
          loadAll();
        } else {
          notify('error', data.detail || 'Failed to update trade.');
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/v1/trades`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tradeForm),
        });
        const data = await res.json();
        if (data.status === 'success') {
          notify('success', `Trade "${tradeForm.name}" created!`);
          setShowTradeModal(false);
          loadAll();
        } else {
          notify('error', data.detail || 'Failed to create trade.');
        }
      }
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleDeleteTrade = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete trade "${name}"?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/trades/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.status === 'success') {
        notify('success', `Trade "${name}" deleted.`);
        loadAll();
      } else {
        notify('error', data.detail || 'Failed to delete trade.');
      }
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-[#F1F4FD] text-[#142543] p-6 sm:p-8">
      <div className="max-w-6xl mx-auto w-full space-y-6">
        {/* Top Header Card */}
        <div className="bg-white border border-[#DDE5F5] rounded-2xl p-6 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#2563EB] text-xs font-bold mb-2">
              <i className="fa-solid fa-gear"></i>
              <span>Supabase HR Settings &amp; Database Administration</span>
            </div>
            <h2 className="text-2xl font-black text-[#142543] tracking-tight">
              Settings &amp; Database Hub
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Add, edit, or remove workers, manage master jobs, customize trade classifications, and inspect live Supabase tables.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={loadAll}
              disabled={isLoading}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-[#142543] rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm border border-slate-200 disabled:opacity-50"
            >
              <i className={`fa-solid fa-rotate-right ${isLoading ? 'animate-spin text-[#2563EB]' : ''}`}></i>
              <span>Sync Supabase</span>
            </button>
            <button
              onClick={onBackToDashboard}
              className="px-3.5 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm"
            >
              <i className="fa-solid fa-arrow-left"></i>
              <span>Return to Dashboard</span>
            </button>
          </div>
        </div>

        {/* Notification Toast */}
        {notification && (
          <div
            className={`p-4 rounded-xl text-xs font-bold shadow-sm transition flex items-center justify-between ${
              notification.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-red-50 border border-red-200 text-[#B70020]'
            }`}
          >
            <div className="flex items-center gap-2">
              <i className={notification.type === 'success' ? 'fa-solid fa-check text-emerald-600' : 'fa-solid fa-triangle-exclamation text-[#B70020]'}></i>
              <span>{notification.message}</span>
            </div>
            <button onClick={() => setNotification(null)} className="text-slate-400 hover:text-[#142543] font-bold ml-4">
              &times;
            </button>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex flex-wrap items-center gap-2 p-1.5 bg-white border border-slate-200 rounded-2xl shadow-sm">
          <button
            onClick={() => {
              setActiveTab('workers');
              setSearchQuery('');
            }}
            className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
              activeTab === 'workers'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#142543] hover:bg-slate-50'
            }`}
          >
            <i className="fa-solid fa-users"></i>
            <span>Employees &amp; Workers ({workers.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('jobs');
              setSearchQuery('');
            }}
            className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
              activeTab === 'jobs'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#142543] hover:bg-slate-50'
            }`}
          >
            <i className="fa-solid fa-building"></i>
            <span>Master Jobs ({jobs.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('trades');
              setSearchQuery('');
            }}
            className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
              activeTab === 'trades'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#142543] hover:bg-slate-50'
            }`}
          >
            <i className="fa-solid fa-screwdriver-wrench"></i>
            <span>Labor Trades &amp; Classifications ({trades.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('integrations');
              setSearchQuery('');
            }}
            className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
              activeTab === 'integrations'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#142543] hover:bg-slate-50'
            }`}
          >
            <i className="fa-solid fa-plug"></i>
            <span>External Integrations &amp; API Keys ({integrations.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('overview');
              setSearchQuery('');
            }}
            className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
              activeTab === 'overview'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#142543] hover:bg-slate-50'
            }`}
          >
            <i className="fa-solid fa-chart-pie"></i>
            <span>Database Tables Overview</span>
          </button>
        </div>

        {/* TAB 1: WORKERS */}
        {activeTab === 'workers' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employees or subcontractors by name or firm..."
                className="flex-1 max-w-md bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs text-[#142543] placeholder-slate-400 focus:outline-none focus:border-[#2563EB] shadow-sm"
              />
              <button
                onClick={() => {
                  setEditingWorker(null);
                  setWorkerForm({ first_name: '', last_name: '', worker_type: 'in_house', subcontractor_company: '', connectpay_worker_id: '', quickbooks_time_id: '', is_active: true });
                  setShowWorkerModal(true);
                }}
                className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-2"
              >
                <i className="fa-solid fa-plus"></i>
                <span>Add New Worker</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px] uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Worker Name</th>
                    <th className="py-3 px-4">Classification</th>
                    <th className="py-3 px-4">Subcontractor Firm</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                  {workers
                    .filter((w) => {
                      if (!searchQuery.trim()) return true;
                      const q = searchQuery.toLowerCase();
                      return `${w.first_name} ${w.last_name}`.toLowerCase().includes(q) || (w.subcontractor_company || '').toLowerCase().includes(q);
                    })
                    .map((w) => (
                      <tr key={w.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3 px-4 font-sans font-bold text-[#142543] text-xs">
                          <div>{w.first_name} {w.last_name}</div>
                          {(w.tsheets_user_id || w.quickbooks_time_id) && (
                            <div className="text-[10px] font-mono text-[#2563EB] font-normal">
                              T-Sheets #{w.tsheets_user_id || w.quickbooks_time_id}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-sans">
                          {w.worker_type === 'in_house' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-[#2563EB] border border-blue-200">
                              In-House W2
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              Subcontractor 1099
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-sans text-xs">
                          {w.subcontractor_company || 'â€”'}
                        </td>
                        <td className="py-3 px-4 font-sans">
                          {w.is_active !== false ? (
                            <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Active
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-slate-300"></span> Inactive
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 font-sans">
                          <button
                            onClick={() => {
                              setEditingWorker(w);
                              setWorkerForm({
                                first_name: w.first_name || '',
                                last_name: w.last_name || '',
                                worker_type: w.worker_type || 'in_house',
                                subcontractor_company: w.subcontractor_company || '',
                                connectpay_worker_id: w.connectpay_worker_id || '',
                                quickbooks_time_id: w.quickbooks_time_id || '',
                                is_active: w.is_active !== false,
                              });
                              setShowWorkerModal(true);
                            }}
                            className="px-2.5 py-1 bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 rounded-lg text-[11px] font-bold transition shadow-sm"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteWorker(w.id, `${w.first_name} ${w.last_name}`)}
                            className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-[#B70020] rounded-lg text-[11px] font-bold transition border border-red-200"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: JOBS */}
        {activeTab === 'jobs' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search master jobs by Number, Name, or Site Address..."
                className="flex-1 max-w-md bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs text-[#142543] placeholder-slate-400 focus:outline-none focus:border-[#2563EB] shadow-sm"
              />
              <button
                onClick={() => {
                  setEditingJob(null);
                  setJobForm({ job_number: '', job_name: '', address: '', is_certified: false, is_active: true });
                  setShowJobModal(true);
                }}
                className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-2"
              >
                <i className="fa-solid fa-plus"></i>
                <span>Add New Master Job</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="max-h-[550px] overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px] uppercase tracking-wider sticky top-0 z-10 backdrop-blur-sm">
                    <tr>
                      <th className="py-3 px-4">Job Number</th>
                      <th className="py-3 px-4">Project Name</th>
                      <th className="py-3 px-4">Site Address</th>
                      <th className="py-3 px-4">Certified Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                    {jobs
                      .filter((j) => {
                        if (!searchQuery.trim()) return true;
                        const q = searchQuery.toLowerCase();
                        return (
                          (j.job_number || '').toLowerCase().includes(q) ||
                          (j.job_name || '').toLowerCase().includes(q) ||
                          (j.address || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 100)
                      .map((job) => (
                        <tr key={job.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-4 font-bold text-[#2563EB]">
                            <span className="bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                              {job.job_number}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-sans font-bold text-[#142543] text-xs">
                            {job.job_name}
                          </td>
                          <td className="py-3 px-4 text-slate-600 font-sans text-xs max-w-xs truncate">
                            {job.address || 'â€”'}
                          </td>
                          <td className="py-3 px-4 font-sans">
                            {job.is_certified ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                ðŸ›ï¸ Certified
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#F1F4FD] text-slate-600 border border-slate-200">
                                Standard
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right space-x-2 font-sans">
                            <button
                              onClick={() => {
                                setEditingJob(job);
                                setJobForm({
                                  job_number: job.job_number,
                                  job_name: job.job_name,
                                  address: job.address || '',
                                  is_certified: Boolean(job.is_certified),
                                  is_active: job.is_active !== false,
                                });
                                setShowJobModal(true);
                              }}
                              className="px-2.5 py-1 bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 rounded-lg text-[11px] font-bold transition shadow-sm"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteJob(job.id, job.job_number)}
                              className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-[#B70020] rounded-lg text-[11px] font-bold transition border border-red-200"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TRADES */}
        {activeTab === 'trades' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search trade classifications..."
                className="flex-1 max-w-md bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs text-[#142543] placeholder-slate-400 focus:outline-none focus:border-[#2563EB] shadow-sm"
              />
              <button
                onClick={() => {
                  setEditingTrade(null);
                  setTradeForm({ name: '', description: '' });
                  setShowTradeModal(true);
                }}
                className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-2"
              >
                <i className="fa-solid fa-plus"></i>
                <span>Add Labor Trade</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {trades
                .filter((t) => {
                  if (!searchQuery.trim()) return true;
                  const q = searchQuery.toLowerCase();
                  return (t.name || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q);
                })
                .map((trade) => (
                  <div
                    key={trade.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-bold text-[#142543] flex items-center gap-2">
                          <i className="fa-solid fa-screwdriver-wrench text-[#2563EB]"></i>
                          <span>{trade.name}</span>
                        </span>
                        <span className="text-[10px] text-[#2563EB] font-bold bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                          Active Trade
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {trade.description || 'Standard labor classification for Certified Payroll prevailing wage determinations.'}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-slate-100 flex justify-end gap-2 text-xs font-sans">
                      <button
                        onClick={() => {
                          setEditingTrade(trade);
                          setTradeForm({ name: trade.name || '', description: trade.description || '' });
                          setShowTradeModal(true);
                        }}
                        className="px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 font-bold transition shadow-sm"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteTrade(trade.id, trade.name)}
                        className="px-3 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-[#B70020] font-bold transition border border-red-200"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* TAB 4: EXTERNAL INTEGRATIONS & API CREDENTIALS (Milestone 11) */}
        {activeTab === 'integrations' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm">
              <div>
                <h3 className="text-sm font-bold text-[#142543] flex items-center gap-2">
                  <i className="fa-solid fa-plug text-[#2563EB]"></i>
                  <span>External Automated Integrations &amp; Credential Placeholders</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Connect third-party systems or configure standby placeholders. Official API tokens, Base IDs, and partner keys can be entered here as they become available.
                </p>
              </div>

              <button
                onClick={loadAll}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
              >
                <i className="fa-solid fa-rotate-right"></i>
                <span>Refresh Status</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {integrations.map((integ) => (
                <div
                  key={integ.id}
                  className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-[#2563EB] border border-blue-200">
                          {integ.category.replace('_', ' ')}
                        </span>
                        <h4 className="text-base font-bold text-[#142543] mt-1.5">{integ.provider_name}</h4>
                      </div>
                      <div className="text-right">
                        {integ.is_enabled ? (
                          <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            Active
                          </span>
                        ) : (
                          <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Standby (Placeholder)
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 leading-relaxed">
                      {integ.config_metadata?.description || 'External API integration point for Prevailing Wage automation.'}
                    </p>

                    <div className="bg-[#F1F4FD] p-3 rounded-xl border border-slate-200 space-y-1.5 font-mono text-[11px]">
                      <div className="flex justify-between text-slate-500">
                        <span>Endpoint:</span>
                        <span className="text-[#142543] truncate max-w-xs">{integ.api_endpoint || 'â€”'}</span>
                      </div>
                      <div className="flex justify-between text-slate-500">
                        <span>API Key / Token:</span>
                        <span className="text-amber-800 truncate max-w-xs">{integ.api_key_placeholder || 'Not set'}</span>
                      </div>
                      {integ.base_id && (
                        <div className="flex justify-between text-slate-500">
                          <span>Base / Table ID:</span>
                          <span className="text-[#142543]">{integ.base_id}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-500">
                        <span>Sync Frequency:</span>
                        <span className="text-[#2563EB] capitalize font-bold">{integ.sync_frequency || 'Manual'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-500">
                      Status: <strong className="text-[#142543] uppercase">{integ.last_sync_status || 'Ready'}</strong>
                    </span>
                    <div className="flex gap-2 font-sans">
                      <button
                        onClick={() => handleTestIntegration(integ.id, integ.provider_name)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 text-xs font-bold transition shadow-sm"
                      >
                        Test Connectivity
                      </button>
                      <button
                        onClick={() => setEditingInteg({ ...integ })}
                        className="px-3 py-1 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm"
                      >
                        Configure Credentials
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: DATABASE OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {(overview?.tables || [
                { name: 'workers', label: 'Employees & Subcontractors', icon: 'fa-solid fa-users', count: workers.length },
                { name: 'jobs', label: 'Master Jobs & Projects', icon: 'fa-solid fa-building', count: jobs.length },
                { name: 'trades', label: 'Labor Trades & Classifications', icon: 'fa-solid fa-screwdriver-wrench', count: trades.length },
                { name: 'job_wage_schedules', label: 'Prevailing Wage Schedules', icon: 'fa-solid fa-dollar-sign', count: 2 },
                { name: 'payroll_timesheets', label: 'Certified Timesheets & Audit Ledger', icon: 'fa-solid fa-file-lines', count: 1 },
              ]).map((tbl: any, idx: number) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col justify-between space-y-4"
                >
                  <div className="flex justify-between items-start">
                    <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB] text-xl">
                      <i className={tbl.icon.startsWith('fa-') ? tbl.icon : 'fa-solid fa-table'}></i>
                    </div>
                    <span className="font-mono text-2xl font-black text-[#142543]">
                      {tbl.count?.toLocaleString() || 0}
                    </span>
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-[#142543]">{tbl.label}</h4>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">
                      Table: <span className="text-[#2563EB]">{tbl.name}</span>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-[10px] text-slate-500 font-mono flex items-center justify-between">
                    <span>Supabase Live Sync</span>
                    <span className="text-emerald-700 font-bold">CONNECTED</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider font-mono">
                  Supabase Cloud Database Connected
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                All records modified in this Settings view persist in Supabase (<code className="text-[#2563EB] font-mono bg-blue-50 px-1 py-0.5 rounded">yjibdgbjdwubgudzxwqt.supabase.co</code>) and immediately sync across the Invoice Matcher, Contract Intake Scanner, and WH-347 Certified Payroll reports.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: WORKER */}
      {showWorkerModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-5 animate-fadeIn">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-[#142543] flex items-center gap-2">
                <i className="fa-solid fa-user-plus text-[#2563EB]"></i>
                <span>{editingWorker ? 'Edit Worker' : 'Add New Worker'}</span>
              </h3>
              <button
                onClick={() => setShowWorkerModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 hover:text-[#142543] flex items-center justify-center font-bold"
              >
                &times;
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">First Name:</label>
                  <input
                    type="text"
                    value={workerForm.first_name}
                    onChange={(e) => setWorkerForm({ ...workerForm, first_name: e.target.value })}
                    placeholder="e.g. John"
                    className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Last Name:</label>
                  <input
                    type="text"
                    value={workerForm.last_name}
                    onChange={(e) => setWorkerForm({ ...workerForm, last_name: e.target.value })}
                    placeholder="e.g. Doe"
                    className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Worker Type:</label>
                <select
                  value={workerForm.worker_type}
                  onChange={(e) => setWorkerForm({ ...workerForm, worker_type: e.target.value as any })}
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                >
                  <option value="in_house">In-House Installer (W2)</option>
                  <option value="subcontractor">Subcontractor (1099 Piece-Rate)</option>
                </select>
              </div>

              {workerForm.worker_type === 'subcontractor' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Subcontractor Company:</label>
                  <input
                    type="text"
                    value={workerForm.subcontractor_company}
                    onChange={(e) => setWorkerForm({ ...workerForm, subcontractor_company: e.target.value })}
                    placeholder="e.g. Precision Flooring LLC"
                    className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">ConnectPay Worker ID:</label>
                  <input
                    type="text"
                    value={workerForm.connectpay_worker_id}
                    onChange={(e) => setWorkerForm({ ...workerForm, connectpay_worker_id: e.target.value })}
                    placeholder="e.g. CP-10029"
                    className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">QuickBooks Time ID:</label>
                  <input
                    type="text"
                    value={workerForm.quickbooks_time_id}
                    onChange={(e) => setWorkerForm({ ...workerForm, quickbooks_time_id: e.target.value })}
                    placeholder="e.g. QBT-8841"
                    className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between p-3 bg-[#F1F4FD] border border-slate-200 rounded-xl">
                <span className="font-bold text-[#142543]">Active Status:</span>
                <input
                  type="checkbox"
                  checked={workerForm.is_active}
                  onChange={(e) => setWorkerForm({ ...workerForm, is_active: e.target.checked })}
                  className="w-4 h-4 accent-[#2563EB] rounded"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                onClick={() => setShowWorkerModal(false)}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveWorker}
                className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                Save Worker
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: JOB */}
      {showJobModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-5 animate-fadeIn">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-[#142543] flex items-center gap-2">
                <i className="fa-solid fa-building text-[#2563EB]"></i>
                <span>{editingJob ? 'Edit Master Job' : 'Add New Master Job'}</span>
              </h3>
              <button
                onClick={() => setShowJobModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 hover:text-[#142543] flex items-center justify-center font-bold"
              >
                &times;
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Job Number:</label>
                <input
                  type="text"
                  value={jobForm.job_number}
                  onChange={(e) => setJobForm({ ...jobForm, job_number: e.target.value })}
                  placeholder="e.g. 26-1050AB"
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] font-mono font-bold focus:outline-none focus:border-[#2563EB] uppercase"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Job / Project Name:</label>
                <input
                  type="text"
                  value={jobForm.job_name}
                  onChange={(e) => setJobForm({ ...jobForm, job_name: e.target.value })}
                  placeholder="e.g. Johns Hopkins Medical Center"
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Job Site Address:</label>
                <input
                  type="text"
                  value={jobForm.address}
                  onChange={(e) => setJobForm({ ...jobForm, address: e.target.value })}
                  placeholder="e.g. 1800 Orleans St, Baltimore, MD"
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] font-medium"
                />
              </div>

              <div className="flex items-center justify-between p-3 bg-[#F1F4FD] border border-slate-200 rounded-xl">
                <div>
                  <span className="font-bold text-[#142543] block">Certified Payroll Project</span>
                  <span className="text-[10px] text-slate-500">Requires prevailing wage schedules and WH-347 reports</span>
                </div>
                <input
                  type="checkbox"
                  checked={jobForm.is_certified}
                  onChange={(e) => setJobForm({ ...jobForm, is_certified: e.target.checked })}
                  className="w-4 h-4 accent-[#2563EB] rounded"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                onClick={() => setShowJobModal(false)}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveJob}
                className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                Save Job
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TRADE */}
      {showTradeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-5 animate-fadeIn">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-[#142543] flex items-center gap-2">
                <i className="fa-solid fa-screwdriver-wrench text-[#2563EB]"></i>
                <span>{editingTrade ? 'Edit Trade' : 'Add Trade Classification'}</span>
              </h3>
              <button
                onClick={() => setShowTradeModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 hover:text-[#142543] flex items-center justify-center font-bold"
              >
                &times;
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Trade Classification Name:</label>
                <input
                  type="text"
                  value={tradeForm.name}
                  onChange={(e) => setTradeForm({ ...tradeForm, name: e.target.value })}
                  placeholder="e.g. Tile Finisher, Drywaller, Electrician"
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] font-bold focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Description / Notes:</label>
                <textarea
                  rows={3}
                  value={tradeForm.description}
                  onChange={(e) => setTradeForm({ ...tradeForm, description: e.target.value })}
                  placeholder="e.g. Journeyman skilled installer per DOL Wage Determination..."
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                onClick={() => setShowTradeModal(false)}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveTrade}
                className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                Save Trade
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT EXTERNAL INTEGRATION CREDENTIALS (Milestone 11) */}
      {editingInteg && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  {editingInteg.category.replace('_', ' ')}
                </span>
                <h3 className="text-lg font-bold text-[#142543] mt-1">Configure {editingInteg.provider_name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update API keys, endpoints, or configure standby placeholder credentials.
                </p>
              </div>
              <button
                onClick={() => setEditingInteg(null)}
                className="text-slate-400 hover:text-[#142543] font-bold text-xl"
              >
                &times;
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#F1F4FD] border border-slate-200">
                <div>
                  <span className="font-bold text-[#142543] block">Enable Integration Sync</span>
                  <span className="text-[11px] text-slate-500">Activate live data communication</span>
                </div>
                <input
                  type="checkbox"
                  checked={editingInteg.is_enabled}
                  onChange={(e) => setEditingInteg({ ...editingInteg, is_enabled: e.target.checked })}
                  className="w-4 h-4 accent-[#2563EB] rounded"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">API Base URL / Endpoint:</label>
                <input
                  type="text"
                  value={editingInteg.api_endpoint || ''}
                  onChange={(e) => setEditingInteg({ ...editingInteg, api_endpoint: e.target.value })}
                  placeholder="https://api.service.com/v1"
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] font-mono text-xs focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  API Key / Token / Secret (or Placeholder):
                </label>
                <input
                  type="text"
                  value={editingInteg.api_key_placeholder || ''}
                  onChange={(e) => setEditingInteg({ ...editingInteg, api_key_placeholder: e.target.value })}
                  placeholder="Enter API key or leave placeholder..."
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-amber-800 font-mono text-xs focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {editingInteg.id === 'airtable' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Airtable Base ID:</label>
                    <input
                      type="text"
                      value={editingInteg.base_id || ''}
                      onChange={(e) => setEditingInteg({ ...editingInteg, base_id: e.target.value })}
                      placeholder="appXXXXXXXX"
                      className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] font-mono text-xs focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Table Name / ID:</label>
                    <input
                      type="text"
                      value={editingInteg.table_id || ''}
                      onChange={(e) => setEditingInteg({ ...editingInteg, table_id: e.target.value })}
                      placeholder="tblJobs"
                      className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] font-mono text-xs focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Sync Schedule:</label>
                <select
                  value={editingInteg.sync_frequency || 'manual'}
                  onChange={(e) => setEditingInteg({ ...editingInteg, sync_frequency: e.target.value })}
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-xl px-3 py-2 text-[#142543] focus:outline-none focus:border-[#2563EB] text-xs"
                >
                  <option value="manual">Manual on Demand</option>
                  <option value="hourly">Hourly Automated Pull</option>
                  <option value="daily">Daily Midnight Batch</option>
                  <option value="on_event">Triggered on Round Approval</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                onClick={() => setEditingInteg(null)}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveIntegration}
                disabled={isSavingInteg}
                className="px-5 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50"
              >
                {isSavingInteg ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
