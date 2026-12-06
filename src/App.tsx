import React, { useEffect, useState } from 'react';
import { AdminPortal } from './admin/AdminPortal';
import { StudentPortal } from './student/StudentPortal';

export default function App() {
  const [appMode, setAppMode] = useState<'student' | 'admin'>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'student'
  );

  useEffect(() => {
    const onPopState = () => {
      setAppMode(window.location.pathname.startsWith('/admin') ? 'admin' : 'student');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigateTo(mode: 'student' | 'admin') {
    const targetPath = mode === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setAppMode(mode);
  }

  if (appMode === 'admin') {
    return <AdminPortal onOpenStudentWebsite={() => navigateTo('student')} />;
  }

  return <StudentPortal onNavigateAdmin={() => navigateTo('admin')} />;
}
