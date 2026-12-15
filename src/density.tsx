import { useEffect, useRef, useState } from 'react';
import { deleteActivityImage, loadActivityImage, saveActivityImage } from './images';
import { MARKS, addCheck, checkSummary, markLabel, removeCheck, toggleCheck, type CheckItem } from './marks';
import { AREAS, areaLabel, dueLabel, type Item } from './logic';
import { sanitizeNote } from './richText';
import { type Space } from './spaces';
import { useSpaces } from './spacesStore';

type Patch = (id: string, patch: Partial<Item>) => void;

export function Section({
  title,
  items,
  today,
  warn,
  selectedId,
  onOpen,
  onToggle,
  onPatch,
  onTrash,
}: {
  title: string;
  items: Item[];
  today: string;
  warn?: boolean;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPatch: Patch;
  onTrash: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className={warn ? 'section warn' : 'section'}>
      <h2>
        {title}
        <span className="section-count">{items.length}</span>
      </h2>
      <div className="list">
        {items.map((item) => (
          <TaskRow
            key={item.id}
            item={item}
            today={today}
            selected={item.id === selectedId}
            onOpen={onOpen}
            onToggle={onToggle}
            onPatch={onPatch}
            onTrash={onTrash}
          />
        ))}
      </div>
    </section>
  );
}

export function TaskRow({
  item,
  today,
  selected,
  onOpen,
  onToggle,
  onPatch,
  onTrash,
  onPromote,
}: {
  item: Item;
  today: string;
  selected?: boolean;
  onOpen: (id: string) => void;
  onToggle?: (id: string) => void;
  onPatch?: Patch;
  onTrash?: (id: string) => void;
  onPromote?: (id: string) => void;
}) {
  const [spaces] = useSpaces();
  const space = spaces.find((entry) => entry.id === item.spaceId);
  const label = dueLabel(item.due, today);
  const summary = checkSummary(item.checks);
  const dueClass = item.due && item.due < today ? 'due late' : item.due === today ? 'due today' : 'due';
  return (
    <div className={['task-row', item.done ? 'done' : '', selected ? 'on' : ''].filter(Boolean).join(' ')}>
      {onToggle ? (
        <button
          className="check"
          type="button"
          role="checkbox"
          aria-checked={item.done}
          aria-label={item.done ? `Reabrir ${item.title}` : `Hecha: ${item.title}`}
          onClick={() => onToggle(item.id)}
        >
          {item.done ? '✓' : ''}
        </button>
      ) : null}
      <span className="space-bar" style={{ background: space?.color ?? 'transparent' }} aria-hidden="true" />
      <button className="text" type="button" onClick={() => onOpen(item.id)}>
        <strong>{item.title}</strong>
      </button>
      <div className="row-meta">
        {label ? <span className={dueClass}>{label}</span> : null}
        {item.areaId ? <span className="tag">{areaLabel(item.areaId)}</span> : null}
        {item.kind === 'idea' ? <span className="tag idea">Idea</span> : null}
        {item.mark ? <span className={`mark-dot mark-${item.mark}`} title={markLabel(item.mark) ?? 'Marca'} /> : null}
        {summary ? (
          <span className="micro" title="Casillas">
            {summary}
          </span>
        ) : null}
        {item.note.trim() ? (
          <span className="micro" title="Nota">
            <Glyph name="note" />
          </span>
        ) : null}
        {(item.info ?? '').trim() ? (
          <span className="micro" title="Información">
            <Glyph name="info" />
          </span>
        ) : null}
        {(item.images?.length ?? 0) > 0 ? (
          <span className="micro" title="Imágenes">
            <Glyph name="image" />
            <span>{item.images?.length}</span>
          </span>
        ) : null}
      </div>
      <div className="row-actions">
        {onPatch ? (
          <label className="icon-btn cover" title="Reprogramar">
            <Glyph name="calendar" />
            <input
              type="date"
              aria-label={`Reprogramar ${item.title}`}
              value={item.due ?? ''}
              onChange={(event) => onPatch(item.id, { due: event.target.value || null })}
            />
          </label>
        ) : null}
        {onPromote ? (
          <button className="icon-btn hot" type="button" title="Hacer tarea" onClick={() => onPromote(item.id)}>
            Hacer tarea
          </button>
        ) : null}
        {onTrash ? (
          <button className="icon-btn" type="button" title="Mandar a la papelera" aria-label={`Mandar a la papelera: ${item.title}`} onClick={() => onTrash(item.id)}>
            <Glyph name="trash" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ItemDrawer({
  item,
  today,
  spaces,
  variant = 'drawer',
  onClose,
  onChange,
  onToggle,
  onPromote,
  onDemote,
  onTrash,
}: {
  item: Item;
  today: string;
  spaces: Space[];
  variant?: 'drawer' | 'pane';
  onClose: () => void;
  onChange: (patch: Partial<Item>) => void;
  onToggle: () => void;
  onPromote: () => void;
  onDemote: () => void;
  onTrash: () => void;
}) {
  const [noteTick, setNoteTick] = useState(0);
  const [showInfo, setShowInfo] = useState((item.info ?? '').trim().length > 0);
  const [menu, setMenu] = useState<'space' | 'area' | 'mark' | null>(null);
  const space = spaces.find((entry) => entry.id === item.spaceId);

  useEffect(() => {
    setShowInfo((item.info ?? '').trim().length > 0);
    setMenu(null);
  }, [item.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const [photos, setPhotos] = useState<Array<{ id: string; name: string; src: string }>>([]);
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
    onChange({ images: [...(item.images ?? []), ...saved] });
  };

  const removeImage = async (id: string) => {
    await deleteActivityImage(id);
    onChange({ images: (item.images ?? []).filter((image) => image.id !== id) });
  };

  const toggleMenu = (next: 'space' | 'area' | 'mark') => setMenu((current) => (current === next ? null : next));

  return (
    <aside className={variant === 'pane' ? 'drawer item-pane' : 'drawer'} role={variant === 'pane' ? 'region' : 'dialog'} aria-labelledby="drawer-title">
      <span className="sheet-handle" aria-hidden="true" />
      <div className="drawer-scroll">
        <header className="drawer-head">
          <p className="kicker">{item.kind === 'idea' ? 'Idea' : 'Tarea'}</p>
          <button className="icon-btn" type="button" aria-label="Cerrar" onClick={onClose}>
            <Glyph name="close" />
          </button>
        </header>
        <div className="drawer-title-row">
          {item.kind === 'task' ? (
            <button
              className="check"
              type="button"
              role="checkbox"
              aria-checked={item.done}
              aria-label={item.done ? `Reabrir ${item.title}` : `Hecha: ${item.title}`}
              onClick={onToggle}
            >
              {item.done ? '✓' : ''}
            </button>
          ) : null}
          <TitleField key={item.id} value={item.title} onChange={(title) => onChange({ title })} />
        </div>
        <div className="props">
          <button type="button" className={menu === 'space' ? 'prop on' : 'prop'} onClick={() => toggleMenu('space')}>
            <span className="space-dot" style={{ background: space?.color ?? 'transparent' }} />
            {space?.name ?? 'Espacio'}
          </button>
          <button type="button" className={menu === 'area' ? 'prop on' : 'prop'} onClick={() => toggleMenu('area')}>
            {item.areaId ? areaLabel(item.areaId) : 'Área'}
          </button>
          <label className={item.due && item.due < today ? 'prop late' : item.due === today ? 'prop today' : 'prop'}>
            <span>{dueLabel(item.due, today) ?? 'Fecha'}</span>
            <input type="date" aria-label="Fecha" value={item.due ?? ''} onChange={(event) => onChange({ due: event.target.value || null })} />
          </label>
          <label className="prop">
            <span>{item.alarm ? `Avisar ${item.alarm}` : 'Avisar'}</span>
            <input type="time" aria-label="Hora del aviso" value={item.alarm ?? ''} onChange={(event) => onChange({ alarm: event.target.value || null })} />
          </label>
          <button type="button" className={menu === 'mark' ? `prop on mark-${item.mark ?? 'none'}` : `prop mark-${item.mark ?? 'none'}`} onClick={() => toggleMenu('mark')}>
            {markLabel(item.mark) ?? 'Marca'}
          </button>
        </div>
        {menu === 'space' ? (
          <div className="prop-menu" role="group" aria-label="Espacio">
            <button type="button" className={item.spaceId == null ? 'chip on' : 'chip'} onClick={() => onChange({ spaceId: null })}>
              Sin espacio
            </button>
            {spaces.map((entry) => (
              <button key={entry.id} type="button" className={item.spaceId === entry.id ? 'chip on' : 'chip'} onClick={() => onChange({ spaceId: entry.id })}>
                <span className="space-dot" style={{ background: entry.color }} />
                {entry.name}
              </button>
            ))}
          </div>
        ) : null}
        {menu === 'area' ? (
          <div className="prop-menu" role="group" aria-label="Área">
            {AREAS.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className={item.areaId === choice.id ? 'chip on' : 'chip'}
                onClick={() => onChange({ areaId: item.areaId === choice.id ? null : choice.id })}
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : null}
        {menu === 'mark' ? (
          <div className="prop-menu" role="group" aria-label="Marca">
            {MARKS.map((mark) => (
              <button
                key={mark.id}
                type="button"
                className={item.mark === mark.id ? `chip on mark-${mark.id}` : `chip mark-${mark.id}`}
                onClick={() => onChange({ mark: item.mark === mark.id ? null : mark.id })}
              >
                {mark.label}
              </button>
            ))}
          </div>
        ) : null}
        <RichNote key={item.id} value={item.note} insertTick={noteTick} onChange={(note) => onChange({ note })} />
        {showInfo ? (
          <Writer id="drawer-info" label="Información" value={item.info ?? ''} placeholder="Datos, teléfono, monto, lugar" onChange={(info) => onChange({ info })} />
        ) : null}
        {item.checks != null ? <CheckBlock checks={item.checks} onChange={(checks) => onChange({ checks })} /> : null}
        {photos.length > 0 ? (
          <div className="photo-grid">
            {photos.map((photo) => (
              <figure key={photo.id}>
                <img src={photo.src} alt={photo.name} />
                <button type="button" onClick={() => void removeImage(photo.id)}>
                  Quitar
                </button>
              </figure>
            ))}
          </div>
        ) : null}
      </div>
      <div className="dock" role="toolbar" aria-label="Herramientas de escritura">
        <button type="button" className="dock-btn" title="Nueva nota" aria-label="Nueva nota" onClick={() => setNoteTick((value) => value + 1)}>
          <Glyph name="note" />
        </button>
        <button type="button" className={showInfo ? 'dock-btn on' : 'dock-btn'} title="Información" aria-pressed={showInfo} onClick={() => setShowInfo((value) => !value)}>
          <Glyph name="info" />
        </button>
        <button
          type="button"
          className={item.checks != null ? 'dock-btn on' : 'dock-btn'}
          title="Casillas"
          aria-pressed={item.checks != null}
          onClick={() => onChange({ checks: item.checks == null ? [] : null })}
        >
          <Glyph name="checks" />
        </button>
        <label className="dock-btn" title="Subir imágenes">
          <Glyph name="image" />
          <input
            type="file"
            accept="image/*"
            multiple
            aria-label="Subir imágenes"
            onChange={(event) => {
              void addImages(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
        <button type="button" className={menu === 'mark' ? 'dock-btn on' : 'dock-btn'} title="Marca" aria-pressed={menu === 'mark'} onClick={() => toggleMenu('mark')}>
          <Glyph name="mark" />
        </button>
        <span className="dock-gap" />
        {item.kind === 'idea' ? (
          <button className="dock-text" type="button" onClick={onPromote}>
            Hacer tarea
          </button>
        ) : (
          <button className="dock-text" type="button" onClick={onDemote}>
            Volver a ideas
          </button>
        )}
        <button className="dock-btn danger" type="button" title="Mandar a la papelera" aria-label="Mandar a la papelera" onClick={onTrash}>
          <Glyph name="trash" />
        </button>
      </div>
    </aside>
  );
}

function TitleField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      id="drawer-title"
      className="drawer-title"
      aria-label="Título"
      rows={1}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault();
      }}
    />
  );
}

function RichNote({ value, insertTick, onChange }: { value: string; insertTick: number; onChange: (html: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const lastTick = useRef(0);

  const emit = () => {
    const html = sanitizeNote(ref.current?.innerHTML ?? '');
    onChange(html === '<br>' || html === '<div><br></div>' || html === '<p><br></p>' ? '' : html);
  };

  useEffect(() => {
    const field = ref.current;
    if (!field || focused.current) return;
    field.innerHTML = value.includes('<') ? sanitizeNote(value) : escapeHtml(value).replace(/\n/g, '<br>');
  }, [value]);

  useEffect(() => {
    if (insertTick === 0 || insertTick === lastTick.current) return;
    lastTick.current = insertTick;
    const field = ref.current;
    if (!field) return;
    field.focus();
    document.execCommand('insertHTML', false, '<p><br></p>');
    emit();
  }, [insertTick]);

  const format = (command: string) => {
    ref.current?.focus();
    document.execCommand(command);
    emit();
  };

  return (
    <div className="writer-block">
      <div className="wordbar" role="toolbar" aria-label="Herramientas de escritura">
        <button type="button" title="Negrita" aria-label="Negrita" onMouseDown={(event) => event.preventDefault()} onClick={() => format('bold')}>N</button>
        <button type="button" title="Cursiva" aria-label="Cursiva" onMouseDown={(event) => event.preventDefault()} onClick={() => format('italic')}><em>C</em></button>
        <button type="button" title="Subrayado" aria-label="Subrayado" onMouseDown={(event) => event.preventDefault()} onClick={() => format('underline')}><span className="word-u">S</span></button>
        <button type="button" title="Lista" aria-label="Lista" onMouseDown={(event) => event.preventDefault()} onClick={() => format('insertUnorderedList')}>•</button>
        <button type="button" title="Lista numerada" aria-label="Lista numerada" onMouseDown={(event) => event.preventDefault()} onClick={() => format('insertOrderedList')}>1.</button>
      </div>
      <div
        ref={ref}
        className="rich"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Escritura"
        data-placeholder="Escribe aquí, como en una hoja"
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          emit();
        }}
        onInput={emit}
      />
    </div>
  );
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function Writer({
  id,
  label,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }, [value]);
  return (
    <div className="writer-block">
      <label htmlFor={id}>{label}</label>
      <textarea ref={ref} id={id} className="writer" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function CheckBlock({ checks, onChange }: { checks: CheckItem[]; onChange: (next: CheckItem[] | null) => void }) {
  const [line, setLine] = useState('');
  return (
    <div className="checks-editor">
      <p className="writer-label">Casillas</p>
      <ul className="checks">
        {checks.map((check) => (
          <li key={check.id}>
            <label>
              <input type="checkbox" checked={check.done} onChange={() => onChange(toggleCheck(checks, check.id))} />
              <span className={check.done ? 'done' : ''}>{check.text}</span>
            </label>
            <button type="button" onClick={() => onChange(removeCheck(checks, check.id))}>
              Quitar
            </button>
          </li>
        ))}
      </ul>
      <div className="check-add">
        <input
          value={line}
          onChange={(event) => setLine(event.target.value)}
          placeholder="Nueva casilla"
          aria-label="Nueva casilla"
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            const next = addCheck(checks, line);
            if (!next) return;
            onChange(next);
            setLine('');
          }}
        />
        <button
          type="button"
          className="ghost"
          onClick={() => {
            const next = addCheck(checks, line);
            if (!next) return;
            onChange(next);
            setLine('');
          }}
        >
          Agregar
        </button>
      </div>
    </div>
  );
}

function Glyph({ name }: { name: 'note' | 'info' | 'image' | 'calendar' | 'trash' | 'checks' | 'mark' | 'close' }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    'aria-hidden': true as const,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (name === 'note') {
    return (
      <svg {...common}>
        <path d="M6 4h9l3 3v13H6z" />
        <path d="M15 4v4h4M8 12h8M8 16h5" />
      </svg>
    );
  }
  if (name === 'info') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 11v5M12 8h.01" />
      </svg>
    );
  }
  if (name === 'image') {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="14" rx="2" />
        <path d="M8 15l2.5-2.5a1 1 0 0 1 1.4 0L16 16" />
        <circle cx="9" cy="9" r="1" />
      </svg>
    );
  }
  if (name === 'calendar') {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 10h16M8 3v4M16 3v4" />
      </svg>
    );
  }
  if (name === 'trash') {
    return (
      <svg {...common}>
        <path d="M5 7h14M9 7V5h6v2M8 7l1 12h6l1-12" />
      </svg>
    );
  }
  if (name === 'checks') {
    return (
      <svg {...common}>
        <path d="M4 7h10M4 12h10M4 17h6" />
        <path d="M16 15l2 2 4-4" />
      </svg>
    );
  }
  if (name === 'mark') {
    return (
      <svg {...common}>
        <path d="M6 4v16M6 5h9l-2 3 2 3H6" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
