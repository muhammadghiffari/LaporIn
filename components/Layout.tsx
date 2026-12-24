'use client';

import { ReactNode, useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import { Menu } from 'lucide-react';

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Fix hydration mismatch: hanya render setelah client mount
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- menandai sudah di browser
    setMounted(true);
  }, []);

  // Close sidebar on window resize to desktop
  useEffect(() => {
    if (!mounted) return;
    
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setSidebarOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [mounted]);

  // Prevent hydration mismatch: render placeholder saat SSR
  if (!mounted) {
    return (
      <div className="flex min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50" suppressHydrationWarning>
        <div className="flex-1 lg:ml-64 pt-20 lg:pt-6 p-4 lg:p-6 transition-all duration-300 w-full" suppressHydrationWarning>
          <div className="max-w-7xl mx-auto" suppressHydrationWarning>
            {children}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50" suppressHydrationWarning>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      
      {/* Bilah di belakang tombol menu, supaya tombolnya tidak menutupi isi yang digulir */}
      <div className="lg:hidden fixed inset-x-0 top-0 z-30 flex h-16 items-center border-b border-gray-200 bg-white pl-20 text-lg font-bold text-gray-900">LaporIn</div>

      {/* Hamburger Button - Mobile Only, hanya muncul saat sidebar tertutup */}
      {!sidebarOpen && (
        <button
          onClick={() => setSidebarOpen(true)}
          className="lg:hidden fixed top-2 left-4 z-50 bg-gradient-to-r from-blue-600 to-blue-700 text-white p-3 rounded-xl shadow-lg hover:shadow-xl hover:from-blue-700 hover:to-blue-800 transition-all duration-200 group"
          aria-label="Buka menu"
        >
          <Menu className="h-6 w-6 group-hover:scale-110 transition-transform" />
        </button>
      )}

      <main className="flex-1 lg:ml-64 pt-20 lg:pt-6 p-4 lg:p-6 transition-all duration-300 w-full" suppressHydrationWarning>
        <div className="max-w-7xl mx-auto" suppressHydrationWarning>
          {children}
        </div>
      </main>
    </div>
  );
}

