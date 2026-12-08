import {
  Check,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AllocatedSlot,
  DailyStaffEntry,
  Procedure,
  StaffMember,
  StaffRole,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_SHORT,
  TimeWindow,
} from '../types';
import { getProceduresForStaff } from '../utils/scheduler';
import {
  createId,
  formatDateVi,
  formatShortDateVi,
  isValidWindow,
  shiftDateStr,
} from '../utils/time';
import { AnimatedCalendar } from './AnimatedCalendar';

interface StaffCalendarViewProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  staff: StaffMember[];
  procedures: Procedure[];
  dailyRosters: Record<string, DailyStaffEntry[]>;
  dailySlots: Record<string, AllocatedSlot[]>;
  getRosterForDate: (date: string) => DailyStaffEntry[];
  isCustomRoster: (date: string) => boolean;
  onToggleStaffInDay: (date: string, member: StaffMember) => void;
  onUpdateStaffWindows: (date: string, staffId: string, windows: TimeWindow[]) => void;
  onCopyToNextDays: (date: string, days: number) => void;
  onResetDayToDefault: (date: string) => void;
  onSaveStaffMember: (member: StaffMember) => void;
  onDeleteStaffMember: (staffId: string) => void;
}

export function StaffCalendarView({
  selectedDate,
  onChangeDate,
  staff,
  procedures,
  dailyRosters,
  dailySlots,
  getRosterForDate,
  isCustomRoster,
  onToggleStaffInDay,
  onUpdateStaffWindows,
  onCopyToNextDays,
  onResetDayToDefault,
  onSaveStaffMember,
  onDeleteStaffMember,
}: StaffCalendarViewProps) {
  const [subTab, setSubTab] = useState<'daily' | 'directory'>('daily');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Copy schedule popover state
  const [copyMenuOpen, setCopyMenuOpen] = useState<boolean>(false);
  const [copyDaysCount, setCopyDaysCount] = useState<number>(6);
  const copyMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!copyMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (copyMenuRef.current && !copyMenuRef.current.contains(e.target as Node)) {
        setCopyMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [copyMenuOpen]);

  // Staff directory editor state
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [staffFormOpen, setStaffFormOpen] = useState<boolean>(false);

  const roster = getRosterForDate(selectedDate);
  const rosterMap = useMemo(
    () => new Map(roster.map((e) => [e.staffId, e])),
    [roster]
  );

  const roleCounts = useMemo(() => {
    const counts: Record<StaffRole, number> = {
      bac_si: 0,
      dieu_duong: 0,
      ky_thuat_vien: 0,
    };
    const staffMap = new Map(staff.map((s) => [s.id, s]));
    for (const entry of roster) {
      const m = staffMap.get(entry.staffId);
      if (m && m.active) counts[m.role]++;
    }
    return counts;
  }, [roster, staff]);

  const showNotice = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const activeStaffFiltered = useMemo(() => {
    return staff
      .filter((s) => s.active)
      .filter((s) => roleFilter === 'all' || s.role === roleFilter);
  }, [staff, roleFilter]);

  const openNewStaffForm = () => {
    setEditingStaff({
      id: createId('st'),
      code: '',
      name: '',
      role: 'bac_si',
      active: true,
      defaultWindows: [
        { id: createId('w'), start: '07:30', end: '11:30' },
        { id: createId('w'), start: '13:30', end: '17:00' },
      ],
    });
    setStaffFormOpen(true);
  };

  const openEditStaffForm = (member: StaffMember) => {
    setEditingStaff({
      ...member,
      defaultWindows: member.defaultWindows.map((w) => ({ ...w })),
    });
    setStaffFormOpen(true);
  };

  const handleSaveStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff || !editingStaff.name.trim()) return;
    const validWindows = editingStaff.defaultWindows.filter(isValidWindow);
    onSaveStaffMember({
      ...editingStaff,
      name: editingStaff.name.trim(),
      code: editingStaff.code.trim() || STAFF_ROLE_SHORT[editingStaff.role],
      defaultWindows:
        validWindows.length > 0
          ? validWindows
          : [{ id: createId('w'), start: '07:30', end: '11:30' }],
    });
    setStaffFormOpen(false);
    setEditingStaff(null);
    showNotice('Đã lưu thông tin nhân sự.');
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'daily'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Lịch trực & khung giờ hàng ngày
          </button>
          <button
            type="button"
            onClick={() => setSubTab('directory')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'directory'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Danh mục nhân sự ({staff.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {toastMessage && (
            <span className="text-xs font-medium text-teal-700">{toastMessage}</span>
          )}
          <button
            type="button"
            onClick={() => {
              setSubTab('directory');
              openNewStaffForm();
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Thêm nhân sự mới</span>
          </button>
        </div>
      </div>

      {subTab === 'daily' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Animated Monthly Calendar (#431) */}
          <section className="xl:col-span-4 space-y-3">
            <AnimatedCalendar
              selectedDate={selectedDate}
              onSelectDate={onChangeDate}
              getDayMeta={(dateStr) => ({
                hasCustomRoster: Boolean(dailyRosters[dateStr]),
                rosterCount: getRosterForDate(dateStr).length,
                slotsCount: (dailySlots[dateStr] ?? []).length,
              })}
              ariaLabel="Lịch trực nhân sự theo tháng"
            />

            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 space-y-1.5">
              <div className="flex items-center justify-between text-slate-700 font-medium">
                <span>{formatDateVi(selectedDate)}</span>
                <span className="font-mono tabular-nums text-teal-700">
                  {roster.length} NS · {(dailySlots[selectedDate] ?? []).length} ca
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Chấm xanh nhỏ ở góc ngày đánh dấu ngày đã tùy chỉnh lịch trực hoặc có ca đã chia. Dùng phím mũi tên để di chuyển nhanh giữa các ngày.
              </div>
            </div>
          </section>

          {/* Right: Selected Day Staff & Fixed Working Windows */}
          <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white">
            <div className="p-5 border-b border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Lịch trực ngày {formatDateVi(selectedDate)}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                    <span>
                      Đang trực:{' '}
                      <strong className="font-mono tabular-nums text-slate-800">
                        {roster.length}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {roleCounts.bac_si} Bác sĩ
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {roleCounts.dieu_duong} Điều dưỡng
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {roleCounts.ky_thuat_vien} KTV
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-400">
                      {isCustomRoster(selectedDate) ? 'Đã tùy chỉnh riêng' : 'Đang dùng mặc định'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div ref={copyMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setCopyMenuOpen((v) => !v)}
                      aria-expanded={copyMenuOpen}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Sao chép lịch</span>
                    </button>

                    {copyMenuOpen && (
                      <div className="absolute right-0 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg z-30 space-y-3">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            Sao chép lịch ngày {formatShortDateVi(selectedDate)}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Áp dụng toàn bộ nhân sự và khung giờ ngày này cho các ngày tiếp theo.
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-medium text-slate-700">
                            Số ngày sao chép
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              max={90}
                              value={copyDaysCount}
                              onChange={(e) =>
                                setCopyDaysCount(
                                  Math.max(1, Math.min(90, Number(e.target.value) || 1))
                                )
                              }
                              className="h-9 w-24 rounded-lg border border-slate-200 px-2.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                            />
                            <span className="text-xs text-slate-500">ngày tới</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {[1, 3, 6, 14, 30].map((d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => setCopyDaysCount(d)}
                                className={`h-7 px-2 rounded-md border text-[11px] font-mono tabular-nums transition-colors ${
                                  copyDaysCount === d
                                    ? 'border-teal-600 bg-teal-50 text-teal-800 font-semibold'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {d} ngày
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Từ {formatShortDateVi(shiftDateStr(selectedDate, 1))} đến{' '}
                          {formatShortDateVi(shiftDateStr(selectedDate, copyDaysCount))}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setCopyMenuOpen(false)}
                            className="h-8 px-2.5 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-100"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onCopyToNextDays(selectedDate, copyDaysCount);
                              setCopyMenuOpen(false);
                              showNotice(
                                `Đã sao chép lịch sang ${copyDaysCount} ngày tiếp theo.`
                              );
                            }}
                            className="h-8 px-3 rounded-md bg-teal-700 text-xs font-medium text-white hover:bg-teal-800"
                          >
                            Sao chép
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {isCustomRoster(selectedDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        onResetDayToDefault(selectedDate);
                        showNotice('Đã đưa lịch ngày này về khung giờ mặc định.');
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Mặc định</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Role filter */}
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'Tất cả' },
                    { id: 'bac_si', label: 'Bác sĩ' },
                    { id: 'dieu_duong', label: 'Điều dưỡng' },
                    { id: 'ky_thuat_vien', label: 'Kỹ thuật viên' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRoleFilter(r.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      roleFilter === r.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Staff daily availability rows */}
            <div className="divide-y divide-slate-100 rounded-b-xl overflow-hidden">
              {activeStaffFiltered.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  Không có nhân sự nào thuộc nhóm này.
                </div>
              ) : (
                activeStaffFiltered.map((member) => {
                  const entry = rosterMap.get(member.id);
                  const isWorking = Boolean(entry);
                  const memberProcs = getProceduresForStaff(member, procedures);
                  const selectableProcs = memberProcs.length > 0 ? memberProcs : procedures;

                  return (
                    <div
                      key={member.id}
                      className={`p-4 transition-colors ${
                        isWorking ? 'bg-white' : 'bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isWorking}
                          aria-label={`Xếp lịch trực cho ${member.name}`}
                          onClick={() => onToggleStaffInDay(selectedDate, member)}
                          className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                            isWorking
                              ? 'border-teal-700 bg-teal-700 text-white hover:bg-teal-800'
                              : 'border-slate-300 bg-white text-transparent hover:border-teal-600'
                          }`}
                        >
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        </button>

                        <div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span
                              className={`text-sm font-semibold ${
                                isWorking ? 'text-slate-900' : 'text-slate-400'
                              }`}
                            >
                              {member.name}
                            </span>
                            <span className="text-xs text-slate-400 font-mono">
                              {member.code}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 text-xs">
                              ·
                            </span>
                            <span className="text-xs text-slate-500">
                              {STAFF_ROLE_LABELS[member.role]}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {memberProcs.length === 0
                              ? 'Chưa gắn với kỹ thuật nào'
                              : `Kỹ thuật: ${memberProcs.map((p) => p.name).join(', ')}`}
                          </div>
                          {!isWorking && (
                            <div className="mt-0.5 text-xs text-slate-400">
                              Nghỉ / Không tham gia trực ngày này
                            </div>
                          )}
                        </div>
                      </div>

                      {isWorking && entry && (
                        <div className="mt-3 pl-12 space-y-2">
                          {entry.windows.map((win, idx) => {
                            const valid = isValidWindow(win);
                            return (
                              <div
                                key={win.id}
                                className="flex flex-wrap items-center gap-2"
                              >
                                <span className="text-xs text-slate-400 w-16">
                                  Khung {idx + 1}
                                </span>
                                <input
                                  type="time"
                                  value={win.start}
                                  onChange={(e) => {
                                    const next = entry.windows.map((w) =>
                                      w.id === win.id ? { ...w, start: e.target.value } : w
                                    );
                                    onUpdateStaffWindows(selectedDate, member.id, next);
                                  }}
                                  aria-label={`Giờ bắt đầu khung ${idx + 1} của ${member.name}`}
                                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                                />
                                <span className="text-slate-400 text-xs">đến</span>
                                <input
                                  type="time"
                                  value={win.end}
                                  onChange={(e) => {
                                    const next = entry.windows.map((w) =>
                                      w.id === win.id ? { ...w, end: e.target.value } : w
                                    );
                                    onUpdateStaffWindows(selectedDate, member.id, next);
                                  }}
                                  aria-label={`Giờ kết thúc khung ${idx + 1} của ${member.name}`}
                                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                                />
                                <select
                                  value={win.procedureId ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value || undefined;
                                    const next = entry.windows.map((w) =>
                                      w.id === win.id ? { ...w, procedureId: val } : w
                                    );
                                    onUpdateStaffWindows(selectedDate, member.id, next);
                                  }}
                                  aria-label={`Kỹ thuật áp dụng cho khung ${idx + 1} của ${member.name}`}
                                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 max-w-[230px] focus:border-teal-600 focus:outline-none"
                                >
                                  <option value="">Mọi kỹ thuật phụ trách</option>
                                  {selectableProcs.map((proc) => (
                                    <option key={proc.id} value={proc.id}>
                                      Chỉ: {proc.name}
                                    </option>
                                  ))}
                                </select>
                                {entry.windows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = entry.windows.filter((w) => w.id !== win.id);
                                      onUpdateStaffWindows(selectedDate, member.id, next);
                                    }}
                                    aria-label="Xóa khung giờ"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {!valid && (
                                  <span className="text-xs text-red-600 font-medium">
                                    Giờ kết thúc phải sau giờ bắt đầu
                                  </span>
                                )}
                              </div>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => {
                              const next: TimeWindow[] = [
                                ...entry.windows,
                                { id: createId('w'), start: '13:30', end: '17:00' },
                              ];
                              onUpdateStaffWindows(selectedDate, member.id, next);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline pt-0.5"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Thêm khung giờ trong ngày</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      ) : (
        /* Master Staff Directory Sub-Tab */
        <div className="space-y-5">
          {staffFormOpen && editingStaff && (
            <form
              onSubmit={handleSaveStaffSubmit}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {staff.some((s) => s.id === editingStaff.id)
                    ? 'Cập nhật thông tin nhân sự'
                    : 'Thêm nhân sự mới'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setStaffFormOpen(false);
                    setEditingStaff(null);
                  }}
                  aria-label="Đóng biểu mẫu nhân sự"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Họ và tên nhân sự
                  </label>
                  <input
                    type="text"
                    required
                    value={editingStaff.name}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, name: e.target.value })
                    }
                    placeholder="VD: BS. Nguyễn Văn An"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mã nhân sự
                  </label>
                  <input
                    type="text"
                    value={editingStaff.code}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, code: e.target.value })
                    }
                    placeholder="VD: BS03"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Chức danh chuyên môn
                  </label>
                  <select
                    value={editingStaff.role}
                    onChange={(e) =>
                      setEditingStaff({
                        ...editingStaff,
                        role: e.target.value as StaffRole,
                      })
                    }
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="bac_si">Bác sĩ</option>
                    <option value="dieu_duong">Điều dưỡng</option>
                    <option value="ky_thuat_vien">Kỹ thuật viên</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Khung giờ cố định mặc định hàng ngày
                </label>
                {editingStaff.defaultWindows.map((win, idx) => (
                  <div key={win.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400 w-16">Khung {idx + 1}</span>
                    <input
                      type="time"
                      value={win.start}
                      onChange={(e) =>
                        setEditingStaff({
                          ...editingStaff,
                          defaultWindows: editingStaff.defaultWindows.map((w) =>
                            w.id === win.id ? { ...w, start: e.target.value } : w
                          ),
                        })
                      }
                      className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-mono tabular-nums"
                    />
                    <span className="text-xs text-slate-400">đến</span>
                    <input
                      type="time"
                      value={win.end}
                      onChange={(e) =>
                        setEditingStaff({
                          ...editingStaff,
                          defaultWindows: editingStaff.defaultWindows.map((w) =>
                            w.id === win.id ? { ...w, end: e.target.value } : w
                          ),
                        })
                      }
                      className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-mono tabular-nums"
                    />
                    <select
                      value={win.procedureId ?? ''}
                      onChange={(e) =>
                        setEditingStaff({
                          ...editingStaff,
                          defaultWindows: editingStaff.defaultWindows.map((w) =>
                            w.id === win.id
                              ? { ...w, procedureId: e.target.value || undefined }
                              : w
                          ),
                        })
                      }
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 max-w-[230px]"
                    >
                      <option value="">Mọi kỹ thuật phụ trách</option>
                      {procedures.map((proc) => (
                        <option key={proc.id} value={proc.id}>
                          Chỉ: {proc.name}
                        </option>
                      ))}
                    </select>
                    {editingStaff.defaultWindows.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingStaff({
                            ...editingStaff,
                            defaultWindows: editingStaff.defaultWindows.filter(
                              (w) => w.id !== win.id
                            ),
                          })
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setEditingStaff({
                      ...editingStaff,
                      defaultWindows: [
                        ...editingStaff.defaultWindows,
                        { id: createId('w'), start: '13:30', end: '17:00' },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm khung giờ mặc định</span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingStaff.active}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, active: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Đang công tác (cho phép xếp lịch hàng ngày)</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStaffFormOpen(false);
                      setEditingStaff(null);
                    }}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800"
                  >
                    Lưu nhân sự
                  </button>
                </div>
              </div>
            </form>
          )}

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {staff.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-800">
                  Chưa có nhân sự nào trong danh mục
                </p>
                <button
                  type="button"
                  onClick={openNewStaffForm}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Thêm nhân sự đầu tiên</span>
                </button>
              </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-5 pr-3">Nhân sự</th>
                    <th className="py-3 px-3">Chức danh</th>
                    <th className="py-3 px-3">Kỹ thuật phụ trách</th>
                    <th className="py-3 pl-3 pr-5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {staff.map((m) => {
                    const assignedProcs = getProceduresForStaff(m, procedures);
                    return (
                    <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-medium text-slate-900">{m.name}</div>
                        <div className="text-xs font-mono text-slate-400">{m.code}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {STAFF_ROLE_LABELS[m.role]}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 max-w-xs">
                        {assignedProcs.length > 0 ? (
                          assignedProcs.map((p) => p.name).join(', ')
                        ) : (
                          <span className="text-slate-400">Chưa gán kỹ thuật</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditStaffForm(m)}
                            aria-label={`Chỉnh sửa ${m.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteStaffMember(m.id)}
                            aria-label={`Xóa ${m.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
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
          </section>
        </div>
      )}
    </div>
  );
}
