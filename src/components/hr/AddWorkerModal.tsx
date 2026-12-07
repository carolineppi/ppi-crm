'use client';

import React from 'react';

interface AddWorkerModalProps {
  isOpen: boolean;
  onClose: () => void;
  newWorkerForm: {
    first_name: string;
    last_name: string;
    worker_type: 'in_house' | 'subcontractor';
    subcontractor_company: string;
  };
  setNewWorkerForm: React.Dispatch<
    React.SetStateAction<{
      first_name: string;
      last_name: string;
      worker_type: 'in_house' | 'subcontractor';
      subcontractor_company: string;
    }>
  >;
  isSavingWorker: boolean;
  onSaveWorker: () => void;
}

export default function AddWorkerModal({
  isOpen,
  onClose,
  newWorkerForm,
  setNewWorkerForm,
  isSavingWorker,
  onSaveWorker,
}: AddWorkerModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 font-sans">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5 animate-fadeIn">
        <div className="flex justify-between items-center border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-xl">👤</span>
            <h3 className="text-base font-bold text-white">Add Worker to Personnel Database</h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-lg font-bold"
          >
            &times;
          </button>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Register this worker in Supabase to link future timesheets, ConnectPay import codes, and wage schedules.
        </p>

        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">First Name:</label>
              <input
                type="text"
                value={newWorkerForm.first_name}
                onChange={(e) => setNewWorkerForm({ ...newWorkerForm, first_name: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                placeholder="First Name"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">Last Name:</label>
              <input
                type="text"
                value={newWorkerForm.last_name}
                onChange={(e) => setNewWorkerForm({ ...newWorkerForm, last_name: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                placeholder="Last Name"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">Worker Classification:</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewWorkerForm({ ...newWorkerForm, worker_type: 'in_house' })}
                className={`py-2 px-3 rounded-lg border font-bold text-xs transition ${
                  newWorkerForm.worker_type === 'in_house'
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                🏢 In-House (W2)
              </button>
              <button
                type="button"
                onClick={() => setNewWorkerForm({ ...newWorkerForm, worker_type: 'subcontractor' })}
                className={`py-2 px-3 rounded-lg border font-bold text-xs transition ${
                  newWorkerForm.worker_type === 'subcontractor'
                    ? 'bg-purple-600 border-purple-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                💼 1099 Subcontractor
              </button>
            </div>
          </div>

          {newWorkerForm.worker_type === 'subcontractor' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">Subcontractor Business / LLC:</label>
              <input
                type="text"
                value={newWorkerForm.subcontractor_company}
                onChange={(e) => setNewWorkerForm({ ...newWorkerForm, subcontractor_company: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                placeholder="e.g. Apex Installations LLC"
              />
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-700 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSaveWorker}
            disabled={isSavingWorker}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg text-xs transition shadow flex items-center gap-1.5 disabled:opacity-50"
          >
            {isSavingWorker ? 'Saving...' : 'Save & Link Worker'}
          </button>
        </div>
      </div>
    </div>
  );
}
