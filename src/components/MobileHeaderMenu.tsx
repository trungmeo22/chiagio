/* Lucian UX/UI Prompt #412 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#412 */
import { CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { ActiveTab } from '../types';
import { formatShortDateVi } from '../utils/time';

interface MobileHeaderMenuProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  selectedDate: string;
  onOpenAllocator: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'slots', label: 'Chia giờ hàng ngày' },
  { id: 'calendar', label: 'Lịch nhân sự' },
  { id: 'settings', label: 'Kỹ thuật & Máy móc' },
  { id: 'timeline', label: 'Biểu đồ khung giờ' },
];

const U412_STYLES = `
.u412 {
  --ux-surface: #FFFFFF;
  --ux-surface-2: #F1F5F9;
  --ux-ink: #0F172A;
  --ux-ink-2: #475569;
  --ux-ink-3: #94A3B8;
  --ux-line: rgba(15, 23, 42, .09);
  --ux-accent: #0F766E;
  --ux-accent-2: #14B8A6;
  --ux-accent-soft: rgba(15, 118, 110, .10);
  --ux-shadow: rgba(15, 23, 42, .08);
  --ux-shadow-strong: rgba(15, 23, 42, .22);
  --ux-ease: cubic-bezier(.2, .8, .2, 1);
  --ux-spring: cubic-bezier(.34, 1.45, .64, 1);
  position: relative;
  width: 100%;
  height: 52px;
  color: var(--ux-ink);
  box-sizing: border-box;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
}

:root[data-theme="dark"] .u412,
.dark .u412 {
  --ux-surface: #13141C;
  --ux-surface-2: #1A1B25;
  --ux-ink: #F4F0E8;
  --ux-ink-2: rgba(244, 240, 232, .68);
  --ux-ink-3: rgba(244, 240, 232, .42);
  --ux-line: rgba(255, 255, 255, .08);
  --ux-accent: #2DD4BF;
  --ux-accent-2: #5EEAD4;
  --ux-accent-soft: rgba(45, 212, 191, .14);
  --ux-shadow: rgba(0, 0, 0, .45);
  --ux-shadow-strong: rgba(0, 0, 0, .72);
}

.u412 *, .u412 *::before, .u412 *::after {
  box-sizing: border-box;
}

.u412-cd {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 40;
  border-radius: 18px;
  background: var(--ux-surface);
  box-shadow: 0 0 0 1px var(--ux-line), 0 1px 2px var(--ux-shadow), 0 18px 40px -22px var(--ux-shadow-strong);
  overflow: hidden;
}

.u412-br {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 52px;
  padding: 0 8px 0 16px;
  gap: 8px;
}

.u412-logo {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--ux-ink);
  text-decoration: none;
  background: none;
  border: 0;
  padding: 2px 4px 2px 0;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -.03em;
  border-radius: 7px;
  cursor: pointer;
}

.u412-sub {
  font-size: 12px;
  font-weight: 500;
  color: var(--ux-ink-2);
  letter-spacing: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.u412-mk {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border-radius: 7px;
  background: linear-gradient(135deg, var(--ux-accent), var(--ux-accent-2));
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .2);
}

.u412-mk svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #fff;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.u412-bg {
  position: relative;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border: 0;
  border-radius: 11px;
  background: none;
  color: var(--ux-ink);
  cursor: pointer;
  transition: background-color .2s, transform .3s var(--ux-spring);
}

.u412-bg:hover {
  background: var(--ux-surface-2);
}

.u412-bg:active {
  transform: scale(.9);
}

.u412-bg i {
  position: absolute;
  left: 11px;
  width: 16px;
  height: 1.75px;
  border-radius: 2px;
  background: currentColor;
  transition: transform .55s cubic-bezier(.3, 1.6, .5, 1);
}

.u412-bg i:first-child {
  transform: translateY(-3.5px);
}

.u412-bg i:last-child {
  transform: translateY(3.5px);
}

.u412.is-open .u412-bg i:first-child {
  transform: rotate(45deg);
}

.u412.is-open .u412-bg i:last-child {
  transform: rotate(-45deg);
}

.u412-sh {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows .5s cubic-bezier(.25, 1, .35, 1);
}

.u412.is-open .u412-sh {
  grid-template-rows: 1fr;
}

.u412-sh > div {
  min-height: 0;
  overflow: hidden;
}

.u412-ln {
  margin: 0;
  padding: 4px 8px 0;
  list-style: none;
  border-top: 1px solid var(--ux-line);
}

.u412-ln li,
.u412-go {
  opacity: 0;
  transform: translateY(-10px);
  transition: opacity .15s, transform .2s;
}

.u412.is-open .u412-ln li,
.u412.is-open .u412-go {
  opacity: 1;
  transform: none;
  transition:
    opacity .35s var(--ux-ease) calc(90ms + var(--i) * 55ms),
    transform .6s cubic-bezier(.3, 1.5, .5, 1) calc(90ms + var(--i) * 55ms);
}

.u412-ln button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 40px;
  padding: 0 10px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  color: var(--ux-ink);
  text-align: left;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -.02em;
  cursor: pointer;
  transition: background-color .2s, color .2s;
}

.u412-ln button:hover {
  background: var(--ux-surface-2);
}

.u412-ln button[aria-current="page"] {
  background: var(--ux-accent-soft);
  color: var(--ux-accent);
}

.u412-ln svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--ux-ink-3);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform .35s var(--ux-spring), stroke .2s;
}

.u412-ln button:hover svg,
.u412-ln button[aria-current="page"] svg {
  transform: translateX(3px);
  stroke: currentColor;
}

.u412-go {
  display: flex;
  align-items: center;
  justify-content: center;
  width: calc(100% - 28px);
  height: 40px;
  margin: 6px 14px 14px;
  border: 0;
  border-radius: 12px;
  background: var(--ux-accent);
  color: #FFFFFF;
  font-size: 13px;
  font-weight: 750;
  cursor: pointer;
  transition: opacity .15s, transform .2s, background-color .2s;
}

.u412-go:active {
  transform: scale(.97) !important;
}

.u412 a:focus-visible,
.u412 button:focus-visible {
  outline: 2px solid var(--ux-accent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .u412-sh,
  .u412-ln li,
  .u412-go,
  .u412-bg,
  .u412-bg i,
  .u412-ln svg {
    transition: none !important;
  }
}
`;

export function MobileHeaderMenu({
  activeTab,
  onSelectTab,
  selectedDate,
  onOpenAllocator,
}: MobileHeaderMenuProps) {
  const [open, setOpen] = useState(false);
  const navId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const bgRef = useRef<HTMLButtonElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const activeLabel =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Chia giờ hàng ngày';

  // Sync native inert attribute so collapsed links are unreachable via keyboard Tab
  useEffect(() => {
    if (navRef.current) {
      (navRef.current as HTMLElement & { inert: boolean }).inert = !open;
    }
  }, [open]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const closeMenu = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) {
      bgRef.current?.focus({ preventScroll: true });
    }
  };

  return (
    <div className="w-full lg:w-[340px] shrink-0">
      <style>{U412_STYLES}</style>
      <div
        ref={rootRef}
        className={`u412${open ? ' is-open' : ''}`}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            closeMenu(true);
          }
        }}
      >
        <div className="u412-cd">
          <div className="u412-br">
            <button
              type="button"
              className="u412-logo"
              aria-label="MedSlot trang chủ"
              onClick={() => setOpen((prev) => !prev)}
            >
              <span className="u412-mk" aria-hidden="true">
                <svg viewBox="0 0 14 14">
                  <circle cx="7" cy="7" r="4.8" />
                  <path d="M7 4.4V7l1.8 1.2" />
                </svg>
              </span>
              <span className="shrink-0">MedSlot</span>
              <span aria-hidden="true" className="text-slate-300 font-normal">
                /
              </span>
              <span className="u412-sub">{activeLabel}</span>
              <span className="lg:hidden text-xs font-mono tabular-nums text-slate-400 font-normal shrink-0">
                · {formatShortDateVi(selectedDate)}
              </span>
            </button>

            <button
              ref={bgRef}
              className="u412-bg"
              type="button"
              aria-expanded={open}
              aria-controls={navId}
              aria-label={open ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
              onClick={() => setOpen((prev) => !prev)}
            >
              <i />
              <i />
            </button>
          </div>

          <nav
            ref={navRef}
            id={navId}
            className="u412-sh"
            aria-label="Điều hướng chính"
          >
            <div>
              <ul className="u412-ln">
                {NAV_ITEMS.map((item, idx) => (
                  <li
                    key={item.id}
                    style={{ '--i': idx } as CSSProperties}
                  >
                    <button
                      type="button"
                      aria-current={activeTab === item.id ? 'page' : undefined}
                      onClick={() => {
                        onSelectTab(item.id);
                        closeMenu(true);
                      }}
                    >
                      <span>{item.label}</span>
                      <svg viewBox="0 0 14 14" aria-hidden="true">
                        <path d="m5.5 3 4 4-4 4" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                className="u412-go"
                style={{ '--i': NAV_ITEMS.length } as CSSProperties}
                onClick={() => {
                  onOpenAllocator();
                  closeMenu(false);
                }}
              >
                Chia thêm giờ
              </button>
            </div>
          </nav>
        </div>
      </div>
    </div>
  );
}
