import { useEffect } from 'react';
import { AdminConsole } from './components/AdminConsole';
import { ClientWorkspace } from './components/ClientWorkspace';
import { LoginView } from './components/LoginView';
import { useAppStore } from './store';

export function App() {
  const booting = useAppStore((s) => s.booting);
  const user = useAppStore((s) => s.user);
  const boot = useAppStore((s) => s.boot);

  useEffect(() => {
    void boot();
  }, [boot]);

  const isAdmin = window.location.pathname.startsWith('/admin');

  if (booting) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', color: 'var(--text-secondary)', fontSize: 13 }}>
        正在连接 RushHush ...
      </div>
    );
  }

  if (!user) {
    return <LoginView isAdmin={isAdmin} />;
  }

  return isAdmin ? <AdminConsole /> : <ClientWorkspace />;
}
