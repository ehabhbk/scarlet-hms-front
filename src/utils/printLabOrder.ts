import { escapeHtml } from './printReport'
import { patientDisplayName } from '@/lib/format'
import type { LabOrder, LabOrderItem, LabTestParameter, Patient } from '@/lib/types'

type RangeFlag = { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger'; code: '' | 'H' | 'L' }

function toLatinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
}

function parseReferenceRange(range?: string | null): { low: number; high: number } | null {
  const raw = toLatinDigits(String(range ?? '')).replace(/,/g, '')
  const numbers = raw.match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) ?? []
  if (numbers.length < 2) return null
  const [low, high] = numbers[0] <= numbers[1] ? [numbers[0], numbers[1]] : [numbers[1], numbers[0]]
  return { low, high }
}

function evaluateFlag(value: string | number | null | undefined, range?: string | null): RangeFlag {
  const raw = toLatinDigits(String(value ?? '').trim())
  const numericValue = Number(raw)
  const bounds = parseReferenceRange(range)
  if (!raw || !Number.isFinite(numericValue) || !bounds) return { label: '—', tone: 'neutral', code: '' }
  if (numericValue >= bounds.low && numericValue <= bounds.high) return { label: 'Normal', tone: 'success', code: '' }
  const isHigh = numericValue > bounds.high
  const width = Math.max(bounds.high - bounds.low, Math.abs(bounds.high), 1)
  const deviation = isHigh ? (numericValue - bounds.high) / width : (bounds.low - numericValue) / width
  if (deviation <= 0.15) return { label: isHigh ? 'Slightly high' : 'Slightly low', tone: 'warning', code: isHigh ? 'H' : 'L' }
  if (deviation <= 0.5) return { label: isHigh ? 'High' : 'Low', tone: 'warning', code: isHigh ? 'H' : 'L' }
  return { label: isHigh ? 'Markedly high' : 'Markedly low', tone: 'danger', code: isHigh ? 'H' : 'L' }
}

function hasResultValue(value: unknown): boolean {
  return String(value ?? '').trim().length > 0
}

function storedParameterValue(item: LabOrderItem, parameterId: number): string | null | undefined {
  return item.values?.find((value) => value.lab_test_parameter_id === parameterId)?.value
}

function itemHasPrintableValue(item: LabOrderItem): boolean {
  const parameters = item.test?.parameters ?? []
  if (parameters.length) return parameters.some((p) => hasResultValue(storedParameterValue(item, p.id)))
  return hasResultValue(item.result_value)
}

function printableItemFlags(item: LabOrderItem): RangeFlag[] {
  const parameters = item.test?.parameters ?? []
  if (parameters.length) {
    return parameters
      .filter((p) => hasResultValue(storedParameterValue(item, p.id)))
      .map((p) => evaluateFlag(storedParameterValue(item, p.id), p.reference_range))
  }
  return hasResultValue(item.result_value) ? [evaluateFlag(item.result_value, item.test?.reference_range)] : []
}

function englishFlag(flag: RangeFlag): { label: string; tone: string } {
  if (flag.tone === 'neutral') return { label: '—', tone: 'normal' }
  if (flag.tone === 'success') return { label: 'Normal', tone: 'normal' }
  const high = flag.code === 'H'
  if (flag.tone === 'danger') return { label: high ? 'Markedly high' : 'Markedly low', tone: high ? 'critical-high' : 'critical-low' }
  return { label: high ? 'High' : 'Low', tone: high ? 'high' : 'low' }
}

function reportImageClass(mode: string): string {
  return mode === 'wide' || mode === 'stretch' ? mode : ''
}

function pdfIcon(name: 'user' | 'calendar' | 'home' | 'stethoscope' | 'file' | 'hash'): string {
  const paths: Record<typeof name, string> = {
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22v-9h6v9"/>',
    stethoscope: '<path d="M6 3v6a5 5 0 0 0 10 0V3"/><path d="M4 3v3M8 3v3"/><path d="M17 3v6a5 5 0 0 1 2.6 4.4"/><circle cx="19.5" cy="16" r="3.2"/><path d="M19.5 19.2v1.3a4.5 4.5 0 0 1-9 0v-1.3"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  }
  const doctorIcon = name === 'stethoscope'
  const cls = doctorIcon ? 'p-icon p-icon-doctor' : 'p-icon'
  const sw = doctorIcon ? 2.4 : 2
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}

function donutInfo(flags: RangeFlag[]) {
  const abnormal = flags.filter((f) => f.tone === 'warning' || f.tone === 'danger').length
  const normal = flags.filter((f) => f.tone === 'success').length
  const total = Math.max(flags.length, 1)
  const abnormalPercent = Math.round((abnormal / total) * 100)
  const normalPercent = Math.round((normal / total) * 100)
  return {
    style: `background: conic-gradient(#7f1d1d 0 ${abnormalPercent}%, #bbf7d0 ${abnormalPercent}% ${abnormalPercent + normalPercent}%, #e5e7eb ${abnormalPercent + normalPercent}% 100%)`,
    label: abnormal ? `${abnormal}/${total}` : `${normal}/${total}`,
    caption: abnormal ? 'Abnormal' : 'Normal',
    abnormal,
    normal,
    total,
  }
}

export function printLabOrderReport(order: LabOrder, opts?: { patient?: Patient | null; settings?: Record<string, string>; locale?: string }) {
  const patient = opts?.patient ?? order.patient ?? null
  const settings = opts?.settings ?? {}
  const locale = opts?.locale ?? 'ar'
  const printableItems = (order.items ?? []).filter(itemHasPrintableValue)
  if (!printableItems.length) return false

  const logoUrl = settings.hospital_logo_url || ''
  const headerUrl = settings.lab_report_header_image_url || ''
  const headerMode = settings.lab_report_header_display_mode || 'normal'
  const footerUrl = settings.lab_report_footer_image_url || ''
  const footerMode = settings.lab_report_footer_display_mode || 'normal'
  const watermarkUrl = settings.lab_report_watermark_image_url || ''
  const watermarkMode = settings.lab_report_watermark_display_mode || 'normal'
  const hospitalName = settings.hospital_name_en || settings.hospital_name_ar || 'Scarlet'
  const hospitalAddress = settings.hospital_address_en || settings.hospital_address_ar || ''
  const hospitalPhone = settings.hospital_phone || ''
  const printedAt = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  const patientName = patientDisplayName(patient, locale as 'ar' | 'en')
  const gender = patient?.gender === 'female' ? 'أنثى' : patient?.gender === 'male' ? 'ذكر' : '—'
  const age = patient?.age != null ? `${patient.age} سنة` : '—'
  const address = patient?.address || '—'
  const doctorName = order.doctor?.name || '—'
  const sampleNo = String(order.registration_number ?? order.order_number)
  const visitNumber = (order as LabOrder & { visit_number?: string | number | null }).visit_number ?? '—'

  const summaryRows = printableItems.map((item) => {
    const flags = printableItemFlags(item)
    const abnormal = flags.some((f) => f.tone === 'warning' || f.tone === 'danger')
    const allNormal = flags.length > 0 && flags.every((f) => f.tone === 'success')
    const flag = abnormal ? { label: 'Abnormal', tone: 'high' } : allNormal ? { label: 'Normal', tone: 'normal' } : { label: '—', tone: 'normal' }
    return `<div class="summary-item"><span class="code" dir="ltr">${escapeHtml(item.test?.code ?? '—')}</span><span class="flag ${flag.tone}">${escapeHtml(flag.label)}</span></div>`
  }).join('')

  const sections = printableItems.map((item, itemIndex) => {
    const parameters = (item.test?.parameters ?? []) as LabTestParameter[]
    const filledParameters = parameters.filter((p) => hasResultValue(storedParameterValue(item, p.id)))
    const rows = filledParameters.length
      ? filledParameters.map((p, i) => {
          const value = storedParameterValue(item, p.id)
          const flag = englishFlag(evaluateFlag(value, p.reference_range))
          return `<tr><td class="num">${i + 1}</td><td dir="ltr">${escapeHtml(p.code ?? '—')}</td><td class="value" dir="ltr"><strong>${escapeHtml(value ?? '—')}</strong></td><td dir="ltr">${escapeHtml(p.unit ?? '—')}</td><td dir="ltr">${escapeHtml(p.reference_range ?? '—')}</td><td><span class="flag ${flag.tone}">${escapeHtml(flag.label)}</span></td></tr>`
        }).join('')
      : hasResultValue(item.result_value)
        ? (() => {
            const flag = englishFlag(evaluateFlag(item.result_value, item.test?.reference_range))
            return `<tr><td class="num">1</td><td dir="ltr">${escapeHtml(item.test?.code ?? '—')}</td><td class="value" dir="ltr"><strong>${escapeHtml(item.result_value ?? '—')}</strong></td><td dir="ltr">${escapeHtml(item.result_unit ?? item.test?.unit ?? '—')}</td><td dir="ltr">${escapeHtml(item.test?.reference_range ?? '—')}</td><td><span class="flag ${flag.tone}">${escapeHtml(flag.label)}</span></td></tr>`
          })()
        : ''
    if (!rows) return ''
    const donut = donutInfo(printableItemFlags(item))
    return `<section class="report-block">
  <div class="section-head"><div class="section-title"><span class="section-index">${itemIndex + 1}</span><div><h2 dir="ltr">${escapeHtml(item.test?.code ?? '—')} — ${escapeHtml(item.test?.name_en ?? item.test?.name_ar ?? '—')}</h2><p>Entered by ${escapeHtml(item.entered_by_user?.name ?? '—')} &nbsp;•&nbsp; Approved by ${escapeHtml(item.approved_by_user?.name ?? '—')}</p></div></div>
  <aside class="stat-panel"><div class="donut" style="${donut.style}"><span>${donut.label}</span></div><div><div class="stat-caption">${donut.caption}</div><div class="stat-count ${donut.abnormal ? '' : 'normal'}">${donut.abnormal ? `${donut.abnormal} of ${donut.total}` : `${donut.normal} of ${donut.total}`}</div><div class="stat-legend"><span><i class="legend-dot abnormal"></i>High/Low</span><span><i class="legend-dot normal"></i>Normal</span></div></div></aside></div>
  <table><thead><tr><th>#</th><th>Code</th><th>Result</th><th>Unit</th><th>Reference range</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
</section>`
  }).join('')

  const html = `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"/><title>Laboratory report — ${escapeHtml(sampleNo)}</title><style>
  :root{--scarlet:#8b1e3f;--ink:#1f2937;--muted:#6b7280;--line:#e5e7eb;--soft:#fdf4f6}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:Arial,"Helvetica Neue",sans-serif;color:var(--ink);margin:0;background:#eef1f5}
  .toolbar{position:sticky;top:0;z-index:20;display:flex;justify-content:flex-end;gap:8px;padding:10px 18px;background:#fff;border-bottom:1px solid var(--line)}
  .toolbar button{border:0;border-radius:8px;background:var(--scarlet);color:#fff;padding:9px 18px;font-weight:700;cursor:pointer;font-size:13px}
  .page{position:relative;width:210mm;min-height:297mm;margin:18px auto;padding:16mm 14mm;background:#fff;box-shadow:0 8px 30px rgba(15,23,42,.12);overflow:hidden}
  .watermark{position:absolute;inset:0;display:grid;place-items:center;opacity:.24;pointer-events:none;z-index:0;transform:rotate(-24deg)}
  .watermark img{width:75%;max-width:520px;object-fit:contain;filter:grayscale(100%) contrast(1.15)}
  .watermark span{font-size:72px;font-weight:900;letter-spacing:10px;color:var(--scarlet)}
  .content{position:relative;z-index:1}
  .brand-row{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:3px solid var(--scarlet);padding-bottom:12px}
  .brand-left{display:flex;align-items:center;gap:12px}
  .logo{width:56px;height:56px;object-fit:contain}
  .logo-fallback{width:56px;height:56px;border-radius:14px;background:var(--scarlet);color:#fff;display:grid;place-items:center;font-weight:900;font-size:22px}
  h1{font-size:20px;margin:0;color:var(--scarlet)} .tagline{font-size:11px;color:var(--muted);margin-top:3px}
  .sample-box{text-align:right;font-size:11px;line-height:1.7;min-width:170px} .sample-box strong{font-size:15px;color:var(--scarlet)}
  .banner{width:100%;max-height:90px;object-fit:contain;margin:10px 0 4px}
  .patient-card{margin-top:14px;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;background:var(--soft);border:1px solid #f0dde3;border-radius:10px;padding:10px;direction:rtl}
  .patient-card .span-2{grid-column:span 2}
  .patient-item{display:flex;align-items:center;gap:9px;min-width:0;padding:8px 10px;background:#fff;border:1px solid #f0dde3;border-radius:9px}
  .p-icon{width:22px;height:22px;padding:4px;color:var(--scarlet);background:var(--soft);border-radius:7px;flex:none}
  .p-icon-doctor{width:30px;height:30px;padding:6px;color:#fff;background:var(--scarlet);border-radius:9px}
  .label{font-size:9px;color:var(--muted);font-weight:700} .value-text{font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .donut{position:relative;width:64px;height:64px;border-radius:50%;display:grid;place-items:center;flex:none}
  .donut::after{content:"";position:absolute;inset:8px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px #6b7280}
  .donut span{position:relative;z-index:1;font-size:12px;font-weight:900;color:#111827}
  .stat-panel{flex:none;display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:8px;border-right:1px solid #9ca3af;padding-right:10px}
  .stat-caption{font-size:8px;font-weight:900;color:#374151;text-transform:uppercase} .stat-count{font-size:11px;font-weight:900;color:#7f1d1d} .stat-count.normal{color:#166534}
  .stat-legend{display:flex;flex-direction:column;gap:1px;font-size:8px;color:#374151} .stat-legend span{display:inline-flex;align-items:center;gap:4px}
  .legend-dot{width:6px;height:6px;border-radius:50%;display:inline-block;border:1px solid #6b7280} .legend-dot.abnormal{background:#7f1d1d} .legend-dot.normal{background:#bbf7d0}
  .summary{margin-top:14px;border:1px solid #9ca3af;border-radius:10px;padding:10px 12px;background:var(--soft)}
  .summary h2{margin:0 0 8px;font-size:12px;color:#111827;text-transform:uppercase} .summary-grid{display:flex;flex-wrap:wrap;gap:6px}
  .summary-item{display:inline-flex;align-items:center;gap:8px;border:1px solid #9ca3af;background:#fff;border-radius:8px;padding:4px 8px}
  .summary-item .code{font-size:11px;font-weight:800;color:#111827}
  .report-block{margin-top:18px;break-inside:avoid}
  .section-head{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;color:#111827;border:2px solid #111827;border-bottom:0;border-radius:8px 8px 0 0;padding:8px 12px}
  .section-title{display:flex;align-items:center;gap:10px;min-width:0}
  .section-index{width:26px;height:26px;border-radius:50%;background:#111827;color:#fff;display:grid;place-items:center;font-weight:900;font-size:12px;flex:none}
  .section-head h2{font-size:13px;margin:0;font-weight:900;color:#111827} .section-head p{font-size:10px;margin:2px 0 0;color:#374151}
  table{width:100%;border-collapse:collapse;font-size:11px}
  th{background:#f3f4f6;color:#111827;text-align:left;padding:7px 8px;border:1px solid #9ca3af;font-size:10px;font-weight:900;text-transform:uppercase}
  td{padding:7px 8px;border:1px solid #9ca3af;vertical-align:middle} tbody tr:nth-child(even){background:#fafbfc}
  td.num{width:28px;text-align:center;color:#374151} td.value strong{font-size:13px;color:#111827}
  .flag{display:inline-block;min-width:56px;text-align:center;border-radius:999px;padding:2px 8px;font-size:9px;font-weight:900;background:#fff;border:1px solid currentColor}
  .flag.normal{color:#166534} .flag.high,.flag.low{color:#92400e} .flag.critical-high,.flag.critical-low{color:#991b1b}
  .footer{margin-top:20px;border-top:1px solid #9ca3af;padding-top:10px;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;font-size:10px;color:#374151}
  .signature{min-width:180px;text-align:center} .signature-line{border-top:1px solid #111827;margin-top:22px;padding-top:4px;font-weight:900;color:#111827}
  .footer-image{max-height:48px;max-width:100%;object-fit:contain}
  @media print{body{background:#fff}.toolbar{display:none}.page{width:210mm;min-height:297mm;margin:0;box-shadow:none}.watermark{position:fixed;inset:0}}
  @page{size:A4;margin:0}
  </style></head><body>
  <div class="toolbar"><button type="button" onclick="window.print()">Save as PDF / Print</button></div>
  <main class="page">
    <div class="watermark">${watermarkUrl ? `<img class="${reportImageClass(watermarkMode)}" src="${escapeHtml(watermarkUrl)}" alt="watermark"/>` : '<span>SCARLET</span>'}</div>
    <div class="content">
      <header class="brand-row"><div class="brand-left">${logoUrl ? `<img class="logo" src="${escapeHtml(logoUrl)}" alt="logo"/>` : '<div class="logo-fallback">S</div>'}<div><h1>${escapeHtml(hospitalName)}</h1><div class="tagline">Laboratory result report</div></div></div>
      <div class="sample-box">Sample no. <strong dir="ltr">${escapeHtml(sampleNo)}</strong><br/>Printed: ${escapeHtml(printedAt)}<br/>Tests: ${printableItems.length}</div></header>
      ${headerUrl ? `<img class="banner ${reportImageClass(headerMode)}" src="${escapeHtml(headerUrl)}" alt="header"/>` : ''}
      <section class="patient-card">
        <div class="span-2 patient-item">${pdfIcon('user')}<div><div class="label">اسم المريض</div><div class="value-text">${escapeHtml(patientName)}</div></div></div>
        <div class="patient-item">${pdfIcon('user')}<div><div class="label">الجنس</div><div class="value-text">${escapeHtml(gender)}</div></div></div>
        <div class="patient-item">${pdfIcon('calendar')}<div><div class="label">العمر</div><div class="value-text">${escapeHtml(age)}</div></div></div>
        <div class="span-2 patient-item">${pdfIcon('home')}<div><div class="label">العنوان</div><div class="value-text">${escapeHtml(address)}</div></div></div>
        <div class="span-2 patient-item">${pdfIcon('stethoscope')}<div><div class="label">الطبيب المعالج</div><div class="value-text">${escapeHtml(doctorName)}</div></div></div>
        <div class="span-2 patient-item">${pdfIcon('file')}<div><div class="label">رقم الملف</div><div class="value-text" dir="ltr">${escapeHtml(patient?.mrn ?? '—')}</div></div></div>
        <div class="span-2 patient-item">${pdfIcon('hash')}<div><div class="label">رقم الزيارة</div><div class="value-text" dir="ltr">${escapeHtml(String(visitNumber))}</div></div></div>
      </section>
      <section class="summary"><h2>Result summary</h2><div class="summary-grid">${summaryRows}</div></section>
      ${sections}
      <footer class="footer"><div><div>Total tests: ${printableItems.length} — All results entered and approved</div>${hospitalAddress || hospitalPhone ? `<div style="margin-top:4px">${escapeHtml(hospitalAddress)}${hospitalAddress && hospitalPhone ? ' &nbsp;•&nbsp; ' : ''}${escapeHtml(hospitalPhone)}</div>` : ''}${footerUrl ? `<img class="footer-image ${reportImageClass(footerMode)}" src="${escapeHtml(footerUrl)}" alt="footer"/>` : ''}</div><div class="signature">Approved by<div class="signature-line">${escapeHtml(printableItems[0]?.approved_by_user?.name ?? '—')}</div></div></footer>
    </div>
  </main></body></html>`

  const win = window.open('', '_blank', 'width=900,height=700')
  if (!win) return false
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  return true
}
