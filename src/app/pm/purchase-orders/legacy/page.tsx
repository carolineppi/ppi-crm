'use client';

import React, { Suspense } from 'react';
import LegacyPoForm from '@/components/forms/LegacyPoForm';

export default function LegacyPurchaseOrderPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading form...</div>}>
      <LegacyPoForm />
    </Suspense>
  );
}
