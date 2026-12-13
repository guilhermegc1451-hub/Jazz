type Variant = 'dashboard' | 'list' | 'grid' | 'board' | 'today' | 'radar';

const VARIANT: Record<string, Variant> = {
  dashboard: 'dashboard',
  instagram: 'grid',
  midia: 'grid',
  stories: 'grid',
  sites: 'grid',
  planejamento: 'board',
  projetos: 'board',
  funil: 'board',
  hoje: 'today',
  radar: 'radar',
};

const Line = ({ w, h = 12 }: { w: string; h?: number }) => <span className="sk" style={{ width: w, height: h }} />;

/** Placeholder shaped like the page while Supabase answers, so nothing jumps when data arrives. */
export function PageSkeleton({ page, ws }: { page: string; ws?: string }) {
  const v = VARIANT[page] ?? 'list';
  return (
    <div className="page-skeleton" data-variant={v} data-testid="page-skeleton" aria-busy="true" aria-label="Carregando">
      {v !== 'today' && v !== 'radar' && (
        <header className="page-head">
          <div className="sk-stack">
            <Line w="220px" h={26} />
            <Line w="300px" />
          </div>
        </header>
      )}
      {v === 'today' && (
        <>
          <div className="today-head">
            <Line w="180px" h={12} />
            <Line w="240px" h={48} />
            <Line w="230px" h={34} />
          </div>
          <div className="today-hero sk-block" style={{ height: 196 }} />
          <div className="card sk-block today-trend" style={{ height: 330 }} />
        </>
      )}
      {v === 'radar' && (
        <div className="radar-page">
          <div className="radar-hero">
            <Line w="160px" />
            <Line w="200px" h={64} />
            <Line w="320px" />
          </div>
          <div className="card sk-block radar-target" style={{ height: 196 }} />
          <div className="card sk-block" style={{ height: 120 }} />
          <div className="radar-map sk-block" style={{ borderRadius: 22 }} />
        </div>
      )}
      {v === 'dashboard' && (
        <>
          {ws === 'personal' && (
            <div className="wallet-grid">
              <div className="stack wallet-col">
                <div className="card sk-block" style={{ height: 232, borderRadius: 24 }} />
                <div className="card sk-block" style={{ height: 48, borderRadius: 16 }} />
              </div>
              <div className="card sk-block period-card" style={{ height: 420 }} />
            </div>
          )}
          <div className={ws === 'personal' ? 'stats cols-3 kpis' : 'stats kpis'}>
            {(ws === 'personal' ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3]).map((i) => (
              <div key={i} className="stat sk-stack">
                <Line w="60%" />
                <Line w="45%" h={26} />
                <Line w="70%" h={10} />
              </div>
            ))}
          </div>
          <div className="dash-grid">
            <div className="card sk-block" style={{ height: 300 }} />
            <div className="card sk-block" style={{ height: 300 }} />
          </div>
        </>
      )}
      {v === 'list' && (
        <div className="card sk-stack sk-rows">
          <Line w="40%" h={34} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="sk-row">
              <Line w="36px" h={36} />
              <div className="sk-stack" style={{ flex: 1 }}>
                <Line w={`${70 - i * 6}%`} />
                <Line w="35%" h={10} />
              </div>
            </div>
          ))}
        </div>
      )}
      {v === 'grid' && (
        <div className="sk-grid">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="sk" />
          ))}
        </div>
      )}
      {v === 'board' && (
        <div className="sk-board">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card sk-stack">
              <Line w="50%" />
              {Array.from({ length: 3 - (i % 2) }, (_, j) => (
                <span key={j} className="sk" style={{ height: 72 }} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
