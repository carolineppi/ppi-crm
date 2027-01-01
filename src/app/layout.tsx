import type { Metadata } from 'next';
import './globals.css';
import AppNavBar from '@/components/AppNavBar';
import MainContentShell from '@/components/MainContentShell';

export const metadata: Metadata = {
  title: 'Job Tracker CRM - Dispatch & Estimating',
  description: 'Internal job tracking web application for dispatchers and estimators',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('ppi_ui_theme');if(t){document.documentElement.setAttribute('data-theme',t);}}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-screen bg-slate-50 antialiased">
        <AppNavBar />
        <MainContentShell>{children}</MainContentShell>
      </body>
    </html>
  );
}
