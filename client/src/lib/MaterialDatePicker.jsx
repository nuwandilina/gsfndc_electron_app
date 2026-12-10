import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pad } from './util.js';

function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  if (!match) return null;
  const date = new Date(+match[1], +match[2] - 1, +match[3]);
  return date.getFullYear() === +match[1] && date.getMonth() === +match[2] - 1 && date.getDate() === +match[3]
    ? date
    : null;
}

function dateKey(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function writeDateParts(id, key) {
  const [year, month, day] = key.split('-').map(Number);
  const parts = [['d', day], ['m', month - 1], ['y', year]];
  parts.forEach(([part, value]) => {
    const input = document.getElementById(id + '_' + part);
    if (input) input.value = String(value);
  });
}

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11zM7 11h4v4H7z" /></svg>;
}

function ArrowIcon({ direction }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={direction === 'previous' ? 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z' : 'm8.6 16.6 1.4 1.4 6-6-6-6-1.4 1.4 4.6 4.6z'} /></svg>;
}

export default function MaterialDatePicker({ id, value, onChange, onDateSelect, disabled, className = '' }) {
  const initialDate = parseDate(value) || new Date();
  const [selectedKey, setSelectedKey] = useState(() => dateKey(initialDate));
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const [open, setOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState(null);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    const nextDate = parseDate(value) || new Date();
    setSelectedKey(dateKey(nextDate));
    setVisibleMonth(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
  }, [value]);

  const currentYear = new Date().getFullYear();
  const referenceDate = parseDate(value) || parseDate(selectedKey) || new Date();
  const minimumYear = Math.min(currentYear - 5, referenceDate.getFullYear());
  const maximumYear = currentYear + 1;
  const monthIndex = visibleMonth.getFullYear() * 12 + visibleMonth.getMonth();
  const minMonthIndex = minimumYear * 12;
  const maxMonthIndex = maximumYear * 12 + 11;
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
  const mondayOffset = (new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay() + 6) % 7;
  const cellCount = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
  const todayKey = dateKey(new Date());

  function placePopover() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.max(0, Math.min(320, window.innerWidth - 24));
    const height = popoverRef.current ? popoverRef.current.getBoundingClientRect().height : 384;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const below = rect.bottom + 8;
    const top = below + height <= window.innerHeight - 12
      ? below
      : Math.max(12, rect.top - height - 8);
    setPopoverPosition({ left, top, width });
  }

  useLayoutEffect(() => {
    if (open) placePopover();
  }, [open, visibleMonth]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = event => {
      if (!rootRef.current?.contains(event.target) && !popoverRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('resize', placePopover);
    window.addEventListener('scroll', placePopover, true);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('resize', placePopover);
      window.removeEventListener('scroll', placePopover, true);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function chooseDate(key) {
    const previousKey = selectedKey;
    writeDateParts(id, key);
    if (onDateSelect && onDateSelect(key) === false) {
      writeDateParts(id, previousKey);
      setOpen(false);
      return;
    }
    setSelectedKey(key);
    const chosen = parseDate(key);
    setVisibleMonth(new Date(chosen.getFullYear(), chosen.getMonth(), 1));
    setOpen(false);
    if (onChange) onChange();
  }

  const selectedDate = parseDate(selectedKey) || new Date();
  const formattedDate = selectedDate.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const monthName = visibleMonth.toLocaleDateString('en-GB', { month: 'long' });
  const cells = [];
  for (let index = 0; index < cellCount; index++) {
    const day = index - mondayOffset + 1;
    if (day < 1 || day > daysInMonth) {
      cells.push(<span className="material-date-empty" key={'empty-' + index} aria-hidden="true" />);
      continue;
    }
    const key = dateKey(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day));
    const classes = ['material-date-day'];
    if (key === selectedKey) classes.push('is-selected');
    if (key === todayKey) classes.push('is-today');
    cells.push(
      <button
        className={classes.join(' ')}
        key={key}
        type="button"
        aria-label={new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day).toLocaleDateString('en-GB', { dateStyle: 'full' })}
        aria-pressed={key === selectedKey}
        aria-current={key === todayKey ? 'date' : undefined}
        onClick={() => chooseDate(key)}
      >
        {day}
      </button>
    );
  }

  return (
    <div className={'material-date-picker ' + className} ref={rootRef}>
      <input type="hidden" id={id + '_d'} value={+selectedKey.slice(8, 10)} readOnly />
      <input type="hidden" id={id + '_m'} value={+selectedKey.slice(5, 7) - 1} readOnly />
      <input type="hidden" id={id + '_y'} value={+selectedKey.slice(0, 4)} readOnly />
      <button
        className={'material-date-trigger' + (open ? ' is-open' : '')}
        id={id + '_picker'}
        type="button"
        ref={triggerRef}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(current => !current)}
      >
        <span>{formattedDate}</span>
        <CalendarIcon />
      </button>
      {open ? createPortal(
        <div
          className="material-date-popover"
          role="dialog"
          aria-label="Choose date"
          ref={popoverRef}
          style={popoverPosition || { left: -9999, top: -9999, visibility: 'hidden' }}
        >
          <div className="material-date-header">
            <button
              className="material-date-nav"
              type="button"
              aria-label="Previous month"
              disabled={monthIndex <= minMonthIndex}
              onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1))}
            >
              <ArrowIcon direction="previous" />
            </button>
            <div className="material-date-month">{monthName} {visibleMonth.getFullYear()}</div>
            <button
              className="material-date-nav"
              type="button"
              aria-label="Next month"
              disabled={monthIndex >= maxMonthIndex}
              onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))}
            >
              <ArrowIcon direction="next" />
            </button>
          </div>
          <div className="material-date-weekdays" aria-hidden="true">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span key={day}>{day}</span>)}
          </div>
          <div className="material-date-grid">{cells}</div>
          <div className="material-date-footer">
            <button type="button" onClick={() => chooseDate(todayKey)}>Today</button>
          </div>
        </div>,
        document.body
      ) : null}
    </div>
  );
}
