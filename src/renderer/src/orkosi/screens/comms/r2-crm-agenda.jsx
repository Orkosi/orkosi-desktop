/**
 * r2-crm-agenda.jsx: the agenda's grid: a time axis and one column per person (a day) or per day (a week, for one
 * person). One row per slot interval, its height following the interval (r2-crm-grid.js). In a column, back to
 * front: the hours the person does not work (muted), the empty slots (press one for a new appointment at that time),
 * the blocks of time off, the appointments placed by their minutes (they share the width when they overlap) and,
 * today, the line of the current time. The head of a column is a button too: a new appointment for that person or
 * day with no time chosen (the agenda offers the next sensible start). The empty slots stay out of the tab order (a
 * day is dozens of them per column); the heads and the appointments are what makes the grid reachable by keyboard.
 */
import { useMemo } from 'react';
import { Icon } from '../../kit.jsx';
import { STATUS } from './_book-lib.js';
import { blockBox, closedBands, gridRows, labelled, minutesLabel, nowOffset, pxPerMinute, rowHeightPx } from './r2-crm-grid.js';
import './r2-crm.css';

const STATUS_ICON = { completed: 'check', no_show: 'user-x', cancelled: 'ban' };

/** What a block is called for a screen reader: when, what, who, with whom, how it stands. */
function blockName(a, startMinute, endMinute) {
  return [
    `${minutesLabel(startMinute)} to ${minutesLabel(endMinute)}`,
    a.service?.name,
    a.client?.name || a.client_name || 'Walk-in',
    a.staff?.name ? `with ${a.staff.name}` : null,
    STATUS[a.status]?.[0],
  ]
    .filter(Boolean)
    .join(', ');
}

/** A band of the column that is not bookable time: outside the working hours, or a block of time off. */
function Band({ segment, range, interval, className, children }) {
  const box = blockBox(segment, range, interval);
  if (!box) return null;
  return (
    <div className={`bk-band ${className}`} style={{ top: box.top, height: box.height }}>
      {children}
    </div>
  );
}

function Column({ column, rows, range, interval, now, onSlot, onOpen }) {
  const bands = useMemo(() => closedBands(column.intervals, range), [column.intervals, range]);
  const line = nowOffset(now, column, range, interval);
  return (
    <div className={`bk-col ${column.today ? 'is-today' : ''}`} role="group" aria-label={column.label} data-column={column.key}>
      <button type="button" className="bk-head" aria-label={`New appointment, ${column.label}`} onClick={() => onSlot(column, null)}>
        {column.head}
      </button>
      <div className="bk-body">
        {bands.map((band) => (
          <Band key={band.startMinute} segment={band} range={range} interval={interval} className="is-closed" />
        ))}
        {rows.map((minute) => (
          <button
            key={minute}
            type="button"
            tabIndex={-1}
            className={`bk-slot ${minute % 60 === 0 ? 'is-hour' : ''}`}
            aria-label={`New appointment, ${column.label}, ${minutesLabel(minute)}`}
            data-slot-minute={minute}
            onClick={() => onSlot(column, minute)}
          />
        ))}
        {column.blocks.map((item) => (
          <Band key={item.id} segment={item} range={range} interval={interval} className="is-off">
            <span>{item.block.note || 'Time off'}</span>
          </Band>
        ))}
        {column.items.map((item) => {
          const box = blockBox(item, range, interval);
          if (!box) return null;
          const a = item.appointment;
          const who = a.client?.name || a.client_name;
          const icon = STATUS_ICON[a.status];
          return (
            <button
              key={item.id}
              type="button"
              className={`bk-event is-${a.status}`}
              style={{ top: box.top, height: box.height, left: `${(item.lane / item.lanes) * 100}%`, width: `${100 / item.lanes}%` }}
              aria-label={blockName(a, item.startMinute, item.endMinute)}
              data-appointment={a.id}
              data-status={a.status}
              onClick={() => onOpen(a)}
            >
              <span className="bk-event-line">
                <strong>{minutesLabel(item.startMinute)}</strong> {who || a.service?.name}
                {icon && <Icon name={icon} size={11} />}
              </span>
              {who && <span className="bk-event-sub muted">{a.service?.name}</span>}
            </button>
          );
        })}
        {line !== null && <div className="bk-now" data-now style={{ top: line }} />}
      </div>
    </div>
  );
}

/**
 * @param {{
 *   columns: { key: string, staffId: string, date: string, label: string, head: any, today?: boolean,
 *     intervals: object[], items: object[], blocks: object[] }[],
 *   range: { startMinute: number, endMinute: number }, interval: number,
 *   now: { date: string, minutes: number } | null,
 *   onSlot: (column: object, minute: number | null) => void, onOpen: (appointment: object) => void,
 * }} props
 */
export function TimeGrid({ columns, range, interval, now, onSlot, onOpen }) {
  const rowPx = rowHeightPx(interval);
  const rows = useMemo(() => gridRows(range, interval), [range, interval]);
  const heightPx = Math.round((range.endMinute - range.startMinute) * pxPerMinute(interval));
  return (
    <div className="bk-grid" role="region" aria-label="Agenda" style={{ '--bk-row': `${rowPx}px`, '--bk-height': `${heightPx}px` }}>
      <div className="bk-grid-in">
        <div className="bk-axis" aria-hidden="true">
          <div className="bk-axis-head" />
          <div className="bk-axis-body">
            {rows.map((minute) => (
              <div key={minute} className="bk-axis-row">
                {labelled(minute, interval) ? minutesLabel(minute) : null}
              </div>
            ))}
          </div>
        </div>
        {columns.map((column) => (
          <Column
            key={column.key}
            column={column}
            rows={rows}
            range={range}
            interval={interval}
            now={now}
            onSlot={onSlot}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  );
}
