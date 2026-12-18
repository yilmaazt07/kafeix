import { Outlet } from 'react-router-dom';
import { AuthGuard } from './AuthGuard';
import { AppShell } from './AppShell';
import { Onboarding } from './Onboarding';

export function ProtectedLayout() {
  return (
    <AuthGuard>
      <AppShell>
        <Outlet />
      </AppShell>
      <Onboarding />
    </AuthGuard>
  );
}
