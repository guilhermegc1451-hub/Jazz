import { useEffect, useId, useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Field, MoneyInput } from '../components/ui';
import { SchemaNotice } from '../components/SchemaNotice';
import { useJazzSettings } from '../lib/use-jazz-settings';

const rate = (n: number) => String(n).replace('.', ',');
const parseRate = (s: string) => {
  const v = Number(s.trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : null;
};

/** Settings of the Jazzbit area: exchange rates, monthly goal and the WhatsApp approach message. */
export function JazzSettingsSection() {
  const { settings, save, canSave } = useJazzSettings();
  const [usd, setUsd] = useState(rate(settings.usd));
  const [eur, setEur] = useState(rate(settings.eur));
  const [goal, setGoal] = useState<number | null>(settings.monthGoal || null);
  const [approach, setApproach] = useState(settings.approach);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const errId = useId();

  // Follow the database when the row arrives or another device changes it.
  useEffect(() => {
    setUsd(rate(settings.usd));
    setEur(rate(settings.eur));
    setGoal(settings.monthGoal || null);
    setApproach(settings.approach);
  }, [settings.usd, settings.eur, settings.monthGoal, settings.approach]);

  const u = parseRate(usd);
  const e = parseRate(eur);
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTried(true);
    if (u == null || e == null) return;
    setBusy(true);
    const ok = await save({ usd: u, eur: e, monthGoal: goal ?? 0, approach: approach.trim() || settings.approach });
    setBusy(false);
    if (ok) toast.success('Ajustes salvos');
  };

  return (
    <section className="card stack" data-testid="jazz-settings">
      <h2 className="section-title">Jazzbit</h2>
      {!canSave && <SchemaNotice phase={3} />}
      <form className="stack" onSubmit={submit}>
        <fieldset disabled={!canSave} className="stack plain-fieldset">
          <div className="grid-2">
            <Field label="Cotação do dólar (R$)" hint="Usada para mostrar a carteira em US$.">
              <input className="input" inputMode="decimal" value={usd} onChange={(x) => setUsd(x.target.value)} aria-invalid={tried && u == null} aria-describedby={tried && u == null ? `${errId}-usd` : undefined} data-testid="set-usd" />
              {tried && u == null && <span className="field-error" id={`${errId}-usd`}>Informe um valor maior que zero.</span>}
            </Field>
            <Field label="Cotação do euro (R$)" hint="Usada para mostrar a carteira em €.">
              <input className="input" inputMode="decimal" value={eur} onChange={(x) => setEur(x.target.value)} aria-invalid={tried && e == null} aria-describedby={tried && e == null ? `${errId}-eur` : undefined} data-testid="set-eur" />
              {tried && e == null && <span className="field-error" id={`${errId}-eur`}>Informe um valor maior que zero.</span>}
            </Field>
            <Field label="Meta de faturamento do mês" hint="Deixe em branco para não usar meta.">
              <MoneyInput value={goal} onChange={setGoal} allowEmpty />
            </Field>
          </div>
          <Field label="Mensagem de abordagem no WhatsApp" hint="Use {empresa}, {cidade} e {nome}: são trocados pelos dados de cada empresa e pelo seu nome.">
            <textarea className="input textarea" rows={4} value={approach} onChange={(x) => setApproach(x.target.value)} data-testid="set-approach" />
          </Field>
          <div className="row">
            <Button type="submit" variant="primary" icon={<Save />} loading={busy}>
              Salvar ajustes
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
