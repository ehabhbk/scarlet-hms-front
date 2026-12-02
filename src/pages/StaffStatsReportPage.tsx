import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { CircleDollarSign, Loader2, Printer, RefreshCw, Stethoscope, Users } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { SearchSelect } from '@/components/ui/SearchSelect'
import { StatCard } from '@/components/ui/Card'
import { api } from '@/lib/api'
import { useFinance } from '@/lib/finance'
import { formatDateTime, formatNumber, todayInput } from '@/lib/format'
import { escapeHtml } from '@/utils/printReport'
import type { ApiEnvelope } from '@/lib/types'

type Row = { id: number; name: string; role: 'doctor'|'nurse'; staff_type?: string|null; specialty?: string|null; patients_count: number; services_count: number; total_income: number; entitlement: number; net: number }
type Resp = { rows: Row[]; totals: Record<string, number | string | null>; from: string|null; to: string|null }
type StaffOpt = { id: number; name: string; username?: string|null; staff_type?: string|null; roles?: { name: string }[] }

export function StaffStatsReportPage() {
  const { t } = useTranslation()
  const { locale, money, organization } = useFinance()
  const [from, setFrom] = useState(''); const [to, setTo] = useState(todayInput())
  const [staffId, setStaffId] = useState('')
  const [applied, setApplied] = useState({ from: '', to: todayInput(), staffId: '' })

  const staffQ = useQuery({ queryKey: ['reception','staff','report-filter'], queryFn: async () => { const { data } = await api.get<ApiEnvelope<StaffOpt[]>>('/reception/staff'); return data.data ?? [] } })
  const q = useQuery({ queryKey: ['reports','staff-stats',applied], queryFn: async () => { const { data } = await api.get<ApiEnvelope<Resp>>('/reports/staff-stats', { params: { from: applied.from||undefined, to: applied.to||undefined, staff_id: applied.staffId||undefined } }); return data.data } })
  const rows = q.data?.rows ?? []; const totals = q.data?.totals
  const staffOptions = useMemo(() => (staffQ.data ?? []).map((staff) => {
    const role = staff.staff_type === 'nurse' || staff.roles?.some((role) => role.name === 'nurse')
      ? 'nurse'
      : 'doctor'
    return {
      value: String(staff.id),
      label: staff.name || staff.username || `#${staff.id}`,
      hint: role === 'doctor' ? t('reports.doctor') : t('reports.nurse'),
    }
  }), [staffQ.data, t])

  const print = () => {
    if (!q.data) return
    const win = window.open('', '_blank', 'width=1100,height=850'); if(!win) return
    const body = rows.map((r,i)=>`<tr><td class="num">${i+1}</td><td>${escapeHtml(r.name||'-')}</td><td>${escapeHtml(r.role==='doctor'?t('reports.doctor'):t('reports.nurse'))}</td><td class="num">${formatNumber(r.patients_count||0,locale)}</td><td class="num">${formatNumber(r.services_count||0,locale)}</td><td class="num">${escapeHtml(money(r.total_income))}</td><td class="num">${escapeHtml(money(r.entitlement))}</td><td class="num"><strong>${escapeHtml(money(r.net))}</strong></td></tr>`).join('')
    win.document.write(`<!DOCTYPE html><html dir="${locale==='ar'?'rtl':'ltr'}"><head><meta charset="utf-8"/><title>${escapeHtml(t('reports.staffStatsTitle'))}</title><style>
*{box-sizing:border-box}body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;margin:0;padding:18px;color:#1f2937;font-size:11px}@page{size:A4 landscape;margin:10mm}
.brand{display:flex;justify-content:space-between;border-bottom:3px solid #8A1538;padding-bottom:12px;margin-bottom:12px}.brand h1{margin:0;font-size:20px;color:#8A1538}.badge{background:#8A1538;color:#fff;padding:7px 16px;border-radius:999px;font-weight:700;font-size:12px}
.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 14px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;margin-bottom:14px}.meta span{color:#6b7280}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:16px}.kpi{border:1px solid #e5e7eb;border-radius:10px;padding:10px}.kpi .label{color:#6b7280;font-size:10px;display:block;margin-bottom:4px}.kpi .value{font-size:14px;font-weight:700}
h2{font-size:13px;margin:16px 0 6px;padding:6px 10px;background:#fdf2f5;border-${locale==='ar'?'right':'left'}:4px solid #8A1538;border-radius:4px;color:#4a0b1e}
table{width:100%;border-collapse:collapse;font-size:9.5px}th,td{border:1px solid #e5e7eb;padding:5px 6px;text-align:${locale==='ar'?'right':'left'}}th{background:#8A1538;color:#fff}.num{text-align:${locale==='ar'?'left':'right'};font-variant-numeric:tabular-nums}tbody tr:nth-child(even){background:#f8fafc}tfoot th{background:#e2e8f0;color:#0f172a}.footer{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:8px;color:#9ca3af;font-size:9px;display:flex;justify-content:space-between}
</style></head><body>
<div class="brand"><div><h1>${escapeHtml(organization.name||'')}</h1></div><div class="badge">${escapeHtml(t('reports.staffStatsTitle'))}</div></div>
<div class="meta"><div><span>${escapeHtml(t('reports.from'))}:</span> <b>${escapeHtml(applied.from||t('reports.allTime'))}</b></div><div><span>${escapeHtml(t('reports.to'))}:</span> <b>${escapeHtml(applied.to||'-')}</b></div><div><span>${escapeHtml(t('common.date'))}:</span> <b>${escapeHtml(formatDateTime(new Date().toISOString(),locale))}</b></div></div>
<div class="kpis"><div class="kpi"><span class="label">${escapeHtml(t('reports.patientsCountLabel'))}</span><span class="value">${formatNumber(Number(totals?.patients_count||0),locale)}</span></div><div class="kpi"><span class="label">${escapeHtml(t('reports.servicesCount'))}</span><span class="value">${formatNumber(Number(totals?.services_count||0),locale)}</span></div><div class="kpi"><span class="label">${escapeHtml(t('reports.totalIncome'))}</span><span class="value">${escapeHtml(money(totals?.total_income))}</span></div><div class="kpi"><span class="label">${escapeHtml(t('reports.entitlementAmount'))}</span><span class="value">${escapeHtml(money(totals?.entitlement))}</span></div><div class="kpi"><span class="label">${escapeHtml(t('reports.netAmount'))}</span><span class="value">${escapeHtml(money(totals?.net))}</span></div></div>
<h2>${escapeHtml(t('reports.doctorNurseEntitlements'))}</h2>
${rows.length?`<table><thead><tr><th>#</th><th>${escapeHtml(t('reports.staffName'))}</th><th>${escapeHtml(t('reports.staffRole'))}</th><th>${escapeHtml(t('reports.patientsCountLabel'))}</th><th>${escapeHtml(t('reports.servicesCount'))}</th><th>${escapeHtml(t('reports.totalIncome'))}</th><th>${escapeHtml(t('reports.entitlementAmount'))}</th><th>${escapeHtml(t('reports.netAmount'))}</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th colspan="3">${escapeHtml(locale==='ar'?'الإجمالي':'Total')}</th><th class="num">${formatNumber(Number(totals?.patients_count||0),locale)}</th><th class="num">${formatNumber(Number(totals?.services_count||0),locale)}</th><th class="num">${escapeHtml(money(totals?.total_income))}</th><th class="num">${escapeHtml(money(totals?.entitlement))}</th><th class="num">${escapeHtml(money(totals?.net))}</th></tr></tfoot></table>`:`<div class="empty" style="padding:10px;text-align:center;color:#9ca3af;border:1px dashed #d1d5db;border-radius:6px">${escapeHtml(t('reports.noRows'))}</div>`}
<div class="footer"><span>${escapeHtml(organization.name||'')}</span><span>${escapeHtml(formatDateTime(new Date().toISOString(),locale))}</span></div><script>window.onload=function(){window.print()}</script></body></html>`)
    win.document.close()
  }

  return (
    <div>
      <PageHeader title={t('reports.staffStatsTitle')} subtitle={t('reports.staffStatsSubtitle')} actions={<><Button variant="outline" onClick={()=>void q.refetch()} disabled={q.isFetching}><RefreshCw className={`h-4 w-4 ${q.isFetching?'animate-spin':''}`} />{t('common.refresh')}</Button><Button variant="outline" onClick={print} disabled={!q.data||q.isLoading}><Printer className="h-4 w-4" />{t('reports.print')}</Button></>} />
      <div className="card mb-5 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div><label className="mb-1.5 block text-xs font-bold text-ink-muted">{t('reports.from')}</label><input type="date" value={from} onChange={e=>setFrom(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" /></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink-muted">{t('reports.to')}</label><input type="date" value={to} onChange={e=>setTo(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" /></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink-muted">{locale==='ar'?'الطبيب/الممرض':'Doctor/Nurse'}</label><SearchSelect value={staffId} onChange={setStaffId} options={staffOptions} placeholder={locale==='ar'?'ابحث بالاسم...':'Search by name...'} allLabel={locale==='ar'?'كل الأطباء والممرضين':'All doctors & nurses'} /></div>
        <Button onClick={()=>setApplied({from,to,staffId})}>{t('reports.apply')}</Button>
      </div></div>
      {q.isLoading ? <div className="card flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-scarlet-700" /></div> : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label={t('reports.patientsCountLabel')} value={formatNumber(Number(totals?.patients_count||0),locale)} icon={Users} tone="info" loading={false} />
            <StatCard label={t('reports.servicesCount')} value={formatNumber(Number(totals?.services_count||0),locale)} icon={Stethoscope} tone="scarlet" loading={false} />
            <StatCard label={t('reports.totalIncome')} value={money(totals?.total_income)} icon={CircleDollarSign} tone="success" loading={false} />
            <StatCard label={t('reports.entitlementAmount')} value={money(totals?.entitlement)} icon={CircleDollarSign} tone="warning" loading={false} />
            <StatCard label={t('reports.netAmount')} value={money(totals?.net)} icon={CircleDollarSign} tone="neutral" loading={false} />
          </div>
          <div className="card overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="bg-surface-muted text-[10px] uppercase tracking-wide text-ink-muted"><th className="px-4 py-2.5 text-start font-bold">#</th><th className="px-4 py-2.5 text-start font-bold">{t('reports.staffName')}</th><th className="px-4 py-2.5 text-start font-bold">{t('reports.staffRole')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.patientsCountLabel')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.servicesCount')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.totalIncome')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.entitlementAmount')}</th><th className="px-4 py-2.5 text-end font-bold">{t('reports.netAmount')}</th></tr></thead>
            <tbody>{rows.length?rows.map((r,i)=>(<tr key={`${r.role}-${r.id}`} className="border-t border-line"><td className="px-4 py-2.5 text-xs text-ink-subtle">{i+1}</td><td className="px-4 py-2.5 text-xs font-semibold text-ink">{r.name||'—'}</td><td className="px-4 py-2.5"><Badge tone={r.role==='doctor'?'info':'success'}>{r.role==='doctor'?t('reports.doctor'):t('reports.nurse')}</Badge></td><td className="px-4 py-2.5 text-end text-xs font-bold">{formatNumber(r.patients_count||0,locale)}</td><td className="px-4 py-2.5 text-end text-xs font-bold">{formatNumber(r.services_count||0,locale)}</td><td className="px-4 py-2.5 text-end text-xs">{money(r.total_income)}</td><td className="px-4 py-2.5 text-end text-xs">{money(r.entitlement)}</td><td className="px-4 py-2.5 text-end text-xs font-extrabold text-scarlet-700">{money(r.net)}</td></tr>)):<tr><td colSpan={8} className="px-4 py-10 text-center text-xs text-ink-subtle">{t('reports.noRows')}</td></tr>}</tbody>
            {rows.length?<tfoot><tr className="border-t border-line bg-surface-muted/50 font-bold"><td className="px-4 py-2.5 text-xs" colSpan={3}>{locale==='ar'?'الإجمالي':'Total'}</td><td className="px-4 py-2.5 text-end text-xs">{formatNumber(Number(totals?.patients_count||0),locale)}</td><td className="px-4 py-2.5 text-end text-xs">{formatNumber(Number(totals?.services_count||0),locale)}</td><td className="px-4 py-2.5 text-end text-xs">{money(totals?.total_income)}</td><td className="px-4 py-2.5 text-end text-xs">{money(totals?.entitlement)}</td><td className="px-4 py-2.5 text-end text-xs text-scarlet-700">{money(totals?.net)}</td></tr></tfoot>:null}
          </table></div>
        </div>
      )}
    </div>
  )
}
