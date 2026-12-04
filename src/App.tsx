import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { deleteActivityImage, loadActivityImage, saveActivityImage } from './images';
import { MARKS, addCheck, checkSummary, markLabel, removeCheck, toggleCheck, type CheckItem, type MarkId } from './marks';
import {
  AREAS,
  addDays,
  areaCounts,
  areaLabel,
  createItem,
  dateKey,
  datesWithTasks,
  demoteToIdea,
  dueLabel,
  emptyTrash,
  itemsInArea,
  mergeItems,
  monthCells,
  openIdeas,
  openTaskCount,
  parseImport,
  promoteIdea,
  purgeItem,
  restoreItem,
  softDelete,
  tasksOnDate,
  todayBoard,
  trashItems,
  updateItem,
  type AreaId,
  type Item,
  type ItemKind,
} from './logic';
import { initialCalc, pressCalc, type CalcState } from './calc';
import { clockNow, createDayNote, datesWithNotes, dueAlarms, notesOnDate, type DayNote } from './dayNotes';
import { FIRESTORE_RULES, readFirebaseConfig } from './cloud';
import { joinWorkspace, saveFirebaseConfig } from './firebaseLink';
import { useNotes } from './notesStore';
import { inSpace, withSpaceColor, withSpaceName, type SpaceFilter, type SpaceId } from './spaces';
import { useSpaceFilter, useSpaces } from './spacesStore';
import { useCloud, useItems } from './store';

type View = 'hoy' | 'ideas' | 'agenda' | 'orden' | 'papelera';

const VIEW_LABEL: Record<View, string> = {
  hoy: 'Tareas',
  ideas: 'Ideas',
  agenda: 'Agenda',
  orden: 'Orden',
  papelera: 'Papelera',
};

export default function App() {
  const [items, setItems] = useItems();
  const [spaces, setSpaces] = useSpaces();
  const [spaceFilter, setSpaceFilter] = useSpaceFilter();
  const [view, setView] = useState<View>('hoy');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [area, setArea] = useState<AreaId | 'none'>('ventas');
  const today = dateKey();
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [agendaDate, setAgendaDate] = useState(today);
  const fileRef = useRef<HTMLInputElement>(null);
  const cloud = useCloud();
  const [cloudOpen, setCloudOpen] = useState(false);
  const [nextMark, setNextMark] = useState<MarkId | null>(null);
  const [nextList, setNextList] = useState(false);

  const visibleItems = useMemo(() => inSpace(items, spaceFilter), [items, spaceFilter]);
  const board = useMemo(() => todayBoard(visibleItems, today), [visibleItems, today]);
  const ideas = useMemo(() => openIdeas(visibleItems), [visibleItems]);
  const trash = useMemo(() => trashItems(visibleItems), [visibleItems]);
  const counts = useMemo(() => areaCounts(visibleItems), [visibleItems]);
  const marked = useMemo(() => datesWithTasks(visibleItems), [visibleItems]);
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const openToday = openTaskCount(visibleItems, today);

  const go = (next: View) => {
    setView(next);
    setSelectedId(null);
  };

  const add = (title: string) => {
    const kind: ItemKind = view === 'ideas' ? 'idea' : 'task';
    const due = view === 'hoy' ? today : view === 'agenda' ? agendaDate : null;
    const areaId = view === 'orden' && area !== 'none' ? area : null;
    const item = createItem({
      title,
      kind,
      due,
      areaId,
      mark: nextMark,
      checks: nextList ? [] : null,
      spaceId: spaceFilter === 'all' ? null : spaceFilter,
    });
    if (!item) return;
    setItems((prev) => [item, ...prev]);
    if (nextList) setSelectedId(item.id);
  };

  const download = () => {
    const blob = new Blob([JSON.stringify({ items }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pulso-${today}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const incoming = parseImport(parsed);
      if (incoming.length === 0) return;
      setItems((prev) => mergeItems(prev, incoming));
    } catch {
      // A bad file leaves the day untouched.
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <>
      <nav className="nav" aria-label="Módulos">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 18 18">
              <circle cx="9" cy="9" r="3" fill="#10241a" />
              <circle cx="9" cy="9" r="6.5" fill="none" stroke="#10241a" strokeWidth="1.4" />
            </svg>
          </span>
        </div>
        {(Object.keys(VIEW_LABEL) as View[]).map((id) => (
          <button key={id} className={view === id ? 'active' : ''} onClick={() => go(id)} aria-label={VIEW_LABEL[id]} title={VIEW_LABEL[id]} aria-current={view === id ? 'page' : undefined}>
            <NavIcon id={id} />
            {id === 'hoy' && openToday > 0 ? <span className="badge">{openToday}</span> : null}
            {id === 'ideas' && ideas.length > 0 ? <span className="badge">{ideas.length}</span> : null}
            {id === 'papelera' && trash.length > 0 ? <span className="badge">{trash.length}</span> : null}
          </button>
        ))}
        <button className="nav-cloud" onClick={() => setCloudOpen(true)} aria-label={cloud.status === 'live' ? 'En Firebase' : 'Nube'} title={cloud.status === 'live' ? 'En Firebase' : 'Nube'}>
          <NavIcon id="nube" />
        </button>
      </nav>
      <main className="app">
        <div className="shell">
          <header className="top">
            <div>
              <span className="kicker">Control del día</span>
              <SpaceSwitch
                spaces={spaces}
                value={spaceFilter}
                onChange={setSpaceFilter}
                onRename={(id, name) => {
                  const next = withSpaceName(spaces, id, name, Date.now());
                  if (next) setSpaces(next);
                }}
                onRecolor={(id, color) => {
                  const next = withSpaceColor(spaces, id, color, Date.now());
                  if (next) setSpaces(next);
                }}
              />
              <h1>{VIEW_LABEL[view]}</h1>
              <p>
                {view === 'hoy'
                  ? longDate(today)
                  : view === 'ideas'
                    ? 'Lluvia de ideas'
                    : view === 'agenda'
                      ? 'Días del mes'
                      : view === 'orden'
                        ? 'Por área del negocio'
                        : 'Lo que se puede rescatar'}
              </p>
            </div>
            <HeaderTools today={today} taskDates={marked} />
          </header>
          <AlarmWatch />

          {view !== 'papelera' ? (
            <div className="compose">
              {MARKS.map((mark) => (
                <button key={mark.id} type="button" className={nextMark === mark.id ? `chip on mark-${mark.id}` : 'chip'} onClick={() => setNextMark(nextMark === mark.id ? null : mark.id)}>
                  {mark.label}
                </button>
              ))}
              <button type="button" className={nextList ? 'chip on' : 'chip'} onClick={() => setNextList((value) => !value)}>Lista</button>
            </div>
          ) : null}
          {view !== 'papelera' ? (
            <Capture
              placeholder={
                view === 'ideas'
                  ? 'Nueva idea'
                  : view === 'agenda'
                    ? agendaDate === today
                      ? 'Tarea para hoy'
                      : agendaDate === addDays(today, 1)
                        ? 'Tarea para mañana'
                        : `Tarea para el ${dueLabel(agendaDate, today) ?? agendaDate}`
                    : 'La siguiente acción'
              }
              onAdd={add}
            />
          ) : null}

          {view === 'hoy' ? <Today board={board} today={today} onOpen={setSelectedId} onToggle={(id) => setItems((prev) => updateItem(prev, id, { done: !prev.find((item) => item.id === id)?.done }))} onPatch={(id, patch) => setItems((prev) => updateItem(prev, id, patch))} /> : null}
          {view === 'ideas' ? <Ideas items={ideas} onOpen={setSelectedId} onPromote={(id) => setItems((prev) => promoteIdea(prev, id))} onTrash={(id) => setItems((prev) => softDelete(prev, id))} /> : null}
          {view === 'agenda' ? (
            <Agenda
              items={items}
              today={today}
              cursor={cursor}
              selected={agendaDate}
              marked={marked}
              onCursor={setCursor}
              onSelect={setAgendaDate}
              onOpen={setSelectedId}
              onToggle={(id) =>
                setItems((prev) => updateItem(prev, id, { done: !prev.find((item) => item.id === id)?.done }))
              }
              onPatch={(id, patch) => setItems((prev) => updateItem(prev, id, patch))}
            />
          ) : null}
          {view === 'orden' ? (
            <Orden
              items={items}
              area={area}
              counts={counts}
              onArea={setArea}
              onOpen={setSelectedId}
              onExport={download}
              onImport={() => fileRef.current?.click()}
            />
          ) : null}
          {view === 'papelera' ? (
            <Papelera
              items={trash}
              onRestore={(id) => setItems((prev) => restoreItem(prev, id))}
              onPurge={(id) => setItems((prev) => purgeItem(prev, id))}
              onEmpty={() => setItems((prev) => emptyTrash(prev))}
            />
          ) : null}
        </div>
      </main>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(event) => void onImport(event.target.files?.[0])} />
      {cloudOpen ? <CloudSheet cloud={cloud} onClose={() => setCloudOpen(false)} /> : null}
      {selected ? (
        <Sheet
          item={selected}
          today={today}
          spaces={spaces}
          onClose={() => setSelectedId(null)}
          onChange={(patch) => setItems((prev) => updateItem(prev, selected.id, patch))}
          onPromote={() => setItems((prev) => promoteIdea(prev, selected.id))}
          onDemote={() => setItems((prev) => demoteToIdea(prev, selected.id))}
          onTrash={() => {
            setItems((prev) => softDelete(prev, selected.id));
            setSelectedId(null);
          }}
        />
      ) : null}
    </>
  );
}

function Capture({ placeholder, onAdd }: { placeholder: string; onAdd: (title: string) => void }) {
  const [title, setTitle] = useState('');
  return (
    <form
      className="capture"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(title);
        setTitle('');
      }}
    >
      <input
        aria-label="Captura rápida"
        placeholder={placeholder}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <button type="submit">Añadir</button>
    </form>
  );
}

function Today({
  board,
  today,
  onOpen,
  onToggle,
  onPatch,
}: {
  board: ReturnType<typeof todayBoard>;
  today: string;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
}) {
  const groups = [
    { title: 'Atrasadas', items: board.overdue, warn: true },
    { title: 'Hoy', items: board.today, warn: false },
    { title: 'Sin fecha', items: board.undated, warn: false },
    { title: 'Hechas', items: board.done, warn: false },
  ];
  const all = groups.flatMap((group) => group.items);
  const [activeId, setActiveId] = useState<string | null>(all[0]?.id ?? null);
  const active = all.find((item) => item.id === activeId) ?? all[0] ?? null;
  if (all.length === 0) return <p className="empty">Nada pendiente. Captura la siguiente acción y el día queda en orden.</p>;
  return (
    <div className="day-board">
      <div className="day-list" aria-label="Actividades del día">
        {groups.map((group) => group.items.length === 0 ? null : (
          <section key={group.title} className={group.warn ? 'section warn' : 'section'}>
            <h2>{group.title}</h2>
            <div className="card list">
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === active?.id ? 'activity on' : 'activity'}
                  onClick={() => setActiveId(item.id)}
                >
                  <span className="tick" aria-hidden="true" />
                  <span>
                  <strong className={item.done ? 'done' : ''}>{item.title}</strong>
                  <span className="meta">
                    {markLabel(item.mark) ? <span className={`pill mark-${item.mark}`}>{markLabel(item.mark)}</span> : null}
                    {checkSummary(item.checks) ? <span className="pill">{checkSummary(item.checks)}</span> : null}
                    {(item.images?.length ?? 0) > 0 ? <span className="pill">{item.images?.length} img</span> : null}
                  </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {active ? <ActivitySpace item={active} today={today} onOpen={onOpen} onToggle={onToggle} onPatch={onPatch} /> : null}
    </div>
  );
}

function ActivitySpace({
  item,
  today,
  onOpen,
  onToggle,
  onPatch,
}: {
  item: Item;
  today: string;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
}) {
  const [photos, setPhotos] = useState<Array<{ id: string; name: string; src: string }>>([]);
  const [spaces] = useSpaces();
  const space = spaces.find((entry) => entry.id === item.spaceId);
  useEffect(() => {
    let cancel = false;
    void Promise.all((item.images ?? []).map(async (image) => ({ ...image, src: (await loadActivityImage(image.id)) ?? '' }))).then((loaded) => {
      if (!cancel) setPhotos(loaded.filter((image) => image.src));
    });
    return () => {
      cancel = true;
    };
  }, [item.images]);

  const addImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const saved = [];
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      saved.push(await saveActivityImage(file));
    }
    if (saved.length === 0) return;
    onPatch(item.id, { images: [...(item.images ?? []), ...saved] });
  };

  const removeImage = async (id: string) => {
    await deleteActivityImage(id);
    onPatch(item.id, { images: (item.images ?? []).filter((image) => image.id !== id) });
  };

  return (
    <article className="activity-space" aria-label={`Espacio de ${item.title}`}>
      <header>
        <button className="check" type="button" role="checkbox" aria-checked={item.done} aria-label={item.done ? `Reabrir ${item.title}` : `Hecha: ${item.title}`} onClick={() => onToggle(item.id)}>
          {item.done ? '✓' : ''}
        </button>
        <div>
          <h2 className={item.done ? 'done' : ''}>{item.title}</h2>
          <p>
            {space ? <><span className="space-dot" style={{ background: space.color }} /> {space.name} · </> : 'Sin espacio · '}
            {dueLabel(item.due, today) ?? 'Sin día'} · {areaLabel(item.areaId)}
          </p>
        </div>
        <button type="button" className="ghost" onClick={() => onOpen(item.id)}>Marcas</button>
      </header>
      <label htmlFor="activity-info">Información</label>
      <textarea id="activity-info" value={item.info ?? ''} placeholder="Datos, teléfono, monto, lugar" onChange={(event) => onPatch(item.id, { info: event.target.value })} />
      <label htmlFor="activity-note">Notas</label>
      <textarea id="activity-note" value={item.note} placeholder="Lo que no se te puede olvidar" onChange={(event) => onPatch(item.id, { note: event.target.value })} />
      {item.checks && item.checks.length > 0 ? (
        <ul className="checks">
          {item.checks.map((check) => (
            <li key={check.id}>
              <label>
                <input type="checkbox" checked={check.done} onChange={() => onPatch(item.id, { checks: toggleCheck(item.checks ?? [], check.id) })} />
                <span className={check.done ? 'done' : ''}>{check.text}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="photos">
        <div className="photos-head">
          <span>Imágenes</span>
          <label className="ghost file-btn">
            Agregar imagen
            <input id="activity-images" type="file" accept="image/*" multiple onChange={(event) => { void addImages(event.target.files); event.target.value = ''; }} />
          </label>
        </div>
        {photos.length === 0 ? <p className="lede">Todavía no hay imágenes en esta actividad.</p> : (
          <div className="photo-grid">
            {photos.map((photo) => (
              <figure key={photo.id}>
                <img src={photo.src} alt={photo.name} />
                <button type="button" onClick={() => void removeImage(photo.id)}>Quitar</button>
              </figure>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

function Section({
  title,
  items,
  today,
  warn,
  onOpen,
  onToggle,
  onPatch,
}: {
  title: string;
  items: Item[];
  today: string;
  warn?: boolean;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className={warn ? 'section warn' : 'section'}>
      <h2>{title}</h2>
      <div className="card list">
        {items.map((item) => (
          <TaskRow key={item.id} item={item} today={today} onOpen={onOpen} onToggle={onToggle} onPatch={onPatch} />
        ))}
      </div>
    </section>
  );
}

function TaskRow({
  item,
  today,
  onOpen,
  onToggle,
  onPatch,
}: {
  item: Item;
  today: string;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
}) {
  const label = dueLabel(item.due, today);
  const summary = checkSummary(item.checks);
  const mark = markLabel(item.mark);
  return (
    <div className={item.done ? 'row done' : 'row'}>
      <button className="check" role="checkbox" aria-checked={item.done} aria-label={item.done ? `Reabrir ${item.title}` : `Hecha: ${item.title}`} onClick={() => onToggle(item.id)}>
        {item.done ? '✓' : ''}
      </button>
      <div className="row-body">
        <button className="text" onClick={() => onOpen(item.id)}>
          <strong>{item.title}</strong>
          <span className="meta">
            {mark ? <span className={`pill mark-${item.mark}`}>{mark}</span> : null}
            {summary ? <span className="pill">{summary}</span> : null}
            {label ? <span className={label === 'Atrasada' ? 'pill warn' : 'pill'}>{label}</span> : null}
            <span>{areaLabel(item.areaId)}</span>
          </span>
        </button>
        {item.checks && item.checks.length > 0 ? (
          <ul className="checks">
            {item.checks.map((check) => (
              <li key={check.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={check.done}
                    onChange={() => onPatch(item.id, { checks: toggleCheck(item.checks ?? [], check.id) })}
                  />
                  <span className={check.done ? 'done' : ''}>{check.text}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function Ideas({ items, onOpen, onPromote, onTrash }: { items: Item[]; onOpen: (id: string) => void; onPromote: (id: string) => void; onTrash: (id: string) => void }) {
  if (items.length === 0) return <p className="empty">La lluvia cae aquí. Luego la vuelves tarea o la tiras a la papelera.</p>;
  return (
    <div className="card list">
      {items.map((item) => (
        <div className="row" key={item.id}>
          <button className="text" onClick={() => onOpen(item.id)}>
            <strong>{item.title}</strong>
            <span className="meta">
              <span className="pill idea">Idea</span>
              <span>{areaLabel(item.areaId)}</span>
            </span>
          </button>
          <button className="icon-btn hot" onClick={() => onPromote(item.id)}>Hacer tarea</button>
          <button className="icon-btn" aria-label={`Mandar a la papelera: ${item.title}`} onClick={() => onTrash(item.id)}>✕</button>
        </div>
      ))}
    </div>
  );
}

function Agenda({
  items,
  today,
  cursor,
  selected,
  marked,
  onCursor,
  onSelect,
  onOpen,
  onToggle,
  onPatch,
}: {
  items: Item[];
  today: string;
  cursor: { year: number; month: number };
  selected: string;
  marked: Set<string>;
  onCursor: (next: { year: number; month: number }) => void;
  onSelect: (date: string) => void;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
}) {
  const cells = monthCells(cursor.year, cursor.month);
  const dayItems = tasksOnDate(items, selected);
  const title = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(new Date(cursor.year, cursor.month, 1));
  const shift = (delta: number) => {
    const date = new Date(cursor.year, cursor.month + delta, 1);
    onCursor({ year: date.getFullYear(), month: date.getMonth() });
  };
  return (
    <>
      <div className="month-head">
        <button className="icon-btn" aria-label="Mes anterior" onClick={() => shift(-1)}>‹</button>
        <strong>{title}</strong>
        <button className="icon-btn" aria-label="Mes siguiente" onClick={() => shift(1)}>›</button>
      </div>
      <div className="week" aria-hidden="true">
        {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map((label) => (
          <span className="weekday" key={label}>{label}</span>
        ))}
      </div>
      <div className="week" role="grid" aria-label="Calendario">
        {cells.map((date, index) => (
          <button
            key={date ?? `empty-${index}`}
            className={['day', date === today ? 'today' : '', date === selected ? 'selected' : ''].filter(Boolean).join(' ')}
            disabled={!date}
            onClick={() => date && onSelect(date)}
            aria-label={date ? `Día ${date}` : undefined}
            aria-pressed={date === selected}
          >
            {date ? Number(date.slice(-2)) : ''}
            {date && marked.has(date) ? <small /> : null}
          </button>
        ))}
      </div>
      <section className="section">
        <h2>{selected === today ? 'Hoy' : selected === addDays(today, 1) ? 'Mañana' : selected}</h2>
        {dayItems.length === 0 ? <p className="empty">Este día está libre.</p> : (
          <div className="card list">
            {dayItems.map((item) => (
              <TaskRow key={item.id} item={item} today={today} onOpen={onOpen} onToggle={onToggle} onPatch={onPatch} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function Orden({
  items,
  area,
  counts,
  onArea,
  onOpen,
  onExport,
  onImport,
}: {
  items: Item[];
  area: AreaId | 'none';
  counts: ReturnType<typeof areaCounts>;
  onArea: (area: AreaId | 'none') => void;
  onOpen: (id: string) => void;
  onExport: () => void;
  onImport: () => void;
}) {
  const rows = itemsInArea(items, area);
  const choices: Array<{ id: AreaId | 'none'; label: string }> = [...AREAS, { id: 'none', label: 'Sin área' }];
  return (
    <>
      <div className="areas">
        {choices.map((choice) => (
          <button key={choice.id} className={area === choice.id ? 'area active' : 'area'} onClick={() => onArea(choice.id)} aria-pressed={area === choice.id}>
            <strong>{choice.label}</strong>
            <div className="count">{counts[choice.id]} abiertas</div>
          </button>
        ))}
      </div>
      <section className="section">
        <h2>{areaLabel(area === 'none' ? null : area)}</h2>
        {rows.length === 0 ? <p className="empty">Nada archivado en esta área.</p> : (
          <div className="card list">
            {rows.map((item) => (
              <button className="row" key={item.id} onClick={() => onOpen(item.id)}>
                <span className="text">
                  <strong>{item.title}</strong>
                  <span className="meta">
                    <span className={item.kind === 'idea' ? 'pill idea' : 'pill'}>{item.kind === 'idea' ? 'Idea' : 'Tarea'}</span>
                    {item.done ? <span>Hecha</span> : null}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
      <div className="file">
        <button className="ghost" onClick={onExport}>Exportar copia</button>
        <button className="ghost" onClick={onImport}>Traer copia</button>
      </div>
      <p className="lede">La copia viaja contigo a otro celular o navegador. En este equipo el día queda guardado aunque se cierre la pestaña.</p>
    </>
  );
}

function Papelera({
  items,
  onRestore,
  onPurge,
  onEmpty,
}: {
  items: Item[];
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
  onEmpty: () => void;
}) {
  const [armed, setArmed] = useState(false);
  if (items.length === 0) return <p className="empty">La papelera está vacía. Lo que tires se puede rescatar hasta que la vacíes.</p>;
  return (
    <>
      <div className="actions">
        {armed ? (
          <button className="danger" onClick={onEmpty}>Sí, vaciar</button>
        ) : (
          <button className="ghost" onClick={() => setArmed(true)}>Vaciar papelera</button>
        )}
      </div>
      <div className="card list">
        {items.map((item) => (
          <div className="row" key={item.id}>
            <span className="text">
              <strong>{item.title}</strong>
              <span className="meta">
                <span className="pill">{item.kind === 'idea' ? 'Idea' : 'Tarea'}</span>
                <span>{areaLabel(item.areaId)}</span>
              </span>
            </span>
            <button className="icon-btn hot" onClick={() => onRestore(item.id)}>Restaurar</button>
            <button className="icon-btn" onClick={() => onPurge(item.id)} aria-label={`Borrar para siempre: ${item.title}`}>✕</button>
          </div>
        ))}
      </div>
    </>
  );
}

function Sheet({
  item,
  today,
  spaces,
  onClose,
  onChange,
  onPromote,
  onDemote,
  onTrash,
}: {
  item: Item;
  today: string;
  spaces: ReturnType<typeof useSpaces>[0];
  onClose: () => void;
  onChange: (patch: Partial<Item>) => void;
  onPromote: () => void;
  onDemote: () => void;
  onTrash: () => void;
}) {
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="sheet-title">{item.kind === 'idea' ? 'Idea' : 'Tarea'}</h2>
        <label htmlFor="title">Título</label>
        <input id="title" value={item.title} onChange={(event) => onChange({ title: event.target.value })} />
        <label htmlFor="note">Nota</label>
        <textarea id="note" value={item.note} placeholder="Detalle, teléfono, monto" onChange={(event) => onChange({ note: event.target.value })} />
        <label htmlFor="due">Día</label>
        <input id="due" type="date" value={item.due ?? ''} onChange={(event) => onChange({ due: event.target.value || null })} />
        <p className="meta">{dueLabel(item.due, today) ?? 'Sin día'}</p>
        <label>Área</label>
        <div className="chips">
          {AREAS.map((choice) => (
            <button key={choice.id} className={item.areaId === choice.id ? 'chip on' : 'chip'} onClick={() => onChange({ areaId: item.areaId === choice.id ? null : choice.id })} type="button">
              {choice.label}
            </button>
          ))}
        </div>
        <label>Espacio</label>
        <SpacePicker value={item.spaceId ?? null} spaces={spaces} onChange={(spaceId) => onChange({ spaceId })} />
        <label>Marca</label>
        <MarkPicker value={item.mark ?? null} onChange={(mark) => onChange({ mark })} />
        <label>Lista</label>
        <CheckEditor checks={item.checks ?? null} onChange={(checks) => onChange({ checks })} />
        <div className="actions">
          {item.kind === 'idea' ? <button className="primary" onClick={onPromote} type="button">Hacer tarea</button> : <button className="ghost" onClick={onDemote} type="button">Volver a ideas</button>}
          <button className="danger" onClick={onTrash} type="button">Mandar a la papelera</button>
          <button className="ghost" onClick={onClose} type="button">Cerrar</button>
        </div>
      </div>
    </div>
  );
}

function NavIcon({ id }: { id: View | 'nube' }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', 'aria-hidden': true as const, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (id === 'hoy') {
    return (
      <svg {...common}>
        <path d="M8 6h12M8 12h12M8 18h12" />
        <path d="M4 6h.01M4 12h.01M4 18h.01" />
      </svg>
    );
  }
  if (id === 'ideas') {
    return (
      <svg {...common}>
        <path d="M9 18h6M10 21h4" />
        <path d="M12 3a6 6 0 0 0-3 11c.5.5 1 1.2 1 2h4c0-.8.5-1.5 1-2a6 6 0 0 0-3-11z" />
      </svg>
    );
  }
  if (id === 'agenda') {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 10h16M8 3v4M16 3v4" />
      </svg>
    );
  }
  if (id === 'orden') {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="6" height="6" rx="1" />
        <rect x="14" y="4" width="6" height="6" rx="1" />
        <rect x="4" y="14" width="6" height="6" rx="1" />
        <rect x="14" y="14" width="6" height="6" rx="1" />
      </svg>
    );
  }
  if (id === 'papelera') {
    return (
      <svg {...common}>
        <path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M7 18h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5-1.5A3.5 3.5 0 0 0 7 18z" />
    </svg>
  );
}

function SpaceSwitch({
  spaces,
  value,
  onChange,
  onRename,
  onRecolor,
}: {
  spaces: ReturnType<typeof useSpaces>[0];
  value: SpaceFilter;
  onChange: (next: SpaceFilter) => void;
  onRename: (id: SpaceId, name: string) => void;
  onRecolor: (id: SpaceId, color: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="spaces">
      <div className="space-switch" role="group" aria-label="Espacio">
        <button type="button" className={value === 'all' ? 'space-chip on' : 'space-chip'} onClick={() => onChange('all')}>Todos</button>
        {spaces.map((space) => (
          <button
            key={space.id}
            type="button"
            className={value === space.id ? 'space-chip on' : 'space-chip'}
            onClick={() => onChange(space.id)}
            title={space.name}
          >
            <span className="space-dot" style={{ background: space.color }} />
            <span className="space-name">{space.name}</span>
          </button>
        ))}
        <button type="button" className="space-chip" onClick={() => setEditing(true)}>Editar</button>
      </div>
      {editing ? (
        <div className="space-edit">
          {spaces.map((space) => (
            <label key={space.id}>
              <span className="space-dot" style={{ background: space.color }} />
              <input type="text" aria-label={`Nombre de ${space.name}`} value={space.name} onChange={(event) => onRename(space.id, event.target.value)} />
              <input aria-label={`Color de ${space.name}`} type="color" value={space.color} onChange={(event) => onRecolor(space.id, event.target.value)} />
            </label>
          ))}
          <button type="button" className="ghost" onClick={() => setEditing(false)}>Listo</button>
        </div>
      ) : null}
    </div>
  );
}

function SpacePicker({
  value,
  spaces,
  onChange,
}: {
  value: string | null;
  spaces: ReturnType<typeof useSpaces>[0];
  onChange: (spaceId: SpaceId | null) => void;
}) {
  return (
    <div className="chips" role="group" aria-label="Espacio de la actividad">
      <button type="button" className={value == null ? 'chip on' : 'chip'} onClick={() => onChange(null)}>Sin espacio</button>
      {spaces.map((space) => (
        <button key={space.id} type="button" className={value === space.id ? 'chip on' : 'chip'} onClick={() => onChange(space.id)}>
          <span className="space-dot" style={{ background: space.color }} />
          {space.name}
        </button>
      ))}
    </div>
  );
}

function MarkPicker({ value, onChange }: { value: MarkId | null; onChange: (mark: MarkId | null) => void }) {
  return (
    <div className="chips" role="group" aria-label="Marca">
      {MARKS.map((mark) => (
        <button key={mark.id} type="button" className={value === mark.id ? `chip on mark-${mark.id}` : 'chip'} onClick={() => onChange(value === mark.id ? null : mark.id)}>
          {mark.label}
        </button>
      ))}
    </div>
  );
}

function CheckEditor({ checks, onChange }: { checks: CheckItem[] | null; onChange: (next: CheckItem[] | null) => void }) {
  const [line, setLine] = useState('');
  const list = checks ?? [];
  return (
    <div className="checks-editor">
      <div className="actions">
        {checks == null ? (
          <button type="button" className="ghost" onClick={() => onChange([])}>Hacer lista</button>
        ) : (
          <button type="button" className="ghost" onClick={() => onChange(null)}>Quitar lista</button>
        )}
      </div>
      {checks != null ? (
        <>
          <ul className="checks">
            {list.map((check) => (
              <li key={check.id}>
                <label>
                  <input type="checkbox" checked={check.done} onChange={() => onChange(toggleCheck(list, check.id))} />
                  <span className={check.done ? 'done' : ''}>{check.text}</span>
                </label>
                <button type="button" onClick={() => onChange(removeCheck(list, check.id))}>Quitar</button>
              </li>
            ))}
          </ul>
          <div className="check-add">
            <input value={line} onChange={(event) => setLine(event.target.value)} placeholder="Nueva casilla" aria-label="Nueva casilla" />
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const next = addCheck(list, line);
                if (!next) return;
                onChange(next);
                setLine('');
              }}
            >
              Agregar
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function CloudSheet({
  cloud,
  onClose,
}: {
  cloud: ReturnType<typeof useCloud>;
  onClose: () => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [authDomain, setAuthDomain] = useState('');
  const [projectId, setProjectId] = useState('');
  const [appId, setAppId] = useState('');
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');

  const connect = (event: FormEvent) => {
    event.preventDefault();
    const config = readFirebaseConfig({ apiKey, authDomain, projectId, appId });
    if (!config) {
      setNotice('Faltan datos del proyecto de Firebase.');
      return;
    }
    saveFirebaseConfig(config);
    setNotice('Configuración guardada en este equipo.');
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (!joinWorkspace(code)) {
      setNotice('Ese código no es de Pulso.');
      return;
    }
    setNotice('Este equipo ya usa esa lista.');
    setCode('');
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copiado.');
    } catch {
      setNotice(value);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="cloud-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="cloud-title">Firebase</h2>
        <p className="lede">{cloud.detail || 'La lista puede vivir en Firebase y verse igual en el celular y en la computadora.'}</p>
        {cloud.workspaceId ? (
          <>
            <label htmlFor="workspace">Código de esta lista</label>
            <input id="workspace" readOnly value={cloud.workspaceId} />
            <div className="actions">
              <button className="primary" type="button" onClick={() => void copy(cloud.workspaceId)}>Copiar código</button>
            </div>
            <form onSubmit={join}>
              <label htmlFor="join">Unir este equipo a otro código</label>
              <input id="join" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Pega el código del otro equipo" autoComplete="off" />
              <div className="actions">
                <button className="ghost" type="submit">Unir</button>
              </div>
            </form>
          </>
        ) : null}
        {cloud.status === 'local' || cloud.status === 'error' ? (
          <form onSubmit={connect}>
            <label htmlFor="apiKey">apiKey</label>
            <input id="apiKey" value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="off" />
            <label htmlFor="authDomain">authDomain</label>
            <input id="authDomain" value={authDomain} onChange={(event) => setAuthDomain(event.target.value)} autoComplete="off" />
            <label htmlFor="projectId">projectId</label>
            <input id="projectId" value={projectId} onChange={(event) => setProjectId(event.target.value)} autoComplete="off" />
            <label htmlFor="appId">appId</label>
            <input id="appId" value={appId} onChange={(event) => setAppId(event.target.value)} autoComplete="off" />
            <div className="actions">
              <button className="primary" type="submit">Conectar Firebase</button>
            </div>
          </form>
        ) : null}
        <label htmlFor="rules">Reglas de Firestore</label>
        <textarea id="rules" readOnly value={FIRESTORE_RULES} />
        <div className="actions">
          <button className="ghost" type="button" onClick={() => void copy(FIRESTORE_RULES)}>Copiar reglas</button>
          <button className="ghost" type="button" onClick={onClose}>Cerrar</button>
        </div>
        {notice ? <p className="lede">{notice}</p> : null}
      </div>
    </div>
  );
}

function HeaderTools({ today, taskDates }: { today: string; taskDates: Set<string> }) {
  const [calcOpen, setCalcOpen] = useState(false);
  const [almanacOpen, setAlmanacOpen] = useState(false);
  return (
    <div className="header-side">
      <div className="tools">
        <button className="tool-btn" type="button" aria-label="Almanaque" aria-expanded={almanacOpen} onClick={() => setAlmanacOpen((open) => !open)}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4" y="5" width="16" height="15" rx="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <path d="M4 10h16M8 3v4M16 3v4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </button>
        <button className="tool-btn" type="button" aria-label="Calculadora" aria-expanded={calcOpen} onClick={() => setCalcOpen((open) => !open)}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4" y="3" width="16" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <rect x="7" y="6" width="10" height="3" rx="0.6" fill="currentColor" />
            <circle cx="8" cy="13" r="1" fill="currentColor" />
            <circle cx="12" cy="13" r="1" fill="currentColor" />
            <circle cx="16" cy="13" r="1" fill="currentColor" />
            <circle cx="8" cy="17" r="1" fill="currentColor" />
            <circle cx="12" cy="17" r="1" fill="currentColor" />
            <circle cx="16" cy="17" r="1" fill="currentColor" />
          </svg>
        </button>
      </div>
      {almanacOpen ? (
        <div className="calc-row">
          <Almanac today={today} taskDates={taskDates} />
        </div>
      ) : null}
      {calcOpen ? (
        <div className="calc-row">
          <Calculator />
        </div>
      ) : null}
    </div>
  );
}

function Almanac({ today, taskDates }: { today: string; taskDates: Set<string> }) {
  const [notes, setNotes] = useNotes();
  const [spaceFilter] = useSpaceFilter();
  const visibleNotes = useMemo(() => inSpace(notes, spaceFilter), [notes, spaceFilter]);
  const noted = useMemo(() => datesWithNotes(visibleNotes), [visibleNotes]);
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(today);
  const [text, setText] = useState('');
  const [alarmOn, setAlarmOn] = useState(false);
  const [alarm, setAlarm] = useState('09:00');
  const [noteMark, setNoteMark] = useState<MarkId | null>(null);
  const [noteChecks, setNoteChecks] = useState<CheckItem[] | null>(null);
  const cells = monthCells(cursor.year, cursor.month);
  const title = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(new Date(cursor.year, cursor.month, 1));
  const dayNotes = notesOnDate(visibleNotes, selected);
  const shift = (delta: number) => {
    const date = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const note = createDayNote({
      date: selected,
      text,
      alarm: alarmOn ? alarm : null,
      mark: noteMark,
      checks: noteChecks,
      spaceId: spaceFilter === 'all' ? null : spaceFilter,
    });
    if (!note) return;
    setNotes((prev) => [...prev, note]);
    setText('');
    setNoteMark(null);
    setNoteChecks(null);
    if (alarmOn && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  };
  return (
    <section className="almanac" aria-label="Almanaque">
      <div className="almanac-head">
        <button type="button" aria-label="Mes anterior" onClick={() => shift(-1)}>‹</button>
        <strong>{title}</strong>
        <button type="button" aria-label="Mes siguiente" onClick={() => shift(1)}>›</button>
      </div>
      <div className="week" aria-hidden="true">
        {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map((label) => (
          <span className="weekday" key={label}>{label}</span>
        ))}
      </div>
      <div className="week">
        {cells.map((date, index) => (
          <button
            key={date ?? `empty-${index}`}
            type="button"
            className={['day', date === today ? 'today' : '', date === selected ? 'selected' : '', date && (noted.has(date) || taskDates.has(date)) ? 'marked' : ''].filter(Boolean).join(' ')}
            disabled={!date}
            aria-pressed={date === selected}
            onClick={() => date && setSelected(date)}
          >
            {date ? Number(date.slice(-2)) : ''}
          </button>
        ))}
      </div>
      <form className="day-note" onSubmit={save}>
        <p>{longDate(selected)}</p>
        {dayNotes.length === 0 ? <p className="lede">Sin anotaciones en este día.</p> : (
          <ul>
            {dayNotes.map((note) => (
              <li key={note.id}>
                <span>
                  {note.text}
                  {markLabel(note.mark) ? ` · ${markLabel(note.mark)}` : ''}
                  {checkSummary(note.checks) ? ` · ${checkSummary(note.checks)}` : ''}
                  {note.alarm ? ` · ${note.alarm}` : ''}
                </span>
                <button type="button" onClick={() => setNotes((prev) => prev.filter((item) => item.id !== note.id))}>Quitar</button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor="day-note">Anotación</label>
        <textarea id="day-note" value={text} onChange={(event) => setText(event.target.value)} placeholder="Qué quieres recordar" />
        <MarkPicker value={noteMark} onChange={setNoteMark} />
        <CheckEditor checks={noteChecks} onChange={setNoteChecks} />
        <label className="alarm-toggle">
          <input type="checkbox" checked={alarmOn} onChange={(event) => setAlarmOn(event.target.checked)} />
          Recordatorio
        </label>
        {alarmOn ? <input aria-label="Hora de la alarma" type="time" value={alarm} onChange={(event) => setAlarm(event.target.value)} /> : null}
        <button className="primary" type="submit">Guardar en este día</button>
      </form>
    </section>
  );
}

const FIRED_KEY = 'pulso.alarms.fired';

function firedIds(): Set<string> {
  try {
    const raw = sessionStorage.getItem(FIRED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function AlarmWatch() {
  const [notes] = useNotes();
  const [alert, setAlert] = useState<DayNote | null>(null);
  useEffect(() => {
    const tick = () => {
      const fired = firedIds();
      const due = dueAlarms(notes, dateKey(), clockNow(), fired);
      const next = due[0];
      if (!next) return;
      fired.add(next.id);
      sessionStorage.setItem(FIRED_KEY, JSON.stringify([...fired]));
      setAlert(next);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Pulso', { body: next.text });
      }
    };
    tick();
    const id = window.setInterval(tick, 15000);
    return () => window.clearInterval(id);
  }, [notes]);
  if (!alert) return null;
  return (
    <div className="alarm-banner" role="status">
      <strong>Alarma · {alert.alarm}</strong>
      <span>{alert.text}</span>
      <button type="button" onClick={() => setAlert(null)}>Cerrar</button>
    </div>
  );
}

function Calculator() {
  const [state, setState] = useState<CalcState>(initialCalc);
  const press = (key: string) => setState((current) => pressCalc(current, key));
  const keys = ['C', '←', '÷', '×', '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '0', '.', '='];
  return (
    <div className="calc" role="dialog" aria-label="Calculadora">
      <output>{state.display}</output>
      <div className="calc-keys">
        {keys.map((key) => (
          <button key={key} type="button" className={key === '0' ? 'zero' : key === '=' ? 'equals' : ''} onClick={() => press(key)}>
            {key}
          </button>
        ))}
      </div>
    </div>
  );
}

function longDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(year, month - 1, day));
}
