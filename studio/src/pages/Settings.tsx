import { useEffect, useRef, useState } from 'react';
import { Database, Download, LogOut, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Field, PageHeader, Segmented } from '../components/ui';
import { fileSize, fmtDate, money, today } from '../lib/format';
import { usePrefs } from '../lib/hooks';
import { setPrefs } from '../lib/prefs';
import { useStore } from '../lib/store';
import { WORKSPACE_TABLES, type TableName } from '../lib/types';
import { WORKSPACES } from '../nav';
import { canImport, canManageUsers } from '../lib/auth';
import { useAccess } from '../lib/user-context';
import { MyAccount, UsersSection } from './Access';
import type { SupabaseBackend } from '../lib/backend/supabase';
import { supabaseConfig } from '../lib/backend/config';

const FILE_FIELDS = ['media_path', 'path', 'avatar_path', 'cover_path'];

export function Settings() {
  const prefs = usePrefs();
  const { user } = useAccess();
  const { backend, ws, data, reload } = useStore();
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage({ used: e.usage || 0, quota: e.quota || 0 }));
    if (backend.kind === 'supabase') (backend as SupabaseBackend).client.auth.getUser().then(({ data }) => setEmail(data.user?.email || null));
  }, [backend]);

  const exportBackup = async () => {
    setBusy('export');
    try {
      const tables: Record<string, unknown[]> = {};
      const files: Record<string, string> = {};
      for (const t of WORKSPACE_TABLES[ws]) {
        const rows = data[t] as unknown as Record<string, unknown>[];
        tables[t] = rows;
        for (const r of rows)
          for (const f of FILE_FIELDS) {
            const p = r[f];
            if (typeof p === 'string' && p && !files[p]) {
              const blob = await backend.readFile(p);
              if (blob) files[p] = await blobToDataUrl(blob);
            }
          }
      }
      const payload = { app: 'ideal-studio', version: 1, workspace: ws, exported_at: new Date().toISOString(), tables, files };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `ideal-studio-${ws}-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success('Backup exportado');
    } catch (e) {
      toast.error(`Falha ao exportar: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const importBackup = async (file: File) => {
    setBusy('import');
    try {
      const payload = JSON.parse(await file.text());
      if (payload.app !== 'ideal-studio') throw new Error('Arquivo não é um backup do IDEAL STUDIO.');
      if (payload.workspace !== ws) throw new Error(`Este backup pertence ao workspace “${WORKSPACES[payload.workspace as 'personal']?.name ?? payload.workspace}”. Troque de workspace para importá-lo.`);
      const pathMap = new Map<string, string>();
      for (const [oldPath, dataUrl] of Object.entries(payload.files || {})) {
        const blob = await (await fetch(dataUrl as string)).blob();
        pathMap.set(oldPath, await backend.upload(ws, blob, oldPath));
      }
      let added = 0;
      let skipped = 0;
      // insert parents before children (customers → sales → payments/projects)
      for (const t of WORKSPACE_TABLES[ws] as TableName[]) {
        const existing = new Set((data[t] as { id: string }[]).map((r) => r.id));
        for (const raw of (payload.tables?.[t] || []) as Record<string, unknown>[]) {
          if (existing.has(raw.id as string)) {
            skipped++;
            continue;
          }
          const row: Record<string, unknown> = { ...raw, workspace_id: ws };
          for (const f of FILE_FIELDS) if (typeof row[f] === 'string' && pathMap.has(row[f] as string)) row[f] = pathMap.get(row[f] as string);
          await backend.insert(t, row as never);
          added++;
        }
      }
      reload();
      toast.success(`Importação concluída: ${added} registros adicionados${skipped ? `, ${skipped} já existentes ignorados` : ''}.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const counts = WORKSPACE_TABLES[ws].reduce((a, t) => a + data[t].length, 0);

  return (
    <>
      <PageHeader title="Configurações" subtitle={`Preferências gerais e dados do workspace ${WORKSPACES[ws].name}.`} />
      <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
        {user && <MyAccount user={user} />}
        {user && canManageUsers(user) && <UsersSection actor={user} />}
        {!user && (
        <section className="card stack">
          <h2 className="section-title">Perfil</h2>
          <Field label="Seu nome" hint="Usado nas saudações do dashboard.">
            <input className="input" value={prefs.displayName} maxLength={60} onChange={(e) => setPrefs({ displayName: e.target.value })} placeholder="Como devemos te chamar?" />
          </Field>
          {backend.kind === 'supabase' && (
            <div className="row">
              <span className="muted">Conectado como {email}</span>
              <span className="spacer" />
              <Button icon={<LogOut />} onClick={() => (backend as SupabaseBackend).client.auth.signOut()}>
                Sair
              </Button>
            </div>
          )}
        </section>
        )}

        <section className="card stack">
          <h2 className="section-title">Preferências</h2>
          <div className="grid-2">
            <Field label="Formato de data" hint={`Exemplo: ${fmtDate(today())}`}>
              <Segmented value={prefs.dateFormat} onChange={(v) => setPrefs({ dateFormat: v })} options={[{ value: 'short', label: '09/12/2026' }, { value: 'long', label: '9 de dez. de 2026' }]} />
            </Field>
            <Field label="Semana começa em">
              <Segmented value={String(prefs.weekStartsOn) as '0' | '1'} onChange={(v) => setPrefs({ weekStartsOn: Number(v) as 0 | 1 })} options={[{ value: '0', label: 'Domingo' }, { value: '1', label: 'Segunda' }]} />
            </Field>
            <Field label="Moeda" hint="Todos os valores são armazenados em centavos e exibidos em Real brasileiro.">
              <div className="input row" style={{ cursor: 'default' }}>
                BRL · {money(123456)}
              </div>
            </Field>
            <Field label="Grade do Instagram" hint="Proporção das miniaturas no preview do perfil.">
              <Segmented value={prefs.gridRatio} onChange={(v) => setPrefs({ gridRatio: v })} options={[{ value: '3:4', label: 'Retrato 3:4 (atual)' }, { value: '1:1', label: 'Quadrado 1:1' }]} />
            </Field>
            <Field label="Áreas seguras nos Stories">
              <Segmented value={prefs.showSafeAreas ? 'on' : 'off'} onChange={(v) => setPrefs({ showSafeAreas: v === 'on' })} options={[{ value: 'on', label: 'Mostrar' }, { value: 'off', label: 'Ocultar' }]} />
            </Field>
          </div>
        </section>

        <section className="card stack">
          <div className="row">
            <Database size={16} className="muted" />
            <h2 className="section-title">Armazenamento</h2>
          </div>
          <dl className="kv">
            <dt>Modo</dt>
            <dd>{backend.kind === 'supabase' ? 'Supabase (PostgreSQL + Storage, com RLS)' : 'Local — IndexedDB deste navegador'}</dd>
            {backend.kind === 'supabase' && (
              <>
                <dt>Projeto</dt>
                <dd className="mono">{supabaseConfig()?.url}</dd>
              </>
            )}
            {usage && backend.kind === 'local' && (
              <>
                <dt>Uso local</dt>
                <dd className="num">
                  {fileSize(usage.used)} de {fileSize(usage.quota)} disponíveis
                </dd>
              </>
            )}
            <dt>Registros neste workspace</dt>
            <dd className="num">{counts}</dd>
          </dl>
          {backend.kind === 'local' && (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Para sincronizar entre dispositivos, configure <span className="mono">VITE_SUPABASE_URL</span> e <span className="mono">VITE_SUPABASE_ANON_KEY</span> e execute <span className="mono">supabase/schema.sql</span> no seu projeto. Exporte um backup antes para levar seus dados.
            </p>
          )}
          <div className="row wrap">
            <Button icon={<Download />} loading={busy === 'export'} onClick={exportBackup}>
              Exportar backup de {WORKSPACES[ws].name}
            </Button>
            {(!user || canImport(user)) && (
              <Button icon={<Upload />} loading={busy === 'import'} onClick={() => fileInput.current?.click()}>
                Importar backup
              </Button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) importBackup(f);
              }}
            />
          </div>
        </section>
      </div>
    </>
  );
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}
