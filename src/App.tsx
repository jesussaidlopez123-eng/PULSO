import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MARKS, addCheck, checkSummary, markLabel, removeCheck, toggleCheck, type CheckItem, type MarkId } from './marks';
import {
  AREAS,
  activeItems,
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
import { notePreview } from './richText';
import { inSpace, withSpaceColor, withSpaceName, type SpaceFilter, type SpaceId } from './spaces';
import { useSpaceFilter, useSpaces } from './spacesStore';
import { allowNotifications, canScheduleReminders, syncReminders } from './reminders';
import { useCloud, useItems } from './store';
import { CommandPalette, PulseHead, SpacePills } from './chrome';
import { monthFlow, paymentAlerts, projectPaymentsForMonth, settlePayment, snoozePayment } from './payments';
import { DayPayMark, FlowBar, PaymentBell, PaymentForm, PaymentPills } from './paymentsUi';
import { registerDeviceToken } from './fcm';
import { ItemDrawer, Section, TaskRow } from './density';
import { accentFor, applyAccent, applyFocus, applyTheme, readFocus, readTheme, type ThemeName } from './theme';

type View = 'panel' | 'hoy' | 'ideas' | 'agenda' | 'orden' | 'papelera';
type DeskFolder = SpaceId | 'azar';

const VIEW_LABEL: Record<View, string> = {
  panel: 'Carpetas',
  hoy: 'Tareas',
  ideas: 'Ideas',
  agenda: 'Agenda',
  orden: 'Orden',
  papelera: 'Papelera',
};

const NAV_VIEWS: Array<Exclude<View, 'panel'>> = ['hoy', 'ideas', 'agenda', 'orden', 'papelera'];

export default function App() {
  const [items, setItems] = useItems();
  const [notes] = useNotes();
  const [spaces, setSpaces] = useSpaces();
  const [spaceFilter, setSpaceFilter] = useSpaceFilter();
  const [view, setView] = useState<View>('panel');
  const wide = useWide();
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
  const [inbox, setInbox] = useState<SpaceId | null>(null);
  const [deskFolder, setDeskFolder] = useState<DeskFolder>('azar');
  const [theme, setTheme] = useState<ThemeName>(() => readTheme());
  const [focus, setFocus] = useState(() => readFocus());
  const [paletteOpen, setPaletteOpen] = useState(false);

  const visibleItems = useMemo(() => inSpace(items, spaceFilter), [items, spaceFilter]);
  const atHome = view === 'panel';
  const pane = atHome && wide;
  const inboxItems = useMemo(() => {
    if (!inbox) return [];
    return activeItems(items)
      .filter((item) => item.kind === 'task' && item.spaceId === inbox)
      .sort((a, b) => Number(a.done) - Number(b.done) || b.updatedAt - a.updatedAt);
  }, [items, inbox]);
  const ideas = useMemo(() => openIdeas(visibleItems), [visibleItems]);
  const trash = useMemo(() => trashItems(visibleItems), [visibleItems]);
  const counts = useMemo(() => areaCounts(visibleItems), [visibleItems]);
  const marked = useMemo(() => datesWithTasks(visibleItems), [visibleItems]);
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const openToday = openTaskCount(visibleItems, today);

  const go = (next: View) => {
    setView(next);
    setSelectedId(null);
    if (next === 'hoy' || next === 'panel') {
      setInbox(null);
      setSpaceFilter(next === 'panel' && deskFolder !== 'azar' ? deskFolder : 'all');
    }
  };
  const pickFolder = (id: DeskFolder) => {
    setView('panel');
    setInbox(null);
    setDeskFolder(id);
    setSpaceFilter(id === 'azar' ? 'all' : id);
    setSelectedId(null);
  };
  const openSpace = (id: SpaceId) => {
    setView('hoy');
    setInbox(id);
    setSpaceFilter(id);
    setSelectedId(null);
  };
  const closeSpace = () => {
    setView('panel');
    setInbox(null);
    setSpaceFilter('all');
    setSelectedId(null);
  };
  const toggleDone = (id: string) => {
    setItems((prev) => updateItem(prev, id, { done: !prev.find((item) => item.id === id)?.done }));
  };
  const patchItem = (id: string, patch: Partial<Item>) => {
    setItems((prev) => updateItem(prev, id, patch));
  };
  const trashItem = (id: string) => {
    setItems((prev) => softDelete(prev, id));
    setSelectedId((current) => (current === id ? null : current));
  };
  useEffect(() => {
    void syncReminders(items, notes);
  }, [items, notes]);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  useEffect(() => {
    applyFocus(focus);
  }, [focus]);
  useEffect(() => {
    applyAccent(accentFor(spaceFilter, spaces));
  }, [spaceFilter, spaces]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      const target = event.target;
      const typing = target instanceof HTMLElement && target.matches('input, textarea, [contenteditable="true"]');
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
      if (!typing && !meta && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        const field = document.querySelector<HTMLInputElement>('.capture input');
        if (field) field.focus();
        else setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const todayTasks = activeItems(items).filter((item) => item.kind === 'task' && item.due === today && (spaceFilter === 'all' || item.spaceId === spaceFilter));
  const payAlerts = paymentAlerts(visibleItems, today);
  const [bellOpen, setBellOpen] = useState(false);
  const [mixSeed, setMixSeed] = useState(1);
  const todayDone = todayTasks.filter((item) => item.done).length;
  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const key = `pulso.payshown.${today}`;
    let shown = new Set<string>();
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(parsed)) shown = new Set(parsed.filter((id) => typeof id === 'string'));
    } catch {
      shown = new Set();
    }
    const fresh = payAlerts.filter((alert) => !shown.has(alert.id));
    if (fresh.length === 0) return;
    const body = fresh.slice(0, 3).map((alert) => alert.title).join(', ');
    new Notification('Pagos de Pulso', { body });
    for (const alert of fresh) shown.add(alert.id);
    localStorage.setItem(key, JSON.stringify([...shown]));
  }, [payAlerts, today]);
  useEffect(() => {
    void registerDeviceToken();
  }, [cloud.status]);

  const add = (title: string) => {
    const kind: ItemKind = view === 'ideas' ? 'idea' : 'task';
    const due = view === 'hoy' || view === 'panel' ? today : view === 'agenda' ? agendaDate : null;
    const areaId = view === 'orden' && area !== 'none' ? area : null;
    const spaceId = view === 'panel'
      ? deskFolder === 'azar' ? null : deskFolder
      : spaceFilter === 'all' ? null : spaceFilter;
    const item = createItem({
      title,
      kind,
      due,
      areaId,
      mark: nextMark,
      checks: nextList ? [] : null,
      spaceId,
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
        <button type="button" className={view === 'panel' ? 'brand-hit active' : 'brand-hit'} aria-label="Carpetas" title="Carpetas" aria-current={view === 'panel' ? 'page' : undefined} onClick={() => go('panel')}>
          <span className="mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 18 18">
              <circle cx="9" cy="9" r="3" fill="#10241a" />
              <circle cx="9" cy="9" r="6.5" fill="none" stroke="#10241a" strokeWidth="1.4" />
            </svg>
          </span>
        </button>
        {NAV_VIEWS.slice(0, 2).map((id) => (
          <button key={id} className={view === id ? 'active' : ''} onClick={() => go(id)} aria-label={VIEW_LABEL[id]} title={VIEW_LABEL[id]} aria-current={view === id ? 'page' : undefined}>
            <NavIcon id={id} />
            {id === 'hoy' && openToday > 0 ? <span className="badge">{openToday}</span> : null}
            {id === 'ideas' && ideas.length > 0 ? <span className="badge">{ideas.length}</span> : null}
          </button>
        ))}
        <button type="button" className="nav-plus" aria-label="Nueva tarea" onClick={() => {
          const field = document.querySelector<HTMLInputElement>('.capture input');
          if (field) field.focus();
          else setPaletteOpen(true);
        }}>+</button>
        {NAV_VIEWS.slice(2).map((id) => (
          <button key={id} className={view === id ? 'active' : ''} onClick={() => go(id)} aria-label={VIEW_LABEL[id]} title={VIEW_LABEL[id]} aria-current={view === id ? 'page' : undefined}>
            <NavIcon id={id} />
            {id === 'papelera' && trash.length > 0 ? <span className="badge">{trash.length}</span> : null}
          </button>
        ))}
        <button className="nav-cloud" onClick={() => setCloudOpen(true)} aria-label={cloud.status === 'live' ? 'En Firebase' : 'Nube'} title={cloud.status === 'live' ? 'En Firebase' : 'Nube'}>
          <NavIcon id="nube" />
        </button>
        <button type="button" className="theme-toggle" aria-label={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'} title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? '☀' : '☾'}
        </button>
      </nav>
      <main className={selected && !pane ? 'app drawer-open' : 'app'}>
        <div className="shell">
          <header className="top">
            <div className="module-head">
              {atHome ? (
                <>
                  <h1 className="home-title">Pulso</h1>
                  <button type="button" className="sync-line" onClick={() => setCloudOpen(true)}>
                    {cloud.status === 'live' ? 'Celular y laptop unidos' : 'Unir celular y laptop'}
                  </button>
                  <NotifyButton items={items} notes={notes} />
                </>
              ) : view === 'hoy' && inbox ? (
                <div className="inbox-head">
                  <button type="button" className="text-btn" onClick={closeSpace}>Espacios</button>
                  <h1 className="inbox-title">{spaces.find((space) => space.id === inbox)?.name}</h1>
                  <NotifyButton items={items} notes={notes} />
                </div>
              ) : (
                <h1 className="pick module-name">
                  <label className="sr" htmlFor="module">Módulo</label>
                  <select id="module" value={view} onChange={(event) => go(event.target.value as View)}>
                    {(Object.keys(VIEW_LABEL) as View[]).map((id) => (
                      <option key={id} value={id}>{VIEW_LABEL[id]}</option>
                    ))}
                  </select>
                </h1>
              )}
              {atHome || (view === 'hoy' && inbox) ? null : (
              <p className="module-note">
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
              )}
              {atHome || (view === 'hoy' && inbox) ? null : (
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
              )}
            </div>
            <HeaderTools today={today} taskDates={marked}>
              <PaymentBell
                alerts={payAlerts}
                spaces={spaces}
                open={bellOpen}
                onToggle={() => setBellOpen((value) => !value)}
                onPay={(id) => setItems((prev) => settlePayment(prev, id))}
                onSnooze={(id) => setItems((prev) => snoozePayment(prev, id, addDays(today, 1)))}
                onNotify={() => void allowNotifications(items, notes).then(() => { void registerDeviceToken(); setBellOpen(true); })}
                permission={typeof Notification === 'undefined' ? 'unsupported' : Notification.permission}
              />
            </HeaderTools>
          </header>
          {view === 'hoy' ? (
            <PulseHead
              title={inbox ? spaces.find((space) => space.id === inbox)?.name ?? 'Pulso del día' : 'Pulso del día'}
              dateLabel={longDate(today)}
              done={todayDone}
              total={todayTasks.length}
              focus={focus}
              onFocus={() => setFocus((value) => !value)}
            />
          ) : null}
          {atHome ? null : <SpacePills spaces={spaces} value={spaceFilter} onChange={(next) => (next === 'all' ? closeSpace() : openSpace(next))} />}
          <AlarmWatch />

          {!atHome && view !== 'papelera' ? (
            <div className="compose">
              <label className="pick">
                <span className="sr">Marca de la siguiente</span>
                <select value={nextMark ?? ''} onChange={(event) => setNextMark((event.target.value || null) as MarkId | null)}>
                  <option value="">Sin marca</option>
                  {MARKS.map((mark) => (
                    <option key={mark.id} value={mark.id}>{mark.label}</option>
                  ))}
                </select>
              </label>
              <label className="lista-toggle">
                <input type="checkbox" checked={nextList} onChange={(event) => setNextList(event.target.checked)} />
                Lista
              </label>
            </div>
          ) : null}
          {!atHome && view !== 'papelera' ? (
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

          {atHome ? (
            <>
              <div className="home-phone">
                <Home spaces={spaces} items={items} onOpen={openSpace} />
              </div>
              {wide ? (
                <DeskBoard
                  spaces={spaces}
                  items={items}
                  today={today}
                  mixSeed={mixSeed}
                  folder={deskFolder}
                  selected={selected}
                  onMix={() => setMixSeed((value) => value + 1)}
                  onFolder={pickFolder}
                  onOpenItem={setSelectedId}
                  onToggle={toggleDone}
                  onAdd={add}
                  onCloseItem={() => setSelectedId(null)}
                  onChange={(patch) => selected && setItems((prev) => updateItem(prev, selected.id, patch))}
                  onPromote={() => selected && setItems((prev) => promoteIdea(prev, selected.id))}
                  onDemote={() => selected && setItems((prev) => demoteToIdea(prev, selected.id))}
                  onTrash={() => selected && trashItem(selected.id)}
                />
              ) : null}
            </>
          ) : null}
          {view === 'hoy' && !inbox ? (
            <Today
              items={visibleItems}
              today={today}
              selectedId={selectedId}
              onOpen={setSelectedId}
              onToggle={toggleDone}
              onPatch={patchItem}
              onTrash={trashItem}
            />
          ) : null}
          {view === 'hoy' && inbox ? (
            <MailList items={inboxItems} today={today} selectedId={selectedId} onOpen={setSelectedId} onToggle={toggleDone} />
          ) : null}
          {view === 'ideas' ? (
            <Ideas
              items={ideas}
              today={today}
              selectedId={selectedId}
              onOpen={setSelectedId}
              onPromote={(id) => setItems((prev) => promoteIdea(prev, id))}
              onTrash={trashItem}
            />
          ) : null}
          {view === 'agenda' ? (
            <Agenda
              items={visibleItems}
              today={today}
              cursor={cursor}
              selected={agendaDate}
              openedId={selectedId}
              marked={marked}
              spaces={spaces}
              spaceId={spaceFilter === 'all' ? null : spaceFilter}
              onSavePayment={(item) => setItems((prev) => [item, ...prev])}
              onPay={(id) => setItems((prev) => settlePayment(prev, id))}
              onCursor={setCursor}
              onSelect={setAgendaDate}
              onOpen={setSelectedId}
              onToggle={toggleDone}
              onPatch={patchItem}
              onTrash={trashItem}
            />
          ) : null}
          {view === 'orden' ? (
            <Orden
              items={visibleItems}
              today={today}
              area={area}
              counts={counts}
              openedId={selectedId}
              onArea={setArea}
              onOpen={setSelectedId}
              onToggle={toggleDone}
              onPatch={patchItem}
              onTrash={trashItem}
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
      {paletteOpen ? (
        <CommandPalette
          items={items}
          spaces={spaces}
          onClose={() => setPaletteOpen(false)}
          onOpen={(id) => setSelectedId(id)}
          onCreate={add}
          onSpace={(id) => {
            if (id === 'all') {
              if (view === 'panel') pickFolder('azar');
              else closeSpace();
            } else if (view === 'panel') pickFolder(id);
            else openSpace(id);
          }}
          onView={go}
          onCloud={() => setCloudOpen(true)}
        />
      ) : null}
      {selected && !pane ? (
        <ItemDrawer
          item={selected}
          today={today}
          spaces={spaces}
          onClose={() => setSelectedId(null)}
          onChange={(patch) => setItems((prev) => updateItem(prev, selected.id, patch))}
          onToggle={() => setItems((prev) => updateItem(prev, selected.id, { done: !selected.done }))}
          onPromote={() => setItems((prev) => promoteIdea(prev, selected.id))}
          onDemote={() => setItems((prev) => demoteToIdea(prev, selected.id))}
          onTrash={() => trashItem(selected.id)}
        />
      ) : null}
    </>
  );
}

function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 880px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 880px)');
    const sync = () => setWide(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return wide;
}

function shuffleItems(rows: Item[], seed: number): Item[] {
  const copy = [...rows];
  let state = seed || 1;
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (state * 16807) % 2147483647;
    const swap = state % (index + 1);
    const current = copy[index];
    copy[index] = copy[swap];
    copy[swap] = current;
  }
  return copy;
}

function DeskBoard({
  spaces,
  items,
  today,
  mixSeed,
  folder,
  selected,
  onMix,
  onFolder,
  onOpenItem,
  onToggle,
  onAdd,
  onCloseItem,
  onChange,
  onPromote,
  onDemote,
  onTrash,
}: {
  spaces: ReturnType<typeof useSpaces>[0];
  items: Item[];
  today: string;
  mixSeed: number;
  folder: DeskFolder;
  selected: Item | null;
  onMix: () => void;
  onFolder: (id: DeskFolder) => void;
  onOpenItem: (id: string) => void;
  onToggle: (id: string) => void;
  onAdd: (title: string) => void;
  onCloseItem: () => void;
  onChange: (patch: Partial<Item>) => void;
  onPromote: () => void;
  onDemote: () => void;
  onTrash: () => void;
}) {
  const pending = activeItems(items).filter((item) => (item.kind === 'task' || item.kind === 'payment') && !item.done);
  const mixed = shuffleItems(pending, mixSeed);
  const folderItems = activeItems(items)
    .filter((item) => item.kind === 'task' && item.spaceId === folder)
    .sort((a, b) => Number(a.done) - Number(b.done) || b.updatedAt - a.updatedAt);
  const listed = folder === 'azar' ? mixed : folderItems;
  const current = spaces.find((space) => space.id === folder);
  return (
    <section className={selected ? 'desk-board open' : 'desk-board'} aria-label="Carpetas">
      <div className="desk-col folders">
        <h2>Carpetas</h2>
        <div className="desk-folders">
          <button type="button" className={folder === 'azar' ? 'desk-folder on' : 'desk-folder'} onClick={() => onFolder('azar')}>
            <span className="space-dot" style={{ background: 'var(--accent)' }} />
            <span>Al azar</span>
            <b>{pending.length}</b>
          </button>
          {spaces.map((space) => {
            const count = pending.filter((item) => item.kind === 'task' && item.spaceId === space.id).length;
            return (
              <button key={space.id} type="button" className={folder === space.id ? 'desk-folder on' : 'desk-folder'} onClick={() => onFolder(space.id)}>
                <span className="space-dot" style={{ background: space.color }} />
                <span>{space.name}</span>
                <b>{count}</b>
              </button>
            );
          })}
        </div>
      </div>
      <div className="desk-col list">
        <div className="desk-col-head">
          <h2>{folder === 'azar' ? 'Al azar' : current?.name ?? 'Carpeta'}</h2>
          {folder === 'azar' ? <button type="button" className="text-btn" onClick={onMix}>Mezclar</button> : null}
        </div>
        <Capture placeholder={folder === 'azar' ? 'Nueva tarea' : `Nueva en ${current?.name ?? 'esta carpeta'}`} onAdd={onAdd} />
        {listed.length === 0 ? (
          <p className="lede">{folder === 'azar' ? 'No hay pendientes escondidos.' : 'Esta carpeta está vacía.'}</p>
        ) : folder === 'azar' ? (
          mixed.map((item) => (
            <button key={item.id} type="button" className={item.id === selected?.id ? 'desk-row on' : 'desk-row'} onClick={() => onOpenItem(item.id)}>
              <span className="space-dot" style={{ background: spaces.find((space) => space.id === item.spaceId)?.color ?? 'transparent' }} />
              <span className="desk-row-text">
                <strong>{item.title}</strong>
                <small>{spaces.find((space) => space.id === item.spaceId)?.name || 'Sin carpeta'}{item.due ? ` · ${dueLabel(item.due, today)}` : ''}</small>
              </span>
            </button>
          ))
        ) : (
          <MailList items={folderItems} today={today} selectedId={selected?.id ?? null} onOpen={onOpenItem} onToggle={onToggle} />
        )}
      </div>
      <div className="desk-col reader">
        {selected ? (
          <ItemDrawer
            item={selected}
            today={today}
            spaces={spaces}
            variant="pane"
            onClose={onCloseItem}
            onChange={onChange}
            onToggle={() => onToggle(selected.id)}
            onPromote={onPromote}
            onDemote={onDemote}
            onTrash={onTrash}
          />
        ) : (
          <p className="lede">Elige un pendiente para verlo aquí.</p>
        )}
      </div>
    </section>
  );
}

function Home({
  spaces,
  items,
  onOpen,
}: {
  spaces: ReturnType<typeof useSpaces>[0];
  items: Item[];
  onOpen: (id: SpaceId) => void;
}) {
  const open = activeItems(items).filter((item) => item.kind === 'task' && !item.done);
  return (
    <section className="home" aria-label="Espacios">
      <div className="home-grid">
        {spaces.map((space) => {
          const count = open.filter((item) => item.spaceId === space.id).length;
          return (
            <button key={space.id} type="button" className="home-tile" style={{ ['--tile' as string]: space.color }} onClick={() => onOpen(space.id)}>
              <span className="home-name">{space.name}</span>
              <span className="home-count">{count === 1 ? '1 tarea' : `${count} tareas`}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function MailList({
  items,
  today,
  selectedId,
  onOpen,
  onToggle,
}: {
  items: Item[];
  today: string;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
}) {
  if (items.length === 0) return <p className="empty">Esta lista está vacía. Escribe arriba la primera tarea.</p>;
  return (
    <div className="mail-list" aria-label="Lista de tareas">
      {items.map((item) => {
        const preview = notePreview(item.note);
        const when = dueLabel(item.due, today);
        return (
          <article key={item.id} className={item.id === selectedId ? 'mail on' : item.done ? 'mail done' : 'mail'}>
            <button className="check" type="button" role="checkbox" aria-checked={item.done} aria-label={item.done ? `Reabrir ${item.title}` : `Hecha: ${item.title}`} onClick={() => onToggle(item.id)}>
              {item.done ? '✓' : ''}
            </button>
            <button type="button" className="mail-open" onClick={() => onOpen(item.id)}>
              <span className="mail-top">
                <strong>{item.title}</strong>
                {when ? <time className={item.due && item.due < today ? 'due late' : item.due === today ? 'due today' : 'due'}>{when}</time> : null}
              </span>
              {preview ? <span className="mail-preview">{preview}</span> : null}
            </button>
          </article>
        );
      })}
    </div>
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
  items,
  today,
  selectedId,
  onOpen,
  onToggle,
  onPatch,
  onTrash,
}: {
  items: Item[];
  today: string;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
  onTrash: (id: string) => void;
}) {
  const board = todayBoard(items, today);
  const upcoming = activeItems(items)
    .filter((item) => item.kind === 'task' && !item.done && item.due != null && item.due > today)
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || b.createdAt - a.createdAt);
  const groups = [
    { title: 'Atrasadas', items: board.overdue, warn: true },
    { title: 'Hoy', items: board.today, warn: false },
    { title: 'Próximas', items: upcoming, warn: false },
    { title: 'Sin fecha', items: board.undated, warn: false },
    { title: 'Hechas', items: board.done, warn: false },
  ];
  if (groups.every((group) => group.items.length === 0)) {
    return <p className="empty">Nada pendiente. Captura la siguiente acción y el día queda en orden.</p>;
  }
  return (
    <div className="day-list" aria-label="Actividades del día">
      {groups.map((group) => (
        <Section
          key={group.title}
          title={group.title}
          items={group.items}
          today={today}
          warn={group.warn}
          selectedId={selectedId}
          onOpen={onOpen}
          onToggle={onToggle}
          onPatch={onPatch}
          onTrash={onTrash}
        />
      ))}
    </div>
  );
}

function Ideas({
  items,
  today,
  selectedId,
  onOpen,
  onPromote,
  onTrash,
}: {
  items: Item[];
  today: string;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onPromote: (id: string) => void;
  onTrash: (id: string) => void;
}) {
  if (items.length === 0) return <p className="empty">La lluvia cae aquí. Luego la vuelves tarea o la tiras a la papelera.</p>;
  return (
    <div className="list">
      {items.map((item) => (
        <TaskRow key={item.id} item={item} today={today} selected={item.id === selectedId} onOpen={onOpen} onPromote={onPromote} onTrash={onTrash} />
      ))}
    </div>
  );
}

function Agenda({
  items,
  today,
  cursor,
  selected,
  openedId,
  marked,
  spaces,
  spaceId,
  onSavePayment,
  onPay,
  onCursor,
  onSelect,
  onOpen,
  onToggle,
  onPatch,
  onTrash,
}: {
  items: Item[];
  today: string;
  cursor: { year: number; month: number };
  selected: string;
  openedId: string | null;
  marked: Set<string>;
  spaces: ReturnType<typeof useSpaces>[0];
  spaceId: string | null;
  onSavePayment: (item: Item) => void;
  onPay: (id: string) => void;
  onCursor: (next: { year: number; month: number }) => void;
  onSelect: (date: string) => void;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
  onTrash: (id: string) => void;
}) {
  const cells = monthCells(cursor.year, cursor.month);
  const dayItems = tasksOnDate(items, selected);
  const payments = projectPaymentsForMonth(items, cursor.year, cursor.month + 1, today);
  const flow = monthFlow(payments);
  const [payForm, setPayForm] = useState(false);
  const title = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(new Date(cursor.year, cursor.month, 1));
  const shift = (delta: number) => {
    const date = new Date(cursor.year, cursor.month + delta, 1);
    onCursor({ year: date.getFullYear(), month: date.getMonth() });
  };
  const colorFor = (id: string | null) => spaces.find((space) => space.id === id)?.color ?? 'var(--ws-accent)';
  return (
    <>
      <FlowBar paid={flow.paid} pending={flow.pending} projected={flow.projected} total={flow.total} />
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
            {date ? <DayPayMark rows={payments.filter((row) => row.date === date)} colorFor={colorFor} /> : null}
          </button>
        ))}
      </div>
      <section className="section">
        <h2>
          {selected === today ? 'Hoy' : selected === addDays(today, 1) ? 'Mañana' : selected}
          {dayItems.length > 0 ? <span className="section-count">{dayItems.length}</span> : null}
        </h2>
        <button type="button" className="text-btn" onClick={() => setPayForm((value) => !value)}>+ Pago recurrente</button>
        {payForm ? (
          <PaymentForm
            date={selected}
            spaces={spaces}
            spaceId={spaceId}
            onCancel={() => setPayForm(false)}
            onSave={(item) => {
              onSavePayment(item);
              setPayForm(false);
            }}
          />
        ) : null}
        <PaymentPills rows={payments.filter((row) => row.date === selected)} spaces={spaces} onOpen={onOpen} onPay={onPay} />
        {dayItems.length === 0 && payments.every((row) => row.date !== selected) ? <p className="empty">Este día está libre.</p> : dayItems.length === 0 ? null : (
          <div className="list">
            {dayItems.map((item) => (
              <TaskRow key={item.id} item={item} today={today} selected={item.id === openedId} onOpen={onOpen} onToggle={onToggle} onPatch={onPatch} onTrash={onTrash} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function Orden({
  items,
  today,
  area,
  counts,
  openedId,
  onArea,
  onOpen,
  onToggle,
  onPatch,
  onTrash,
  onExport,
  onImport,
}: {
  items: Item[];
  today: string;
  area: AreaId | 'none';
  counts: ReturnType<typeof areaCounts>;
  openedId: string | null;
  onArea: (area: AreaId | 'none') => void;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
  onTrash: (id: string) => void;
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
          <div className="list">
            {rows.map((item) => (
              <TaskRow
                key={item.id}
                item={item}
                today={today}
                selected={item.id === openedId}
                onOpen={onOpen}
                onToggle={item.kind === 'task' ? onToggle : undefined}
                onPatch={onPatch}
                onTrash={onTrash}
              />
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

function NavIcon({ id }: { id: Exclude<View, 'panel'> | 'nube' }) {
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
  const current = spaces.find((space) => space.id === value);
  return (
    <div className="spaces">
      <div className="space-switch">
        <label className="pick">
          <span className="space-dot" style={{ background: current?.color ?? 'transparent' }} aria-hidden="true" />
          <span className="sr">Espacio</span>
          <select value={value} onChange={(event) => onChange(event.target.value as SpaceFilter)}>
            <option value="all">Todos</option>
            {spaces.map((space) => (
              <option key={space.id} value={space.id}>{space.name}</option>
            ))}
          </select>
        </label>
        <button type="button" className="text-btn" onClick={() => setEditing((open) => !open)}>{editing ? 'Listo' : 'Editar'}</button>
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
        </div>
      ) : null}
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

function HeaderTools({ today, taskDates, children }: { today: string; taskDates: Set<string>; children?: ReactNode }) {
  const [calcOpen, setCalcOpen] = useState(false);
  const [almanacOpen, setAlmanacOpen] = useState(false);
  return (
    <div className="header-side">
      <div className="tools">
        {children}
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

function NotifyButton({ items, notes }: { items: Item[]; notes: DayNote[] }) {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });
  if (permission === 'unsupported' || permission === 'granted') return null;
  if (permission === 'denied') return <p className="notify-hint">Activa los avisos en los ajustes del navegador.</p>;
  return (
    <button
      type="button"
      className="notify-btn"
      onClick={() => {
        void allowNotifications(items, notes).then((next) => {
          if (next !== 'unsupported') setPermission(next);
        });
      }}
    >
      Permitir avisos
    </button>
  );
}

function AlarmWatch() {
  const [notes] = useNotes();
  const [items] = useItems();
  const [alert, setAlert] = useState<{ title: string; body: string; alarm: string } | null>(null);
  useEffect(() => {
    const tick = () => {
      const fired = firedIds();
      const today = dateKey();
      const now = clockNow();
      const note = dueAlarms(notes, today, now, fired)[0];
      const task = activeItems(items).find((item) => {
        if (item.kind !== 'task' || item.done || !item.alarm || fired.has(`task:${item.id}`)) return false;
        if (item.due != null && item.due !== today) return false;
        return item.alarm <= now;
      });
      const next = note
        ? { key: note.id, title: 'Almanaque', body: note.text, alarm: note.alarm ?? now }
        : task
          ? { key: `task:${task.id}`, title: task.title, body: notePreview(task.note) || task.title, alarm: task.alarm ?? now }
          : null;
      if (!next) return;
      fired.add(next.key);
      sessionStorage.setItem(FIRED_KEY, JSON.stringify([...fired]));
      setAlert(next);
      if (!canScheduleReminders() && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(next.title, { body: next.body });
      }
    };
    tick();
    const id = window.setInterval(tick, 15000);
    return () => window.clearInterval(id);
  }, [notes, items]);
  if (!alert) return null;
  return (
    <div className="alarm-banner" role="status">
      <strong>Alarma · {alert.alarm}</strong>
      <span>{alert.body}</span>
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
  const formatted = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(year, month - 1, day));
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}
