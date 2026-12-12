import { useState } from 'react';
import type { Item, PayMethod, PayRecurrence } from './logic';
import {
  DEFAULT_NOTIFY,
  PAY_METHODS,
  RECURRENCES,
  buildPayment,
  moneyFull,
  moneyShort,
  type PayOccurrence,
  type PaymentAlert,
} from './payments';
import type { Space, SpaceId } from './spaces';

export function FlowBar({ paid, pending, projected, total }: { paid: number; pending: number; projected: number; total: number }) {
  const cells = [
    ['Pagado en el mes', moneyShort(paid)],
    ['Pendiente real', moneyShort(pending)],
    ['Proyectado', moneyShort(projected)],
    ['Total del mes', moneyShort(total)],
  ];
  return (
    <div className="flow" aria-label="Flujo del mes">
      {cells.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

export function DayPayMark({ rows, colorFor }: { rows: PayOccurrence[]; colorFor: (id: string | null) => string }) {
  if (rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + row.amountCents, 0);
  const colors = [...new Set(rows.map((row) => row.spaceId))];
  return (
    <span className="pay-mark">
      <span className="pay-sum">{moneyShort(total)}</span>
      <span className="pay-dots">
        {colors.slice(0, 3).map((id) => (
          <i key={id ?? 'none'} style={{ background: colorFor(id) }} />
        ))}
      </span>
    </span>
  );
}

export function PaymentPills({ rows, spaces, onOpen, onPay }: {
  rows: PayOccurrence[];
  spaces: Space[];
  onOpen: (id: string) => void;
  onPay: (id: string) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <ul className="pay-list">
      {rows.map((row) => {
        const space = spaces.find((entry) => entry.id === row.spaceId);
        return (
          <li key={row.id} className={`pay-pill tone-${row.tone}`}>
            <button type="button" onClick={() => onOpen(row.sourceId)}>
              <i style={{ background: space?.color ?? 'var(--ws-accent)' }} />
              <span>{row.title}</span>
              <strong>{moneyFull(row.amountCents)}</strong>
            </button>
            {row.tone !== 'projected' && row.tone !== 'paid' ? (
              <button type="button" className="text-btn" onClick={() => onPay(row.sourceId)}>Pagado</button>
            ) : null}
            {row.tone === 'projected' ? <em>Previsión</em> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function PaymentForm({
  date,
  spaces,
  spaceId,
  onCancel,
  onSave,
}: {
  date: string;
  spaces: Space[];
  spaceId: string | null;
  onCancel: () => void;
  onSave: (item: Item) => void;
}) {
  const day = Number(date.slice(-2));
  const [title, setTitle] = useState('');
  const [space, setSpace] = useState<string | null>(spaceId && spaces.some((entry) => entry.id === spaceId) ? spaceId : spaces[0]?.id ?? null);
  const [pesos, setPesos] = useState('');
  const [method, setMethod] = useState<PayMethod>('transferencia');
  const [recurrence, setRecurrence] = useState<PayRecurrence>('monthly');
  const [anchor, setAnchor] = useState(day);
  const [notify, setNotify] = useState<number[]>(DEFAULT_NOTIFY);
  const toggle = (value: number) => setNotify((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]));
  return (
    <form
      className="pay-form"
      onSubmit={(event) => {
        event.preventDefault();
        const amountCents = Math.round(Number(pesos.replace(',', '.')) * 100);
        const item = buildPayment({
          title,
          due: date,
          spaceId: space,
          amountCents: Number.isFinite(amountCents) ? amountCents : -1,
          payMethod: method,
          recurrence,
          anchorDay: anchor,
          notifyDaysBefore: notify,
        });
        if (!item) return;
        onSave(item);
      }}
    >
      <p className="kicker">Pago recurrente · {date}</p>
      <input aria-label="Título del pago" placeholder="Renta local, CFE, nómina" value={title} onChange={(event) => setTitle(event.target.value)} />
      <div className="chips">
        {spaces.map((entry) => (
          <button key={entry.id} type="button" className={space === entry.id ? 'chip on' : 'chip'} onClick={() => setSpace(entry.id as SpaceId)}>{entry.name}</button>
        ))}
      </div>
      <input aria-label="Monto en pesos" inputMode="decimal" placeholder="Monto estimado" value={pesos} onChange={(event) => setPesos(event.target.value)} />
      <div className="chips">
        {PAY_METHODS.map((entry) => (
          <button key={entry.id} type="button" className={method === entry.id ? 'chip on' : 'chip'} onClick={() => setMethod(entry.id)}>{entry.label}</button>
        ))}
      </div>
      <div className="chips">
        {RECURRENCES.map((entry) => (
          <button key={entry.id} type="button" className={recurrence === entry.id ? 'chip on' : 'chip'} onClick={() => setRecurrence(entry.id)}>{entry.label}</button>
        ))}
      </div>
      {recurrence === 'monthly' || recurrence === 'bimonthly' ? (
        <label className="anchor">
          Día fijo
          <input aria-label="Día ancla" type="number" min={1} max={31} value={anchor} onChange={(event) => setAnchor(Number(event.target.value))} />
        </label>
      ) : null}
      <div className="chips" role="group" aria-label="Avisar días antes">
        {[5, 3, 1, 0].map((value) => (
          <button key={value} type="button" className={notify.includes(value) ? 'chip on' : 'chip'} onClick={() => toggle(value)}>
            {value === 0 ? 'El día' : `${value} días`}
          </button>
        ))}
      </div>
      <div className="actions">
        <button className="primary" type="submit">Guardar pago</button>
        <button className="ghost" type="button" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

export function PaymentBell({
  alerts,
  spaces,
  open,
  onToggle,
  onPay,
  onSnooze,
  onNotify,
  permission,
}: {
  alerts: PaymentAlert[];
  spaces: Space[];
  open: boolean;
  onToggle: () => void;
  onPay: (id: string) => void;
  onSnooze: (id: string) => void;
  onNotify: () => void;
  permission: NotificationPermission | 'unsupported';
}) {
  const groups = [
    ['vencido', 'Vencido'],
    ['hoy', 'Hoy'],
    ['proximo', 'Próximos'],
  ] as const;
  return (
    <div className="bell">
      <button type="button" className="tool-btn" aria-label="Avisos de pago" aria-expanded={open} onClick={onToggle}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6zM10 19a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
        {alerts.length > 0 ? <span className="badge">{alerts.length}</span> : null}
      </button>
      {open ? (
        <div className="bell-panel" role="dialog" aria-label="Avisos de pago">
          {permission === 'default' ? <button type="button" className="notify-btn" onClick={onNotify}>Activar avisos del navegador</button> : null}
          {alerts.length === 0 ? <p className="lede">No hay pagos en la ventana de aviso.</p> : groups.map(([id, label]) => {
            const rows = alerts.filter((alert) => alert.bucket === id);
            if (rows.length === 0) return null;
            return (
              <section key={id}>
                <h3>{label}</h3>
                {rows.map((alert) => (
                  <article key={alert.id}>
                    <strong>{spaces.find((space) => space.id === alert.spaceId)?.name ?? 'Pago'} · {alert.title}</strong>
                    <span>{moneyFull(alert.amountCents)}</span>
                    <div className="actions">
                      <button type="button" className="primary" onClick={() => onPay(alert.id)}>Marcar pagado</button>
                      <button type="button" className="ghost" onClick={() => onSnooze(alert.id)}>Posponer aviso</button>
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
