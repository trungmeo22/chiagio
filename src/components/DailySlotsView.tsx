import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CSSProperties, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AllocatedSlot,
  AllocationBatchResult,
  ConflictItem,
  DailyStaffEntry,
  Machine,
  Procedure,
  StaffMember,
  STAFF_ROLE_SHORT,
} from '../types';
import {
  formatSlotForCopy,
  isStaffQualifiedForRequirement,
} from '../utils/scheduler';
import {
  formatDateVi,
  formatShortDateVi,
  getTodayDateStr,
  minToTime,
  parseTimeToMin,
  shiftDateStr,
} from '../utils/time';
import { AnimatedCalendar } from './AnimatedCalendar';

interface DailySlotsViewProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  slots: AllocatedSlot[];
  conflicts: ConflictItem[];
  procedures: Procedure[];
  machines: Machine[];
  staff: StaffMember[];
  roster: DailyStaffEntry[];
  openProcedureTabIds: string[];
  onOpenProcedureTab: (procedureId: string) => void;
  onCloseProcedureTab: (procedureId: string) => void;
  onOpenAllProcedureTabs: () => void;
  allocatorOpen: boolean;
  onSetAllocatorOpen: (open: boolean) => void;
  onAllocate: (params: {
    date: string;
    procedureId: string;
    quantity: number;
    startFromMin?: number;
    endBeforeMin?: number;
    preferredMachineId?: string;
  }) => AllocationBatchResult;
  onToggleChecked: (slotId: string) => void;
  onCheckUpTo: (slotId: string, procedureId?: string) => void;
  onDeleteSlot: (slotId: string) => void;
  onClearUnchecked: (procedureId?: string) => void;
  onClearAll: (procedureId?: string) => void;
  onResetChecked: (procedureId?: string) => void;
  onGoToCalendar: () => void;
  onGoToSettings: () => void;
}

type StatusFilter = 'all' | 'unchecked' | 'checked';
type SessionPreset = 'all_day' | 'morning' | 'afternoon' | 'custom';

const ADD_TAB_MENU_STYLES = `
.u412-td {
  --ux-ease: cubic-bezier(.2, .8, .2, 1);
  --ux-spring: cubic-bezier(.34, 1.45, .64, 1);
}
.u412-td-btn {
  transition: background-color .2s, color .2s, box-shadow .2s, transform .3s var(--ux-spring);
}
.u412-td-btn:active {
  transform: scale(.9);
}
.u412-td-btn svg {
  transition: transform .55s cubic-bezier(.3, 1.6, .5, 1);
}
.u412-td.is-open .u412-td-btn svg {
  transform: rotate(45deg);
}
.u412-td-panel {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  width: 292px;
  z-index: 40;
  border-radius: 18px;
  background: #FFFFFF;
  box-shadow: 0 0 0 1px rgba(15, 23, 42, .09), 0 1px 2px rgba(15, 23, 42, .08), 0 18px 40px -22px rgba(15, 23, 42, .24);
  overflow: hidden;
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  pointer-events: none;
  transition: grid-template-rows .5s cubic-bezier(.25, 1, .35, 1), opacity .22s var(--ux-ease);
}
.u412-td.is-open .u412-td-panel {
  grid-template-rows: 1fr;
  opacity: 1;
  pointer-events: auto;
}
.u412-td-panel > div {
  min-height: 0;
  overflow: hidden;
}
.u412-td-item {
  opacity: 0;
  transform: translateY(-10px);
  transition: opacity .15s, transform .2s;
}
.u412-td.is-open .u412-td-item {
  opacity: 1;
  transform: none;
  transition:
    opacity .35s var(--ux-ease) calc(90ms + var(--i, 0) * 55ms),
    transform .6s cubic-bezier(.3, 1.5, .5, 1) calc(90ms + var(--i, 0) * 55ms);
}
.u412-td-row svg {
  transition: transform .35s var(--ux-spring), color .2s;
}
.u412-td-row:hover svg {
  transform: translateX(3px);
}
.u412-td-cta:active {
  transform: scale(.97) !important;
}
@media (prefers-reduced-motion: reduce) {
  .u412-td-btn,
  .u412-td-btn svg,
  .u412-td-panel,
  .u412-td-item,
  .u412-td-row svg {
    transition: none !important;
  }
}
`;

export function DailySlotsView({
  selectedDate,
  onChangeDate,
  slots,
  conflicts,
  procedures,
  machines,
  staff,
  roster,
  openProcedureTabIds,
  onOpenProcedureTab,
  onCloseProcedureTab,
  onOpenAllProcedureTabs,
  allocatorOpen,
  onSetAllocatorOpen,
  onAllocate,
  onToggleChecked,
  onCheckUpTo,
  onDeleteSlot,
  onClearUnchecked,
  onClearAll,
  onResetChecked,
  onGoToCalendar,
  onGoToSettings,
}: DailySlotsViewProps) {
  // Chrome-style active tab: 'all' or a specific procedureId
  const [activeTabId, setActiveTabId] = useState<string>(
    () => openProcedureTabIds[0] ?? 'all'
  );
  const [addTabMenuOpen, setAddTabMenuOpen] = useState<boolean>(false);
  const addTabMenuRef = useRef<HTMLDivElement | null>(null);
  const addTabBtnRef = useRef<HTMLButtonElement | null>(null);
  const addTabPanelRef = useRef<HTMLDivElement | null>(null);
  const addTabMenuId = useId();
  const [datePickerOpen, setDatePickerOpen] = useState<boolean>(false);
  const datePickerRef = useRef<HTMLDivElement | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [staffFilter, setStaffFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearMode, setConfirmClearMode] = useState<'none' | 'confirm'>('none');
  const [quickNotice, setQuickNotice] = useState<{
    type: 'success' | 'warning';
    text: string;
  } | null>(null);

  // Allocator form state
  const [selectedProcId, setSelectedProcId] = useState<string>(
    openProcedureTabIds[0] ?? procedures[0]?.id ?? ''
  );
  const [quantity, setQuantity] = useState<number>(3);
  const [sessionPreset, setSessionPreset] = useState<SessionPreset>('all_day');
  const [customStart, setCustomStart] = useState<string>('07:30');
  const [customEnd, setCustomEnd] = useState<string>('17:00');
  const [preferredMachineId, setPreferredMachineId] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning'; text: string } | null>(
    null
  );

  // Sync inert on collapsed add-tab dropdown so hidden items aren't tabbable
  useEffect(() => {
    if (addTabPanelRef.current) {
      (addTabPanelRef.current as HTMLDivElement & { inert: boolean }).inert =
        !addTabMenuOpen;
    }
  }, [addTabMenuOpen]);

  // Close the '+' add-tab dropdown on outside click or Escape
  useEffect(() => {
    if (!addTabMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (addTabMenuRef.current && !addTabMenuRef.current.contains(e.target as Node)) {
        setAddTabMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setAddTabMenuOpen(false);
        addTabBtnRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [addTabMenuOpen]);

  // Close the animated date picker popover on outside click or Escape
  useEffect(() => {
    if (!datePickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setDatePickerOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDatePickerOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [datePickerOpen]);

  const procedureMap = useMemo(
    () => new Map(procedures.map((p) => [p.id, p])),
    [procedures]
  );

  const openProcedureTabs = useMemo(
    () =>
      openProcedureTabIds
        .map((id) => procedureMap.get(id))
        .filter((p): p is Procedure => Boolean(p)),
    [openProcedureTabIds, procedureMap]
  );

  const closedProcedures = useMemo(() => {
    const openSet = new Set(openProcedureTabIds);
    return procedures.filter((p) => !openSet.has(p.id));
  }, [procedures, openProcedureTabIds]);

  // Keep activeTabId valid if a procedure tab was removed externally
  const effectiveActiveTabId =
    activeTabId === 'all' || openProcedureTabIds.includes(activeTabId)
      ? activeTabId
      : openProcedureTabIds[0] ?? 'all';

  const activeProcedure =
    effectiveActiveTabId === 'all' ? null : procedureMap.get(effectiveActiveTabId) ?? null;

  // Sync allocator procedure selector whenever switching to a specific procedure tab
  useEffect(() => {
    if (effectiveActiveTabId !== 'all') {
      setSelectedProcId(effectiveActiveTabId);
      setPreferredMachineId('');
    }
  }, [effectiveActiveTabId]);

  const effectiveProcId = procedures.some((p) => p.id === selectedProcId)
    ? selectedProcId
    : procedures[0]?.id ?? '';
  const selectedProc = procedures.find((p) => p.id === effectiveProcId);

  const machineMap = useMemo(() => new Map(machines.map((m) => [m.id, m])), [machines]);
  const conflictsBySlot = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const c of conflicts) {
      const list = map.get(c.slotId) ?? [];
      list.push(c.reason);
      map.set(c.slotId, list);
    }
    return map;
  }, [conflicts]);

  // Per-procedure counts for Chrome tab counters
  const countsByProcedure = useMemo(() => {
    const map = new Map<string, { checked: number; total: number }>();
    for (const s of slots) {
      const cur = map.get(s.procedureId) ?? { checked: 0, total: 0 };
      cur.total += 1;
      if (s.checked) cur.checked += 1;
      map.set(s.procedureId, cur);
    }
    return map;
  }, [slots]);

  const allCheckedCount = useMemo(
    () => slots.filter((s) => s.checked).length,
    [slots]
  );

  // Slots scoped to the active Chrome tab
  const tabSlots = useMemo(() => {
    if (effectiveActiveTabId === 'all') return slots;
    return slots.filter((s) => s.procedureId === effectiveActiveTabId);
  }, [slots, effectiveActiveTabId]);

  // Milestone calculation scoped to the active tab
  const totalCount = tabSlots.length;
  const checkedSlots = useMemo(() => tabSlots.filter((s) => s.checked), [tabSlots]);
  const uncheckedSlots = useMemo(() => tabSlots.filter((s) => !s.checked), [tabSlots]);
  const lastCheckedSlot = checkedSlots.length > 0 ? checkedSlots[checkedSlots.length - 1] : null;
  const nextUncheckedSlot = uncheckedSlots.length > 0 ? uncheckedSlots[0] : null;
  const progressPct = totalCount > 0 ? Math.round((checkedSlots.length / totalCount) * 100) : 0;

  // Filtered slots within the active tab
  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tabSlots.filter((slot) => {
      if (statusFilter === 'checked' && !slot.checked) return false;
      if (statusFilter === 'unchecked' && slot.checked) return false;
      if (
        staffFilter !== 'all' &&
        !slot.assignedStaff.some((st) => st.staffId === staffFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = [
          slot.procedureName,
          slot.procedureCode,
          slot.machineName ?? '',
          minToTime(slot.startMin),
          minToTime(slot.endMin),
          ...slot.assignedStaff.map((s) => s.staffName),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tabSlots, statusFilter, staffFilter, searchQuery]);

  const handleCloseTab = (procId: string) => {
    if (effectiveActiveTabId === procId) {
      const idx = openProcedureTabIds.indexOf(procId);
      const nextId =
        openProcedureTabIds[idx + 1] ?? openProcedureTabIds[idx - 1] ?? 'all';
      setActiveTabId(nextId);
    }
    onCloseProcedureTab(procId);
    setConfirmClearMode('none');
  };

  const handleOpenAndSelectTab = (procId: string) => {
    onOpenProcedureTab(procId);
    setActiveTabId(procId);
    setAddTabMenuOpen(false);
    setConfirmClearMode('none');
  };

  const handleCopy = (slot: AllocatedSlot) => {
    const text = formatSlotForCopy(slot);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(slot.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === slot.id ? null : prev));
    }, 1500);
  };

  const handleQuickAddOneForActiveTab = () => {
    if (!activeProcedure) return;
    const res = onAllocate({
      date: selectedDate,
      procedureId: activeProcedure.id,
      quantity: 1,
    });
    if (res.addedSlots.length > 0) {
      const added = res.addedSlots[0];
      setQuickNotice({
        type: 'success',
        text: `Đã thêm mốc ${minToTime(added.startMin)}–${minToTime(added.endMin)} cho "${activeProcedure.name}".`,
      });
    } else {
      setQuickNotice({
        type: 'warning',
        text: res.failureReason ?? 'Không còn khung giờ trống phù hợp trong ngày.',
      });
    }
    window.setTimeout(() => {
      setQuickNotice(null);
    }, 3500);
  };

  const handleRunAllocate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveProcId) return;

    let startFromMin = 0;
    let endBeforeMin = 24 * 60;
    if (sessionPreset === 'morning') {
      startFromMin = 0;
      endBeforeMin = 12 * 60;
    } else if (sessionPreset === 'afternoon') {
      startFromMin = 13 * 60;
      endBeforeMin = 24 * 60;
    } else if (sessionPreset === 'custom') {
      startFromMin = parseTimeToMin(customStart);
      endBeforeMin = parseTimeToMin(customEnd);
    }

    const res = onAllocate({
      date: selectedDate,
      procedureId: effectiveProcId,
      quantity: Math.max(1, Math.min(50, quantity)),
      startFromMin,
      endBeforeMin,
      preferredMachineId: preferredMachineId || undefined,
    });

    if (res.addedSlots.length > 0) {
      // Ensure the allocated procedure has an open Chrome tab & focus it if not on 'all'
      if (!openProcedureTabIds.includes(effectiveProcId)) {
        onOpenProcedureTab(effectiveProcId);
      }
      if (effectiveActiveTabId !== 'all') {
        setActiveTabId(effectiveProcId);
      }
    }

    if (res.addedSlots.length === res.requestedCount) {
      const first = res.addedSlots[0];
      const last = res.addedSlots[res.addedSlots.length - 1];
      setFeedback({
        type: 'success',
        text: `Đã chia ${res.addedSlots.length} mốc không trùng giờ (${minToTime(first.startMin)} – ${minToTime(last.endMin)}).`,
      });
    } else if (res.addedSlots.length > 0) {
      setFeedback({
        type: 'warning',
        text: res.failureReason ?? `Chỉ chia được ${res.addedSlots.length}/${res.requestedCount} mốc.`,
      });
    } else {
      setFeedback({
        type: 'warning',
        text: res.failureReason ?? 'Không thể tìm thấy khung giờ trống phù hợp.',
      });
    }
  };

  const compatibleMachines = useMemo(() => {
    if (!selectedProc) return [];
    return selectedProc.machineIds
      .map((id) => machineMap.get(id))
      .filter((m): m is Machine => Boolean(m && m.active));
  }, [selectedProc, machineMap]);

  const isToday = selectedDate === getTodayDateStr();
  const activeScopeProcId = activeProcedure ? activeProcedure.id : undefined;

  return (
    <div className="space-y-5">
      {/* Date Navigation & Roster Quick Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            aria-label="Ngày trước"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div ref={datePickerRef} className="relative">
            <button
              type="button"
              onClick={() => setDatePickerOpen((v) => !v)}
              aria-expanded={datePickerOpen}
              aria-label="Chọn ngày chia giờ"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 font-mono tabular-nums hover:bg-slate-50 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 transition-colors whitespace-nowrap"
            >
              <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
              <span>{formatShortDateVi(selectedDate)}/{selectedDate.slice(0, 4)}</span>
            </button>

            {datePickerOpen && (
              <div className="absolute left-0 mt-2 z-40">
                <AnimatedCalendar
                  compact
                  selectedDate={selectedDate}
                  onSelectDate={(d) => {
                    onChangeDate(d);
                    setDatePickerOpen(false);
                  }}
                  ariaLabel="Chọn ngày chia giờ"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
            aria-label="Ngày tiếp theo"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {!isToday && (
            <button
              type="button"
              onClick={() => onChangeDate(getTodayDateStr())}
              className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Về hôm nay
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="font-medium text-slate-700">{formatDateVi(selectedDate)}</span>
          <span aria-hidden="true">·</span>
          <span>
            Nhân sự trực: <strong className="font-mono tabular-nums text-slate-800">{roster.length}</strong> người
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onGoToCalendar}
            className="font-medium text-teal-700 hover:text-teal-800 hover:underline whitespace-nowrap shrink-0"
          >
            Chỉnh lịch trực ngày này
          </button>
        </div>
      </div>

      {/* Inline Conflict Alert if roster/qualification changed after allocation */}
      {conflicts.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/70 p-4 text-sm text-red-900"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                Có {conflicts.length} mốc giờ không còn khớp với lịch trực, phân công hoặc công suất hiện tại
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-xs text-red-800">
                {conflicts.slice(0, 4).map((c, idx) => (
                  <li key={`${c.slotId}-${idx}`}>{c.reason}</li>
                ))}
                {conflicts.length > 4 && (
                  <li>Và {conflicts.length - 4} cảnh báo khác được đánh dấu trực tiếp trong bảng bên dưới.</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Quick Conflict-Free Slot Allocator Panel */}
      {allocatorOpen && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Chia thêm mốc giờ thủ thuật không trùng lịch
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Hệ thống tự động xếp giờ theo khung giờ cố định của nhân sự trực ngày{' '}
                <span className="font-mono tabular-nums">{selectedDate}</span> và giới hạn công suất máy.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onSetAllocatorOpen(false);
                setFeedback(null);
              }}
              aria-label="Đóng khung chia giờ"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {procedures.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-600 space-y-3">
              <p>Chưa có danh mục kỹ thuật nào được cấu hình.</p>
              <button
                type="button"
                onClick={onGoToSettings}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800"
              >
                Đi tới Cài đặt kỹ thuật
              </button>
            </div>
          ) : (
            <form onSubmit={handleRunAllocate} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Chọn kỹ thuật / thủ thuật
                  </label>
                  <select
                    value={effectiveProcId}
                    onChange={(e) => {
                      setSelectedProcId(e.target.value);
                      setPreferredMachineId('');
                      setFeedback(null);
                    }}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  >
                    {procedures.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Số mốc cần chia
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Khung giờ ưu tiên lấy
                  </label>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'all_day', label: 'Cả ngày' },
                        { id: 'morning', label: 'Ca sáng' },
                        { id: 'afternoon', label: 'Ca chiều' },
                        { id: 'custom', label: 'Tùy chọn' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSessionPreset(opt.id)}
                        className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          sessionPreset === opt.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                {sessionPreset === 'custom' && (
                  <div className="md:col-span-4 flex items-center gap-2">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Từ giờ
                      </label>
                      <input
                        type="time"
                        value={customStart}
                        onChange={(e) => setCustomStart(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums"
                      />
                    </div>
                    <span className="text-slate-400 pb-2">–</span>
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Đến giờ
                      </label>
                      <input
                        type="time"
                        value={customEnd}
                        onChange={(e) => setCustomEnd(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {compatibleMachines.length > 1 && (
                  <div className="md:col-span-4">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Chọn máy (tùy chọn)
                    </label>
                    <select
                      value={preferredMachineId}
                      onChange={(e) => setPreferredMachineId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
                    >
                      <option value="">Tự động chọn máy trống</option>
                      {compatibleMachines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.room})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="md:col-span-8 space-y-1.5 text-xs text-slate-500">
                  {selectedProc && (
                    <>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          Định mức:{' '}
                          <strong className="font-medium text-slate-700">
                            {selectedProc.staffRequirements
                              .map(
                                (r) =>
                                  `${r.count} ${STAFF_ROLE_SHORT[r.role]} (${r.durationMinutes}p)`
                              )
                              .join(' + ')}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {selectedProc.machineIds.length > 0 ? (
                            <>
                              Máy:{' '}
                              <strong className="font-medium text-slate-700">
                                {selectedProc.machineDurationMinutes}p/ca
                              </strong>
                              {compatibleMachines.length === 1 && (
                                <>
                                  {' '}
                                  ({compatibleMachines[0].name} — tối đa{' '}
                                  {compatibleMachines[0].maxCapacity} ca/
                                  {compatibleMachines[0].capacityWindowMinutes}p)
                                </>
                              )}
                            </>
                          ) : (
                            'Không dùng máy'
                          )}
                        </span>
                        {selectedProc.bufferMinutes > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Nghỉ đệm {selectedProc.bufferMinutes}p</span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>Nhân sự làm được kỹ thuật này đang trực:</span>
                        {selectedProc.staffRequirements.map((req, idx) => {
                          const rosterIdSet = new Set(roster.map((e) => e.staffId));
                          const qualifiedToday = staff.filter(
                            (m) =>
                              m.active &&
                              rosterIdSet.has(m.id) &&
                              isStaffQualifiedForRequirement(m, req)
                          );
                          const insufficient = qualifiedToday.length < req.count;
                          return (
                            <span
                              key={req.id}
                              className={
                                insufficient
                                  ? 'font-medium text-amber-700'
                                  : 'text-slate-700'
                              }
                            >
                              {idx > 0 && <span className="text-slate-300 mr-2">·</span>}
                              {qualifiedToday.length > 0
                                ? qualifiedToday.map((m) => m.name).join(', ')
                                : `Chưa có ${STAFF_ROLE_SHORT[req.role]} phù hợp trực`}
                            </span>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                <div className="md:col-span-4 flex items-center justify-end gap-2">
                  <div className="flex items-center gap-1 mr-1">
                    {[1, 3, 5].map((presetQty) => (
                      <button
                        key={presetQty}
                        type="button"
                        onClick={() => setQuantity(presetQty)}
                        className={`h-8 px-2.5 rounded-md text-xs font-mono tabular-nums border transition-colors ${
                          quantity === presetQty
                            ? 'border-teal-600 bg-teal-50 text-teal-800 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        +{presetQty}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Chia giờ ngay</span>
                  </button>
                </div>
              </div>

              {feedback && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                    feedback.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  {feedback.text}
                </div>
              )}
            </form>
          )}
        </section>
      )}

      {/* Chrome-Style Browser Tabs + Unified Procedure Workspace Card */}
      <section className="rounded-xl border border-slate-200 bg-white">
        {/* Browser-like Tab Strip */}
        <div
          role="tablist"
          aria-label="Tab chia giờ theo từng kỹ thuật"
          className="flex items-end gap-1 rounded-t-xl bg-slate-100/90 border-b border-slate-200 px-2 pt-2"
        >
          <div className="flex items-end gap-1 overflow-x-auto min-w-0 flex-1">
            {/* Pinned 'Tất cả' Overview Tab */}
            <button
              type="button"
              role="tab"
              aria-selected={effectiveActiveTabId === 'all'}
              onClick={() => {
                setActiveTabId('all');
                setConfirmClearMode('none');
              }}
              className={`group flex items-center gap-2 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                effectiveActiveTabId === 'all'
                  ? 'rounded-t-lg border-t border-x border-slate-200 bg-white text-slate-900 -mb-px pb-[9px] relative z-10'
                  : 'rounded-lg text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 mb-1'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>Tất cả</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                {allCheckedCount}/{slots.length}
              </span>
            </button>

            {/* Individual Closable Procedure Chrome Tabs */}
            {openProcedureTabs.map((proc) => {
              const isActive = effectiveActiveTabId === proc.id;
              const stats = countsByProcedure.get(proc.id) ?? { checked: 0, total: 0 };
              const allDone = stats.total > 0 && stats.checked === stats.total;

              return (
                <div
                  key={proc.id}
                  role="tab"
                  tabIndex={0}
                  aria-selected={isActive}
                  onClick={() => {
                    setActiveTabId(proc.id);
                    setConfirmClearMode('none');
                  }}
                  onAuxClick={(e) => {
                    // Middle click closes tab just like Chrome
                    if (e.button === 1) {
                      e.preventDefault();
                      handleCloseTab(proc.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveTabId(proc.id);
                      setConfirmClearMode('none');
                    }
                  }}
                  className={`group flex items-center gap-2 pl-3 pr-1.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 max-w-[240px] cursor-pointer select-none transition-colors ${
                    isActive
                      ? 'rounded-t-lg border-t border-x border-slate-200 bg-white text-slate-900 -mb-px pb-[9px] relative z-10'
                      : 'rounded-lg text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 mb-1'
                  }`}
                >
                  <span className="truncate" title={proc.name}>
                    {proc.name}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] shrink-0 ${
                      allDone
                        ? 'text-emerald-700 font-semibold'
                        : isActive
                          ? 'text-teal-700 font-semibold'
                          : 'text-slate-400'
                    }`}
                  >
                    {stats.checked}/{stats.total}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(proc.id);
                    }}
                    title={`Đóng tab ${proc.name}`}
                    aria-label={`Đóng tab ${proc.name}`}
                    className={`inline-flex h-5 w-5 items-center justify-center rounded transition-colors shrink-0 ${
                      isActive
                        ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                        : 'text-slate-400 opacity-70 group-hover:opacity-100 hover:bg-slate-300/70 hover:text-slate-800'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Chrome '+' New Tab Button & Animated #412 Dropdown */}
          <div
            ref={addTabMenuRef}
            className={`u412-td relative shrink-0 mb-1 pl-1${addTabMenuOpen ? ' is-open' : ''}`}
          >
            <style>{ADD_TAB_MENU_STYLES}</style>
            <button
              ref={addTabBtnRef}
              type="button"
              onClick={() => setAddTabMenuOpen((v) => !v)}
              title={addTabMenuOpen ? 'Đóng danh sách mở tab' : 'Mở thêm tab kỹ thuật'}
              aria-label={addTabMenuOpen ? 'Đóng danh sách mở tab' : 'Mở thêm tab kỹ thuật'}
              aria-expanded={addTabMenuOpen}
              aria-controls={addTabMenuId}
              className={`u412-td-btn inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                addTabMenuOpen
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              <Plus className="h-4 w-4" />
            </button>

            <div
              ref={addTabPanelRef}
              id={addTabMenuId}
              className="u412-td-panel"
              role="region"
              aria-label="Mở thêm tab kỹ thuật"
            >
              <div>
                <div
                  className="u412-td-item px-4 py-2.5 text-[11px] font-semibold text-slate-500 border-b border-slate-100"
                  style={{ '--i': 0 } as CSSProperties}
                >
                  Mở thêm tab kỹ thuật
                </div>

                {closedProcedures.length === 0 ? (
                  <div
                    className="u412-td-item px-4 py-3 text-xs text-slate-500"
                    style={{ '--i': 1 } as CSSProperties}
                  >
                    Tất cả kỹ thuật hiện có đều đang mở tab.
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto px-2 py-1.5 space-y-0.5">
                    {closedProcedures.map((proc, idx) => {
                      const stats = countsByProcedure.get(proc.id) ?? {
                        checked: 0,
                        total: 0,
                      };
                      return (
                        <div
                          key={proc.id}
                          className="u412-td-item"
                          style={{ '--i': Math.min(idx + 1, 8) } as CSSProperties}
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenAndSelectTab(proc.id)}
                            className="u412-td-row w-full px-2.5 py-2 rounded-[11px] text-left text-xs hover:bg-slate-100 flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {proc.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {proc.code}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                {stats.checked}/{stats.total} ca
                              </span>
                              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="border-t border-slate-100 px-3 py-2.5 space-y-1.5">
                  {closedProcedures.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenAllProcedureTabs();
                        setAddTabMenuOpen(false);
                      }}
                      style={{
                        '--i': Math.min(closedProcedures.length + 1, 9),
                      } as CSSProperties}
                      className="u412-td-item w-full px-2.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-[11px] transition-colors"
                    >
                      Mở lại tất cả tab kỹ thuật ({closedProcedures.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAddTabMenuOpen(false);
                      onGoToSettings();
                    }}
                    style={{
                      '--i': Math.min(
                        closedProcedures.length + (closedProcedures.length > 1 ? 2 : 1),
                        10
                      ),
                    } as CSSProperties}
                    className="u412-td-item u412-td-cta w-full h-10 rounded-[12px] bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tạo kỹ thuật mới</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Active Tab Milestone Progress Header */}
        <div className="p-5 border-b border-slate-200">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h2 className="text-base font-semibold text-slate-900">
                    {activeProcedure ? activeProcedure.name : 'Tất cả kỹ thuật trong ngày'}
                  </h2>
                  {activeProcedure && (
                    <span className="font-mono text-xs text-slate-400">
                      {activeProcedure.code}
                    </span>
                  )}
                  <span aria-hidden="true" className="text-slate-300 text-xs">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-teal-700">
                    Đã lấy {checkedSlots.length} / {totalCount} mốc ({progressPct}%)
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  {conflicts.length === 0 ? (
                    <span className="text-emerald-700 font-medium">
                      Không trùng giờ nhân sự & máy
                    </span>
                  ) : (
                    <span className="text-red-700 font-medium">
                      {conflicts.length} cảnh báo cần kiểm tra
                    </span>
                  )}
                </div>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-teal-600 transition-transform duration-200 origin-left"
                  style={{
                    transform: `scaleX(${totalCount > 0 ? checkedSlots.length / totalCount : 0})`,
                  }}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-0.5 text-sm">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Đã lấy tới mốc gần nhất</div>
                  {lastCheckedSlot ? (
                    <div className="mt-0.5 flex items-center gap-2 text-slate-800 truncate">
                      <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {minToTime(lastCheckedSlot.startMin)}–{minToTime(lastCheckedSlot.endMin)}
                      </span>
                      {!activeProcedure && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="truncate">{lastCheckedSlot.procedureName}</span>
                        </>
                      )}
                      {activeProcedure && lastCheckedSlot.machineName && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="truncate text-xs text-slate-500">
                            {lastCheckedSlot.machineName}
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mt-0.5 text-slate-400">Chưa tích mốc giờ nào</div>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Mốc kế tiếp cần lấy</div>
                  {nextUncheckedSlot ? (
                    <div className="mt-0.5 flex items-center gap-2 text-teal-800 truncate">
                      <span className="font-mono tabular-nums font-semibold shrink-0">
                        {minToTime(nextUncheckedSlot.startMin)}–{minToTime(nextUncheckedSlot.endMin)}
                      </span>
                      <span aria-hidden="true" className="text-teal-300">
                        ·
                      </span>
                      <span className="font-medium truncate">
                        {activeProcedure
                          ? nextUncheckedSlot.assignedStaff.map((s) => s.staffName).join(', ')
                          : nextUncheckedSlot.procedureName}
                      </span>
                    </div>
                  ) : totalCount > 0 ? (
                    <div className="mt-0.5 font-medium text-emerald-700">
                      Đã hoàn tất toàn bộ mốc giờ
                    </div>
                  ) : (
                    <div className="mt-0.5 text-slate-400">Chưa có mốc giờ nào được chia</div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeProcedure && (
                <button
                  type="button"
                  onClick={handleQuickAddOneForActiveTab}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4 text-teal-700" />
                  <span>Lấy thêm 1 mốc</span>
                </button>
              )}

              {nextUncheckedSlot && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleChecked(nextUncheckedSlot.id);
                    handleCopy(nextUncheckedSlot);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="h-4 w-4" />
                  <span>Tích & sao chép mốc kế tiếp</span>
                </button>
              )}
            </div>
          </div>

          {quickNotice && (
            <div
              className={`mt-3 rounded-lg border px-3.5 py-2 text-xs font-medium ${
                quickNotice.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {quickNotice.text}
            </div>
          )}
        </div>

        {/* Filter Toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: `Tất cả (${totalCount})` },
                  { id: 'unchecked', label: `Chưa lấy (${uncheckedSlots.length})` },
                  { id: 'checked', label: `Đã lấy (${checkedSlots.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              aria-label="Lọc theo nhân sự"
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">Mọi nhân sự</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-52 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm giờ, tên, máy..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
            </div>

            {checkedSlots.length > 0 && (
              <button
                type="button"
                onClick={() => onResetChecked(activeScopeProcId)}
                title={
                  activeProcedure
                    ? `Bỏ tích các mốc của ${activeProcedure.name}`
                    : 'Bỏ tích toàn bộ các mốc trong ngày'
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Bỏ tích</span>
              </button>
            )}

            {totalCount > 0 && confirmClearMode === 'none' && (
              <button
                type="button"
                onClick={() => setConfirmClearMode('confirm')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{activeProcedure ? 'Xóa tab này' : 'Xóa lịch'}</span>
              </button>
            )}

            {confirmClearMode !== 'none' && (
              <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    onClearUnchecked(activeScopeProcId);
                    setConfirmClearMode('none');
                  }}
                  className="font-medium text-red-700 hover:underline whitespace-nowrap"
                >
                  Xóa chưa lấy
                </button>
                <span className="text-red-300">·</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll(activeScopeProcId);
                    setConfirmClearMode('none');
                  }}
                  className="font-semibold text-red-800 hover:underline whitespace-nowrap"
                >
                  {activeProcedure ? 'Xóa hết kỹ thuật này' : 'Xóa cả ngày'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearMode('none')}
                  className="ml-1 text-slate-500 hover:text-slate-800"
                  aria-label="Hủy xóa"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Checklist Data Table */}
        <div className="overflow-hidden rounded-b-xl">
          {filteredSlots.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-800">
                {totalCount === 0
                  ? activeProcedure
                    ? `Chưa có mốc giờ nào cho "${activeProcedure.name}" trong ngày này`
                    : 'Chưa có mốc giờ thủ thuật nào cho ngày này'
                  : 'Không có mốc giờ nào khớp với bộ lọc hiện tại'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                {totalCount === 0
                  ? 'Nhấn nút bên dưới để tự động chia mốc giờ không trùng lặp với các kỹ thuật khác.'
                  : 'Thử đổi bộ lọc trạng thái, nhân sự hoặc xóa từ khóa tìm kiếm.'}
              </p>
              {totalCount === 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {activeProcedure && (
                    <button
                      type="button"
                      onClick={handleQuickAddOneForActiveTab}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 transition-colors"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Chia ngay 1 mốc</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSetAllocatorOpen(true)}
                    className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
                      activeProcedure
                        ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        : 'bg-teal-700 text-white hover:bg-teal-800'
                    }`}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Chia nhiều mốc...</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-4 pr-2 w-14 text-center">Tích</th>
                    <th className="py-3 px-3 w-44">Khung giờ</th>
                    {!activeProcedure && <th className="py-3 px-3">Kỹ thuật</th>}
                    <th className="py-3 px-3">Nhân sự thực hiện</th>
                    <th className="py-3 px-3">Máy thực hiện</th>
                    <th className="py-3 pl-3 pr-4 w-28 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredSlots.map((slot) => {
                    const isNext = nextUncheckedSlot?.id === slot.id;
                    const slotConflicts = conflictsBySlot.get(slot.id);
                    const hasConflict = Boolean(slotConflicts && slotConflicts.length > 0);

                    return (
                      <tr
                        key={slot.id}
                        className={`transition-colors ${
                          hasConflict
                            ? 'bg-red-50/40 hover:bg-red-50/70'
                            : slot.checked
                              ? 'bg-slate-50/60 hover:bg-slate-100/60'
                              : isNext
                                ? 'bg-teal-50/35 hover:bg-teal-50/60'
                                : 'hover:bg-slate-50'
                        }`}
                      >
                        {/* Big tactile Tick button */}
                        <td className="py-2.5 pl-4 pr-2 text-center align-middle">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={slot.checked}
                            aria-label={
                              slot.checked
                                ? `Bỏ tích mốc ${minToTime(slot.startMin)}`
                                : `Tích đã lấy mốc ${minToTime(slot.startMin)}`
                            }
                            onClick={() => onToggleChecked(slot.id)}
                            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                              slot.checked
                                ? 'border-teal-700 bg-teal-700 text-white hover:bg-teal-800'
                                : isNext
                                  ? 'border-teal-600 bg-white text-transparent hover:border-teal-700 hover:bg-teal-50'
                                  : 'border-slate-300 bg-white text-transparent hover:border-teal-600'
                            }`}
                          >
                            <Check className="h-5 w-5 stroke-[2.5]" />
                          </button>
                        </td>

                        {/* Time range */}
                        <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                          <div
                            className={`font-mono tabular-nums text-sm font-semibold ${
                              slot.checked ? 'text-slate-400 line-through' : 'text-slate-900'
                            }`}
                          >
                            {minToTime(slot.startMin)} – {minToTime(slot.endMin)}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 flex items-center gap-1.5">
                            <span className="font-mono tabular-nums">
                              {slot.endMin - slot.startMin} phút
                            </span>
                            {slot.checked && slot.checkedAt && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-teal-700">Đã lấy ({slot.checkedAt})</span>
                              </>
                            )}
                            {isNext && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-teal-700">Mốc tiếp theo</span>
                              </>
                            )}
                          </div>
                          {activeProcedure && hasConflict && (
                            <div className="mt-1 text-xs font-medium text-red-700 whitespace-normal">
                              {slotConflicts![0]}
                            </div>
                          )}
                        </td>

                        {/* Procedure column (shown on 'Tất cả' tab) */}
                        {!activeProcedure && (
                          <td className="py-2.5 px-3 align-middle">
                            <button
                              type="button"
                              onClick={() => handleOpenAndSelectTab(slot.procedureId)}
                              className={`text-left font-medium hover:text-teal-700 hover:underline ${
                                slot.checked ? 'text-slate-500' : 'text-slate-900'
                              }`}
                            >
                              {slot.procedureName}
                            </button>
                            <div className="mt-0.5 text-xs text-slate-500">
                              <span className="font-mono">{slot.procedureCode}</span>
                              {slot.bufferMinutes > 0 && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>Đệm {slot.bufferMinutes}p</span>
                                </>
                              )}
                            </div>
                            {hasConflict && (
                              <div className="mt-1 text-xs font-medium text-red-700">
                                {slotConflicts![0]}
                              </div>
                            )}
                          </td>
                        )}

                        {/* Assigned staff with individual time windows */}
                        <td className="py-2.5 px-3 align-middle">
                          <div className="space-y-0.5">
                            {slot.assignedStaff.map((st) => {
                              const sameAsSlot =
                                st.startMin === slot.startMin && st.endMin === slot.endMin;
                              return (
                                <div
                                  key={st.staffId}
                                  className={`text-xs flex flex-wrap items-baseline gap-x-1.5 ${
                                    slot.checked ? 'text-slate-400' : 'text-slate-700'
                                  }`}
                                >
                                  <span className="font-medium">{st.staffName}</span>
                                  <span className="font-mono tabular-nums text-slate-400">
                                    {sameAsSlot
                                      ? `${st.endMin - st.startMin}p`
                                      : `${minToTime(st.startMin)}–${minToTime(st.endMin)} (${st.endMin - st.startMin}p)`}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </td>

                        {/* Machine */}
                        <td className="py-2.5 px-3 align-middle">
                          {slot.machineName ? (
                            <div className={slot.checked ? 'text-slate-400' : 'text-slate-800'}>
                              <div className="text-xs font-medium">{slot.machineName}</div>
                              {slot.machineId && machineMap.get(slot.machineId)?.room && (
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {machineMap.get(slot.machineId)?.room}
                                  {slot.machineStartMin !== null && slot.machineEndMin !== null && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="font-mono tabular-nums">
                                        {slot.machineEndMin - slot.machineStartMin}p
                                      </span>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Không dùng máy</span>
                          )}
                        </td>

                        {/* Row actions */}
                        <td className="py-2.5 pl-3 pr-4 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!slot.checked && !isNext && (
                              <button
                                type="button"
                                onClick={() => onCheckUpTo(slot.id, activeScopeProcId)}
                                title="Tích tất cả mốc từ đầu danh sách tới mốc này"
                                aria-label="Tích tới mốc này"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-teal-50 hover:text-teal-700 transition-colors"
                              >
                                <CheckCheck className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopy(slot)}
                              title="Sao chép thông tin mốc giờ"
                              aria-label="Sao chép mốc giờ"
                              className="inline-flex h-8 items-center justify-center rounded-md px-2 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                            >
                              {copiedId === slot.id ? (
                                <span className="font-medium text-teal-700">Đã chép</span>
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSlot(slot.id)}
                              title="Xóa mốc giờ này"
                              aria-label="Xóa mốc giờ"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
