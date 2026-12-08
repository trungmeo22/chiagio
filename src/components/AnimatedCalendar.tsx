/* Lucian UX/UI Prompt #431 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#431 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatDateVi, getTodayDateStr } from '../utils/time';

export interface CalendarDayMeta {
  hasCustomRoster?: boolean;
  slotsCount?: number;
  rosterCount?: number;
}

interface AnimatedCalendarProps {
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  getDayMeta?: (dateStr: string) => CalendarDayMeta | undefined;
  showTodayButton?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}

const WEEKDAYS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const U431_STYLES = `
.u431 {
  --ux-surface: #FFFFFF;
  --ux-surface-2: #F1F5F9;
  --ux-surface-3: #E2E8F0;
  --ux-ink: #0F172A;
  --ux-ink-2: #475569;
  --ux-ink-3: #94A3B8;
  --ux-line: rgba(15, 23, 42, .09);
  --ux-line-2: rgba(15, 23, 42, .14);
  --ux-accent: #0F766E;
  --ux-accent-2: #14B8A6;
  --ux-accent-ink: #FFFFFF;
  --ux-shadow: rgba(15, 23, 42, .08);
  --ux-shadow-strong: rgba(15, 23, 42, .22);
  --ux-ease: cubic-bezier(.2, .8, .2, 1);
  position: relative;
  width: 100%;
  color: var(--ux-ink);
  box-sizing: border-box;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
}

:root[data-theme="dark"] .u431,
.dark .u431 {
  --ux-surface: #13141C;
  --ux-surface-2: #1A1B25;
  --ux-surface-3: #252632;
  --ux-ink: #F4F0E8;
  --ux-ink-2: rgba(244, 240, 232, .68);
  --ux-ink-3: rgba(244, 240, 232, .42);
  --ux-line: rgba(255, 255, 255, .08);
  --ux-line-2: rgba(255, 255, 255, .16);
  --ux-accent: #2DD4BF;
  --ux-accent-2: #5EEAD4;
  --ux-accent-ink: #0B0C12;
  --ux-shadow: rgba(0, 0, 0, .45);
  --ux-shadow-strong: rgba(0, 0, 0, .72);
}

.u431 *, .u431 *::before, .u431 *::after {
  box-sizing: border-box;
}

.u431-c {
  width: 100%;
  padding: 14px 14px 12px;
  border-radius: 20px;
  background: var(--ux-surface);
  box-shadow: 0 0 0 1px var(--ux-line-2), 0 20px 44px -22px var(--ux-shadow-strong);
}

.u431.is-compact .u431-c {
  width: 296px;
  padding: 12px 12px 10px;
}

.u431-hd {
  display: flex;
  align-items: center;
  height: 32px;
  padding: 0 2px 0 8px;
  gap: 4px;
}

.u431-hd b {
  flex: 1;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -.02em;
  font-variant-numeric: tabular-nums;
  color: var(--ux-ink);
}

.u431-today-btn {
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ux-ink-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color .15s, color .15s;
}

.u431-today-btn:hover {
  background: var(--ux-surface-2);
  color: var(--ux-ink);
}

.u431-nav {
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: none;
  color: var(--ux-ink-2);
  cursor: pointer;
  transform: scale(var(--k, 1));
  transition: background-color .15s, color .15s, opacity .15s, transform .4s cubic-bezier(.34, 1.7, .5, 1);
}

.u431-nav:hover:not(:disabled) {
  background: var(--ux-surface-2);
  color: var(--ux-ink);
}

.u431-nav:active:not(:disabled) {
  --k: .86;
  transition: transform .1s var(--ux-ease);
}

.u431-nav:disabled {
  opacity: .25;
  cursor: default;
}

.u431-nav svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.u431-wk,
.u431-g {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
}

.u431-wk {
  margin-top: 6px;
}

.u431-wk span {
  height: 24px;
  display: grid;
  place-items: center;
  font-size: 11px;
  font-weight: 600;
  color: var(--ux-ink-3);
}

.u431-gw {
  position: relative;
  overflow: hidden;
}

.u431-g {
  position: relative;
  grid-template-rows: repeat(6, 36px);
  align-items: center;
}

.u431.is-compact .u431-g {
  grid-template-rows: repeat(6, 32px);
}

.u431-g.is-l {
  animation: u431-l .42s cubic-bezier(.25, 1, .4, 1);
}

.u431-g.is-r {
  animation: u431-r .42s cubic-bezier(.25, 1, .4, 1);
}

@keyframes u431-l {
  from { opacity: 0; transform: translateX(44px); }
}

@keyframes u431-r {
  from { opacity: 0; transform: translateX(-44px); }
}

.u431-sel {
  position: absolute;
  left: 0;
  top: 0;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--ux-accent);
  box-shadow: 0 6px 14px -6px var(--ux-accent);
  transform: translate(var(--sx, 0px), var(--sy, 0px)) scale(var(--ss, 0));
  transition: transform .5s cubic-bezier(.3, 1.45, .5, 1);
  pointer-events: none;
  z-index: 0;
}

.u431.is-compact .u431-sel {
  width: 32px;
  height: 32px;
}

.u431-sel.is-jump {
  transition: none;
}

.u431-d {
  position: relative;
  z-index: 1;
  justify-self: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--ux-ink);
  cursor: pointer;
  transition: color .2s var(--ux-ease), background-color .15s;
}

.u431.is-compact .u431-d {
  width: 32px;
  height: 32px;
}

.u431-d:hover:not(:disabled):not([aria-selected="true"]) {
  background: color-mix(in srgb, var(--ux-ink) 7%, transparent);
}

.u431-d:disabled {
  color: var(--ux-ink-3);
  opacity: .5;
  cursor: default;
}

.u431-d[aria-selected="true"] {
  color: var(--ux-accent-ink);
  font-weight: 700;
  transition: color .2s var(--ux-ease) .12s;
}

.u431-d[aria-current="date"] {
  font-weight: 700;
  color: var(--ux-accent);
}

.u431-d[aria-current="date"]::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: 3px;
  width: 4px;
  height: 4px;
  margin-left: -2px;
  border-radius: 50%;
  background: currentColor;
}

.u431-d[aria-current="date"][aria-selected="true"] {
  color: var(--ux-accent-ink);
}

.u431-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--ux-accent-2);
  pointer-events: none;
}

.u431-d[aria-selected="true"] .u431-dot {
  background: var(--ux-accent-ink);
  opacity: .85;
}

.u431 .u431-d:focus-visible,
.u431 .u431-nav:focus-visible,
.u431 .u431-today-btn:focus-visible {
  outline: 2px solid var(--ux-accent);
  outline-offset: 1px;
}

.u431-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .u431-g.is-l,
  .u431-g.is-r {
    animation: none !important;
  }
  .u431-sel,
  .u431-d,
  .u431-nav,
  .u431-today-btn {
    transition: none !important;
  }
}
`;

function parseDateStr(dateStr: string): { year: number; monthIdx: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, monthIdx: m - 1, day: d };
}

function toDateStr(year: number, monthIdx: number, day: number): string {
  const dt = new Date(year, monthIdx, day);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function AnimatedCalendar({
  selectedDate,
  onSelectDate,
  getDayMeta,
  showTodayButton = true,
  compact = false,
  ariaLabel = 'Lịch chọn ngày',
}: AnimatedCalendarProps) {
  const todayStr = getTodayDateStr();
  const initialParsed = parseDateStr(selectedDate);

  const [viewYear, setViewYear] = useState<number>(initialParsed.year);
  const [viewMonthIdx, setViewMonthIdx] = useState<number>(initialParsed.monthIdx);
  const [slideDir, setSlideDir] = useState<number>(0);
  const [animKey, setAnimKey] = useState<number>(0);
  const [liveText, setLiveText] = useState<string>('');

  const gwRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const selRef = useRef<HTMLElement | null>(null);
  const prevMonthKeyRef = useRef<number>(initialParsed.year * 12 + initialParsed.monthIdx);
  const prevSelectedMonthKeyRef = useRef<number>(
    initialParsed.year * 12 + initialParsed.monthIdx
  );
  const pendingFocusDayRef = useRef<number | null>(null);

  // Sync displayed month when selectedDate changes externally to another month
  useEffect(() => {
    const parsed = parseDateStr(selectedDate);
    const nextKey = parsed.year * 12 + parsed.monthIdx;
    const curKey = viewYear * 12 + viewMonthIdx;
    if (nextKey !== curKey && nextKey !== prevSelectedMonthKeyRef.current) {
      setSlideDir(nextKey > curKey ? 1 : -1);
      setViewYear(parsed.year);
      setViewMonthIdx(parsed.monthIdx);
      setAnimKey((k) => k + 1);
    }
    prevSelectedMonthKeyRef.current = nextKey;
  }, [selectedDate, viewYear, viewMonthIdx]);

  const cells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonthIdx, 1).getDay();
    const offset = (firstDow + 6) % 7; // Monday-first (T2 = 0 .. CN = 6)
    const daysInMonth = new Date(viewYear, viewMonthIdx + 1, 0).getDate();
    const list: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < 42; i++) {
      const day = i - offset + 1;
      if (day < 1 || day > daysInMonth) {
        list.push({ day: null, dateStr: null });
      } else {
        list.push({ day, dateStr: toDateStr(viewYear, viewMonthIdx, day) });
      }
    }
    return list;
  }, [viewYear, viewMonthIdx]);

  const selectedParsed = parseDateStr(selectedDate);
  const selectedInView =
    selectedParsed.year === viewYear && selectedParsed.monthIdx === viewMonthIdx;
  const todayParsed = parseDateStr(todayStr);
  const todayInView =
    todayParsed.year === viewYear && todayParsed.monthIdx === viewMonthIdx;

  const focusDayInView = selectedInView
    ? selectedParsed.day
    : todayInView
      ? todayParsed.day
      : 1;

  const positionSelectionCircle = useCallback(
    (jump: boolean, pulse: boolean) => {
      const selEl = selRef.current;
      const gridEl = gridRef.current;
      const gwEl = gwRef.current;
      if (!selEl || !gridEl || !gwEl) return;

      const btn = selectedInView
        ? gridEl.querySelector<HTMLButtonElement>(`[data-day="${selectedParsed.day}"]`)
        : null;

      selEl.classList.toggle('is-jump', jump);
      if (btn) {
        selEl.style.setProperty('--sx', `${btn.offsetLeft}px`);
        selEl.style.setProperty('--sy', `${btn.offsetTop}px`);
        selEl.style.setProperty('--ss', '1');
      } else {
        selEl.style.setProperty('--ss', '0');
      }

      if (jump) {
        void selEl.offsetWidth;
        selEl.classList.remove('is-jump');
      } else if (
        pulse &&
        btn &&
        typeof window !== 'undefined' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        typeof selEl.animate === 'function'
      ) {
        selEl.animate(
          [
            { borderRadius: '50%', filter: 'brightness(1.15)' },
            { borderRadius: '50%', filter: 'none' },
          ],
          { duration: 400 }
        );
      }
    },
    [selectedInView, selectedParsed.day]
  );

  // Position circle on mount, month change, and selectedDate change
  useLayoutEffect(() => {
    const curMonthKey = viewYear * 12 + viewMonthIdx;
    const monthChanged = prevMonthKeyRef.current !== curMonthKey;
    prevMonthKeyRef.current = curMonthKey;
    positionSelectionCircle(monthChanged, !monthChanged);

    if (pendingFocusDayRef.current !== null && gridRef.current) {
      const targetBtn = gridRef.current.querySelector<HTMLButtonElement>(
        `[data-day="${pendingFocusDayRef.current}"]`
      );
      pendingFocusDayRef.current = null;
      targetBtn?.focus({ preventScroll: true });
    }
  }, [viewYear, viewMonthIdx, selectedDate, positionSelectionCircle]);

  // Keep circle aligned on container resize
  useEffect(() => {
    const gwEl = gwRef.current;
    if (!gwEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      positionSelectionCircle(true, false);
    });
    ro.observe(gwEl);
    return () => ro.disconnect();
  }, [positionSelectionCircle]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonthIdx + delta, 1);
    setSlideDir(delta);
    setViewYear(dt.getFullYear());
    setViewMonthIdx(dt.getMonth());
    setAnimKey((k) => k + 1);
  };

  const handleJumpToday = () => {
    const t = parseDateStr(todayStr);
    const curKey = viewYear * 12 + viewMonthIdx;
    const nextKey = t.year * 12 + t.monthIdx;
    if (nextKey !== curKey) {
      setSlideDir(nextKey > curKey ? 1 : -1);
      setViewYear(t.year);
      setViewMonthIdx(t.monthIdx);
      setAnimKey((k) => k + 1);
    }
    prevSelectedMonthKeyRef.current = nextKey;
    onSelectDate(todayStr);
    setLiveText(formatDateVi(todayStr));
  };

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.u431-d');
    if (!btn || !btn.dataset.day) return;

    const curDay = Number(btn.dataset.day);
    let nextDate: Date | null = null;

    const moveMap: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: 7,
      ArrowUp: -7,
    };

    if (e.key in moveMap) {
      nextDate = new Date(viewYear, viewMonthIdx, curDay + moveMap[e.key]);
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      nextDate = new Date(
        viewYear,
        viewMonthIdx + (e.key === 'PageDown' ? 1 : -1),
        Math.min(curDay, 28)
      );
    } else {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    const nextStr = toDateStr(
      nextDate.getFullYear(),
      nextDate.getMonth(),
      nextDate.getDate()
    );
    const nextMonthKey = nextDate.getFullYear() * 12 + nextDate.getMonth();
    const curMonthKey = viewYear * 12 + viewMonthIdx;
    pendingFocusDayRef.current = nextDate.getDate();

    if (nextMonthKey !== curMonthKey) {
      setSlideDir(nextMonthKey > curMonthKey ? 1 : -1);
      setViewYear(nextDate.getFullYear());
      setViewMonthIdx(nextDate.getMonth());
      setAnimKey((k) => k + 1);
    }

    prevSelectedMonthKeyRef.current = nextMonthKey;
    onSelectDate(nextStr);
    setLiveText(formatDateVi(nextStr));
  };

  return (
    <div className={`u431${compact ? ' is-compact' : ''}`}>
      <style>{U431_STYLES}</style>
      <div className="u431-c">
        <div className="u431-hd">
          <b aria-live="polite">
            Tháng {viewMonthIdx + 1}, {viewYear}
          </b>
          {showTodayButton && (
            <button
              type="button"
              className="u431-today-btn"
              onClick={handleJumpToday}
            >
              Hôm nay
            </button>
          )}
          <button
            type="button"
            className="u431-nav"
            aria-label="Tháng trước"
            onClick={() => shiftMonth(-1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m14.5 6-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            className="u431-nav"
            aria-label="Tháng sau"
            onClick={() => shiftMonth(1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9.5 6 6 6-6 6" />
            </svg>
          </button>
        </div>

        <div className="u431-wk" aria-hidden="true">
          {WEEKDAYS_VI.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>

        <div ref={gwRef} className="u431-gw">
          <i ref={selRef} className="u431-sel" aria-hidden="true" />
          <div
            key={animKey}
            ref={gridRef}
            className={`u431-g${
              slideDir > 0 ? ' is-l' : slideDir < 0 ? ' is-r' : ''
            }`}
            role="grid"
            aria-label={ariaLabel}
            onKeyDown={handleGridKeyDown}
          >
            {cells.map((cell, idx) => {
              if (cell.day === null || cell.dateStr === null) {
                return <span key={`empty-${idx}`} role="gridcell" />;
              }
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;
              const meta = getDayMeta?.(cell.dateStr);
              const hasActivity = Boolean(
                meta?.hasCustomRoster || (meta?.slotsCount && meta.slotsCount > 0)
              );
              const titleParts: string[] = [formatDateVi(cell.dateStr)];
              if (meta?.rosterCount !== undefined) {
                titleParts.push(`${meta.rosterCount} nhân sự trực`);
              }
              if (meta?.slotsCount && meta.slotsCount > 0) {
                titleParts.push(`${meta.slotsCount} ca đã chia`);
              }

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  role="gridcell"
                  className="u431-d"
                  data-day={cell.day}
                  tabIndex={cell.day === focusDayInView ? 0 : -1}
                  aria-selected={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${formatDateVi(cell.dateStr)}${isToday ? ', hôm nay' : ''}`}
                  title={titleParts.join(' · ')}
                  onClick={() => {
                    prevSelectedMonthKeyRef.current = viewYear * 12 + viewMonthIdx;
                    onSelectDate(cell.dateStr!);
                    setLiveText(formatDateVi(cell.dateStr!));
                  }}
                >
                  {cell.day}
                  {hasActivity && <span className="u431-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <p className="u431-live" role="status">
        {liveText}
      </p>
    </div>
  );
}
