import { Outlet } from 'react-router-dom';
import { BranchProvider } from '../lib/branch';
import { AuthGuard } from './AuthGuard';
import { AppShell } from './AppShell';
import { Onboarding } from './Onboarding';

export function ProtectedLayout() {
  return (
    <AuthGuard>
      <BranchProvider>
        <AppShell>
          <Outlet />
        </AppShell>
        <Onboarding />
      </BranchProvider>
    </AuthGuard>
  );
}
