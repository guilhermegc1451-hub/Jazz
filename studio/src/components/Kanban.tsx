import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  closestCorners,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDndContext,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

export interface KanbanColumn {
  id: string;
  label: string;
  /** shown under the title, e.g. the column total */
  meta?: ReactNode;
}

interface Props<T extends { id: string }> {
  columns: KanbanColumn[];
  /** already sorted in display order */
  items: T[];
  columnOf: (t: T) => string;
  renderCard: (t: T) => ReactNode;
  /** short name read by screen readers */
  labelOf: (t: T) => string;
  /**
   * Called once per drop that changed column or order, with the card's new neighbours.
   * Resolve `false` (or reject) to put the card back where it was.
   */
  onMove: (id: string, toColumn: string, before?: T, after?: T) => Promise<boolean> | boolean;
  onOpen?: (t: T) => void;
  empty?: (columnId: string) => ReactNode;
  /** accessible name of the whole board */
  label: string;
  testid?: string;
}

type Layout = Record<string, string[]>;

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const DROP: DropAnimation = {
  duration: 200,
  easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: '0.4' } } }),
};

/** Accessible kanban: drag with mouse, a 200 ms touch hold, or the keyboard (Space to pick up, arrows, Space to drop). */
export function Kanban<T extends { id: string }>({ columns, items, columnOf, renderCard, labelOf, onMove, onOpen, empty, label, testid = 'kanban' }: Props<T>) {
  const byId = useMemo(() => new Map(items.map((t) => [t.id, t])), [items]);
  const fromItems = useMemo(() => {
    const l: Layout = Object.fromEntries(columns.map((c) => [c.id, [] as string[]]));
    for (const t of items) l[columnOf(t)]?.push(t.id);
    return l;
  }, [items, columns, columnOf]);

  // Local layout while dragging and while a move is being saved; otherwise it follows the data.
  const [override, setOverride] = useState<Layout | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const busy = useRef(false);
  const startCol = useRef<string | null>(null);
  const lastDrag = useRef(0);
  const layout = override ?? fromItems;

  useEffect(() => {
    if (!active && !busy.current) setOverride(null);
  }, [fromItems, active]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );

  const colOf = (l: Layout, id: string) => (id in l ? id : Object.keys(l).find((c) => l[c].includes(id)));
  const colLabel = (id?: string) => columns.find((c) => c.id === id)?.label ?? '';

  const onDragStart = ({ active: a }: DragStartEvent) => {
    setActive(String(a.id));
    startCol.current = colOf(layout, String(a.id)) ?? null;
    setOverride(layout);
  };

  const onDragOver = ({ active: a, over }: DragOverEvent) => {
    if (!over) return;
    setOverride((prev) => {
      const l = prev ?? fromItems;
      const id = String(a.id);
      const from = colOf(l, id);
      const to = colOf(l, String(over.id));
      if (!from || !to || from === to) return l;
      const target = l[to];
      const overIndex = target.indexOf(String(over.id));
      const index = overIndex >= 0 ? overIndex : target.length;
      return { ...l, [from]: l[from].filter((x) => x !== id), [to]: [...target.slice(0, index), id, ...target.slice(index)] };
    });
  };

  const finish = async (l: Layout, id: string) => {
    const to = colOf(l, id)!;
    const list = l[to];
    const i = list.indexOf(id);
    const changed = to !== startCol.current || fromItems[to]?.indexOf(id) !== i;
    if (!changed) {
      setOverride(null);
      return;
    }
    busy.current = true;
    let ok = false;
    try {
      ok = (await onMove(id, to, byId.get(list[i - 1]), byId.get(list[i + 1]))) !== false;
    } catch {
      ok = false;
    }
    busy.current = false;
    // Saved: the data now matches. Refused or failed: back to where the data says it is.
    setOverride(null);
    return ok;
  };

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    const id = String(a.id);
    setActive(null);
    lastDrag.current = Date.now();
    let l = override ?? fromItems;
    if (over) {
      const c = colOf(l, id);
      if (c && c === colOf(l, String(over.id))) {
        const from = l[c].indexOf(id);
        const to = l[c].indexOf(String(over.id));
        if (to >= 0 && from !== to) l = { ...l, [c]: arrayMove(l[c], from, to) };
      }
    }
    setOverride(l);
    void finish(l, id);
  };

  const onDragCancel = () => {
    setActive(null);
    setOverride(null);
  };

  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `${name(a.id)} selecionado. Use as setas para mover e Espaço para soltar.`,
    onDragOver: ({ active: a, over }) => (over ? `${name(a.id)} sobre ${colLabel(colOf(layout, String(over.id)))}.` : `${name(a.id)} fora das colunas.`),
    onDragEnd: ({ active: a, over }) => (over ? `${name(a.id)} solto em ${colLabel(colOf(layout, String(over.id)))}.` : `${name(a.id)} voltou ao lugar.`),
    onDragCancel: ({ active: a }) => `Movimento cancelado. ${name(a.id)} voltou ao lugar.`,
  };
  function name(id: string | number) {
    const t = byId.get(String(id));
    return t ? labelOf(t) : 'Cartão';
  }

  const activeItem = active ? byId.get(active) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: 'Para mover um cartão, pressione Espaço, use as setas e pressione Espaço de novo para soltar. Esc cancela.' },
      }}
    >
      <div className="kanban" role="region" aria-label={label} data-testid={testid} data-dragging={active != null}>
        {columns.map((c) => (
          <Column key={c.id} col={c} ids={layout[c.id] ?? []} empty={empty?.(c.id)}>
            {(layout[c.id] ?? []).map((id) => {
              const t = byId.get(id);
              return t ? (
                <Card key={id} id={id} label={labelOf(t)} onOpen={onOpen && (() => Date.now() - lastDrag.current > 250 && onOpen(t))}>
                  {renderCard(t)}
                </Card>
              ) : null;
            })}
          </Column>
        ))}
      </div>
      <DragOverlay dropAnimation={reducedMotion() ? null : DROP}>
        {activeItem ? <div className="kanban-card" data-overlay="true">{renderCard(activeItem)}</div> : null}
      </DragOverlay>
    </DndContext>
  );
}

function Column({ col, ids, empty, children }: { col: KanbanColumn; ids: string[]; empty?: ReactNode; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id });
  return (
    <section className="kanban-col" data-col={col.id} data-over={isOver} aria-label={col.label}>
      <header className="kanban-col-head">
        <span className="kanban-col-title">{col.label}</span>
        <span className="kanban-col-count num">{ids.length}</span>
        {col.meta != null && <span className="kanban-col-meta">{col.meta}</span>}
      </header>
      <SortableContext id={col.id} items={ids} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="kanban-list">
          {children}
          {!ids.length && empty}
        </div>
      </SortableContext>
    </section>
  );
}

function Card({ id, label, onOpen, children }: { id: string; label: string; onOpen?: () => void; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const dragging = useDndContext().active != null;
  return (
    <div
      ref={setNodeRef}
      className="kanban-card"
      data-dragging={isDragging}
      data-testid={`card-${id}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      aria-roledescription="cartão arrastável"
      aria-label={label}
      onClick={(e) => {
        if (dragging || (e.target as HTMLElement).closest('a, button')) return;
        onOpen?.();
      }}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        if (!dragging && e.key === 'Enter' && e.target === e.currentTarget && onOpen) {
          // Consume the key: otherwise its keypress lands in the editor's first field and submits it.
          e.preventDefault();
          onOpen();
        }
      }}
    >
      {children}
    </div>
  );
}
