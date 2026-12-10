import { createContext, useContext } from 'react';
import type { Role } from './auth';
import type { WorkspaceId } from './types';

/** The signed-in person, whichever mode (local accounts or Supabase) is active. */
export interface AccessUser {
  id: string;
  name: string;
  /** local: username · supabase: e-mail */
  login: string;
  role: Role;
  workspaces: WorkspaceId[];
}

export interface Access {
  mode: 'local' | 'supabase' | 'none';
  user: AccessUser | null;
  workspaces: WorkspaceId[];
  logout: () => void;
  /** Online mode: reflect a name change everywhere without reloading. */
  rename?: (name: string) => void;
}
export const AccessCtx = createContext<Access>({ mode: 'none', user: null, workspaces: ['madeireira', 'personal'], logout: () => undefined });
export const useAccess = () => useContext(AccessCtx);
