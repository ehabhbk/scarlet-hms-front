import { itemLabel } from './shared'
import type { Locale, PharmacySale } from '@/lib/types'

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c] ?? c))

export function printPharmacyReceipt(sale: PharmacySale, locale: Locale) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr'
  const label = (ar: string, en: string) => (locale === 'ar' ? ar : en)
  const rows = (sale.items ?? []).map((item) => `
    <tr>
      <td>${esc(itemLabel(item.medication, locale))}</td>
      <td>${esc(item.quantity)}</td>
      <td>${esc(item.unit_price)}</td>
      <td>${esc(item.line_total)}</td>
    </tr>`).join('')

  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8">
  <title>${esc(label('فاتورة صيدلية', 'Pharmacy Invoice'))} ${esc(sale.sale_number)}</title>
  <style>
    body { font-family: ${locale === 'ar' ? 'Cairo, Tahoma, sans-serif' : 'Inter, Arial, sans-serif'}; margin: 24px; color: #111; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .muted { color: #666; font-size: 12px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; margin: 18px 0; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border-bottom: 1px solid #ddd; padding: 8px 6px; text-align: start; }
    th { background: #f6f6f6; }
    .totals { margin-top: 18px; margin-inline-start: auto; width: 280px; font-size: 13px; }
    .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
    .totals .grand { border-top: 2px solid #111; font-weight: bold; font-size: 15px; margin-top: 6px; }
    .footer { margin-top: 28px; text-align: center; font-size: 11px; color: #777; }
  </style></head><body>
    <h1>${esc(label('سكارلت لإدارة المستشفيات — فاتورة صيدلية', 'Scarlet HMS — Pharmacy Invoice'))}</h1>
    <p class="muted">${esc(sale.sale_number)} · ${esc(label('التاريخ', 'Date'))}: ${esc(sale.sold_at)}</p>
    <div class="meta">
      <div>${esc(label('النوع', 'Type'))}: ${esc(sale.sale_type === 'prescription' ? label('وصفة', 'Prescription') : label('بيع مباشر', 'Walk-in'))}</div>
      <div>${esc(label('طريقة الدفع', 'Payment'))}: ${esc(sale.payment_method ?? '—')}</div>
      <div>${esc(label('المريض', 'Patient'))}: ${esc(sale.patient ? (locale === 'ar' ? `${sale.patient.first_name_ar ?? ''} ${sale.patient.last_name_ar ?? ''}` : `${sale.patient.first_name_en ?? ''} ${sale.patient.last_name_en ?? ''}`) : '—')}</div>
      <div>${esc(label('التأمين', 'Insurance'))}: ${esc(sale.insurance_provider?.name ?? '—')}</div>
    </div>
    <table><thead><tr>
      <th>${esc(label('الصنف', 'Item'))}</th>
      <th>${esc(label('الكمية', 'Qty'))}</th>
      <th>${esc(label('السعر', 'Price'))}</th>
      <th>${esc(label('الإجمالي', 'Total'))}</th>
    </tr></thead><tbody>${rows}</tbody></table>
    <div class="totals">
      <div><span>${esc(label('المجموع الفرعي', 'Subtotal'))}</span><span>${esc(sale.subtotal)}</span></div>
      <div><span>${esc(label('تغطية التأمين', 'Insurance coverage'))}</span><span>${esc(sale.insurance_amount)}</span></div>
      <div><span>${esc(label('حصة المريض', 'Patient share'))}</span><span>${esc(sale.patient_amount)}</span></div>
      <div><span>${esc(label('المدفوع', 'Paid'))}</span><span>${esc(sale.paid_amount)}</span></div>
      <div><span>${esc(label('المتبقي', 'Due'))}</span><span>${esc(sale.due_amount)}</span></div>
      <div class="grand"><span>${esc(label('الإجمالي', 'Total'))}</span><span>${esc(sale.total)}</span></div>
    </div>
    <p class="footer">${esc(label('شكراً لثقتكم بسكارلت', 'Thank you for trusting Scarlet'))}</p>
  </body></html>`

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument ?? iframe.contentWindow?.document
  if (!doc) {
    document.body.removeChild(iframe)
    return
  }
  doc.open()
  doc.write(html)
  doc.close()
  iframe.contentWindow?.focus()
  iframe.contentWindow?.print()
  window.setTimeout(() => document.body.contains(iframe) && document.body.removeChild(iframe), 1000)
}
