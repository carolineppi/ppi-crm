'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { isLegacyRoute } from '@/lib/auth/roles';

export default function MainContentShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const isFullBleed =
    pathname === '/login' ||
    pathname.startsWith('/forms') ||
    isLegacyRoute(pathname);

  if (isFullBleed) {
    return <main className="w-full min-h-screen">{children}</main>;
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {children}
    </main>
  );
}
