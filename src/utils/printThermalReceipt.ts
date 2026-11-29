import { formatDate } from '@/lib/format'
import type { Locale } from '@/lib/types'
import type { PrintOrganization } from './printReport'
import { escapeHtml } from './printReport'

export interface ThermalReceiptLine {
  label: string
  value: string
  strong?: boolean
}

export interface ThermalReceiptTotal {
  label: string
  value: string
  strong?: boolean
}

export interface ThermalReceiptOptions {
  title: string
  organization?: PrintOrganization | null
  locale?: Locale
  width?: '58' | '80'
  lines: ThermalReceiptLine[]
  totalLabel?: string
  totalValue?: string
  totals?: ThermalReceiptTotal[]
  footerNote?: string
  generatedAt?: Date
}

/**
 * Opens a compact print window sized for a thermal receipt printer (58/80mm).
 */
export function printThermalReceipt(options: ThermalReceiptOptions): boolean {
  const win = window.open('', '_blank', 'width=420,height=900')
  if (! win) return false

  const width = options.width === '58' ? '58' : '80'
  const organization = options.organization ?? {}
  const locale = options.locale ?? 'ar'
  const generatedAt = options.generatedAt ?? new Date()

  const linesHtml = options.lines
    .map(
      (line) => `
        <div class="row${line.strong ? ' strong' : ''}">
          <span class="label">${escapeHtml(line.label)}</span>
          <span class="dots"></span>
          <span class="value">${escapeHtml(line.value)}</span>
        </div>`,
    )
    .join('')

  const totals: ThermalReceiptTotal[] = options.totals?.length
    ? options.totals
    : options.totalValue
      ? [{ label: options.totalLabel || 'الإجمالي', value: options.totalValue, strong: true }]
      : []
  const totalHtml = totals.length
    ? `<div class="totals">${totals.map((total) => `
        <div class="total${total.strong === false ? ' subtle' : ''}">
          <span>${escapeHtml(total.label)}</span><b>${escapeHtml(total.value)}</b>
        </div>`).join('')}</div>`
    : ''

  win.document.write(`
    <html dir="rtl"><head><meta charset="utf-8" /><title>${escapeHtml(options.title)}</title>
    <style>
      *{box-sizing:border-box;}
      @page{size:${width}mm auto;margin:0;}
      body{
        font-family:'Segoe UI',Tahoma,Arial,sans-serif;
        margin:0 auto;
        padding:4mm;
        width:${width}mm;
        color:#111;
        font-size:${width === '58' ? '10px' : '11px'};
        line-height:1.45;
        background:#fff;
      }
      .center{text-align:center;}
      .org{font-size:${width === '58' ? '14px' : '16px'};font-weight:800;margin-bottom:2px;}
      .meta{color:#555;font-size:9px;margin-bottom:8px;}
      .title{font-weight:800;text-align:center;margin:8px 0;}
      .dash{border-top:1px dashed #333;margin:8px 0;}
      .row{display:flex;align-items:baseline;gap:4px;margin:3px 0;}
      .row .label{white-space:nowrap;}
      .row .dots{flex:1;border-bottom:1px dotted #aaa;transform:translateY(-3px);}
      .row .value{font-weight:700;text-align:left;white-space:normal;overflow-wrap:anywhere;}
      .row.strong .value{font-size:13px;}
      .totals{border-top:2px solid #111;margin-top:10px;padding-top:8px;}
       .total{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:3px 0;font-size:13px;font-weight:800;}
       .total b{white-space:nowrap;}
       .total.subtle{font-size:11px;font-weight:700;color:#333;}
      .footer{text-align:center;color:#666;font-size:9px;margin-top:12px;}
      @media print{body{padding:3mm;}}
    </style></head><body>
      <div class="center org">${escapeHtml(organization.name || 'مستشفى سكارلت العام')}</div>
      ${organization.address ? `<div class="center meta">${escapeHtml(organization.address)}</div>` : ''}
      ${organization.phone ? `<div class="center meta">هاتف: ${escapeHtml(organization.phone)}</div>` : ''}
      <div class="dash"></div>
      <div class="title">${escapeHtml(options.title)}</div>
      <div class="dash"></div>
      ${linesHtml}
      ${totalHtml}
      <div class="dash"></div>
      ${options.footerNote ? `<div class="footer">${escapeHtml(options.footerNote)}</div>` : ''}
      <div class="footer">${escapeHtml(formatDate(generatedAt, locale, true))}</div>
      <script>window.onload = function(){ window.print(); };</script>
    </body></html>
  `)
  win.document.close()
  return true
}
