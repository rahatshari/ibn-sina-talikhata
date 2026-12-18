import { CalendarDays, Check, Hash, Type } from 'lucide-react';
import { APP_FONT_OPTIONS, type AppFontId } from '../utils/fontPreferences';
import type { KpiPeriodMode } from '../utils/ledger';
import type { NumeralMode } from '../utils/numberFormat';
import { ModalShell } from './Modals';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  periodMode: KpiPeriodMode;
  onSelectPeriodMode: (mode: KpiPeriodMode) => void;
  numeralMode: NumeralMode;
  onSelectNumeralMode: (mode: NumeralMode) => void;
  selectedFontId: AppFontId;
  onSelectFont: (fontId: AppFontId) => void;
}

export function SettingsModal({
  open,
  onClose,
  periodMode,
  onSelectPeriodMode,
  numeralMode,
  onSelectNumeralMode,
  selectedFontId,
  onSelectFont,
}: SettingsModalProps) {
  return (
    <ModalShell open={open} onClose={onClose} title="সেটিংস" maxWidthClass="max-w-md">
      <div className="space-y-5">
        {/* Dashboard calculation period */}
        <section data-testid="menu-kpi-period-section">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#404943]">
            <CalendarDays className="h-4 w-4 text-[#006B47]" />
            <span>ড্যাশবোর্ড হিসাবের ধরন</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'all' as const,
                  label: 'সর্বমোট হিসাব',
                  desc: 'শুরু থেকে মোট',
                },
                {
                  id: 'monthly' as const,
                  label: 'মাসিক হিসাব',
                  desc: 'চলতি মাসের',
                },
              ] as const
            ).map((option) => {
              const active = periodMode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`menu-kpi-mode-${option.id}`}
                  onClick={() => onSelectPeriodMode(option.id)}
                  className={`flex flex-col items-start rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#006B47] bg-[#CBEAD6] text-[#002114]'
                      : 'border-[#DCE7DF] bg-[#F5FAF6] text-[#171D19] hover:bg-[#ECF3ED]'
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1 text-[14.5px] font-bold">
                    <span>{option.label}</span>
                    {active && <Check className="h-4 w-4 text-[#006B47] shrink-0" />}
                  </span>
                  <span className="mt-0.5 text-xs text-[#404943]">{option.desc}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="border-t border-[#ECF3ED]" />

        {/* Numeral language */}
        <section data-testid="menu-numeral-mode-section">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#404943]">
            <Hash className="h-4 w-4 text-[#006B47]" />
            <span>সংখ্যার ভাষা</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'en' as NumeralMode,
                  label: 'ইংরেজি (0, 1, 2)',
                  sample: '৳1,250 · 24 বক্স',
                },
                {
                  id: 'bn' as NumeralMode,
                  label: 'বাংলা (০, ১, ২)',
                  sample: '৳১,২৫০ · ২৪ বক্স',
                },
              ] as const
            ).map((option) => {
              const active = numeralMode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`menu-numeral-mode-${option.id}`}
                  onClick={() => onSelectNumeralMode(option.id)}
                  className={`flex flex-col items-start rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#006B47] bg-[#CBEAD6] text-[#002114]'
                      : 'border-[#DCE7DF] bg-[#F5FAF6] text-[#171D19] hover:bg-[#ECF3ED]'
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1 text-[14px] font-bold">
                    <span className="truncate">{option.label}</span>
                    {active && <Check className="h-4 w-4 text-[#006B47] shrink-0" />}
                  </span>
                  <span className="mt-0.5 text-xs font-mono-num text-[#404943]">{option.sample}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="border-t border-[#ECF3ED]" />

        {/* Font selector */}
        <section>
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#404943]">
            <Type className="h-4 w-4 text-[#006B47]" />
            <span>লেখার ফন্ট</span>
          </div>
          <div className="divide-y divide-[#ECF3ED] overflow-hidden rounded-2xl border border-[#DCE7DF]">
            {APP_FONT_OPTIONS.map((font) => {
              const active = selectedFontId === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSelectFont(font.id)}
                  style={{ fontFamily: font.fontFamily }}
                  className={`flex w-full min-h-[46px] items-center justify-between px-4 py-2.5 text-[15px] transition-colors ${
                    active
                      ? 'bg-[#CBEAD6]/80 font-bold text-[#002114]'
                      : 'bg-white text-[#171D19] hover:bg-[#F5FAF6]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span>{font.label}</span>
                    <span className="text-xs text-[#404943]">({font.sample})</span>
                  </span>
                  {active && <Check className="h-4 w-4 text-[#006B47] shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </ModalShell>
  );
}
