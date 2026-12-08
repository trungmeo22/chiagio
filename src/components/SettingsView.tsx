import {
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Machine,
  Procedure,
  ProcedureStaffRequirement,
  StaffMember,
  StaffRole,
  STAFF_ROLE_LABELS,
} from '../types';
import { createId } from '../utils/time';

interface SettingsViewProps {
  procedures: Procedure[];
  machines: Machine[];
  staff: StaffMember[];
  onSaveProcedure: (procedure: Procedure) => void;
  onDeleteProcedure: (procedureId: string) => void;
  onSaveMachine: (machine: Machine) => void;
  onDeleteMachine: (machineId: string) => void;
  onExportJson: () => string;
  onImportJson: (raw: string) => boolean;
  onResetAll: () => void;
}

export function SettingsView({
  procedures,
  machines,
  staff,
  onSaveProcedure,
  onDeleteProcedure,
  onSaveMachine,
  onDeleteMachine,
  onExportJson,
  onImportJson,
  onResetAll,
}: SettingsViewProps) {
  const [subTab, setSubTab] = useState<'procedures' | 'machines' | 'backup'>('procedures');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Procedure editor state
  const [editingProc, setEditingProc] = useState<Procedure | null>(null);

  // Machine editor state
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);

  const machineMap = new Map(machines.map((m) => [m.id, m]));
  const staffMap = new Map(staff.map((s) => [s.id, s]));

  const flashNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  };

  // ---- Procedure Form handlers ----
  const startNewProcedure = () => {
    setEditingProc({
      id: createId('proc'),
      code: '',
      name: '',
      staffRequirements: [
        {
          id: createId('req'),
          role: 'bac_si',
          count: 1,
          durationMinutes: 15,
          allowedStaffIds: [],
        },
      ],
      machineIds: [],
      machineDurationMinutes: 15,
      bufferMinutes: 0,
    });
  };

  const startEditProcedure = (proc: Procedure) => {
    setEditingProc({
      ...proc,
      staffRequirements: proc.staffRequirements.map((r) => ({
        ...r,
        allowedStaffIds: r.allowedStaffIds ? [...r.allowedStaffIds] : [],
      })),
      machineIds: [...proc.machineIds],
    });
  };

  const handleSaveProcSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProc || !editingProc.name.trim()) return;
    if (editingProc.staffRequirements.length === 0) {
      flashNotice('err', 'Cần tối thiểu 1 nhóm nhân sự thực hiện cho kỹ thuật này.');
      return;
    }
    for (const req of editingProc.staffRequirements) {
      if (
        req.allowedStaffIds &&
        req.allowedStaffIds.length > 0 &&
        req.allowedStaffIds.length < req.count
      ) {
        flashNotice(
          'err',
          `Nhóm ${STAFF_ROLE_LABELS[req.role]} cần ${req.count} người nhưng mới chỉ định ${req.allowedStaffIds.length} nhân sự.`
        );
        return;
      }
    }
    onSaveProcedure({
      ...editingProc,
      name: editingProc.name.trim(),
      code: editingProc.code.trim() || `KT-${procedures.length + 1}`,
      machineDurationMinutes:
        editingProc.machineIds.length > 0
          ? Math.max(1, editingProc.machineDurationMinutes)
          : 0,
      bufferMinutes: Math.max(0, editingProc.bufferMinutes),
    });
    setEditingProc(null);
    flashNotice('ok', 'Đã lưu cấu hình kỹ thuật.');
  };

  const updateProcReq = (
    reqId: string,
    patch: Partial<ProcedureStaffRequirement>
  ) => {
    if (!editingProc) return;
    setEditingProc({
      ...editingProc,
      staffRequirements: editingProc.staffRequirements.map((r) =>
        r.id === reqId ? { ...r, ...patch } : r
      ),
    });
  };

  // ---- Machine Form handlers ----
  const startNewMachine = () => {
    setEditingMachine({
      id: createId('mc'),
      code: '',
      name: '',
      room: '',
      maxCapacity: 4,
      capacityWindowMinutes: 60,
      active: true,
    });
  };

  const startEditMachine = (machine: Machine) => {
    setEditingMachine({ ...machine });
  };

  const handleSaveMachineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMachine || !editingMachine.name.trim()) return;
    onSaveMachine({
      ...editingMachine,
      name: editingMachine.name.trim(),
      code: editingMachine.code.trim() || `M-${machines.length + 1}`,
      room: editingMachine.room.trim() || 'Chưa gán phòng',
      maxCapacity: Math.max(1, editingMachine.maxCapacity),
      capacityWindowMinutes: Math.max(1, editingMachine.capacityWindowMinutes),
    });
    setEditingMachine(null);
    flashNotice('ok', 'Đã lưu cấu hình máy móc và công suất.');
  };

  // ---- Backup handlers ----
  const handleDownloadBackup = () => {
    const json = onExportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medslot-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashNotice('ok', 'Đã tải xuống tệp sao lưu JSON.');
  };

  const handleUploadBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportJson(String(reader.result ?? ''));
      if (ok) {
        flashNotice('ok', 'Đã khôi phục dữ liệu thành công.');
      } else {
        flashNotice('err', 'Tệp JSON không hợp lệ hoặc sai định dạng MedSlot.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Top sub-tabs & contextual primary button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => {
              setSubTab('procedures');
              setEditingMachine(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'procedures'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Danh mục kỹ thuật ({procedures.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('machines');
              setEditingProc(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'machines'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Máy móc & Công suất ({machines.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('backup');
              setEditingProc(null);
              setEditingMachine(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'backup'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sao lưu & Khôi phục
          </button>
        </div>

        <div className="flex items-center gap-3">
          {notice && (
            <span
              className={`text-xs font-medium ${
                notice.type === 'ok' ? 'text-teal-700' : 'text-red-600'
              }`}
            >
              {notice.text}
            </span>
          )}
          {subTab === 'procedures' && (
            <button
              type="button"
              onClick={startNewProcedure}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tạo kỹ thuật mới</span>
            </button>
          )}
          {subTab === 'machines' && (
            <button
              type="button"
              onClick={startNewMachine}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm máy mới</span>
            </button>
          )}
        </div>
      </div>

      {/* SUB-TAB 1: PROCEDURES */}
      {subTab === 'procedures' && (
        <div className="space-y-5">
          {editingProc && (
            <form
              onSubmit={handleSaveProcSubmit}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">
                  {procedures.some((p) => p.id === editingProc.id)
                    ? 'Chỉnh sửa định mức kỹ thuật'
                    : 'Tạo kỹ thuật / thủ thuật mới'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingProc(null)}
                  aria-label="Đóng biểu mẫu kỹ thuật"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tên kỹ thuật / thủ thuật
                  </label>
                  <input
                    type="text"
                    required
                    value={editingProc.name}
                    onChange={(e) =>
                      setEditingProc({ ...editingProc, name: e.target.value })
                    }
                    placeholder="VD: Siêu âm tuyến giáp"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mã kỹ thuật
                  </label>
                  <input
                    type="text"
                    value={editingProc.code}
                    onChange={(e) =>
                      setEditingProc({ ...editingProc, code: e.target.value })
                    }
                    placeholder="VD: KT-SA02"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Thời gian nghỉ đệm (phút)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={editingProc.bufferMinutes}
                    onChange={(e) =>
                      setEditingProc({
                        ...editingProc,
                        bufferMinutes: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Staff Requirements per role with individual duration */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Định mức nhân sự tham gia & thời gian thực hiện riêng
                    </div>
                    <div className="text-xs text-slate-500">
                      Mỗi nhóm nhân sự có thể có số lượng và thời gian bận khác nhau trong cùng một ca.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingProc({
                        ...editingProc,
                        staffRequirements: [
                          ...editingProc.staffRequirements,
                          {
                            id: createId('req'),
                            role: 'dieu_duong',
                            count: 1,
                            durationMinutes: 15,
                          },
                        ],
                      })
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm vai trò</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {editingProc.staffRequirements.map((req) => {
                    const roleStaff = staff.filter((s) => s.active && s.role === req.role);
                    const selectedIds = req.allowedStaffIds ?? [];
                    const isRestricted = selectedIds.length > 0;
                    const underSelected = isRestricted && selectedIds.length < req.count;

                    return (
                      <div
                        key={req.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 space-y-3"
                      >
                        <div className="grid grid-cols-12 gap-2.5 items-center">
                          <div className="col-span-5 sm:col-span-5">
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Loại nhân sự
                            </label>
                            <select
                              value={req.role}
                              onChange={(e) =>
                                updateProcReq(req.id, {
                                  role: e.target.value as StaffRole,
                                  allowedStaffIds: [],
                                })
                              }
                              className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                            >
                              <option value="bac_si">Bác sĩ</option>
                              <option value="dieu_duong">Điều dưỡng</option>
                              <option value="ky_thuat_vien">Kỹ thuật viên</option>
                            </select>
                          </div>

                          <div className="col-span-3 sm:col-span-3">
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Số lượng
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={10}
                              value={req.count}
                              onChange={(e) =>
                                updateProcReq(req.id, {
                                  count: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-mono tabular-nums text-slate-900"
                            />
                          </div>

                          <div className="col-span-3 sm:col-span-3">
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Thời gian (phút)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={240}
                              value={req.durationMinutes}
                              onChange={(e) =>
                                updateProcReq(req.id, {
                                  durationMinutes: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-mono tabular-nums text-slate-900"
                            />
                          </div>

                          <div className="col-span-1 flex justify-end pt-4">
                            {editingProc.staffRequirements.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingProc({
                                    ...editingProc,
                                    staffRequirements: editingProc.staffRequirements.filter(
                                      (r) => r.id !== req.id
                                    ),
                                  })
                                }
                                aria-label="Xóa nhóm nhân sự"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Qualified staff picker for this role & procedure */}
                        <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11px] text-slate-600">
                              <span className="font-medium text-slate-800">
                                Nhân sự được phép thực hiện:
                              </span>{' '}
                              {isRestricted
                                ? `Chỉ định ${selectedIds.length}/${roleStaff.length} ${STAFF_ROLE_LABELS[req.role]}`
                                : `Mọi ${STAFF_ROLE_LABELS[req.role]} (${roleStaff.length}) — tích để giới hạn`}
                            </div>
                            {roleStaff.length > 0 && (
                              <div className="flex items-center gap-2 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateProcReq(req.id, {
                                      allowedStaffIds: roleStaff.map((s) => s.id),
                                    })
                                  }
                                  className="text-teal-700 hover:underline font-medium"
                                >
                                  Chọn tất cả
                                </button>
                                {isRestricted && (
                                  <>
                                    <span className="text-slate-300">·</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateProcReq(req.id, { allowedStaffIds: [] })
                                      }
                                      className="text-slate-500 hover:text-slate-800 hover:underline"
                                    >
                                      Bỏ giới hạn
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          {roleStaff.length === 0 ? (
                            <p className="text-xs text-slate-400">
                              Chưa có nhân sự đang công tác thuộc nhóm {STAFF_ROLE_LABELS[req.role]}.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                              {roleStaff.map((member) => {
                                const checked = selectedIds.includes(member.id);
                                return (
                                  <label
                                    key={member.id}
                                    className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                                      checked
                                        ? 'border-teal-600 bg-teal-50/70 text-teal-950 font-medium'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        const nextIds = checked
                                          ? selectedIds.filter((id) => id !== member.id)
                                          : [...selectedIds, member.id];
                                        updateProcReq(req.id, { allowedStaffIds: nextIds });
                                      }}
                                      className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                                    />
                                    <span className="truncate">{member.name}</span>
                                    <span className="ml-auto font-mono text-[10px] text-slate-400 shrink-0">
                                      {member.code}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {underSelected && (
                            <div className="text-xs font-medium text-amber-800">
                              Lưu ý: Định mức cần {req.count} {STAFF_ROLE_LABELS[req.role]}, bạn mới chọn {selectedIds.length} người.
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Machine Assignment */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Máy móc thực hiện (chọn 1 hoặc nhiều máy tương thích)
                    </div>
                    <div className="text-xs text-slate-500">
                      Bỏ chọn toàn bộ nếu thủ thuật này thực hiện thủ công, không dùng máy.
                    </div>
                  </div>
                  {editingProc.machineIds.length > 0 && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-slate-600 whitespace-nowrap">
                        Thời gian chiếm máy:
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={editingProc.machineDurationMinutes}
                        onChange={(e) =>
                          setEditingProc({
                            ...editingProc,
                            machineDurationMinutes: Math.max(
                              1,
                              Number(e.target.value) || 1
                            ),
                          })
                        }
                        className="h-9 w-20 rounded-lg border border-slate-200 px-2.5 text-xs font-mono tabular-nums text-slate-900"
                      />
                      <span className="text-xs text-slate-500">phút</span>
                    </div>
                  )}
                </div>

                {machines.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Chưa có máy móc nào. Bạn có thể thêm máy ở thẻ "Máy móc & Công suất".
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {machines.map((m) => {
                      const checked = editingProc.machineIds.includes(m.id);
                      return (
                        <label
                          key={m.id}
                          className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-teal-600 bg-teal-50/50'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const nextIds = checked
                                ? editingProc.machineIds.filter((id) => id !== m.id)
                                : [...editingProc.machineIds, m.id];
                              setEditingProc({
                                ...editingProc,
                                machineIds: nextIds,
                                machineDurationMinutes:
                                  nextIds.length > 0 && editingProc.machineDurationMinutes === 0
                                    ? 15
                                    : editingProc.machineDurationMinutes,
                              });
                            }}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {m.name}
                            </div>
                            <div className="text-slate-500 mt-0.5 font-mono tabular-nums">
                              {m.room} · Tối đa {m.maxCapacity}/{m.capacityWindowMinutes}p
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingProc(null)}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800"
                >
                  Lưu kỹ thuật
                </button>
              </div>
            </form>
          )}

          {/* Procedures Table */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {procedures.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-800">
                  Chưa có kỹ thuật nào được cài đặt
                </p>
                <button
                  type="button"
                  onClick={startNewProcedure}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tạo kỹ thuật đầu tiên</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 pl-5 pr-3">Kỹ thuật</th>
                      <th className="py-3 px-3">Định mức nhân sự & thời gian</th>
                      <th className="py-3 px-3">Máy móc & thời gian máy</th>
                      <th className="py-3 px-3 text-right">Đệm</th>
                      <th className="py-3 pl-3 pr-5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {procedures.map((proc) => (
                      <tr key={proc.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 pl-5 pr-3 align-top">
                          <div className="font-medium text-slate-900">{proc.name}</div>
                          <div className="text-xs font-mono text-slate-400 mt-0.5">
                            {proc.code}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="space-y-1.5 text-xs text-slate-700">
                            {proc.staffRequirements.map((r) => {
                              const assignedNames =
                                r.allowedStaffIds && r.allowedStaffIds.length > 0
                                  ? r.allowedStaffIds
                                      .map((id) => staffMap.get(id)?.name)
                                      .filter(Boolean)
                                  : null;
                              return (
                                <div key={r.id}>
                                  <div>
                                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                                      {r.count}
                                    </span>{' '}
                                    {STAFF_ROLE_LABELS[r.role]}
                                    <span aria-hidden="true" className="text-slate-300">
                                      {' '}
                                      ·{' '}
                                    </span>
                                    <span className="font-mono tabular-nums text-slate-500">
                                      {r.durationMinutes} phút
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {assignedNames && assignedNames.length > 0
                                      ? assignedNames.join(', ')
                                      : `Mọi ${STAFF_ROLE_LABELS[r.role]} đang trực`}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-xs">
                          {proc.machineIds.length === 0 ? (
                            <span className="text-slate-400">Không dùng máy</span>
                          ) : (
                            <div className="space-y-1">
                              <div className="text-slate-800 font-medium">
                                {proc.machineIds
                                  .map((id) => machineMap.get(id)?.name ?? 'Máy đã xóa')
                                  .join(', ')}
                              </div>
                              <div className="font-mono tabular-nums text-slate-500">
                                Chiếm máy {proc.machineDurationMinutes} phút/ca
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-xs text-slate-600">
                          {proc.bufferMinutes}p
                        </td>
                        <td className="py-3 pl-3 pr-5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditProcedure(proc)}
                              aria-label={`Chỉnh sửa ${proc.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteProcedure(proc.id)}
                              aria-label={`Xóa ${proc.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 2: MACHINES & CAPACITY */}
      {subTab === 'machines' && (
        <div className="space-y-5">
          {editingMachine && (
            <form
              onSubmit={handleSaveMachineSubmit}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">
                  {machines.some((m) => m.id === editingMachine.id)
                    ? 'Chỉnh sửa máy móc & công suất'
                    : 'Thêm máy móc mới'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingMachine(null)}
                  aria-label="Đóng biểu mẫu máy"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tên máy / thiết bị
                  </label>
                  <input
                    type="text"
                    required
                    value={editingMachine.name}
                    onChange={(e) =>
                      setEditingMachine({ ...editingMachine, name: e.target.value })
                    }
                    placeholder="VD: Máy Siêu âm Voluson #2"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mã máy
                  </label>
                  <input
                    type="text"
                    value={editingMachine.code}
                    onChange={(e) =>
                      setEditingMachine({ ...editingMachine, code: e.target.value })
                    }
                    placeholder="VD: SA-02"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phòng thực hiện
                  </label>
                  <input
                    type="text"
                    value={editingMachine.room}
                    onChange={(e) =>
                      setEditingMachine({ ...editingMachine, room: e.target.value })
                    }
                    placeholder="VD: Phòng 103"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Công suất tối đa (số ca)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={editingMachine.maxCapacity}
                    onChange={(e) =>
                      setEditingMachine({
                        ...editingMachine,
                        maxCapacity: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Trong khung thời gian (phút)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={editingMachine.capacityWindowMinutes}
                    onChange={(e) =>
                      setEditingMachine({
                        ...editingMachine,
                        capacityWindowMinutes: Math.max(5, Number(e.target.value) || 60),
                      })
                    }
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-5 flex flex-wrap items-center gap-1.5 pb-0.5">
                  <span className="text-xs text-slate-500 mr-1">Chọn nhanh:</span>
                  {[
                    { label: '60p (1 giờ)', mins: 60 },
                    { label: '240p (1 buổi)', mins: 240 },
                    { label: '480p (1 ngày)', mins: 480 },
                  ].map((p) => (
                    <button
                      key={p.mins}
                      type="button"
                      onClick={() =>
                        setEditingMachine({
                          ...editingMachine,
                          capacityWindowMinutes: p.mins,
                        })
                      }
                      className={`h-8 px-2.5 rounded-md border text-xs transition-colors ${
                        editingMachine.capacityWindowMinutes === p.mins
                          ? 'border-teal-600 bg-teal-50 text-teal-800 font-medium'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingMachine.active}
                    onChange={(e) =>
                      setEditingMachine({ ...editingMachine, active: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  <span>Đang hoạt động (cho phép phân bổ mốc giờ)</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingMachine(null)}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800"
                  >
                    Lưu máy
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Machines Table */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {machines.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-800">
                  Chưa có máy móc nào được khai báo
                </p>
                <button
                  type="button"
                  onClick={startNewMachine}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm máy đầu tiên</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 pl-5 pr-3">Máy / Thiết bị</th>
                      <th className="py-3 px-3">Phòng</th>
                      <th className="py-3 px-3">Công suất tối đa quy định</th>
                      <th className="py-3 px-3">Trạng thái</th>
                      <th className="py-3 pl-3 pr-5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {machines.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 pl-5 pr-3">
                          <div className="font-medium text-slate-900">{m.name}</div>
                          <div className="text-xs font-mono text-slate-400 mt-0.5">
                            {m.code}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700">{m.room}</td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-800">
                          Tối đa <strong>{m.maxCapacity}</strong> ca /{' '}
                          <strong>{m.capacityWindowMinutes}</strong> phút
                        </td>
                        <td className="py-3 px-3 text-xs">
                          <span
                            className={
                              m.active
                                ? 'text-emerald-700 font-medium'
                                : 'text-amber-700 font-medium'
                            }
                          >
                            {m.active ? 'Đang hoạt động' : 'Bảo trì / Tạm ngưng'}
                          </span>
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditMachine(m)}
                              aria-label={`Chỉnh sửa ${m.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMachine(m.id)}
                              aria-label={`Xóa ${m.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 3: BACKUP & RESTORE */}
      {subTab === 'backup' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Đồng bộ Firebase & sao lưu dự phòng
            </h3>
            <p className="mt-1 text-xs text-slate-500 max-w-2xl">
              Toàn bộ danh mục kỹ thuật, máy móc, lịch trực nhân sự và trạng thái tích mốc giờ được lưu đồng bộ theo thời gian thực trên cơ sở dữ liệu Firestore riêng biệt (<span className="font-mono text-slate-700">medslot-db</span>), tách biệt hoàn toàn với các ứng dụng khác trong cùng dự án Firebase. Bạn vẫn có thể xuất hoặc khôi phục bản sao lưu JSON bất kỳ lúc nào.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 transition-colors"
            >
              <Download className="h-4 w-4" />
              <span>Xuất file sao lưu (.json)</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleUploadBackup}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Upload className="h-4 w-4" />
              <span>Nhập từ file sao lưu</span>
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Xóa toàn bộ dữ liệu</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs">
                <span className="text-red-800 font-medium">
                  Xóa trắng toàn bộ nhân sự, máy móc, kỹ thuật và lịch?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                    flashNotice('ok', 'Đã xóa trắng toàn bộ dữ liệu.');
                  }}
                  className="font-semibold text-red-700 hover:underline"
                >
                  Xác nhận
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-slate-600 hover:underline"
                >
                  Hủy
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
