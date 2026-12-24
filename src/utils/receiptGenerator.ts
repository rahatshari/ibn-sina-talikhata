import type { PaymentRecord, SaleRecord, Shopkeeper } from '../types/tally';
import { getActiveFontOption } from './fontPreferences';
import { formatBDT, formatCount, formatDateTimeBn } from './ledger';
import { getActiveNumeralMode } from './numberFormat';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildReceiptFileName(sale: SaleRecord): string {
  const safeInvoice = (sale.invoiceNo || 'receipt').replace(/[^a-zA-Z0-9_-]/g, '-');
  return `ibn-sina-receipt-${safeInvoice}.png`;
}

export function textToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function buildReceiptSummaryText(sale: SaleRecord): string {
  const lines = [
    "THE IBN SINA'S Production — বিক্রয় রসিদ",
    `দোকান: ${sale.shopName}`,
    `ইনভয়েস: ${sale.invoiceNo}`,
    `তারিখ ও সময়: ${formatDateTimeBn(sale.date)}`,
    `মোট আইটেম: ${formatCount(sale.items.length)}টি (${formatCount(sale.totalBoxes)} বক্স)`,
    '--------------------------------',
    ...sale.items.map(
      (item, idx) =>
        `${formatCount(idx + 1)}. ${item.productName} (${formatCount(item.boxes)} বক্স × ${formatBDT(item.effectiveBoxPrice)}) = ${formatBDT(item.netTotal)}`,
    ),
    '--------------------------------',
    `আসল দাম: ${formatBDT(sale.grossTotal)}`,
    `মোট ছাড়: -${formatBDT(sale.totalDiscount)}`,
    `সর্বমোট প্রদেয়: ${formatBDT(sale.netTotal)}`,
    `নগদ জমা: ${formatBDT(sale.paidAmount)}`,
    `বাকি: ${formatBDT(sale.dueAmount)}`,
  ];
  if (sale.note) {
    lines.push(`মন্তব্য: ${sale.note}`);
  }
  return lines.join('\n');
}

export function buildPrintableReceiptHtml(sale: SaleRecord): string {
  const itemRows = sale.items
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">
          <div style="font-weight:600;color:#0f172a;">${formatCount(idx + 1)}. ${escapeHtml(item.productName)}</div>
          <div style="font-size:11px;color:#64748b;">${escapeHtml(item.tier)}</div>
        </td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${formatCount(item.boxes)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(formatBDT(item.boxPrice))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#b45309;">${formatCount(item.discountPercent)}%</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#047857;">${escapeHtml(formatBDT(item.effectiveBoxPrice))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${escapeHtml(formatBDT(item.netTotal))}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <title>রসিদ - ${escapeHtml(sale.invoiceNo)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; }
    .header { border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-size: 12px; font-weight: 700; color: #047857; letter-spacing: 0.4px; }
    .shop { font-size: 20px; font-weight: 700; margin: 4px 0; }
    .meta { font-size: 12px; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th { background: #f8fafc; text-align: left; padding: 8px 10px; border-bottom: 1px solid #cbd5e1; font-size: 12px; color: #475569; }
    th.num { text-align: right; }
    .totals { margin-top: 18px; margin-left: auto; max-width: 320px; font-size: 13px; }
    .row { display: flex; justify-content: space-between; padding: 4px 0; }
    .net { border-top: 1px solid #cbd5e1; margin-top: 6px; padding-top: 8px; font-weight: 700; font-size: 15px; }
    .due { color: #dc2626; font-weight: 700; }
    .note { margin-top: 16px; font-size: 12px; color: #475569; background: #f8fafc; padding: 10px; border-radius: 6px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">ব্যক্তিগত টালিখাতা</div>
    <div class="shop">${escapeHtml(sale.shopName)}</div>
    <div class="meta">ইনভয়েস: ${escapeHtml(sale.invoiceNo)} · ${escapeHtml(formatDateTimeBn(sale.date))} · মোট ${formatCount(sale.totalBoxes)} বক্স</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>প্রোডাক্ট</th>
        <th class="num">বক্স</th>
        <th class="num">দাম</th>
        <th class="num">ছাড়</th>
        <th class="num">নিট/বক্স</th>
        <th class="num">মোট</th>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>মোট আসল দাম</span><span>${escapeHtml(formatBDT(sale.grossTotal))}</span></div>
    <div class="row" style="color:#b45309;"><span>মোট ডিসকাউন্ট ছাড়</span><span>-${escapeHtml(formatBDT(sale.totalDiscount))}</span></div>
    <div class="row net"><span>সর্বমোট প্রদেয় বিল</span><span>${escapeHtml(formatBDT(sale.netTotal))}</span></div>
    <div class="row" style="color:#047857;"><span>নগদ জমা</span><span>${escapeHtml(formatBDT(sale.paidAmount))}</span></div>
    <div class="row due"><span>বাকি আছে</span><span>${escapeHtml(formatBDT(sale.dueAmount))}</span></div>
  </div>
  ${sale.note ? `<div class="note"><strong>মন্তব্য:</strong> ${escapeHtml(sale.note)}</div>` : ''}
</body>
</html>`;
}

export interface ShopLedgerRow {
  id: string;
  kind: 'sale' | 'payment';
  date: string;
  code: string;
  details: string;
  boxes: number;
  billed: number;
  paid: number;
  runningDue: number;
}

export function buildShopLedgerRows(
  shopId: string,
  sales: SaleRecord[],
  payments: PaymentRecord[],
): ShopLedgerRow[] {
  const combined = [
    ...sales
      .filter((s) => s.shopId === shopId)
      .map((s) => ({
        id: s.id,
        kind: 'sale' as const,
        date: s.date,
        code: s.invoiceNo,
        details: s.items
          .map((item) => `${item.productName} (${formatCount(item.boxes)} বক্স, ${formatCount(item.discountPercent)}% ছাড়)`)
          .join(', '),
        boxes: s.totalBoxes,
        billed: s.netTotal,
        paid: s.paidAmount,
      })),
    ...payments
      .filter((p) => p.shopId === shopId)
      .map((p) => ({
        id: p.id,
        kind: 'payment' as const,
        date: p.date,
        code: p.receiptNo,
        details: `বাকি আদায় · ${p.method}${p.note ? ` (${p.note})` : ''}`,
        boxes: 0,
        billed: 0,
        paid: p.amount,
      })),
  ].sort((a, b) => {
    const timeA = Date.parse(a.date);
    const timeB = Date.parse(b.date);
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeA - timeB;
    }
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    if (a.kind !== b.kind) return a.kind === 'sale' ? -1 : 1;
    return a.code.localeCompare(b.code);
  });

  let running = 0;
  const chronologicalRows = combined.map((entry) => {
    running = Math.round((running + entry.billed - entry.paid) * 100) / 100;
    return {
      ...entry,
      runningDue: running,
    };
  });

  return chronologicalRows.reverse();
}

export type StatementPeriodKey = '10d' | '15d' | '30d' | 'all';

export const STATEMENT_PERIOD_OPTIONS: ReadonlyArray<{
  key: StatementPeriodKey;
  label: string;
  shortLabel: string;
  days: number | null;
}> = [
  { key: '10d', label: 'গত ১০ দিন', shortLabel: '১০ দিন', days: 10 },
  { key: '15d', label: 'গত ১৫ দিন', shortLabel: '১৫ দিন', days: 15 },
  { key: '30d', label: 'গত ১ মাস (৩০ দিন)', shortLabel: '১ মাস', days: 30 },
  { key: 'all', label: 'সব লেনদেন (শুরু থেকে)', shortLabel: 'সব', days: null },
];

export interface FilteredShopStatement {
  period: StatementPeriodKey;
  periodLabel: string;
  openingDue: number;
  periodBilled: number;
  periodPaid: number;
  periodBoxes: number;
  closingDue: number;
  rows: ShopLedgerRow[];
}

export function filterShopStatement(
  shopId: string,
  sales: SaleRecord[],
  payments: PaymentRecord[],
  period: StatementPeriodKey = 'all',
  now: Date = new Date(),
): FilteredShopStatement {
  const option =
    STATEMENT_PERIOD_OPTIONS.find((opt) => opt.key === period) ?? STATEMENT_PERIOD_OPTIONS[3];
  const allRowsNewestFirst = buildShopLedgerRows(shopId, sales, payments);
  const chronological = [...allRowsNewestFirst].reverse();
  const closingDue =
    chronological.length > 0 ? chronological[chronological.length - 1].runningDue : 0;

  if (option.days === null) {
    const periodBilled = Math.round(chronological.reduce((s, r) => s + r.billed, 0) * 100) / 100;
    const periodPaid = Math.round(chronological.reduce((s, r) => s + r.paid, 0) * 100) / 100;
    const periodBoxes = chronological.reduce((s, r) => s + r.boxes, 0);
    return {
      period,
      periodLabel: option.label,
      openingDue: 0,
      periodBilled,
      periodPaid,
      periodBoxes,
      closingDue,
      rows: allRowsNewestFirst,
    };
  }

  const cutoffMs = now.getTime() - option.days * 24 * 60 * 60 * 1000;
  let openingDue = 0;
  const inPeriodChronological: ShopLedgerRow[] = [];

  for (const row of chronological) {
    const rowMs = Date.parse(row.date);
    if (Number.isFinite(rowMs) && rowMs < cutoffMs) {
      openingDue = row.runningDue;
    } else {
      inPeriodChronological.push(row);
    }
  }

  const periodBilled =
    Math.round(inPeriodChronological.reduce((s, r) => s + r.billed, 0) * 100) / 100;
  const periodPaid =
    Math.round(inPeriodChronological.reduce((s, r) => s + r.paid, 0) * 100) / 100;
  const periodBoxes = inPeriodChronological.reduce((s, r) => s + r.boxes, 0);

  return {
    period,
    periodLabel: option.label,
    openingDue,
    periodBilled,
    periodPaid,
    periodBoxes,
    closingDue,
    rows: inPeriodChronological.reverse(),
  };
}

export function buildShopStatementFileName(
  shop: Shopkeeper,
  period: StatementPeriodKey,
  ext: 'png' | 'pdf',
): string {
  const safeName = (shop.shopName || 'shop').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'shop';
  return `ibn-sina-report-${safeName}-${period}.${ext}`;
}

export function buildShopStatementHtml(
  shop: Shopkeeper,
  sales: SaleRecord[],
  payments: PaymentRecord[],
  period: StatementPeriodKey = 'all',
): string {
  const statement = filterShopStatement(shop.id, sales, payments, period);
  const { rows } = statement;
  const fontFamily = getActiveFontOption().fontFamily;

  const openingRow =
    period !== 'all'
      ? `
      <tr style="background:#ecf3ed;">
        <td colspan="5" style="padding:8px 10px;border-bottom:1px solid #cbd5e1;font-weight:700;color:#002114;">পূর্বের বাকি (এই সময়সীমার আগের জের)</td>
        <td style="padding:8px 10px;border-bottom:1px solid #cbd5e1;text-align:right;font-weight:700;color:${statement.openingDue > 0 ? '#dc2626' : '#047857'};white-space:nowrap;">${escapeHtml(formatBDT(statement.openingDue))}</td>
      </tr>`
      : '';

  const tableRows =
    rows.length === 0
      ? `${openingRow}<tr><td colspan="6" style="padding:18px;text-align:center;color:#64748b;">এই সময়সীমায় কোনো লেনদেন পাওয়া যায়নি।</td></tr>`
      : `${openingRow}${rows
          .map(
            (row, idx) => `
      <tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${escapeHtml(formatDateTimeBn(row.date))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;white-space:nowrap;">${escapeHtml(row.code)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(row.details)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap;">${row.billed > 0 ? escapeHtml(formatBDT(row.billed)) : '—'}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#047857;font-weight:600;white-space:nowrap;">${row.paid > 0 ? escapeHtml(formatBDT(row.paid)) : '—'}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:${row.runningDue > 0 ? '#dc2626' : '#047857'};white-space:nowrap;">${escapeHtml(formatBDT(row.runningDue))}</td>
      </tr>`,
          )
          .join('')}`;

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <title>লেনদেন রিপোর্ট — ${escapeHtml(shop.shopName)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: ${fontFamily}; color: #0f172a; margin: 0; padding: 18px; }
    .header { border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .brand { font-size: 12px; font-weight: 700; color: #047857; }
    .shop { font-size: 20px; font-weight: 700; margin: 4px 0 2px; }
    .meta { font-size: 12px; color: #475569; }
    .period-pill { display: inline-block; margin-top: 4px; background: #cbead6; color: #002114; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
    .kpi-label { font-size: 11px; color: #64748b; }
    .kpi-val { font-size: 15px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { background: #f1f5f9; text-align: left; padding: 8px 10px; border-bottom: 1px solid #cbd5e1; font-size: 11px; color: #475569; }
    th.num { text-align: right; }
    .footer { margin-top: 18px; font-size: 11px; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">ব্যক্তিগত টালিখাতা — লেনদেনের রিপোর্ট</div>
      <div class="shop">${escapeHtml(shop.shopName)}</div>
      <div class="meta">মালিক: ${escapeHtml(shop.ownerName || '—')} · এলাকা: ${escapeHtml(shop.area || '—')}${shop.phone ? ` · ফোন: ${escapeHtml(shop.phone)}` : ''}</div>
      <div class="period-pill">সময়সীমা: ${escapeHtml(statement.periodLabel)}</div>
    </div>
    <div class="meta" style="text-align:right;">
      <div>রিপোর্ট তারিখ ও সময়</div>
      <div style="font-weight:600;color:#0f172a;">${escapeHtml(formatDateTimeBn(new Date().toISOString()))}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-label">${period === 'all' ? 'মোট বক্স' : 'পূর্বের বাকি'}</div><div class="kpi-val">${period === 'all' ? `${formatCount(statement.periodBoxes)} বক্স` : escapeHtml(formatBDT(statement.openingDue))}</div></div>
    <div class="kpi"><div class="kpi-label">${period === 'all' ? 'মোট বিল' : 'এই সময়ের বিল'}</div><div class="kpi-val">${escapeHtml(formatBDT(statement.periodBilled))}</div></div>
    <div class="kpi"><div class="kpi-label">${period === 'all' ? 'মোট জমা / আদায়' : 'এই সময়ের জমা'}</div><div class="kpi-val" style="color:#047857;">${escapeHtml(formatBDT(statement.periodPaid))}</div></div>
    <div class="kpi"><div class="kpi-label">বর্তমান মোট বাকি</div><div class="kpi-val" style="color:${statement.closingDue > 0 ? '#dc2626' : '#047857'};">${escapeHtml(formatBDT(statement.closingDue))}</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th>তারিখ ও সময়</th>
        <th>নম্বর</th>
        <th>বিবরণ</th>
        <th class="num">বিল</th>
        <th class="num">জমা/আদায়</th>
        <th class="num">চলমান বাকি</th>
      </tr>
    </thead>
    <tbody>${tableRows}</tbody>
  </table>

  <div class="footer">ব্যক্তিগত টালিখাতা অ্যাপ থেকে তৈরি দোকানদারের হিসাব বিবরণী</div>
</body>
</html>`;
}

export async function renderShopStatementPng(
  shop: Shopkeeper,
  sales: SaleRecord[],
  payments: PaymentRecord[],
  period: StatementPeriodKey = 'all',
): Promise<RenderedReceiptResult> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const statement = filterShopStatement(shop.id, sales, payments, period);
  const rows = statement.rows;
  const maxVisibleRows = 60;
  const visibleRows = rows.slice(0, maxVisibleRows);
  const truncatedCount = Math.max(0, rows.length - visibleRows.length);

  const width = 940;
  const padding = 38;
  const bannerHeight = 148;
  const kpiHeight = 90;
  const tableHeaderHeight = 46;
  const openingRowHeight = period !== 'all' ? 46 : 0;
  const rowHeight = 62;
  const emptyRowHeight = visibleRows.length === 0 ? 74 : 0;
  const truncatedHeight = truncatedCount > 0 ? 40 : 0;
  const footerHeight = 60;

  const height =
    padding * 2 +
    bannerHeight +
    20 +
    kpiHeight +
    22 +
    tableHeaderHeight +
    openingRowHeight +
    visibleRows.length * rowHeight +
    emptyRowHeight +
    truncatedHeight +
    footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const fontFamily = getActiveFontOption().canvasFont;

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top Emerald Banner
  drawRoundedRect(ctx, padding, padding, width - padding * 2, bannerHeight, 20);
  ctx.fillStyle = '#006B47';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#CBEAD6';
  ctx.font = `600 17px ${fontFamily}`;
  ctx.fillText(`ব্যক্তিগত টালিখাতা · লেনদেন রিপোর্ট (${statement.periodLabel})`, padding + 26, padding + 40);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 32px ${fontFamily}`;
  const titleShop = shop.shopName.length > 30 ? `${shop.shopName.slice(0, 28)}…` : shop.shopName;
  ctx.fillText(titleShop, padding + 26, padding + 86);

  const subParts = [shop.ownerName, shop.area, shop.phone].filter(Boolean);
  ctx.fillStyle = '#ECFDF5';
  ctx.font = `500 16px ${fontFamily}`;
  ctx.fillText(
    `${subParts.join(' · ')}   |   তারিখ: ${formatDateTimeBn(new Date().toISOString())}`,
    padding + 26,
    padding + 122,
  );

  // 4-Card KPI Strip
  let cursorY = padding + bannerHeight + 20;
  const kpiGap = 12;
  const kpiW = (width - padding * 2 - kpiGap * 3) / 4;
  const kpiCards = [
    {
      label: period === 'all' ? 'মোট বক্স' : 'পূর্বের বাকি',
      val: period === 'all' ? `${formatCount(statement.periodBoxes)} বক্স` : formatBDT(statement.openingDue),
      bg: '#F5FAF6',
      color: '#171D19',
    },
    {
      label: period === 'all' ? 'মোট বিল' : 'এই সময়ের বিল',
      val: formatBDT(statement.periodBilled),
      bg: '#F5FAF6',
      color: '#171D19',
    },
    {
      label: period === 'all' ? 'মোট জমা / আদায়' : 'এই সময়ের জমা',
      val: formatBDT(statement.periodPaid),
      bg: '#E7F5EE',
      color: '#006B47',
    },
    {
      label: 'বর্তমান মোট বাকি',
      val: formatBDT(statement.closingDue),
      bg: statement.closingDue > 0 ? '#FFDAD6' : '#CBEAD6',
      color: statement.closingDue > 0 ? '#BA1A1A' : '#006B47',
    },
  ];

  kpiCards.forEach((card, i) => {
    const x = padding + i * (kpiW + kpiGap);
    drawRoundedRect(ctx, x, cursorY, kpiW, kpiHeight, 14);
    ctx.fillStyle = card.bg;
    ctx.fill();
    ctx.strokeStyle = '#DCE7DF';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#404943';
    ctx.font = `600 15px ${fontFamily}`;
    ctx.fillText(card.label, x + 16, cursorY + 32);

    ctx.fillStyle = card.color;
    ctx.font = `700 22px ${fontFamily}`;
    ctx.fillText(card.val, x + 16, cursorY + 68);
  });

  // Table Header
  cursorY += kpiHeight + 22;
  drawRoundedRect(ctx, padding, cursorY, width - padding * 2, tableHeaderHeight, 10);
  ctx.fillStyle = '#ECF3ED';
  ctx.fill();

  ctx.fillStyle = '#404943';
  ctx.font = `700 16px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText('তারিখ ও নম্বর', padding + 16, cursorY + 29);
  ctx.fillText('বিবরণ', padding + 220, cursorY + 29);
  ctx.textAlign = 'right';
  ctx.fillText('বিল', padding + 610, cursorY + 29);
  ctx.fillText('জমা/আদায়', padding + 735, cursorY + 29);
  ctx.fillText('বাকি', width - padding - 16, cursorY + 29);

  cursorY += tableHeaderHeight;

  // Optional opening balance row
  if (period !== 'all') {
    ctx.fillStyle = '#F5FAF6';
    ctx.fillRect(padding, cursorY, width - padding * 2, openingRowHeight);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#002114';
    ctx.font = `700 16px ${fontFamily}`;
    ctx.fillText('পূর্বের বাকি (এই সময়সীমার আগের জের)', padding + 16, cursorY + 29);
    ctx.textAlign = 'right';
    ctx.fillStyle = statement.openingDue > 0 ? '#BA1A1A' : '#006B47';
    ctx.fillText(formatBDT(statement.openingDue), width - padding - 16, cursorY + 29);
    ctx.strokeStyle = '#DCE7DF';
    ctx.beginPath();
    ctx.moveTo(padding, cursorY + openingRowHeight);
    ctx.lineTo(width - padding, cursorY + openingRowHeight);
    ctx.stroke();
    cursorY += openingRowHeight;
  }

  // Rows
  if (visibleRows.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#707972';
    ctx.font = `500 17px ${fontFamily}`;
    ctx.fillText('এই সময়সীমায় কোনো লেনদেন পাওয়া যায়নি।', width / 2, cursorY + 44);
    cursorY += emptyRowHeight;
  } else {
    for (let i = 0; i < visibleRows.length; i += 1) {
      const row = visibleRows[i];
      if (i % 2 === 1) {
        ctx.fillStyle = '#F8FAF9';
        ctx.fillRect(padding, cursorY, width - padding * 2, rowHeight);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = row.kind === 'payment' ? '#006B47' : '#171D19';
      ctx.font = `700 16px ${fontFamily}`;
      ctx.fillText(row.code, padding + 16, cursorY + 26);

      ctx.fillStyle = '#707972';
      ctx.font = `500 13px ${fontFamily}`;
      ctx.fillText(formatDateTimeBn(row.date), padding + 16, cursorY + 48);

      ctx.fillStyle = '#404943';
      ctx.font = `500 15px ${fontFamily}`;
      const det = row.details.length > 34 ? `${row.details.slice(0, 32)}…` : row.details;
      ctx.fillText(det, padding + 220, cursorY + 37);

      ctx.textAlign = 'right';
      ctx.font = `600 16px ${fontFamily}`;
      ctx.fillStyle = '#171D19';
      ctx.fillText(row.billed > 0 ? formatBDT(row.billed) : '—', padding + 610, cursorY + 37);

      ctx.fillStyle = '#006B47';
      ctx.fillText(row.paid > 0 ? formatBDT(row.paid) : '—', padding + 735, cursorY + 37);

      ctx.font = `700 16px ${fontFamily}`;
      ctx.fillStyle = row.runningDue > 0 ? '#BA1A1A' : '#006B47';
      ctx.fillText(formatBDT(row.runningDue), width - padding - 16, cursorY + 37);

      ctx.strokeStyle = '#ECF3ED';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padding, cursorY + rowHeight);
      ctx.lineTo(width - padding, cursorY + rowHeight);
      ctx.stroke();

      cursorY += rowHeight;
    }
  }

  if (truncatedCount > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#707972';
    ctx.font = `600 14px ${fontFamily}`;
    ctx.fillText(
      `আরও ${formatCount(truncatedCount)}টি পুরনো লেনদেন আছে — সব দেখতে PDF শেয়ার করুন`,
      width / 2,
      cursorY + 26,
    );
    cursorY += truncatedHeight;
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#707972';
  ctx.font = `500 14px ${fontFamily}`;
  ctx.fillText('ব্যক্তিগত টালিখাতা অ্যাপ থেকে তৈরি দোকানদারের হিসাব বিবরণী', width / 2, height - 24);

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'image/png' });

  return {
    blob,
    base64,
    dataUrl,
    fileName: buildShopStatementFileName(shop, period, 'png'),
  };
}

export function printHtmlInBrowser(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    window.print();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    window.setTimeout(() => iframe.remove(), 1200);
  };

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  }, 180);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderReceiptPng(
  sale: SaleRecord,
): Promise<{ blob: Blob; base64: string; fileName: string; dataUrl: string }> {
  const width = 920;
  const padding = 44;
  const headerHeight = 175;
  const rowHeight = 64;
  const tableHeaderHeight = 46;
  const summaryHeight = sale.note ? 260 : 210;
  const footerHeight = 64;
  const height =
    padding +
    headerHeight +
    tableHeaderHeight +
    sale.items.length * rowHeight +
    summaryHeight +
    footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const fontFamily = getActiveFontOption().canvasFont;

  // Top Emerald Accent Banner
  drawRoundedRect(ctx, padding, padding, width - padding * 2, 132, 16);
  ctx.fillStyle = '#059669';
  ctx.fill();

  ctx.fillStyle = '#D1FAE5';
  ctx.font = `600 18px ${fontFamily}`;
  ctx.fillText("ব্যক্তিগত টালিখাতা · বিক্রয় রসিদ", padding + 28, padding + 42);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 32px ${fontFamily}`;
  ctx.fillText(sale.shopName, padding + 28, padding + 84);

  ctx.fillStyle = '#ECFDF5';
  ctx.font = `500 18px ${fontFamily}`;
  ctx.fillText(
    `রসিদ নং: ${sale.invoiceNo}   |   তারিখ: ${formatDateTimeBn(sale.date)}   |   মোট: ${formatCount(sale.totalBoxes)} বক্স`,
    padding + 28,
    padding + 114,
  );

  // Table Header
  let cursorY = padding + headerHeight;
  drawRoundedRect(ctx, padding, cursorY, width - padding * 2, tableHeaderHeight, 8);
  ctx.fillStyle = '#F1F5F9';
  ctx.fill();

  ctx.fillStyle = '#475569';
  ctx.font = '700 17px "Hind Siliguri", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('প্রোডাক্টের নাম', padding + 16, cursorY + 29);
  ctx.textAlign = 'right';
  ctx.fillText('বক্স', padding + 395, cursorY + 29);
  ctx.fillText('দাম', padding + 490, cursorY + 29);
  ctx.fillText('ছাড়', padding + 580, cursorY + 29);
  ctx.fillText('নিট/বক্স', padding + 695, cursorY + 29);
  ctx.fillText('মোট', width - padding - 16, cursorY + 29);

  cursorY += tableHeaderHeight;

  // Table Rows
  for (let i = 0; i < sale.items.length; i += 1) {
    const item = sale.items[i];
    if (i % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(padding, cursorY, width - padding * 2, rowHeight);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 19px "Hind Siliguri", system-ui, sans-serif';
    const maxName = item.productName.length > 25 ? `${item.productName.slice(0, 23)}…` : item.productName;
    ctx.fillText(`${formatCount(i + 1)}. ${maxName}`, padding + 16, cursorY + 28);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 14px "Hind Siliguri", system-ui, sans-serif';
    ctx.fillText(item.tier, padding + 16, cursorY + 50);

    ctx.textAlign = 'right';
    ctx.font = '600 18px "Hind Siliguri", system-ui, sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(formatCount(item.boxes), padding + 395, cursorY + 38);

    ctx.fillStyle = '#475569';
    ctx.fillText(formatBDT(item.boxPrice), padding + 490, cursorY + 38);

    ctx.fillStyle = '#B45309';
    ctx.fillText(`${formatCount(item.discountPercent)}%`, padding + 580, cursorY + 38);

    ctx.fillStyle = '#047857';
    ctx.fillText(formatBDT(item.effectiveBoxPrice), padding + 695, cursorY + 38);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 18px "Hind Siliguri", system-ui, sans-serif';
    ctx.fillText(formatBDT(item.netTotal), width - padding - 16, cursorY + 38);

    // Row divider
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, cursorY + rowHeight);
    ctx.lineTo(width - padding, cursorY + rowHeight);
    ctx.stroke();

    cursorY += rowHeight;
  }

  // Summary Box
  cursorY += 20;
  const summaryBoxW = 420;
  const summaryBoxX = width - padding - summaryBoxW;
  drawRoundedRect(ctx, summaryBoxX, cursorY, summaryBoxW, 178, 12);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  const drawSummaryRow = (label: string, val: string, yOffset: number, color: string, bold = false) => {
    ctx.font = `${bold ? '700' : '500'} ${bold ? '21px' : '18px'} "Hind Siliguri", system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(label, summaryBoxX + 20, cursorY + yOffset);
    ctx.textAlign = 'right';
    ctx.fillText(val, summaryBoxX + summaryBoxW - 20, cursorY + yOffset);
  };

  drawSummaryRow('মোট আসল দাম', formatBDT(sale.grossTotal), 34, '#475569');
  drawSummaryRow('মোট ডিসকাউন্ট ছাড়', `-${formatBDT(sale.totalDiscount)}`, 66, '#B45309');

  ctx.strokeStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(summaryBoxX + 18, cursorY + 82);
  ctx.lineTo(summaryBoxX + summaryBoxW - 18, cursorY + 82);
  ctx.stroke();

  drawSummaryRow('সর্বমোট প্রদেয় বিল', formatBDT(sale.netTotal), 110, '#0F172A', true);
  drawSummaryRow('নগদ জমা', formatBDT(sale.paidAmount), 140, '#047857', true);
  drawSummaryRow(
    'বাকি আছে',
    formatBDT(sale.dueAmount),
    168,
    sale.dueAmount > 0 ? '#DC2626' : '#047857',
    true,
  );

  // Note on Left Side
  if (sale.note) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = '700 17px "Hind Siliguri", system-ui, sans-serif';
    ctx.fillText('মন্তব্য:', padding, cursorY + 34);
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px "Hind Siliguri", system-ui, sans-serif';
    ctx.fillText(sale.note.slice(0, 48), padding, cursorY + 62);
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 15px "Hind Siliguri", system-ui, sans-serif';
  ctx.fillText(
    "ব্যক্তিগত টালিখাতা অ্যাপ থেকে তৈরি ডিজিটাল বিক্রয় রসিদ",
    width / 2,
    height - 26,
  );

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'image/png' });

  return {
    blob,
    base64,
    dataUrl,
    fileName: buildReceiptFileName(sale),
  };
}

export interface RenderedReceiptResult {
  blob: Blob;
  base64: string;
  fileName: string;
  dataUrl: string;
}

const receiptRenderCache = new Map<string, Promise<RenderedReceiptResult>>();

export function getCachedReceiptPng(sale: SaleRecord): Promise<RenderedReceiptResult> {
  const fontId = getActiveFontOption().id;
  const numeralMode = getActiveNumeralMode();
  const itemsSignature = sale.items
    .map((item) => `${item.productId}:${item.boxes}:${item.boxPrice}:${item.discountPercent}`)
    .join(',');
  const cacheKey = `${sale.id}:${sale.date}:${sale.shopName}:${sale.netTotal}:${sale.paidAmount}:${sale.dueAmount}:${sale.note ?? ''}:${itemsSignature}:${fontId}:${numeralMode}`;
  const cached = receiptRenderCache.get(cacheKey);
  if (cached) return cached;

  if (receiptRenderCache.size >= 12) {
    const firstKey = receiptRenderCache.keys().next().value;
    if (firstKey) receiptRenderCache.delete(firstKey);
  }

  const promise = renderReceiptPng(sale).catch((err) => {
    receiptRenderCache.delete(cacheKey);
    throw err;
  });
  receiptRenderCache.set(cacheKey, promise);
  return promise;
}

export interface PaymentReceiptBalances {
  previousDue: number;
  paidAmount: number;
  remainingDue: number;
}

const PAYMENT_METHOD_LABELS: Record<PaymentRecord['method'], string> = {
  Cash: 'নগদ (Cash)',
  bKash: 'বিকাশ (bKash)',
  Nagad: 'নগদ (Nagad)',
  Bank: 'ব্যাংক (Bank)',
};

export function formatPaymentMethodBn(method: PaymentRecord['method']): string {
  return PAYMENT_METHOD_LABELS[method] || method;
}

export function buildPaymentReceiptFileName(payment: PaymentRecord): string {
  const safeNo = (payment.receiptNo || 'payment').replace(/[^a-zA-Z0-9_-]/g, '-');
  return `ibn-sina-payment-${safeNo}.png`;
}

export function computePaymentReceiptBalances(
  payment: PaymentRecord,
  sales: SaleRecord[],
  payments: PaymentRecord[],
): PaymentReceiptBalances {
  const hasPayment = payments.some((p) => p.id === payment.id);
  const effectivePayments = hasPayment ? payments : [payment, ...payments];
  const rows = buildShopLedgerRows(payment.shopId, sales, effectivePayments);
  const matchingRow = rows.find((row) => row.kind === 'payment' && row.id === payment.id);
  const remainingDue = matchingRow ? Math.max(0, Math.round(matchingRow.runningDue * 100) / 100) : 0;
  const paidAmount = Math.max(0, Math.round(payment.amount * 100) / 100);
  const previousDue = Math.round((remainingDue + paidAmount) * 100) / 100;
  return {
    previousDue,
    paidAmount,
    remainingDue,
  };
}

export function buildPaymentReceiptSummaryText(
  payment: PaymentRecord,
  balances: PaymentReceiptBalances,
): string {
  const lines = [
    'ব্যক্তিগত টালিখাতা — টাকা আদায় রসিদ',
    `দোকান: ${payment.shopName}`,
    `রসিদ নং: ${payment.receiptNo}`,
    `তারিখ ও সময়: ${formatDateTimeBn(payment.date)}`,
    `মাধ্যম: ${formatPaymentMethodBn(payment.method)}`,
    '--------------------------------',
    `আগের মোট বাকি: ${formatBDT(balances.previousDue)}`,
    `আজকের জমা / আদায়: -${formatBDT(balances.paidAmount)}`,
    `বর্তমান অবশিষ্ট বাকি: ${formatBDT(balances.remainingDue)}`,
  ];
  if (payment.note) {
    lines.push(`মন্তব্য: ${payment.note}`);
  }
  return lines.join('\n');
}

export function buildPrintablePaymentReceiptHtml(
  payment: PaymentRecord,
  balances: PaymentReceiptBalances,
  shop?: Shopkeeper | null,
): string {
  const fontFamily = getActiveFontOption().fontFamily;
  const shopSub = [shop?.area, shop?.phone].filter(Boolean).join(' · ');

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <title>টাকা আদায় রসিদ - ${escapeHtml(payment.receiptNo)}</title>
  <style>
    body { font-family: ${fontFamily}; color: #0f172a; margin: 24px; max-width: 560px; }
    .header { border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 18px; }
    .brand { font-size: 12px; font-weight: 700; color: #047857; letter-spacing: 0.4px; }
    .shop { font-size: 22px; font-weight: 700; margin: 4px 0; }
    .meta { font-size: 13px; color: #475569; }
    .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 16px; }
    .row { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; font-size: 15px; }
    .row.paid { color: #047857; font-weight: 700; }
    .row.rem { border-top: 1px solid #cbd5e1; margin-top: 8px; padding-top: 12px; font-size: 18px; font-weight: 700; color: ${balances.remainingDue > 0 ? '#dc2626' : '#047857'}; }
    .note { margin-top: 14px; font-size: 13px; color: #475569; background: #f8fafc; padding: 10px 12px; border-radius: 8px; }
    .footer { margin-top: 20px; font-size: 11px; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">ব্যক্তিগত টালিখাতা · টাকা আদায় রসিদ</div>
    <div class="shop">${escapeHtml(payment.shopName)}</div>
    ${shopSub ? `<div class="meta">${escapeHtml(shopSub)}</div>` : ''}
    <div class="meta">রসিদ নং: ${escapeHtml(payment.receiptNo)} · ${escapeHtml(formatDateTimeBn(payment.date))} · ${escapeHtml(formatPaymentMethodBn(payment.method))}</div>
  </div>
  <div class="box">
    <div class="row"><span>আগের মোট বাকি</span><span>${escapeHtml(formatBDT(balances.previousDue))}</span></div>
    <div class="row paid"><span>আজকের জমা / আদায়</span><span>-${escapeHtml(formatBDT(balances.paidAmount))}</span></div>
    <div class="row rem"><span>${balances.remainingDue > 0 ? 'বর্তমান অবশিষ্ট বাকি' : 'হিসাব পরিশোধিত'}</span><span>${escapeHtml(formatBDT(balances.remainingDue))}</span></div>
  </div>
  ${payment.note ? `<div class="note"><strong>মন্তব্য:</strong> ${escapeHtml(payment.note)}</div>` : ''}
  <div class="footer">ব্যক্তিগত টালিখাতা অ্যাপ থেকে তৈরি ডিজিটাল টাকা আদায় রসিদ</div>
</body>
</html>`;
}

export async function renderPaymentReceiptPng(
  payment: PaymentRecord,
  balances: PaymentReceiptBalances,
  shop?: Shopkeeper | null,
): Promise<RenderedReceiptResult> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const width = 820;
  const padding = 44;
  const hasNote = Boolean(payment.note?.trim());
  const height = hasNote ? 660 : 590;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const fontFamily = getActiveFontOption().canvasFont;

  // White card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top Emerald Accent Banner
  const bannerHeight = 148;
  drawRoundedRect(ctx, padding, padding, width - padding * 2, bannerHeight, 20);
  ctx.fillStyle = '#006B47';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#CBEAD6';
  ctx.font = `600 18px ${fontFamily}`;
  ctx.fillText('ব্যক্তিগত টালিখাতা · টাকা আদায় রসিদ (Money Receipt)', padding + 28, padding + 42);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 32px ${fontFamily}`;
  const shopTitle = payment.shopName.length > 30 ? `${payment.shopName.slice(0, 28)}…` : payment.shopName;
  ctx.fillText(shopTitle, padding + 28, padding + 88);

  const metaParts = [
    `রসিদ নং: ${payment.receiptNo}`,
    `তারিখ: ${formatDateTimeBn(payment.date)}`,
  ];
  if (shop?.area) metaParts.push(shop.area);
  ctx.fillStyle = '#ECFDF5';
  ctx.font = `500 17px ${fontFamily}`;
  ctx.fillText(metaParts.join('   |   '), padding + 28, padding + 124);

  // Payment method pill row
  let cursorY = padding + bannerHeight + 28;
  drawRoundedRect(ctx, padding, cursorY, width - padding * 2, 56, 14);
  ctx.fillStyle = '#ECF3ED';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#404943';
  ctx.font = `600 18px ${fontFamily}`;
  ctx.fillText('টাকা গ্রহণের মাধ্যম', padding + 22, cursorY + 35);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#002114';
  ctx.font = `700 19px ${fontFamily}`;
  ctx.fillText(formatPaymentMethodBn(payment.method), width - padding - 22, cursorY + 35);

  // Main Balance Breakdown Box
  cursorY += 76;
  const boxHeight = 220;
  drawRoundedRect(ctx, padding, cursorY, width - padding * 2, boxHeight, 18);
  ctx.fillStyle = '#F8FAF9';
  ctx.fill();
  ctx.strokeStyle = '#DCE7DF';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Row 1: Previous Due
  ctx.textAlign = 'left';
  ctx.fillStyle = '#404943';
  ctx.font = `600 20px ${fontFamily}`;
  ctx.fillText('আগের মোট বাকি', padding + 28, cursorY + 48);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#171D19';
  ctx.font = `700 22px ${fontFamily}`;
  ctx.fillText(formatBDT(balances.previousDue), width - padding - 28, cursorY + 48);

  // Row 2: Paid Today
  ctx.textAlign = 'left';
  ctx.fillStyle = '#006B47';
  ctx.font = `700 21px ${fontFamily}`;
  ctx.fillText('আজকের জমা / আদায়', padding + 28, cursorY + 100);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#006B47';
  ctx.font = `700 26px ${fontFamily}`;
  ctx.fillText(`-${formatBDT(balances.paidAmount)}`, width - padding - 28, cursorY + 100);

  // Divider inside box
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padding + 24, cursorY + 128);
  ctx.lineTo(width - padding - 24, cursorY + 128);
  ctx.stroke();

  // Row 3: Remaining Due (Highlighted)
  const isCleared = balances.remainingDue <= 0;
  drawRoundedRect(ctx, padding + 18, cursorY + 144, width - padding * 2 - 36, 58, 12);
  ctx.fillStyle = isCleared ? '#CBEAD6' : '#FFDAD6';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = isCleared ? '#002114' : '#410002';
  ctx.font = `700 22px ${fontFamily}`;
  ctx.fillText(
    isCleared ? 'বর্তমান বাকি (পরিশোধিত)' : 'বর্তমান অবশিষ্ট বাকি',
    padding + 36,
    cursorY + 181,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isCleared ? '#006B47' : '#BA1A1A';
  ctx.font = `700 28px ${fontFamily}`;
  ctx.fillText(formatBDT(balances.remainingDue), width - padding - 36, cursorY + 182);

  // Optional Note
  if (hasNote && payment.note) {
    cursorY += boxHeight + 22;
    drawRoundedRect(ctx, padding, cursorY, width - padding * 2, 54, 12);
    ctx.fillStyle = '#F5FAF6';
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#404943';
    ctx.font = `600 17px ${fontFamily}`;
    const trimmed = payment.note.trim();
    const displayNote = trimmed.length > 62 ? `${trimmed.slice(0, 60)}…` : trimmed;
    ctx.fillText(`মন্তব্য: ${displayNote}`, padding + 20, cursorY + 34);
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#707972';
  ctx.font = `500 15px ${fontFamily}`;
  ctx.fillText(
    'ব্যক্তিগত টালিখাতা অ্যাপ থেকে তৈরি ডিজিটাল টাকা আদায় রসিদ',
    width / 2,
    height - 26,
  );

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'image/png' });

  return {
    blob,
    base64,
    dataUrl,
    fileName: buildPaymentReceiptFileName(payment),
  };
}

const paymentReceiptRenderCache = new Map<string, Promise<RenderedReceiptResult>>();

export function getCachedPaymentReceiptPng(
  payment: PaymentRecord,
  balances: PaymentReceiptBalances,
  shop?: Shopkeeper | null,
): Promise<RenderedReceiptResult> {
  const fontId = getActiveFontOption().id;
  const numeralMode = getActiveNumeralMode();
  const cacheKey = `${payment.id}:${payment.date}:${payment.shopName}:${payment.amount}:${payment.method}:${payment.note ?? ''}:${balances.previousDue}:${balances.remainingDue}:${shop?.area ?? ''}:${fontId}:${numeralMode}`;
  const cached = paymentReceiptRenderCache.get(cacheKey);
  if (cached) return cached;

  if (paymentReceiptRenderCache.size >= 12) {
    const firstKey = paymentReceiptRenderCache.keys().next().value;
    if (firstKey) paymentReceiptRenderCache.delete(firstKey);
  }

  const promise = renderPaymentReceiptPng(payment, balances, shop).catch((err) => {
    paymentReceiptRenderCache.delete(cacheKey);
    throw err;
  });
  paymentReceiptRenderCache.set(cacheKey, promise);
  return promise;
}
