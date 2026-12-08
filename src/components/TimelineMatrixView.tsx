import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import {
  AllocatedSlot,
  DailyStaffEntry,
  Machine,
  StaffMember,
  STAFF_ROLE_SHORT,
} from '../types';
import {
  formatDateVi,
  isValidWindow,
  minToTime,
  parseTimeToMin,
  shiftDateStr,
} from '../utils/time';

interface TimelineMatrixViewProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  slots: AllocatedSlot[];
  roster: DailyStaffEntry[];
  staff: StaffMember[];
  machines: Machine[];
  onToggleChecked: (slotId: string) => void;
}

export function TimelineMatrixView({
  selectedDate,
  onChangeDate,
  slots,
  roster,
  staff,
  machines,
  onToggleChecked,
}: TimelineMatrixViewProps) {
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  // Compute visible timeline range (default 07:00 - 18:00, auto-expanding to cover all windows/slots)
  const { startHour, endHour } = useMemo(() => {
    let minM = 7 * 60;
    let maxM = 18 * 60;
    for (const entry of roster) {
      for (const w of entry.windows) {
        if (!isValidWindow(w)) continue;
        minM = Math.min(minM, parseTimeToMin(w.start));
        maxM = Math.max(maxM, parseTimeToMin(w.end));
      }
    }
    for (const s of slots) {
      minM = Math.min(minM, s.startMin);
      maxM = Math.max(maxM, s.endMin);
    }
    return {
      startHour: Math.max(0, Math.floor(minM / 60)),
      endHour: Math.min(24, Math.ceil(maxM / 60)),
    };
  }, [roster, slots]);

  const totalMin = Math.max(60, (endHour - startHour) * 60);
  const baseMin = startHour * 60;
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);

  const toPct = (minute: number) => `${((minute - baseMin) / totalMin) * 100}%`;
  const widthPct = (start: number, end: number) =>
    `${Math.max(0.6, ((end - start) / totalMin) * 100)}%`;

  const staffRows = useMemo(() => {
    return roster
      .map((entry) => {
        const member = staffMap.get(entry.staffId);
        if (!member) return null;
        const memberSlots = slots
          .map((slot) => {
            const assigned = slot.assignedStaff.find((a) => a.staffId === member.id);
            if (!assigned) return null;
            return { slot, assigned };
          })
          .filter(
            (x): x is { slot: AllocatedSlot; assigned: AllocatedSlot['assignedStaff'][number] } =>
              Boolean(x)
          );
        const totalBusyMin = memberSlots.reduce(
          (sum, x) => sum + (x.assigned.endMin - x.assigned.startMin),
          0
        );
        return { member, entry, memberSlots, totalBusyMin };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [roster, staffMap, slots]);

  const machineRows = useMemo(() => {
    return machines
      .filter((m) => m.active || slots.some((s) => s.machineId === m.id))
      .map((machine) => {
        const mSlots = slots.filter(
          (s) => s.machineId === machine.id && s.machineStartMin !== null && s.machineEndMin !== null
        );
        return { machine, mSlots };
      });
  }, [machines, slots]);

  return (
    <div className="space-y-6">
      {/* Header & Legend */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            aria-label="Ngày trước"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold text-slate-900 px-1">
            {formatDateVi(selectedDate)}
          </span>
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
            aria-label="Ngày tiếp theo"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-5 rounded-xs bg-slate-100 border border-slate-200" />
            <span>Khung giờ được phép trực</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-5 rounded-xs bg-teal-600" />
            <span>Mốc chưa lấy</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-5 rounded-xs bg-slate-400" />
            <span>Đã tích lấy giờ</span>
          </span>
        </div>
      </div>

      {/* Staff Timeline Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Phân bổ theo nhân sự trực ({staffRows.length})
          </h2>
          <span className="text-xs text-slate-500">
            Nhấn vào từng khối giờ để tích / bỏ tích nhanh
          </span>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            {/* Hour axis */}
            <div className="flex border-b border-slate-200 bg-slate-50/70 text-[11px] font-mono tabular-nums text-slate-500">
              <div className="w-52 shrink-0 px-5 py-2 border-r border-slate-200 font-sans font-medium">
                Nhân sự
              </div>
              <div className="relative flex-1 h-8">
                {hours.slice(0, -1).map((h) => (
                  <div
                    key={h}
                    style={{ left: toPct(h * 60) }}
                    className="absolute top-0 bottom-0 border-l border-slate-200/80 pl-1.5 flex items-center"
                  >
                    {String(h).padStart(2, '0')}:00
                  </div>
                ))}
              </div>
            </div>

            {staffRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Chưa có nhân sự nào trong lịch trực ngày này.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {staffRows.map(({ member, entry, memberSlots, totalBusyMin }) => (
                  <div key={member.id} className="flex items-stretch h-14">
                    <div className="w-52 shrink-0 px-5 py-2 border-r border-slate-200 flex flex-col justify-center">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {member.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {STAFF_ROLE_SHORT[member.role]} · {memberSlots.length} ca ({totalBusyMin}p)
                      </div>
                    </div>

                    <div className="relative flex-1 bg-slate-50/30">
                      {/* Grid hour lines */}
                      {hours.slice(0, -1).map((h) => (
                        <div
                          key={h}
                          style={{ left: toPct(h * 60) }}
                          className="absolute top-0 bottom-0 border-l border-slate-100"
                        />
                      ))}

                      {/* Allowed working windows */}
                      {entry.windows.filter(isValidWindow).map((w) => {
                        const ws = parseTimeToMin(w.start);
                        const we = parseTimeToMin(w.end);
                        return (
                          <div
                            key={w.id}
                            style={{
                              left: toPct(ws),
                              width: widthPct(ws, we),
                            }}
                            title={`Khung được phép trực: ${w.start}–${w.end}`}
                            className="absolute top-1.5 bottom-1.5 rounded-md bg-slate-100/90 border border-slate-200/80"
                          />
                        );
                      })}

                      {/* Assigned slot blocks */}
                      {memberSlots.map(({ slot, assigned }) => (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => onToggleChecked(slot.id)}
                          style={{
                            left: toPct(assigned.startMin),
                            width: widthPct(assigned.startMin, assigned.endMin),
                          }}
                          title={`${minToTime(assigned.startMin)}–${minToTime(assigned.endMin)} · ${slot.procedureName}${slot.checked ? ' (Đã lấy)' : ' (Chưa lấy)'}`}
                          className={`absolute top-2.5 bottom-2.5 rounded-sm px-1 text-[10px] font-mono tabular-nums text-white flex items-center justify-center overflow-hidden transition-opacity hover:opacity-90 ${
                            slot.checked ? 'bg-slate-400' : 'bg-teal-600'
                          }`}
                        >
                          {slot.checked && <Check className="h-2.5 w-2.5 shrink-0 mr-0.5" />}
                          <span className="truncate">{slot.procedureCode}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Machine Timeline Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Phân bổ theo máy móc & công suất ({machineRows.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="flex border-b border-slate-200 bg-slate-50/70 text-[11px] font-mono tabular-nums text-slate-500">
              <div className="w-52 shrink-0 px-5 py-2 border-r border-slate-200 font-sans font-medium">
                Máy / Thiết bị
              </div>
              <div className="relative flex-1 h-8">
                {hours.slice(0, -1).map((h) => (
                  <div
                    key={h}
                    style={{ left: toPct(h * 60) }}
                    className="absolute top-0 bottom-0 border-l border-slate-200/80 pl-1.5 flex items-center"
                  >
                    {String(h).padStart(2, '0')}:00
                  </div>
                ))}
              </div>
            </div>

            {machineRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Chưa có máy móc nào được khai báo.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {machineRows.map(({ machine, mSlots }) => (
                  <div key={machine.id} className="flex items-stretch h-14">
                    <div className="w-52 shrink-0 px-5 py-2 border-r border-slate-200 flex flex-col justify-center">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {machine.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {mSlots.length} ca · Tối đa {machine.maxCapacity}/
                        {machine.capacityWindowMinutes}p
                      </div>
                    </div>

                    <div className="relative flex-1 bg-white">
                      {hours.slice(0, -1).map((h) => (
                        <div
                          key={h}
                          style={{ left: toPct(h * 60) }}
                          className="absolute top-0 bottom-0 border-l border-slate-100"
                        />
                      ))}

                      {mSlots.map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => onToggleChecked(slot.id)}
                          style={{
                            left: toPct(slot.machineStartMin!),
                            width: widthPct(slot.machineStartMin!, slot.machineEndMin!),
                          }}
                          title={`${minToTime(slot.machineStartMin!)}–${minToTime(slot.machineEndMin!)} · ${slot.procedureName}`}
                          className={`absolute top-2.5 bottom-2.5 rounded-sm px-1 text-[10px] font-mono tabular-nums text-white flex items-center justify-center overflow-hidden transition-opacity hover:opacity-90 ${
                            slot.checked ? 'bg-slate-400' : 'bg-teal-700'
                          }`}
                        >
                          <span className="truncate">
                            {minToTime(slot.machineStartMin!)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
