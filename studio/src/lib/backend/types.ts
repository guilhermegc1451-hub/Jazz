import type { TableMap, TableName, WorkspaceId } from '../types';

export interface UserInfo {
  id: string;
  email: string;
}

export interface Backend {
  readonly kind: 'local' | 'supabase';
  list<K extends TableName>(table: K, ws: WorkspaceId): Promise<TableMap[K][]>;
  insert<K extends TableName>(table: K, row: TableMap[K]): Promise<TableMap[K]>;
  update<K extends TableName>(table: K, id: string, patch: Partial<TableMap[K]>): Promise<TableMap[K]>;
  remove(table: TableName, id: string): Promise<void>;
  upload(ws: WorkspaceId, file: Blob, filename: string): Promise<string>;
  fileUrl(path: string): Promise<string>;
  removeFile(path: string): Promise<void>;
  /** Raw file bytes (used by backup export). */
  readFile(path: string): Promise<Blob | null>;
  /** Live updates from other people (Supabase only). Returns an unsubscribe function. */
  subscribe?(ws: WorkspaceId, onChange: (table: TableName) => void): () => void;
}

export class BackendError extends Error {}
