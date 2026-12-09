import { WORKSPACE_TABLES, type TableMap, type TableName, type WorkspaceId } from '../types';
import { BackendError, type Backend } from './types';

const DB_NAME = 'ideal-studio';
const DB_VERSION = 1;
const ALL_TABLES = [...WORKSPACE_TABLES.madeireira, ...WORKSPACE_TABLES.personal];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const t of ALL_TABLES) {
        if (!db.objectStoreNames.contains(t)) {
          const s = db.createObjectStore(t, { keyPath: 'id' });
          s.createIndex('workspace_id', 'workspace_id');
        }
      }
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new BackendError('Não foi possível abrir o banco local (IndexedDB).'));
  });
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new BackendError(req.error?.message || 'Erro no banco local.'));
  });
}

/** Browser-local persistence. Data survives reloads; images are stored as Blobs. */
export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  private db = openDb();
  private urls = new Map<string, string>();

  private async store(name: string, mode: IDBTransactionMode) {
    return (await this.db).transaction(name, mode).objectStore(name);
  }

  async list<K extends TableName>(table: K, ws: WorkspaceId) {
    const s = await this.store(table, 'readonly');
    return wrap(s.index('workspace_id').getAll(ws)) as Promise<TableMap[K][]>;
  }
  async insert<K extends TableName>(table: K, row: TableMap[K]) {
    const s = await this.store(table, 'readwrite');
    await wrap(s.add(row));
    return row;
  }
  async update<K extends TableName>(table: K, id: string, patch: Partial<TableMap[K]>) {
    const s = await this.store(table, 'readwrite');
    const current = (await wrap(s.get(id))) as TableMap[K] | undefined;
    if (!current) throw new BackendError('Registro não encontrado.');
    if (patch.workspace_id && patch.workspace_id !== current.workspace_id) throw new BackendError('Não é permitido mover registros entre workspaces.');
    const next = { ...current, ...patch, id, updated_at: new Date().toISOString() };
    await wrap(s.put(next));
    return next;
  }
  async remove(table: TableName, id: string) {
    const s = await this.store(table, 'readwrite');
    await wrap(s.delete(id));
  }
  async upload(ws: WorkspaceId, file: Blob, filename: string) {
    const ext = (filename.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${ws}/${crypto.randomUUID()}.${ext}`;
    const s = await this.store('files', 'readwrite');
    try {
      await wrap(s.put(file, path));
    } catch (e) {
      throw new BackendError('Falha ao salvar a imagem. O armazenamento do navegador pode estar cheio.');
    }
    return path;
  }
  async readFile(path: string) {
    const s = await this.store('files', 'readonly');
    return ((await wrap(s.get(path))) as Blob | undefined) ?? null;
  }
  async fileUrl(path: string) {
    const cached = this.urls.get(path);
    if (cached) return cached;
    const blob = await this.readFile(path);
    if (!blob) throw new BackendError('Arquivo não encontrado.');
    const url = URL.createObjectURL(blob);
    this.urls.set(path, url);
    return url;
  }
  async removeFile(path: string) {
    const s = await this.store('files', 'readwrite');
    await wrap(s.delete(path));
    const u = this.urls.get(path);
    if (u) URL.revokeObjectURL(u);
    this.urls.delete(path);
  }
}
