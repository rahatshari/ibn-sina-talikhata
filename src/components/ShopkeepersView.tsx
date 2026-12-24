import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Pencil,
  Plus,
  Printer,
  Search,
  Share2,
  UserPlus,
} from 'lucide-react';
import { AppUpdater, isNativeAndroid } from '../plugins/nativeBridge';
import type { PaymentRecord, SaleRecord, Shopkeeper } from '../types/tally';
import { computeShopSummary, formatBDT, formatCount, formatDateTimeBn } from '../utils/ledger';
import { useNumeralMode } from '../utils/NumeralContext';
import {
  buildShopLedgerRows,
  buildShopStatementFileName,
  buildShopStatementHtml,
  filterShopStatement,
  printHtmlInBrowser,
  renderShopStatementPng,
  STATEMENT_PERIOD_OPTIONS,
  type StatementPeriodKey,
} from '../utils/receiptGenerator';
import { ModalShell } from './Modals';

interface ShopkeepersViewProps {
  shops: Shopkeeper[];
  sales: SaleRecord[];
  payments: PaymentRecord[];
  selectedLedgerShop: Shopkeeper | null;
  onSelectLedgerShop: (shop: Shopkeeper | null) => void;
  onRequestAddShop: () => void;
  onRequestEditShop: (shop: Shopkeeper) => void;
  onStartNewSale: (shopId: string) => void;
  onCollectDue: (shop: Shopkeeper, currentDue: number) => void;
  onOpenSaleDetail: (sale: SaleRecord) => void;
  onOpenPaymentReceipt: (payment: PaymentRecord) => void;
  onEditSale: (sale: SaleRecord) => void;
  onEditPayment: (payment: PaymentRecord) => void;
}

export function ShopkeepersView({
  shops,
  sales,
  payments,
  selectedLedgerShop,
  onSelectLedgerShop,
  onRequestAddShop,
  onRequestEditShop,
  onStartNewSale,
  onCollectDue,
  onOpenSaleDetail,
  onOpenPaymentReceipt,
  onEditSale,
  onEditPayment,
}: ShopkeepersViewProps) {
  const { numeralMode } = useNumeralMode();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'due' | 'paid'>('all');
  const [ledgerTab, setLedgerTab] = useState<'statement' | 'timeline'>('statement');
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [sharePeriod, setSharePeriod] = useState<StatementPeriodKey>('30d');
  const [shareBusy, setShareBusy] = useState<'png' | 'pdf' | 'print' | null>(null);
  const [shareNotice, setShareNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!shareModalOpen) return;
    const handleBack = (e: Event) => {
      e.preventDefault();
      setShareModalOpen(false);
    };
    window.addEventListener('talikhata:back', handleBack);
    return () => window.removeEventListener('talikhata:back', handleBack);
  }, [shareModalOpen]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops
      .map((shop) => ({
        shop,
        summary: computeShopSummary(shop.id, sales, payments),
      }))
      .filter(({ shop, summary }) => {
        if (filter === 'due' && summary.totalDue <= 0) return false;
        if (filter === 'paid' && summary.totalDue > 0) return false;
        if (!q) return true;
        return (
          shop.shopName.toLowerCase().includes(q) ||
          shop.ownerName.toLowerCase().includes(q) ||
          shop.area.toLowerCase().includes(q) ||
          shop.phone.includes(q)
        );
      })
      .sort((a, b) => b.summary.totalDue - a.summary.totalDue);
  }, [shops, sales, payments, search, filter]);

  const liveLedgerShop = useMemo(() => {
    if (!selectedLedgerShop) return null;
    return shops.find((s) => s.id === selectedLedgerShop.id) ?? selectedLedgerShop;
  }, [selectedLedgerShop, shops]);

  useEffect(() => {
    if (liveLedgerShop) {
      setShareNotice(null);
      setShareModalOpen(false);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [liveLedgerShop?.id]);

  const activeShopSummary = liveLedgerShop
    ? computeShopSummary(liveLedgerShop.id, sales, payments)
    : null;

  const activeShopTimeline = useMemo(() => {
    if (!liveLedgerShop) return [];
    const shopSales = sales
      .filter((s) => s.shopId === liveLedgerShop.id)
      .map((s) => ({
        kind: 'sale' as const,
        id: s.id,
        date: s.date,
        code: s.invoiceNo,
        sale: s,
        payment: null,
      }));
    const shopPayments = payments
      .filter((p) => p.shopId === liveLedgerShop.id)
      .map((p) => ({
        kind: 'payment' as const,
        id: p.id,
        date: p.date,
        code: p.receiptNo,
        sale: null,
        payment: p,
      }));
    return [...shopSales, ...shopPayments].sort((a, b) => b.date.localeCompare(a.date));
  }, [liveLedgerShop, sales, payments]);

  const activeShopStatementRows = useMemo(() => {
    if (!liveLedgerShop) return [];
    return buildShopLedgerRows(liveLedgerShop.id, sales, payments);
  }, [liveLedgerShop, sales, payments]);

  const shareStatementPreview = useMemo(() => {
    if (!liveLedgerShop) return null;
    return filterShopStatement(liveLedgerShop.id, sales, payments, sharePeriod);
  }, [liveLedgerShop, sales, payments, sharePeriod]);

  const handleShareStatementPng = async (shop: Shopkeeper) => {
    setShareBusy('png');
    setShareNotice(null);
    try {
      const { blob, base64, fileName } = await renderShopStatementPng(
        shop,
        sales,
        payments,
        sharePeriod,
      );
      if (isNativeAndroid()) {
        await AppUpdater.shareFile({
          base64Data: base64,
          fileName,
          mimeType: 'image/png',
          title: `রিপোর্ট শেয়ার — ${shop.shopName}`,
        });
        setShareNotice({ type: 'ok', text: 'রিপোর্টের ছবি শেয়ার অপশন খোলা হয়েছে।' });
        return;
      }

      const file = new File([blob], fileName, { type: 'image/png' });
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `লেনদেন রিপোর্ট — ${shop.shopName}`,
          });
          setShareNotice({ type: 'ok', text: 'রিপোর্টের ছবি শেয়ার করা হয়েছে।' });
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setShareNotice({ type: 'ok', text: `রিপোর্টের ছবি ডাউনলোড হয়েছে (${fileName})।` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('abort') && !msg.toLowerCase().includes('cancel')) {
        setShareNotice({ type: 'err', text: msg || 'রিপোর্টের ছবি তৈরি করা যায়নি।' });
      }
    } finally {
      setShareBusy(null);
    }
  };

  const handleShareStatementPdf = async (shop: Shopkeeper) => {
    setShareBusy('pdf');
    setShareNotice(null);
    const html = buildShopStatementHtml(shop, sales, payments, sharePeriod);
    const fileName = buildShopStatementFileName(shop, sharePeriod, 'pdf');
    try {
      if (isNativeAndroid()) {
        await AppUpdater.shareHtmlAsPdf({
          html,
          fileName,
          title: `রিপোর্ট PDF শেয়ার — ${shop.shopName}`,
        });
        setShareNotice({ type: 'ok', text: 'PDF ফাইল শেয়ার অপশন খোলা হয়েছে।' });
      } else {
        printHtmlInBrowser(html);
        setShareNotice({ type: 'ok', text: 'ব্রাউজারের প্রিন্ট / Save as PDF মেনু খোলা হয়েছে।' });
      }
    } catch (err) {
      setShareNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।',
      });
    } finally {
      setShareBusy(null);
    }
  };

  const handlePrintShopStatement = async (shop: Shopkeeper) => {
    setShareBusy('print');
    setShareNotice(null);
    const html = buildShopStatementHtml(shop, sales, payments, sharePeriod);
    try {
      if (isNativeAndroid()) {
        await AppUpdater.printHtml({
          html,
          jobName: `IbnSina-Report-${shop.shopName.replace(/\s+/g, '-')}-${sharePeriod}`,
        });
        setShareNotice({ type: 'ok', text: 'অ্যান্ড্রয়েড প্রিন্ট / PDF ডায়ালগ খোলা হয়েছে।' });
      } else {
        printHtmlInBrowser(html);
      }
    } catch {
      setShareNotice({ type: 'err', text: 'রিপোর্ট প্রিন্ট করা যায়নি। আবার চেষ্টা করুন।' });
    } finally {
      setShareBusy(null);
    }
  };

  // Dedicated Full-Page Shopkeeper Detail View (Compact & Elevated)
  if (liveLedgerShop && activeShopSummary) {
    return (
      <div className="space-y-4" data-testid="shop-detail-fullpage">
        {/* Compact Unified Header Card */}
        <div className="rounded-[24px] bg-[#FFFFFF] p-3.5 sm:p-5 shadow-xs ring-1 ring-[#DCE7DF]/80 space-y-3.5">
          {/* Row 1: Back icon + Shop Name + Edit icon */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => onSelectLedgerShop(null)}
                aria-label="সকল দোকানদার"
                className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ECF3ED] text-[#171D19] transition-colors hover:bg-[#D7E7DC]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-2xl font-bold leading-snug tracking-tight text-[#171D19] break-words">
                  {liveLedgerShop.shopName}
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs sm:text-sm text-[#404943]">
                  <span>{liveLedgerShop.ownerName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{liveLedgerShop.area}</span>
                  {liveLedgerShop.phone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {formatCount(liveLedgerShop.phone, numeralMode)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onRequestEditShop(liveLedgerShop)}
              aria-label="এডিট করুন"
              title="এডিট করুন"
              className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ECF3ED] text-[#171D19] transition-colors hover:bg-[#D7E7DC]"
            >
              <Pencil className="h-4 w-4" />
            </button>
          </div>

          {/* Row 2: Compact 3-Column KPI Strip */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-2xl bg-[#F5FAF6] px-3 py-2.5 ring-1 ring-[#DCE7DF]/70 min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-[#404943] truncate">মোট বিল</div>
              <div className="mt-0.5 text-[15px] sm:text-xl font-bold font-mono-num text-[#171D19] truncate">
                {formatBDT(activeShopSummary.totalBilled, numeralMode)}
              </div>
              <div className="text-[11px] text-[#707972] font-mono-num">
                {formatCount(activeShopSummary.totalBoxes, numeralMode)} বক্স
              </div>
            </div>
            <div className="rounded-2xl bg-[#CBEAD6]/60 px-3 py-2.5 min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-[#002114] truncate">মোট জমা</div>
              <div className="mt-0.5 text-[15px] sm:text-xl font-bold font-mono-num text-[#006B47] truncate">
                {formatBDT(activeShopSummary.totalPaid, numeralMode)}
              </div>
              <div className="text-[11px] text-[#002114]/75 font-mono-num">
                {formatCount(activeShopSummary.paymentCount, numeralMode)} আদায়
              </div>
            </div>
            <div
              className={`rounded-2xl px-3 py-2.5 min-w-0 ${
                activeShopSummary.totalDue > 0 ? 'bg-[#FFDAD6]/80' : 'bg-[#E2EDE5]'
              }`}
            >
              <div className="text-[11px] sm:text-xs font-semibold text-[#404943] truncate">বর্তমান বাকি</div>
              <div
                className={`mt-0.5 text-[15px] sm:text-xl font-bold font-mono-num truncate ${
                  activeShopSummary.totalDue > 0 ? 'text-[#BA1A1A]' : 'text-[#006B47]'
                }`}
              >
                {formatBDT(activeShopSummary.totalDue, numeralMode)}
              </div>
              <div className="text-[11px] text-[#404943] font-mono-num">
                {formatCount(activeShopSummary.invoiceCount, numeralMode)} চালান
              </div>
            </div>
          </div>

          {/* Row 3: Single-Row Action Bar */}
          <div className="flex items-center gap-2">
            {activeShopSummary.totalDue > 0 && (
              <button
                type="button"
                onClick={() => onCollectDue(liveLedgerShop, activeShopSummary.totalDue)}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#006B47] px-3 py-2 text-[13px] sm:text-sm font-bold text-white transition-colors hover:bg-[#005739] whitespace-nowrap"
              >
                <Banknote className="h-4 w-4 shrink-0" />
                বাকি আদায়
              </button>
            )}
            <button
              type="button"
              onClick={() => onStartNewSale(liveLedgerShop.id)}
              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-[13px] sm:text-sm font-bold transition-colors whitespace-nowrap ${
                activeShopSummary.totalDue > 0
                  ? 'bg-[#CBEAD6] text-[#002114] hover:bg-[#B4DFC4]'
                  : 'bg-[#006B47] text-white hover:bg-[#005739]'
              }`}
            >
              <Plus className="h-4 w-4 shrink-0" />
              নতুন বিক্রি
            </button>
            <button
              type="button"
              data-testid="shop-share-report-btn"
              onClick={() => {
                setShareNotice(null);
                setShareModalOpen(true);
              }}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#ECF3ED] px-3 py-2 text-[13px] sm:text-sm font-bold text-[#171D19] transition-colors hover:bg-[#D7E7DC] whitespace-nowrap"
            >
              <Share2 className="h-4 w-4 shrink-0 text-[#006B47]" />
              রিপোর্ট শেয়ার
            </button>
          </div>
        </div>

        {/* Share Report Modal (Period Selector + PNG / PDF / Print) */}
        <ModalShell
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          title={`রিপোর্ট শেয়ার — ${liveLedgerShop.shopName}`}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            {/* Step 1: Period selector */}
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#404943]">
                <CalendarDays className="h-4 w-4 text-[#006B47]" />
                <span>কত দিনের লেনদেন পাঠাবেন?</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {STATEMENT_PERIOD_OPTIONS.map((opt) => {
                  const active = sharePeriod === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      data-testid={`share-period-${opt.key}`}
                      onClick={() => {
                        setSharePeriod(opt.key);
                        setShareNotice(null);
                      }}
                      className={`min-h-[42px] rounded-2xl border px-3 py-2 text-left text-sm font-bold transition-colors ${
                        active
                          ? 'border-[#006B47] bg-[#CBEAD6] text-[#002114]'
                          : 'border-[#DCE7DF] bg-[#F5FAF6] text-[#171D19] hover:bg-[#ECF3ED]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Period Preview Summary */}
            {shareStatementPreview && (
              <div className="rounded-2xl border border-[#DCE7DF] bg-[#F8FAF9] p-3.5 text-sm space-y-1.5">
                <div className="flex items-center justify-between text-[#404943]">
                  <span>নির্বাচিত সময়ে লেনদেন</span>
                  <span className="font-bold font-mono-num text-[#171D19]">
                    {formatCount(shareStatementPreview.rows.length, numeralMode)} টি
                  </span>
                </div>
                {sharePeriod !== 'all' && (
                  <div className="flex items-center justify-between text-[#404943]">
                    <span>পূর্বের বাকি (আগের জের)</span>
                    <span className="font-bold font-mono-num text-[#171D19]">
                      {formatBDT(shareStatementPreview.openingDue, numeralMode)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[#DCE7DF] pt-1.5 font-bold">
                  <span className="text-[#171D19]">বর্তমান মোট বাকি</span>
                  <span
                    className={`font-mono-num ${
                      shareStatementPreview.closingDue > 0 ? 'text-[#BA1A1A]' : 'text-[#006B47]'
                    }`}
                  >
                    {formatBDT(shareStatementPreview.closingDue, numeralMode)}
                  </span>
                </div>
              </div>
            )}

            {shareNotice && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-semibold ${
                  shareNotice.type === 'ok'
                    ? 'bg-[#CBEAD6] text-[#002114]'
                    : 'bg-[#FFDAD6] text-[#410002]'
                }`}
              >
                {shareNotice.type === 'ok' && (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#006B47]" />
                )}
                <span>{shareNotice.text}</span>
              </div>
            )}

            {/* Step 2: Share Format Actions */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={shareBusy !== null}
                data-testid="share-statement-png-btn"
                onClick={() => void handleShareStatementPng(liveLedgerShop)}
                className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#006B47] px-5 py-2.5 text-[15px] font-bold text-white transition-colors hover:bg-[#005739] disabled:opacity-60"
              >
                <ImageIcon className="h-4 w-4 shrink-0" />
                {shareBusy === 'png' ? 'ছবি তৈরি হচ্ছে...' : 'ছবি হিসেবে শেয়ার (PNG)'}
              </button>

              <button
                type="button"
                disabled={shareBusy !== null}
                data-testid="share-statement-pdf-btn"
                onClick={() => void handleShareStatementPdf(liveLedgerShop)}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#CBEAD6] px-5 py-2.5 text-[15px] font-bold text-[#002114] transition-colors hover:bg-[#B4DFC4] disabled:opacity-60"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                {shareBusy === 'pdf' ? 'PDF তৈরি হচ্ছে...' : 'PDF সরাসরি শেয়ার'}
              </button>

              <button
                type="button"
                disabled={shareBusy !== null}
                onClick={() => void handlePrintShopStatement(liveLedgerShop)}
                className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#ECF3ED] px-5 py-2 text-sm font-semibold text-[#171D19] transition-colors hover:bg-[#D7E7DC] disabled:opacity-60"
              >
                <Printer className="h-4 w-4 shrink-0" />
                {shareBusy === 'print' ? 'প্রিন্ট খুলছে...' : 'প্রিন্ট / PDF সেভ'}
              </button>
            </div>
          </div>
        </ModalShell>

        {/* Material 3 Segmented Report Tabs */}
        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-full bg-[#E2EDE5] p-1">
          <button
            type="button"
            onClick={() => setLedgerTab('statement')}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap ${
              ledgerTab === 'statement'
                ? 'bg-white text-[#002114] shadow-xs'
                : 'text-[#404943] hover:text-[#171D19]'
            }`}
          >
            <FileText className="h-4 w-4 shrink-0" />
            সম্পূর্ণ রিপোর্ট ({formatCount(activeShopStatementRows.length, numeralMode)})
          </button>
          <button
            type="button"
            onClick={() => setLedgerTab('timeline')}
            className={`inline-flex min-h-[42px] items-center justify-center rounded-full px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap ${
              ledgerTab === 'timeline'
                ? 'bg-white text-[#002114] shadow-xs'
                : 'text-[#404943] hover:text-[#171D19]'
            }`}
          >
            পণ্যভিত্তিক তালিকা
          </button>
        </div>

        {/* Ledger Content */}
        {activeShopTimeline.length === 0 ? (
          <div className="rounded-[28px] bg-[#FFFFFF] p-8 sm:p-10 text-center shadow-xs ring-1 ring-[#DCE7DF]/80">
            <p className="text-base text-[#404943]">এই দোকানে এখনও কোনো বিক্রি বা আদায়ের হিসাব নেই।</p>
            <button
              type="button"
              onClick={() => onStartNewSale(liveLedgerShop.id)}
              className="mt-4 inline-flex min-h-[46px] items-center gap-1.5 rounded-full bg-[#006B47] px-5 py-2.5 text-[15px] font-bold text-white hover:bg-[#005739]"
            >
              <Plus className="h-4 w-4" />
              প্রথম বিক্রি যোগ করুন
            </button>
          </div>
        ) : ledgerTab === 'statement' ? (
          <div className="overflow-hidden rounded-[28px] bg-[#FFFFFF] shadow-xs ring-1 ring-[#DCE7DF]/80">
            {/* Mobile Single-Screen Cards */}
            <div className="divide-y divide-[#ECF3ED] md:hidden">
              {activeShopStatementRows.map((row) => {
                const matchingSale =
                  row.kind === 'sale' ? sales.find((s) => s.id === row.id) ?? null : null;
                const matchingPayment =
                  row.kind === 'payment' ? payments.find((p) => p.id === row.id) ?? null : null;
                return (
                  <div key={row.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {matchingSale ? (
                          <button
                            type="button"
                            onClick={() => onOpenSaleDetail(matchingSale)}
                            className="text-base font-bold font-mono-num text-[#006B47] hover:underline"
                          >
                            {row.code}
                          </button>
                        ) : matchingPayment ? (
                          <button
                            type="button"
                            onClick={() => onOpenPaymentReceipt(matchingPayment)}
                            className="text-left text-base font-bold font-mono-num text-[#006B47] hover:underline"
                          >
                            {row.code}
                          </button>
                        ) : (
                          <span className="text-base font-bold font-mono-num text-[#171D19]">
                            {row.code}
                          </span>
                        )}
                        <div className="text-xs text-[#404943]">{formatDateTimeBn(row.date, numeralMode)}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(matchingSale || matchingPayment) && (
                          <button
                            type="button"
                            onClick={() =>
                              matchingSale
                                ? onEditSale(matchingSale)
                                : matchingPayment && onEditPayment(matchingPayment)
                            }
                            aria-label={`এডিট করুন: ${row.code}`}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#ECF3ED] px-3 py-1 text-xs font-bold text-[#171D19] hover:bg-[#D7E7DC] whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            এডিট
                          </button>
                        )}
                        {matchingSale ? (
                          <button
                            type="button"
                            onClick={() => onOpenSaleDetail(matchingSale)}
                            className="min-h-[36px] rounded-full bg-[#CBEAD6] px-3 py-1 text-xs font-bold text-[#002114] hover:bg-[#B4DFC4] whitespace-nowrap"
                          >
                            রসিদ দেখুন
                          </button>
                        ) : (
                          matchingPayment && (
                            <button
                              type="button"
                              onClick={() => onOpenPaymentReceipt(matchingPayment)}
                              className="min-h-[36px] rounded-full bg-[#CBEAD6] px-3 py-1 text-xs font-bold text-[#002114] hover:bg-[#B4DFC4] whitespace-nowrap"
                            >
                              রসিদ দেখুন
                            </button>
                          )
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-[#404943] break-words">{formatCount(row.details, numeralMode)}</p>
                    <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F5FAF6] p-3 text-sm">
                      <div>
                        <div className="text-xs text-[#404943]">বিল</div>
                        <div className="font-bold font-mono-num text-[#171D19]">
                          {row.billed > 0 ? formatBDT(row.billed, numeralMode) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#404943]">জমা/আদায়</div>
                        <div className="font-bold font-mono-num text-[#006B47]">
                          {row.paid > 0 ? formatBDT(row.paid, numeralMode) : '—'}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-[#404943]">চলমান বাকি</div>
                        <div
                          className={`font-bold font-mono-num ${
                            row.runningDue > 0 ? 'text-[#BA1A1A]' : 'text-[#006B47]'
                          }`}
                        >
                          {formatBDT(row.runningDue, numeralMode)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Full Statement Table */}
            <div className="hidden md:block">
              <table className="w-full text-left text-[15px]">
                <thead className="border-b border-[#DCE7DF] bg-[#ECF3ED] text-sm text-[#404943]">
                  <tr>
                    <th className="px-5 py-3.5 font-bold">তারিখ ও নম্বর</th>
                    <th className="px-4 py-3.5 font-bold">বিবরণ</th>
                    <th className="px-4 py-3.5 text-right font-bold">বিল</th>
                    <th className="px-4 py-3.5 text-right font-bold">জমা/আদায়</th>
                    <th className="px-4 py-3.5 text-right font-bold">চলমান বাকি</th>
                    <th className="px-5 py-3.5 text-right font-bold">এডিট</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECF3ED]">
                  {activeShopStatementRows.map((row) => {
                    const matchingSale =
                      row.kind === 'sale' ? sales.find((s) => s.id === row.id) ?? null : null;
                    const matchingPayment =
                      row.kind === 'payment' ? payments.find((p) => p.id === row.id) ?? null : null;
                    return (
                      <tr key={row.id} className="hover:bg-[#F5FAF6]">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {matchingSale ? (
                            <button
                              type="button"
                              onClick={() => onOpenSaleDetail(matchingSale)}
                              className="font-bold font-mono-num text-[#006B47] hover:underline"
                            >
                              {row.code}
                            </button>
                          ) : (
                            <span className="font-bold font-mono-num text-[#171D19]">
                              {row.code}
                            </span>
                          )}
                          <div className="text-xs text-[#404943]">{formatDateTimeBn(row.date, numeralMode)}</div>
                        </td>
                        <td className="px-4 py-3.5 text-[#404943]">{formatCount(row.details, numeralMode)}</td>
                        <td className="px-4 py-3.5 text-right font-mono-num text-[#171D19] whitespace-nowrap">
                          {row.billed > 0 ? formatBDT(row.billed, numeralMode) : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold font-mono-num text-[#006B47] whitespace-nowrap">
                          {row.paid > 0 ? formatBDT(row.paid, numeralMode) : '—'}
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right font-bold font-mono-num whitespace-nowrap ${
                            row.runningDue > 0 ? 'text-[#BA1A1A]' : 'text-[#006B47]'
                          }`}
                        >
                          {formatBDT(row.runningDue, numeralMode)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {matchingPayment && (
                              <button
                                type="button"
                                onClick={() => onOpenPaymentReceipt(matchingPayment)}
                                className="min-h-[36px] rounded-full bg-[#CBEAD6] px-3 py-1 text-xs font-bold text-[#002114] hover:bg-[#B4DFC4]"
                              >
                                রসিদ দেখুন
                              </button>
                            )}
                            {(matchingSale || matchingPayment) && (
                              <button
                                type="button"
                                onClick={() =>
                                  matchingSale
                                    ? onEditSale(matchingSale)
                                    : matchingPayment && onEditPayment(matchingPayment)
                                }
                                aria-label={`এডিট করুন: ${row.code}`}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#ECF3ED] px-3 py-1 text-xs font-bold text-[#171D19] hover:bg-[#D7E7DC]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                এডিট
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#ECF3ED] overflow-hidden rounded-[28px] bg-[#FFFFFF] shadow-xs ring-1 ring-[#DCE7DF]/80">
            {activeShopTimeline.map((entry) =>
              entry.kind === 'sale' && entry.sale ? (
                <div key={entry.id} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenSaleDetail(entry.sale!)}
                        className="text-base font-bold text-[#171D19] hover:text-[#006B47] hover:underline font-mono-num"
                      >
                        {entry.sale.invoiceNo}
                      </button>
                      <span className="text-[#C3D2C8]" aria-hidden="true">·</span>
                      <span className="text-[13px] text-[#404943]">
                        {formatDateTimeBn(entry.sale.date, numeralMode)} · {formatCount(entry.sale.totalBoxes, numeralMode)} বক্স
                      </span>
                      <button
                        type="button"
                        onClick={() => onEditSale(entry.sale!)}
                        aria-label={`এডিট করুন: ${entry.sale.invoiceNo}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[#ECF3ED] px-3 py-1 text-xs font-bold text-[#171D19] hover:bg-[#D7E7DC]"
                      >
                        <Pencil className="h-3 w-3" />
                        এডিট
                      </button>
                    </div>
                    <div className="text-sm font-mono-num">
                      <span className="font-bold text-[#171D19]">
                        বিল {formatBDT(entry.sale.netTotal, numeralMode)}
                      </span>
                      <span className="mx-1.5 text-[#C3D2C8]">|</span>
                      <span className="text-[#006B47] font-semibold">জমা {formatBDT(entry.sale.paidAmount, numeralMode)}</span>
                      <span className="mx-1.5 text-[#C3D2C8]">|</span>
                      <span className={entry.sale.dueAmount > 0 ? 'font-bold text-[#BA1A1A]' : 'text-[#404943]'}>
                        বাকি {formatBDT(entry.sale.dueAmount, numeralMode)}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5 text-sm text-[#404943]">
                    {entry.sale.items.map((item, i) => (
                      <div key={`${item.productId}-${i}`} className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words">
                          {item.productName} ({formatCount(item.boxes, numeralMode)} বক্স · {formatCount(item.discountPercent, numeralMode)}% ছাড়)
                        </span>
                        <span className="font-mono-num font-semibold text-[#171D19] shrink-0 text-right">
                          {formatBDT(item.netTotal, numeralMode)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                entry.payment && (
                  <div key={entry.id} className="flex items-center justify-between gap-3 bg-[#ECF3ED]/60 p-4 sm:p-5">
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[#002114]">
                        বাকি আদায় · <span className="font-mono-num">{entry.payment.receiptNo}</span>
                      </div>
                      <div className="text-[13px] sm:text-sm text-[#404943] break-words">
                        {formatDateTimeBn(entry.payment.date, numeralMode)} · {entry.payment.method}
                        {entry.payment.note ? ` · ${entry.payment.note}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                      <div className="text-base font-bold font-mono-num text-[#006B47]">
                        +{formatBDT(entry.payment.amount, numeralMode)}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenPaymentReceipt(entry.payment!)}
                        className="min-h-[36px] rounded-full bg-[#CBEAD6] px-3 py-1 text-xs font-bold text-[#002114] hover:bg-[#B4DFC4] whitespace-nowrap"
                      >
                        রসিদ দেখুন
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditPayment(entry.payment!)}
                        aria-label={`এডিট করুন: ${entry.payment.receiptNo}`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#002114] ring-1 ring-[#CBEAD6] hover:bg-[#CBEAD6]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        এডিট
                      </button>
                    </div>
                  </div>
                )
              ),
            )}
          </div>
        )}
      </div>
    );
  }

  // Clean Outside Shopkeepers List
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#171D19]">দোকানদার ও খাতা</h1>
          <p className="mt-1 text-sm sm:text-[15px] text-[#404943]">
            দোকানদারের নামের ওপর ক্লিক করলে তার সম্পূর্ণ খাতা, রিপোর্ট, বিক্রি ও এডিট পেজ খুলবে
          </p>
        </div>
        <button
          type="button"
          onClick={onRequestAddShop}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#006B47] px-4 sm:px-5 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#005739] whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          নতুন দোকানদার
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3.5 rounded-[24px] bg-[#FFFFFF] p-4 sm:p-5 shadow-xs ring-1 ring-[#DCE7DF]/80 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#404943]" />
          <input
            type="text"
            aria-label="দোকান খুঁজুন"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="দোকানের নাম, এলাকা বা ফোন দিয়ে খুঁজুন..."
            className="w-full min-h-[46px] rounded-2xl border border-[#DCE7DF] bg-[#F5FAF6] py-2.5 pl-10 pr-4 text-base text-[#171D19] focus:border-[#006B47] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 rounded-full bg-[#E2EDE5] p-1">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`min-h-[38px] rounded-full px-3 sm:px-4 py-1.5 text-sm font-bold transition-colors whitespace-nowrap ${
              filter === 'all' ? 'bg-white text-[#002114] shadow-xs' : 'text-[#404943] hover:text-[#171D19]'
            }`}
          >
            সব ({formatCount(shops.length, numeralMode)})
          </button>
          <button
            type="button"
            onClick={() => setFilter('due')}
            className={`min-h-[38px] rounded-full px-3 sm:px-4 py-1.5 text-sm font-bold transition-colors whitespace-nowrap ${
              filter === 'due' ? 'bg-white text-[#002114] shadow-xs' : 'text-[#404943] hover:text-[#171D19]'
            }`}
          >
            বাকি আছে
          </button>
          <button
            type="button"
            onClick={() => setFilter('paid')}
            className={`min-h-[38px] rounded-full px-3 sm:px-4 py-1.5 text-sm font-bold transition-colors whitespace-nowrap ${
              filter === 'paid' ? 'bg-white text-[#002114] shadow-xs' : 'text-[#404943] hover:text-[#171D19]'
            }`}
          >
            পরিশোধিত
          </button>
        </div>
      </div>

      {/* Clean Tappable Shopkeepers List */}
      <div className="overflow-hidden rounded-[28px] bg-[#FFFFFF] shadow-xs ring-1 ring-[#DCE7DF]/80">
        {rows.length === 0 ? (
          <div className="p-8 sm:p-10 text-center">
            <p className="text-base text-[#404943]">
              {shops.length === 0
                ? 'এখনও কোনো দোকানদার যোগ করা হয়নি। উপরে "নতুন দোকানদার" বাটনে ক্লিক করে শুরু করুন।'
                : 'এই ফিল্টারে কোনো দোকান পাওয়া যায়নি।'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Clean Card Rows */}
            <div className="divide-y divide-[#ECF3ED] md:hidden">
              {rows.map(({ shop, summary }) => (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => onSelectLedgerShop(shop)}
                  aria-label={`খাতা দেখুন: ${shop.shopName}`}
                  className="flex w-full items-center justify-between gap-3 p-4 sm:p-5 text-left transition-colors hover:bg-[#F5FAF6] active:bg-[#ECF3ED]"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#CBEAD6] text-base font-bold text-[#002114] shrink-0">
                      {shop.shopName.trim().charAt(0) || 'দ'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-base font-bold text-[#171D19]">
                        {shop.shopName}
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-[#404943]">
                        {shop.ownerName} · {shop.area}
                      </div>
                      <div className="mt-0.5 text-xs font-mono-num text-[#404943]">
                        মোট বিল {formatBDT(summary.totalBilled, numeralMode)} · জমা {formatBDT(summary.totalPaid, numeralMode)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-xs text-[#404943]">
                        {summary.totalDue > 0 ? 'বাকি' : 'পরিশোধিত'}
                      </div>
                      <div
                        className={`text-base font-bold font-mono-num ${
                          summary.totalDue > 0 ? 'text-[#BA1A1A]' : 'text-[#006B47]'
                        }`}
                      >
                        {formatBDT(summary.totalDue, numeralMode)}
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 text-[#707972]" />
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Clean Clickable Table */}
            <div className="hidden md:block">
              <table className="w-full text-left text-[15px]">
                <thead className="border-b border-[#DCE7DF] bg-[#ECF3ED] text-sm text-[#404943]">
                  <tr>
                    <th className="px-6 py-3.5 font-bold">দোকান ও ঠিকানা</th>
                    <th className="px-4 py-3.5 text-right font-bold">মোট বক্স</th>
                    <th className="px-4 py-3.5 text-right font-bold">মোট বিল</th>
                    <th className="px-4 py-3.5 text-right font-bold">মোট জমা</th>
                    <th className="px-6 py-3.5 text-right font-bold">বাকি পাওনা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECF3ED]">
                  {rows.map(({ shop, summary }) => (
                    <tr
                      key={shop.id}
                      onClick={() => onSelectLedgerShop(shop)}
                      className="cursor-pointer transition-colors hover:bg-[#F5FAF6]"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectLedgerShop(shop);
                            }}
                            className="text-base font-bold text-[#171D19] hover:text-[#006B47] hover:underline text-left"
                          >
                            {shop.shopName}
                          </button>
                          <ChevronRight className="h-4 w-4 text-[#707972]" />
                        </div>
                        <div className="mt-0.5 text-[13px] text-[#404943]">
                          <span>{shop.ownerName}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{shop.area}</span>
                          {shop.phone && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono-num">{formatCount(shop.phone, numeralMode)}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right font-mono-num text-[#404943]">
                        {formatCount(summary.totalBoxes, numeralMode)}
                      </td>
                      <td className="px-4 py-4 text-right font-mono-num text-[#171D19]">
                        {formatBDT(summary.totalBilled, numeralMode)}
                      </td>
                      <td className="px-4 py-4 text-right font-semibold font-mono-num text-[#006B47]">
                        {formatBDT(summary.totalPaid, numeralMode)}
                      </td>
                      <td
                        className={`px-6 py-4 text-right text-base font-bold font-mono-num ${
                          summary.totalDue > 0 ? 'text-[#BA1A1A]' : 'text-[#006B47]'
                        }`}
                      >
                        {formatBDT(summary.totalDue, numeralMode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
