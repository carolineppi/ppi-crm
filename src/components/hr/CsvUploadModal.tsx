'use client';

import React, { useState, useRef } from 'react';
import { EmployeeJoinedData } from '@/types/payroll';
import { getStoredUser } from '@/lib/hr/auth';

interface CsvUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (imported: EmployeeJoinedData[]) => void;
  onToast: (type: 'success' | 'error' | 'warning', message: string) => void;
}

export default function CsvUploadModal({
  isOpen,
  onClose,
  onSuccess,
  onToast,
}: CsvUploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.name.endsWith('.csv') || droppedFile.type === 'text/csv') {
        setFile(droppedFile);
      } else {
        onToast('error', 'Please drop a valid .csv file (e.g. Cleaned_Employees.csv).');
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
    }
  };

  const handleUploadSubmit = async () => {
    if (!file) {
      onToast('error', 'Please select a CSV file first.');
      return;
    }

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const user = getStoredUser();
      const headers: Record<string, string> = {};
      if (user?.accessToken) {
        headers['Authorization'] = `Bearer ${user.accessToken}`;
      }

      const res = await fetch('/api/hr/employees/upload-csv', {
        method: 'POST',
        headers,
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || data.status !== 'success') {
        throw new Error(data.message || 'Failed to import CSV data.');
      }

      if (data.database_errors_count && data.database_errors_count > 0) {
        onToast(
          'warning',
          `Parsed ${data.imported_count} employees from CSV. (Note: Supabase SQL table creation may be pending in your dashboard).`
        );
      } else {
        onToast(
          'success',
          `Successfully imported and relationally linked ${data.imported_count} employees into Supabase!`
        );
      }

      onSuccess(data.employees || []);
      onClose();
      setFile(null);
    } catch (err: any) {
      console.error('CSV upload error:', err);
      onToast('error', err.message || 'Failed to upload and parse CSV.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-lg w-full flex flex-col overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-800 flex justify-between items-center bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600/20 text-emerald-400 flex items-center justify-center font-bold">
              ðŸ“‘
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Import Legacy Personnel CSV</h3>
              <p className="text-[11px] text-slate-400">
                Populates employees, payroll_rates, and fringe_benefits
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-lg font-bold p-1"
          >
            âœ•
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">
            Upload your <code className="bg-slate-950 px-1.5 py-0.5 rounded text-emerald-400 font-mono">Cleaned_Employees.csv</code> file.
            The server parser splits full names into first and last names, calculates wage and fringe rates,
            and converts 401(k) / Health Insurance flags into relational records.
          </p>

          {/* Drag & Drop Target */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition flex flex-col items-center justify-center gap-3 ${
              isDragOver
                ? 'border-emerald-500 bg-emerald-950/30'
                : file
                ? 'border-blue-500 bg-blue-950/20'
                : 'border-slate-700 hover:border-slate-500 bg-slate-950/60'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              accept=".csv"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="w-12 h-12 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center text-2xl">
              {file ? 'ðŸ“Š' : 'ðŸ“‚'}
            </div>

            {file ? (
              <div className="space-y-1">
                <span className="text-xs font-bold text-white font-mono">{file.name}</span>
                <p className="text-[10px] text-slate-400">
                  {(file.size / 1024).toFixed(1)} KB &bull; Ready to process
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <span className="text-xs font-bold text-slate-300">
                  Click to browse or drop Cleaned_Employees.csv here
                </span>
                <p className="text-[10px] text-slate-500">
                  Expected headers: Tab_Name, Full_Name, Base_Hourly_Rate, Vacation_Rate, etc.
                </p>
              </div>
            )}
          </div>

          {/* Sample Format Preview Card */}
          <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[10px] text-slate-400 font-mono space-y-1">
            <div className="text-slate-500 uppercase tracking-wider text-[9px] font-bold">
              Expected Column Headers
            </div>
            <div className="truncate text-slate-300">
              Tab_Name, Full_Name, Base_Hourly_Rate, Vacation_Rate, Holiday_Rate, Profit_Sharing, Has_401K, Has_Health_Ins, Hire_Date_Info
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="px-4 py-2 border border-slate-700 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 transition disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleUploadSubmit}
            disabled={!file || isUploading}
            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition shadow flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {isUploading ? (
              <>
                <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                <span>Relational Ingestion...</span>
              </>
            ) : (
              <>
                <span>âš¡ Import &amp; Populate Tables</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
