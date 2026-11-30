import React from 'react';
import '@fortawesome/fontawesome-free/css/all.min.css';
import HrNavTabs from '@/components/hr/HrNavTabs';

export default function HrLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <HrNavTabs />
      <div className="max-w-7xl mx-auto p-4 sm:p-6">{children}</div>
    </div>
  );
}
