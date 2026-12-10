import type { Metadata } from 'next';
import './globals.css';
import AppNavBar from '@/components/AppNavBar';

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
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
