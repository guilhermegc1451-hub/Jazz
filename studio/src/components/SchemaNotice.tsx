import { DatabaseZap } from 'lucide-react';
import { useStore } from '../lib/store';
import { pendingPhases } from '../lib/schema';
import { CopyButton } from './ui';
import fase1 from '../../supabase/migrations/001-fase1.sql?raw';
import fase3 from '../../supabase/migrations/002-fase3.sql?raw';

const SQL: Record<number, string> = { 1: fase1, 3: fase3 };

/**
 * Shown while a phase's database update has not been run in Supabase.
 * `banner`: one compact line above every page. `full`: replaces a page whose feature needs it.
 */
export function SchemaNotice({ variant = 'banner', phase }: { variant?: 'banner' | 'full'; phase?: number }) {
  const { schema } = useStore();
  const phases = pendingPhases(schema).filter((p) => phase == null || p === phase);
  if (!phases.length) return null;
  const sql = phases.map((p) => SQL[p]).join('\n\n');
  const label = phases.length === 1 ? `da Fase ${phases[0]}` : `das Fases ${phases.join(', ')}`;
  return (
    <section className="schema-notice" data-variant={variant} data-testid="schema-notice" aria-label="Atualização do banco pendente">
      <DatabaseZap aria-hidden />
      <div className="schema-notice-body">
        <strong>Falta rodar a atualização do banco {label}</strong>
        {variant === 'full' ? (
          <ol>
            <li>Clique em <b>Copiar SQL</b>.</li>
            <li>Abra o Supabase → <b>SQL Editor</b> → <b>New query</b>.</li>
            <li>Cole, clique em <b>Run</b> e recarregue esta página.</li>
          </ol>
        ) : (
          <span>Enquanto isso, os recursos novos ficam escondidos. Nada do que já existe é afetado.</span>
        )}
      </div>
      <CopyButton text={sql} testid="schema-copy" label="Copiar SQL" variant={variant === 'full' ? 'primary' : 'default'} className="schema-copy" />
    </section>
  );
}
