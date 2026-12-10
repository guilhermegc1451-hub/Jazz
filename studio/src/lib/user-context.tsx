import { createContext, useContext } from 'react';
import type { PublicUser } from './auth';
import type { WorkspaceId } from './types';

export interface Access {
  /** null in Supabase mode, where the server enforces access */
  user: PublicUser | null;
  workspaces: WorkspaceId[];
}
export const AccessCtx = createContext<Access>({ user: null, workspaces: ['madeireira', 'personal'] });
export const useAccess = () => useContext(AccessCtx);
