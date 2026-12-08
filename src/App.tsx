import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DailySlotsView } from './components/DailySlotsView';
import { MobileHeaderMenu } from './components/MobileHeaderMenu';
import { SettingsView } from './components/SettingsView';
import { StaffCalendarView } from './components/StaffCalendarView';
import { TimelineMatrixView } from './components/TimelineMatrixView';
import { useAppStore } from './hooks/useAppStore';
import { ActiveTab } from './types';
import { auditDayConflicts } from './utils/scheduler';
import { formatShortDateVi, getTodayDateStr } from './utils/time';

export default function App() {
  const store = useAppStore();
  const [activeTab, setActiveTab] = useState<ActiveTab>('slots');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateStr());
  const [allocatorOpen, setAllocatorOpen] = useState<boolean>(false);

  const roster = store.getRosterForDate(selectedDate);
  const slots = store.getSlotsForDate(selectedDate);

  const conflicts = useMemo(
    () => auditDayConflicts(slots, roster, store.state.machines, store.state.procedures),
    [slots, roster, store.state.machines, store.state.procedures]
  );

  const checkedCount = useMemo(
    () => slots.filter((s) => s.checked).length,
    [slots]
  );

  const handleOpenAllocatorFromHeader = () => {
    setActiveTab('slots');
    setAllocatorOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Unified Sticky Top Bar with Expandable #412 Navigation Menu (Desktop + Mobile) */}
      <header className="sticky top-0 z-30 bg-slate-50/90 backdrop-blur-xs border-b border-slate-200/80">
        <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
          <MobileHeaderMenu
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            selectedDate={selectedDate}
            onOpenAllocator={handleOpenAllocatorFromHeader}
          />

          <div className="hidden lg:flex items-center gap-5 shrink-0">
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="font-mono tabular-nums font-medium text-slate-700">
                {formatShortDateVi(selectedDate)}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                Trực:{' '}
                <strong className="font-mono tabular-nums text-slate-800">
                  {roster.length}
                </strong>{' '}
                NS
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                Đã lấy:{' '}
                <strong className="font-mono tabular-nums text-teal-700">
                  {checkedCount}/{slots.length}
                </strong>{' '}
                mốc
              </span>
            </div>

            <button
              type="button"
              onClick={handleOpenAllocatorFromHeader}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Chia thêm giờ</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {store.loading && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600"
            >
              Đang tải dữ liệu lịch thủ thuật từ Firebase...
            </div>
          )}
          {store.syncError && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900"
            >
              {store.syncError}
            </div>
          )}

          {activeTab === 'slots' && (
            <DailySlotsView
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              slots={slots}
              conflicts={conflicts}
              procedures={store.state.procedures}
              machines={store.state.machines}
              staff={store.state.staff}
              roster={roster}
              openProcedureTabIds={store.openProcedureTabIds}
              onOpenProcedureTab={store.openProcedureTab}
              onCloseProcedureTab={store.closeProcedureTab}
              onOpenAllProcedureTabs={store.openAllProcedureTabs}
              allocatorOpen={allocatorOpen}
              onSetAllocatorOpen={setAllocatorOpen}
              onAllocate={store.allocateProcedure}
              onToggleChecked={(slotId) => store.toggleSlotChecked(selectedDate, slotId)}
              onCheckUpTo={(slotId, procId) =>
                store.checkUpToSlot(selectedDate, slotId, procId)
              }
              onDeleteSlot={(slotId) => store.deleteSlot(selectedDate, slotId)}
              onClearUnchecked={(procId) =>
                store.clearUncheckedSlots(selectedDate, procId)
              }
              onClearAll={(procId) =>
                store.clearAllSlotsForDate(selectedDate, procId)
              }
              onResetChecked={(procId) =>
                store.resetCheckedForDate(selectedDate, procId)
              }
              onGoToCalendar={() => setActiveTab('calendar')}
              onGoToSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'calendar' && (
            <StaffCalendarView
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              staff={store.state.staff}
              procedures={store.state.procedures}
              dailyRosters={store.state.dailyRosters}
              dailySlots={store.state.dailySlots}
              getRosterForDate={store.getRosterForDate}
              isCustomRoster={store.isCustomRoster}
              onToggleStaffInDay={store.toggleStaffInDayRoster}
              onUpdateStaffWindows={store.updateStaffWindowsForDate}
              onCopyToNextDays={store.copyRosterToNextDays}
              onResetDayToDefault={store.resetDayRosterToDefault}
              onSaveStaffMember={store.saveStaffMember}
              onDeleteStaffMember={store.deleteStaffMember}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              procedures={store.state.procedures}
              machines={store.state.machines}
              staff={store.state.staff}
              onSaveProcedure={store.saveProcedure}
              onDeleteProcedure={store.deleteProcedure}
              onSaveMachine={store.saveMachine}
              onDeleteMachine={store.deleteMachine}
              onExportJson={store.exportJson}
              onImportJson={store.importJson}
              onResetAll={store.resetAllData}
            />
          )}

          {activeTab === 'timeline' && (
            <TimelineMatrixView
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              slots={slots}
              roster={roster}
              staff={store.state.staff}
              machines={store.state.machines}
              onToggleChecked={(slotId) => store.toggleSlotChecked(selectedDate, slotId)}
            />
          )}
      </main>
    </div>
  );
}
