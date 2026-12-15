import { useEffect, useMemo, useRef, useState } from 'react';
import { notePreview } from './richText';
import type { Space, SpaceFilter, SpaceId } from './spaces';
import type { Item } from './logic';

export function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export function PulseHead({
  title,
  dateLabel,
  done,
  total,
  focus,
  onFocus,
}: {
  title: string;
  dateLabel: string;
  done: number;
  total: number;
  focus: boolean;
  onFocus: () => void;
}) {
  const ratio = total === 0 ? 0 : done / total;
  const radius = 16;
  const turn = 2 * Math.PI * radius;
  return (
    <div className="pulse">
      <div>
        <p className="pulse-kicker">{greeting()}</p>
        <h2 className="pulse-title">{title}</h2>
        <p className="pulse-date">{dateLabel}</p>
      </div>
      <div className="pulse-side">
        <svg className="ring" width="44" height="44" viewBox="0 0 44 44" role="img" aria-label={`${done} de ${total} hechas hoy`}>
          <circle cx="22" cy="22" r={radius} fill="none" stroke="var(--line)" strokeWidth="3" />
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke="var(--ws-accent)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${turn * ratio} ${turn}`}
            transform="rotate(-90 22 22)"
          />
        </svg>
        <button type="button" className={focus ? 'text-btn on' : 'text-btn'} onClick={onFocus} aria-pressed={focus}>
          Enfoque
        </button>
      </div>
    </div>
  );
}

export function SpacePills({
  spaces,
  value,
  onChange,
}: {
  spaces: Space[];
  value: SpaceFilter;
  onChange: (next: SpaceFilter) => void;
}) {
  return (
    <div className="space-pills" role="group" aria-label="Espacio">
      <button type="button" className={value === 'all' ? 'on' : ''} onClick={() => onChange('all')}>Todos</button>
      {spaces.map((space) => (
        <button key={space.id} type="button" className={value === space.id ? 'on' : ''} onClick={() => onChange(space.id)}>
          <span className="space-dot" style={{ background: space.color }} />
          {space.name}
        </button>
      ))}
    </div>
  );
}

type ViewId = 'panel' | 'hoy' | 'ideas' | 'agenda' | 'orden' | 'papelera';

export function CommandPalette({
  items,
  spaces,
  onClose,
  onOpen,
  onCreate,
  onSpace,
  onView,
  onCloud,
}: {
  items: Item[];
  spaces: Space[];
  onClose: () => void;
  onOpen: (id: string) => void;
  onCreate: (title: string) => void;
  onSpace: (id: SpaceFilter) => void;
  onView: (view: ViewId) => void;
  onCloud: () => void;
}) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const needle = query.trim().toLowerCase();
  const found = useMemo(
    () => items.filter((item) => item.deletedAt == null && (`${item.title} ${notePreview(item.note)}`).toLowerCase().includes(needle)).slice(0, 8),
    [items, needle],
  );
  const actions = useMemo(() => {
    const rows: Array<{ id: string; label: string; run: () => void }> = [];
    if (needle) rows.push({ id: 'create', label: `Crear “${query.trim()}”`, run: () => onCreate(query.trim()) });
    rows.push({ id: 'all', label: 'Espacio Todos', run: () => onSpace('all') });
    for (const space of spaces) rows.push({ id: space.id, label: space.name, run: () => onSpace(space.id as SpaceId) });
    rows.push(
      { id: 'panel', label: 'Ir a Carpetas', run: () => onView('panel') },
      { id: 'hoy', label: 'Ir a Tareas', run: () => onView('hoy') },
      { id: 'ideas', label: 'Ir a Ideas', run: () => onView('ideas') },
      { id: 'agenda', label: 'Ir a Agenda', run: () => onView('agenda') },
      { id: 'orden', label: 'Ir a Orden', run: () => onView('orden') },
      { id: 'papelera', label: 'Ir a Papelera', run: () => onView('papelera') },
      { id: 'nube', label: 'Abrir Nube', run: onCloud },
    );
    if (!needle) return rows.filter((row) => row.id === 'all' || spaces.some((space) => space.id === row.id));
    return rows.filter((row) => row.id === 'create' || row.label.toLowerCase().includes(needle));
  }, [needle, onCloud, onCreate, onSpace, onView, query, spaces]);
  const entries = [...actions, ...found.map((item) => ({ id: item.id, label: item.title, run: () => onOpen(item.id) }))];

  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  useEffect(() => {
    setCursor(0);
  }, [query]);

  return (
    <div className="palette-back" onClick={onClose}>
      <div className="palette" role="dialog" aria-label="Paleta de comandos" onClick={(event) => event.stopPropagation()}>
        <input
          ref={inputRef}
          aria-label="Buscar o crear"
          placeholder="Buscar, crear o cambiar…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setCursor((current) => Math.min(current + 1, entries.length - 1));
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setCursor((current) => Math.max(current - 1, 0));
            }
            if (event.key === 'Enter' && entries[cursor]) {
              event.preventDefault();
              entries[cursor].run();
              onClose();
            }
          }}
        />
        <div className="palette-list">
          {entries.map((entry, index) => (
            <button key={entry.id} type="button" aria-selected={index === cursor} onMouseEnter={() => setCursor(index)} onClick={() => { entry.run(); onClose(); }}>
              {entry.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
