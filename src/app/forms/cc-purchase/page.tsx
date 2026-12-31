'use client';

import React, { Suspense } from 'react';
import PmCcPurchaseForm from '@/components/forms/PmCcPurchaseForm';

export default function CcPurchaseFormPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading form...</div>}>
      <PmCcPurchaseForm />
    </Suspense>
  );
}
