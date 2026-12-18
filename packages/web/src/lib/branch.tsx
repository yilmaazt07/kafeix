import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

interface BranchOption {
  id: string;
  name: string;
  isActive: boolean;
}

interface BranchContextValue {
  branchId: string;
  setBranchId: (id: string) => void;
  branches: BranchOption[];
  branchName: string;
}

const BranchContext = createContext<BranchContextValue | null>(null);
const storageKey = 'kafeix_selected_branch';

export function BranchProvider({ children }: { children: ReactNode }) {
  const [branchId, setBranchIdState] = useState(() => localStorage.getItem(storageKey) ?? '');
  const branchesQuery = useQuery({
    queryKey: ['branches'],
    queryFn: () => api<BranchOption[]>('/branches'),
    staleTime: 60_000,
  });
  const branches = branchesQuery.data ?? [];

  useEffect(() => {
    if (branchesQuery.isLoading) return;
    if (branchId && !branches.some((branch) => branch.id === branchId && branch.isActive)) {
      localStorage.removeItem(storageKey);
      setBranchIdState('');
    }
  }, [branches, branchId, branchesQuery.isLoading]);

  const value = useMemo<BranchContextValue>(
    () => ({
      branchId,
      setBranchId: (id: string) => {
        if (id) localStorage.setItem(storageKey, id);
        else localStorage.removeItem(storageKey);
        setBranchIdState(id);
      },
      branches,
      branchName: branches.find((branch) => branch.id === branchId)?.name ?? '',
    }),
    [branchId, branches],
  );

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

export function useBranch() {
  const context = useContext(BranchContext);
  if (!context) throw new Error('BranchProvider bulunamadı.');
  return context;
}
