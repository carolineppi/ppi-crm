'use client';

import React, { Suspense } from 'react';
import LegacyCoForm from '@/components/forms/LegacyCoForm';

export default function LegacyChangeOrderPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading form...</div>}>
      <LegacyCoForm />
    </Suspense>
  );
}
