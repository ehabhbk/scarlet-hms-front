import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { CircleDollarSign, Loader2, Package, Printer, RefreshCw, TrendingUp } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { SearchSelect } from '@/components/ui/SearchSelect'
import { StatCard } from '@/components/ui/Card'
import { api } from '@/lib/api'
import { useFinance } from '@/lib/finance'
import { formatDateTime, formatNumber, todayInput } from '@/lib/format'
import { escapeHtml } from '@/utils/printReport'
import type { ApiEnvelope, Service } from '@/lib/types'

type Row = { id: number|null; code?: string|null; name_ar: string; name_en?: string|null; category?: string|null; count: number; gross: number; discount: number; net: number; patient_amount: number; insurance_amount: number }
type Resp = { rows: Row[]; totals: Record<string, number | string | null>; from: string|null; to: string|null }

export function ServiceStatsReportPage() {
  const { t } = useTranslation()
  const { locale, money, organization } = useFinance()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(todayInput())
  const [serviceId, setServiceId] = useState('')
  const [applied, setApplied] = useState({ from: '', to: todayInput(), serviceId: '' })

  const servicesQ = useQuery({
    queryKey: ['services', 'report-filter'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Service[]>>('/services', { params: { per_page: 100, is_active: true } })
      return data.data ?? []
    },
  })
  const q = useQuery({ queryKey: ['reports','service-stats',applied], queryFn: async () => { const { data } = await api.get<ApiEnvelope<Resp>>('/reports/service-stats', { params: { from: applied.from||undefined, to: applied.to||undefined, service_id: applied.serviceId||undefined } }); return data.data } })
  const rows = q.data?.rows ?? []
  const totals = q.data?.totals
  const nameOf = (r: Row) => (locale==='ar'?r.name_ar:r.name_en||r.name_ar)||'—'
  const serviceOptions = useMemo(() => (servicesQ.data ?? []).map((service) => ({
    value: String(service.id),
    label: (locale === 'ar' ? service.name_ar : service.name_en || service.name_ar) || service.code,
    hint: [service.code, service.category].filter(Boolean).join(' · '),
  })), [servicesQ.data, locale])

  const print = () => {
    if (!q.data) return
    const win = window.open('', '_blank', 'width=1100,height=850'); if(!win) return
    const body = rows.map((r,i)=>`<tr><td class="num">${i+1}</td><td>${escapeHtml(r.code||'-')}</td><td>${escapeHtml(nameOf(r))}</td><td class="num">${formatNumber(r.count||0,locale)}</td><td class="num">${escapeHtml(money(r.gross))}</td><td class="num">${escapeHtml(money(r.discount))}</td><td class="num"><strong>${escapeHtml(money(r.net))}</strong></td></tr>`).join('')
    win.document.write(`<!DOCTYPE html><html dir="${locale==='ar'?'rtl':'ltr'}"><head><meta charset="utf-8"/><title>${escapeHtml(t('reports.serviceStatsTitle'))}</title><style>
*{box-sizing:border-box}body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;margin:0;padding:18px;color:#1f2937;font-size:11px}@page{size:A4 landscape;margin:10mm}
.brand{display:flex;justify-content:space-between;border-bottom:3px solid #8A1538;padding-bottom:12px;margin-bottom:12px}.brand h1{margin:0;font-size:20px;color:#8A1538}.badge{background:#8A1538;color:#fff;padding:7px 16px;border-radius:999px;font-weight:700;font-size:12px}
.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 14px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;margin-bottom:14px}.meta span{color:#6b7280}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px}.kpi{border:1px solid #e5e7eb;border-radius:10px;padding:10px}.kpi .label{color:#6b7280;font-size:10px;display:block;margin-bottom:4px}.kpi .value{font-size:14px;font-weight:700}
h2{font-size:13px;margin:16px 0 6px;padding:6px 10px;background:#fdf2f5;border-${locale==='ar'?'right':'left'}:4px solid #8A1538;border-radius:4px;color:#4a0b1e}
table{width:100%;border-collapse:collapse;font-size:9.5px}th,td{border:1px solid #e5e7eb;padding:5px 6px;text-align:${locale==='ar'?'right':'left'}}th{background:#8A1538;color:#fff}.num{text-align:${locale==='ar'?'left':'right'};font-variant-numeric:tabular-nums}tbody tr:nth-child(even){background:#f8fafc}tfoot th{background:#e2e8f0;color:#0f172a}.footer{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:8px;color:#9ca3af;font-size:9px;display:flex;justify-content:space-between}
</style></head><body>
<div class="brand"><div><h1>${escapeHtml(organization.name||'')}</h1></div><div class="badge">${escapeHtml(t('reports.serviceStatsTitle'))}</div></div>
<div class="meta"><div><span>${escapeHtml(t('reports.from'))}:</span> <b>${escapeHtml(applied.from||t('reports.allTime'))}</b></div><div><span>${escapeHtml(t('reports.to'))}:</span> <b>${escapeHtml(applied.to||'-')}</b></div><div><span>${escapeHtml(t('common.date'))}:</span> <b>${escapeHtml(formatDateTime(new Date().toISOString(),locale))}</b></div></div>
<div class="kpis"><div class="kpi"><span class="label">${escapeHtml(t('reports.timesProvided'))}</span><span class="value">${formatNumber(Number(totals?.count||0),locale)}</span></div><div class="kpi"><span class="label">${escapeHtml(t('reports.grossAmount'))}</span><span class="value">${escapeHtml(money(totals?.gross))}</span></div><div class="kpi"><span class="label">${escapeHtml(t('reports.netAmount'))}</span><span class="value">${escapeHtml(money(totals?.net))}</span></div><div class="kpi"><span class="label">${escapeHtml(t('reports.insuranceShare'))}</span><span class="value">${escapeHtml(money(totals?.insurance_amount))}</span></div></div>
<h2>${escapeHtml(t('reports.serviceStatsTitle'))}</h2>
${rows.length?`<table><thead><tr><th>#</th><th>${escapeHtml(t('reports.serviceCode'))}</th><th>${escapeHtml(t('reports.serviceName'))}</th><th>${escapeHtml(t('reports.timesProvided'))}</th><th>${escapeHtml(t('reports.grossAmount'))}</th><th>${escapeHtml(t('reports.discount'))}</th><th>${escapeHtml(t('reports.netAmount'))}</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th colspan="3">${escapeHtml(locale==='ar'?'الإجمالي':'Total')}</th><th class="num">${formatNumber(Number(totals?.count||0),locale)}</th><th class="num">${escapeHtml(money(totals?.gross))}</th><th class="num">${escapeHtml(money(totals?.discount))}</th><th class="num">${escapeHtml(money(totals?.net))}</th></tr></tfoot></table>`:`<div class="empty" style="padding:10px;text-align:center;color:#9ca3af;border:1px dashed #d1d5db;border-radius:6px">${escapeHtml(t('reports.noRows'))}</div>`}
<div class="footer"><span>${escapeHtml(organization.name||'')}</span><span>${escapeHtml(formatDateTime(new Date().toISOString(),locale))}</span></div><script>window.onload=function(){window.print()}</script></body></html>`)
    win.document.close()
  }

  return (
    <div>
      <PageHeader title={t('reports.serviceStatsTitle')} subtitle={t('reports.serviceStatsSubtitle')} actions={<><Button variant="outline" onClick={()=>void q.refetch()} disabled={q.isFetching}><RefreshCw className={`h-4 w-4 ${q.isFetching?'animate-spin':''}`} />{t('common.refresh')}</Button><Button variant="outline" onClick={print} disabled={!q.data||q.isLoading}><Printer className="h-4 w-4" />{t('reports.print')}</Button></>} />
      <div className="card mb-5 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-end"><div><label className="mb-1.5 block text-xs font-bold text-ink-muted">{t('reports.from')}</label><input type="date" value={from} onChange={e=>setFrom(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" /></div><div><label className="mb-1.5 block text-xs font-bold text-ink-muted">{t('reports.to')}</label><input type="date" value={to} onChange={e=>setTo(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" /></div><div><label className="mb-1.5 block text-xs font-bold text-ink-muted">{t('reports.serviceName')}</label><SearchSelect value={serviceId} onChange={setServiceId} options={serviceOptions} placeholder={locale==='ar'?'ابحث بالخدمة أو الرمز...':'Search service or code...'} allLabel={locale==='ar'?'كل الخدمات':'All services'} /></div><Button onClick={()=>setApplied({from,to,serviceId})}>{t('reports.apply')}</Button></div></div>
      {q.isLoading ? <div className="card flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-scarlet-700" /></div> : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={t('reports.timesProvided')} value={formatNumber(Number(totals?.count||0),locale)} icon={Package} tone="scarlet" loading={false} />
            <StatCard label={t('reports.grossAmount')} value={money(totals?.gross)} icon={TrendingUp} tone="info" loading={false} />
            <StatCard label={t('reports.netAmount')} value={money(totals?.net)} icon={CircleDollarSign} tone="success" loading={false} />
            <StatCard label={t('reports.insuranceShare')} value={money(totals?.insurance_amount)} icon={CircleDollarSign} tone="warning" loading={false} />
          </div>
          <div className="card overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="bg-surface-muted text-[10px] uppercase tracking-wide text-ink-muted"><th className="px-4 py-2.5 text-start font-bold">#</th><th className="px-4 py-2.5 text-start font-bold">{t('reports.serviceCode')}</th><th className="px-4 py-2.5 text-start font-bold">{t('reports.serviceName')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.timesProvided')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.grossAmount')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.discount')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.netAmount')}</th></tr></thead>
            <tbody>{rows.length?rows.map((r,i)=>(<tr key={`${r.id}-${i}`} className="border-t border-line"><td className="px-4 py-2.5 text-xs text-ink-subtle">{i+1}</td><td className="px-4 py-2.5 text-xs text-ink-muted">{r.code||'—'}</td><td className="px-4 py-2.5 text-xs font-semibold text-ink">{nameOf(r)}</td><td className="px-4 py-2.5 text-end text-xs font-bold">{formatNumber(r.count||0,locale)}</td><td className="px-4 py-2.5 text-end text-xs">{money(r.gross)}</td><td className="px-4 py-2.5 text-end text-xs">{money(r.discount)}</td><td className="px-4 py-2.5 text-end text-xs font-extrabold text-scarlet-700">{money(r.net)}</td></tr>)):<tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-ink-subtle">{t('reports.noRows')}</td></tr>}</tbody>
            {rows.length?<tfoot><tr className="border-t border-line bg-surface-muted/50 font-bold"><td className="px-4 py-2.5 text-xs" colSpan={3}>{locale==='ar'?'الإجمالي':'Total'}</td><td className="px-4 py-2.5 text-end text-xs">{formatNumber(Number(totals?.count||0),locale)}</td><td className="px-4 py-2.5 text-end text-xs">{money(totals?.gross)}</td><td className="px-4 py-2.5 text-end text-xs">{money(totals?.discount)}</td><td className="px-4 py-2.5 text-end text-xs text-scarlet-700">{money(totals?.net)}</td></tr></tfoot>:null}
          </table></div>
        </div>
      )}
    </div>
  )
}
