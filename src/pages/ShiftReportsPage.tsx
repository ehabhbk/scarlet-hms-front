import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  Building2,
  CircleDollarSign,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  Stethoscope,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { StatCard } from '@/components/ui/Card'
import { api } from '@/lib/api'
import { useFinance } from '@/lib/finance'
import { formatDate, formatDateTime, formatNumber } from '@/lib/format'
import { escapeHtml } from '@/utils/printReport'
import type { ApiEnvelope, ReceptionShiftBrief, ReceptionShiftSummary } from '@/lib/types'

function statusTone(status?: string) {
  return status === 'open' ? 'success' : 'neutral'
}

export function ShiftReportsPage() {
  const { t } = useTranslation()
  const { locale, money, organization } = useFinance()
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null)

  const shiftsQuery = useQuery({
    queryKey: ['reports', 'shifts'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionShiftBrief[]>>('/reception/shifts', {
        params: { per_page: 100 },
      })
      return data.data ?? []
    },
  })

  const summaryQuery = useQuery({
    queryKey: ['reports', 'shift-summary', selectedShiftId ?? 'current'],
    queryFn: async () => {
      const url = selectedShiftId ? `/reception/shifts/${selectedShiftId}` : '/reception/shifts/current'
      const { data } = await api.get<ApiEnvelope<ReceptionShiftSummary | null>>(url)
      return data.data ?? null
    },
  })

  const shifts = shiftsQuery.data ?? []
  const summary = summaryQuery.data
  const shift = summary?.shift
  const totals = summary?.totals
  const loading = shiftsQuery.isLoading || summaryQuery.isLoading

  const byStaff = useMemo(
    () => [...(totals?.by_staff ?? [])].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
    [totals?.by_staff],
  )
  const byDepartment = useMemo(
    () => [...(totals?.by_department ?? [])].sort((a, b) => b.amount - a.amount || (b.count - a.count)),
    [totals?.by_department],
  )
  const byPaymentMethod = totals?.by_payment_method ?? []
  const byUser = totals?.by_user ?? []

  const staffTotals = useMemo(() => {
    const doctors = byStaff.filter((s) => s.role === 'doctor')
    const nurses = byStaff.filter((s) => s.role === 'nurse')
    return {
      doctorAmount: doctors.reduce((sum, s) => sum + Number(s.amount || 0), 0),
      nurseAmount: nurses.reduce((sum, s) => sum + Number(s.amount || 0), 0),
      doctorCount: doctors.length,
      nurseCount: nurses.length,
    }
  }, [byStaff])

  const handlePrint = () => {
    if (!summary || !shift) return
    const win = window.open('', '_blank', 'width=1100,height=850')
    if (!win) return

    const shiftStatus = shift.status === 'open' ? t('reports.shiftOpen') : t('reports.shiftClosed')
    const orgName = escapeHtml(organization.name || '')
    const orgMeta = [organization.address, organization.phone ? `${locale === 'ar' ? 'هاتف' : 'Phone'}: ${organization.phone}` : null]
      .filter(Boolean)
      .map((v) => `<p>${escapeHtml(v)}</p>`)
      .join('')

    const staffRows = byStaff.map((s, i) => `<tr>
      <td class="num">${i + 1}</td>
      <td>${escapeHtml(s.name || '-')}</td>
      <td>${escapeHtml(s.role === 'doctor' ? t('reports.doctor') : t('reports.nurse'))}</td>
      <td>${escapeHtml(s.specialty || '-')}</td>
      <td class="num">${formatNumber(Number(s.count || 0), locale)}</td>
      <td class="num"><strong>${escapeHtml(money(s.amount))}</strong></td>
    </tr>`).join('')

    const deptRows = byDepartment.map((d, i) => {
      const name = locale === 'ar' ? d.name_ar : (d.name_en || d.name_ar)
      return `<tr>
        <td class="num">${i + 1}</td>
        <td>${escapeHtml(name || '-')}</td>
        <td class="num">${formatNumber(Number(d.count || 0), locale)}</td>
        <td class="num"><strong>${escapeHtml(money(d.amount))}</strong></td>
      </tr>`
    }).join('')

    const paymentRows = byPaymentMethod.map((p, i) => {
      const name = locale === 'ar' ? p.name_ar : (p.name_en || p.name_ar)
      return `<tr>
        <td class="num">${i + 1}</td>
        <td>${escapeHtml(name || '-')}</td>
        <td class="num">${formatNumber(Number(p.count || 0), locale)}</td>
        <td class="num"><strong>${escapeHtml(money(p.amount))}</strong></td>
      </tr>`
    }).join('')

    const userRows = byUser.map((u, i) => {
      const methods = (u.by_payment_method || []).map((m) => {
        const name = locale === 'ar' ? m.name_ar : (m.name_en || m.name_ar)
        return `${escapeHtml(name || '-')}: ${escapeHtml(money(m.amount))}`
      }).join('<br/>')
      return `<tr>
      <td class="num">${i + 1}</td>
      <td>${escapeHtml(u.name || '-')}</td>
      <td class="num">${formatNumber(Number(u.count || 0), locale)}</td>
      <td class="num"><strong>${escapeHtml(money(u.amount))}</strong></td>
      <td class="items">${methods || '-'}</td>
    </tr>`
    }).join('')

    const summaryRows = [
      [t('reports.openingBalance'), totals?.opening_balance],
      [t('reports.gross'), totals?.gross],
      [t('reports.discount'), totals?.discount],
      [t('reports.totalNet'), totals?.net],
      [t('reports.patientAmount'), totals?.patient_amount],
      [t('reports.insuranceAmount'), totals?.insurance_amount],
      [t('reports.collected'), totals?.collected],
      [t('reports.outstanding'), totals?.outstanding],
      [t('reports.expectedCash'), totals?.expected_cash],
    ].map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td class="num">${escapeHtml(money(value))}</td></tr>`).join('')

    win.document.write(`<!DOCTYPE html>
<html dir="${locale === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(t('reports.shiftTitle'))} - ${escapeHtml(shift.shift_number)}</title>
<style>
  *{box-sizing:border-box;}
  body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;margin:0;padding:18px;color:#1f2937;font-size:11px;background:#fff;}
  @page{size:A4 portrait;margin:10mm;}
  .brand{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:3px solid #8A1538;padding-bottom:12px;margin-bottom:12px;}
  .brand-main{display:flex;align-items:center;gap:12px;}
  .brand h1{margin:0;font-size:20px;color:#8A1538;}
  .brand p{margin:2px 0;color:#6b7280;font-size:10px;}
  .doc-badge{background:#8A1538;color:#fff;padding:7px 16px;border-radius:999px;font-weight:700;font-size:12px;white-space:nowrap;}
  .meta{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 14px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:10.5px;}
  .meta span{color:#6b7280;}
  .meta b{color:#111827;font-weight:600;}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;}
  .kpi{border:1px solid #e5e7eb;border-radius:10px;padding:10px;background:#fff;}
  .kpi .label{color:#6b7280;font-size:10px;display:block;margin-bottom:4px;}
  .kpi .value{font-size:14px;font-weight:700;color:#111827;}
  .kpi.green .value{color:#047857;}
  .kpi.red .value{color:#b91c1c;}
  h2{font-size:13px;margin:16px 0 6px;padding:6px 10px;background:#fdf2f5;border-${locale === 'ar' ? 'right' : 'left'}:4px solid #8A1538;border-radius:4px;color:#4a0b1e;}
  table{width:100%;border-collapse:collapse;font-size:9.5px;margin-bottom:4px;}
  th,td{border:1px solid #e5e7eb;padding:5px 6px;text-align:${locale === 'ar' ? 'right' : 'left'};vertical-align:middle;}
  th{background:#8A1538;color:#fff;font-weight:600;font-size:9.5px;}
  tbody tr:nth-child(even){background:#f8fafc;}
  tfoot th{background:#e2e8f0;color:#0f172a;}
  .num{text-align:${locale === 'ar' ? 'left' : 'right'};font-variant-numeric:tabular-nums;white-space:nowrap;}
  .items{font-size:9px;color:#374151;line-height:1.5;}
  .empty{padding:8px;text-align:center;color:#9ca3af;border:1px dashed #d1d5db;border-radius:6px;margin-bottom:6px;}
  .final table th{width:58%;background:#f8fafc;color:#374151;}
  .final table td{font-weight:700;}
  .footer{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:8px;color:#9ca3af;font-size:9px;display:flex;justify-content:space-between;}
  .avoid{page-break-inside:avoid;}
  thead{display:table-header-group;}
  @media print{body{padding:0;}}
</style>
</head>
<body>
  <div class="brand">
    <div class="brand-main">
      <div>
        <h1>${orgName || escapeHtml(locale === 'ar' ? 'مستشفى سكارلت العام' : 'Scarlet General Hospital')}</h1>
        ${orgMeta}
      </div>
    </div>
    <div class="doc-badge">${escapeHtml(t('reports.shiftTitle'))}</div>
  </div>

  <div class="meta">
    <div><span>${escapeHtml(t('reports.shiftNumber'))}:</span> <b>${escapeHtml(shift.shift_number || '-')}</b></div>
    <div><span>${escapeHtml(t('reports.shiftDate'))}:</span> <b>${escapeHtml(shift.shift_date ? formatDate(shift.shift_date, locale) : '-')}</b></div>
    <div><span>${escapeHtml(t('reports.shiftStatus'))}:</span> <b>${escapeHtml(shiftStatus)}</b></div>
    <div><span>${escapeHtml(t('reports.shiftOpenedBy'))}:</span> <b>${escapeHtml(shift.opened_by_name || '-')}</b></div>
    <div><span>${escapeHtml(t('reports.shiftOpenedAt'))}:</span> <b>${escapeHtml(shift.opened_at ? formatDateTime(shift.opened_at, locale) : '-')}</b></div>
    <div><span>${escapeHtml(t('reports.shiftClosedAt'))}:</span> <b>${escapeHtml(shift.closed_at ? formatDateTime(shift.closed_at, locale) : '-')}</b></div>
  </div>

  <div class="kpis">
    <div class="kpi green"><span class="label">${escapeHtml(t('reports.totalCollected'))}</span><span class="value">${escapeHtml(money(totals?.collected))}</span></div>
    <div class="kpi"><span class="label">${escapeHtml(t('reports.totalNet'))}</span><span class="value">${escapeHtml(money(totals?.net))}</span></div>
    <div class="kpi"><span class="label">${escapeHtml(t('reports.totalPatientsCount'))}</span><span class="value">${formatNumber(Number(totals?.receipts_count || 0), locale)}</span></div>
    <div class="kpi ${Number(totals?.outstanding || 0) > 0 ? 'red' : 'green'}"><span class="label">${escapeHtml(t('reports.outstanding'))}</span><span class="value">${escapeHtml(money(totals?.outstanding))}</span></div>
  </div>

  <section class="avoid">
    <h2>${escapeHtml(t('reports.cashiersSummary'))}</h2>
    ${byUser.length ? `<table>
      <thead><tr>
        <th style="width:36px">#</th>
        <th>${escapeHtml(t('reports.user'))}</th>
        <th>${escapeHtml(t('reports.count'))}</th>
        <th>${escapeHtml(t('reports.totalRevenue'))}</th>
        <th>${escapeHtml(t('reports.paymentMethodsByUser'))}</th>
      </tr></thead>
      <tbody>${userRows}</tbody>
      <tfoot><tr>
        <th colspan="2">${escapeHtml(locale === 'ar' ? 'الإجمالي' : 'Total')}</th>
        <th class="num">${formatNumber(byUser.reduce((s, r) => s + Number(r.count || 0), 0), locale)}</th>
        <th class="num">${escapeHtml(money(byUser.reduce((s, r) => s + Number(r.amount || 0), 0)))}</th>
        <th></th>
      </tr></tfoot>
    </table>` : `<div class="empty">${escapeHtml(t('reports.noUsers'))}</div>`}
  </section>

  <section class="avoid">
    <h2>${escapeHtml(t('reports.doctorNurseEntitlements'))}</h2>
    ${byStaff.length ? `<table>
      <thead><tr>
        <th style="width:36px">#</th>
        <th>${escapeHtml(t('reports.staffName'))}</th>
        <th>${escapeHtml(t('reports.staffRole'))}</th>
        <th>${escapeHtml(locale === 'ar' ? 'التخصص' : 'Specialty')}</th>
        <th>${escapeHtml(t('reports.servicesCount'))}</th>
        <th>${escapeHtml(t('reports.entitlementAmount'))}</th>
      </tr></thead>
      <tbody>${staffRows}</tbody>
      <tfoot><tr>
        <th colspan="4">${escapeHtml(locale === 'ar' ? 'الإجمالي' : 'Total')}</th>
        <th class="num">${formatNumber(byStaff.reduce((s, r) => s + Number(r.count || 0), 0), locale)}</th>
        <th class="num">${escapeHtml(money(byStaff.reduce((s, r) => s + Number(r.amount || 0), 0)))}</th>
      </tr></tfoot>
    </table>` : `<div class="empty">${escapeHtml(t('reports.noEntitlements'))}</div>`}
  </section>

  <section class="avoid">
    <h2>${escapeHtml(t('reports.departmentsSummary'))}</h2>
    ${byDepartment.length ? `<table>
      <thead><tr>
        <th style="width:36px">#</th>
        <th>${escapeHtml(t('reports.department'))}</th>
        <th>${escapeHtml(t('reports.patientsCount'))}</th>
        <th>${escapeHtml(t('reports.departmentIncome'))}</th>
      </tr></thead>
      <tbody>${deptRows}</tbody>
      <tfoot><tr>
        <th colspan="2">${escapeHtml(locale === 'ar' ? 'الإجمالي' : 'Total')}</th>
        <th class="num">${formatNumber(byDepartment.reduce((s, r) => s + Number(r.count || 0), 0), locale)}</th>
        <th class="num">${escapeHtml(money(byDepartment.reduce((s, r) => s + Number(r.amount || 0), 0)))}</th>
      </tr></tfoot>
    </table>` : `<div class="empty">${escapeHtml(t('reports.noDepartments'))}</div>`}
  </section>

  <section class="avoid">
    <h2>${escapeHtml(t('reports.paymentMethodsSummary'))}</h2>
    ${byPaymentMethod.length ? `<table>
      <thead><tr>
        <th style="width:36px">#</th>
        <th>${escapeHtml(t('reports.paymentMethod'))}</th>
        <th>${escapeHtml(t('reports.count'))}</th>
        <th>${escapeHtml(t('reports.amount'))}</th>
      </tr></thead>
      <tbody>${paymentRows}</tbody>
      <tfoot><tr>
        <th colspan="2">${escapeHtml(locale === 'ar' ? 'الإجمالي' : 'Total')}</th>
        <th class="num">${formatNumber(byPaymentMethod.reduce((s, r) => s + Number(r.count || 0), 0), locale)}</th>
        <th class="num">${escapeHtml(money(byPaymentMethod.reduce((s, r) => s + Number(r.amount || 0), 0)))}</th>
      </tr></tfoot>
    </table>` : `<div class="empty">${escapeHtml(t('reports.noPayments'))}</div>`}
  </section>



  <section class="avoid final">
    <h2>${escapeHtml(t('reports.financialSummary'))}</h2>
    <table><tbody>${summaryRows}</tbody></table>
  </section>

  <div class="footer">
    <span>${orgName} — ${escapeHtml(t('reports.shiftTitle'))} ${escapeHtml(shift.shift_number || '')}</span>
    <span>${escapeHtml(formatDateTime(new Date().toISOString(), locale))}</span>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`)
    win.document.close()
  }

  return (
    <div>
      <PageHeader
        title={t('reports.shiftTitle')}
        subtitle={t('reports.shiftSubtitle')}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => { void shiftsQuery.refetch(); void summaryQuery.refetch() }}
              disabled={shiftsQuery.isFetching || summaryQuery.isFetching}
            >
              <RefreshCw className={`h-4 w-4 ${shiftsQuery.isFetching || summaryQuery.isFetching ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
            <Button variant="outline" onClick={handlePrint} disabled={!summary || loading}>
              <Printer className="h-4 w-4" />
              {t('reports.print')}
            </Button>
          </>
        }
      />

      <div className="card mb-5 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:max-w-sm">
            <label className="mb-1.5 block text-xs font-bold text-ink-muted">{t('reports.selectShift')}</label>
            <select
              value={selectedShiftId ?? ''}
              onChange={(e) => setSelectedShiftId(e.target.value ? Number(e.target.value) : null)}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none transition focus:border-scarlet-300 focus:ring-2 focus:ring-scarlet-100"
            >
              <option value="">{t('reports.currentShift')}</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shift_number} — {s.shift_date ? formatDate(s.shift_date, locale) : '—'} ({s.status === 'open' ? t('reports.shiftOpen') : t('reports.shiftClosed')})
                </option>
              ))}
            </select>
          </div>
          {shift ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusTone(shift.status)} dot>
                {shift.status === 'open' ? t('reports.shiftOpen') : t('reports.shiftClosed')}
              </Badge>
              <span className="text-xs text-ink-muted">{shift.shift_number}</span>
              <span className="text-xs text-ink-subtle">•</span>
              <span className="text-xs text-ink-muted">{shift.shift_date ? formatDate(shift.shift_date, locale) : '—'}</span>
            </div>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="card flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-scarlet-700" />
        </div>
      ) : !summary ? (
        <div className="card py-16 text-center text-sm text-ink-subtle">{t('reports.noShiftSelected')}</div>
      ) : (
﻿        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={t('reports.totalCollected')} value={money(totals?.collected)} icon={CircleDollarSign} tone="success" loading={false} />
            <StatCard label={t('reports.totalNet')} value={money(totals?.net)} icon={TrendingUp} tone="scarlet" loading={false} />
            <StatCard label={t('reports.totalPatientsCount')} value={formatNumber(Number(totals?.receipts_count || 0), locale)} icon={Users} tone="info" loading={false} />
            <StatCard label={t('reports.outstanding')} value={money(totals?.outstanding)} icon={Receipt} tone="warning" loading={false} />
          </div>

          <div className="card">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <UserRound className="h-4 w-4 text-scarlet-700" />
                <h2 className="text-sm font-bold text-ink">{t('reports.cashiersSummary')}</h2>
              </div>
              <Badge tone="neutral">{formatNumber(byUser.length, locale)}</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface-muted text-[10px] uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-2.5 text-start font-bold">#</th>
                    <th className="px-4 py-2.5 text-start font-bold">{t('reports.user')}</th>
                    <th className="px-4 py-2.5 text-end font-bold">{t('reports.count')}</th>
                    <th className="px-4 py-2.5 text-end font-bold">{t('reports.totalRevenue')}</th>
                    <th className="px-4 py-2.5 text-start font-bold">{t('reports.paymentMethodsByUser')}</th>
                  </tr>
                </thead>
                <tbody>
                  {byUser.length ? byUser.map((u, i) => (
                    <tr key={u.id ?? u.username ?? u.name} className="border-t border-line align-top">
                      <td className="px-4 py-2.5 text-xs text-ink-subtle">{i + 1}</td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-ink">{u.name || '—'}</td>
                      <td className="px-4 py-2.5 text-end text-xs font-bold text-ink">{formatNumber(Number(u.count || 0), locale)}</td>
                      <td className="px-4 py-2.5 text-end text-xs font-extrabold text-scarlet-700">{money(u.amount)}</td>
                      <td className="px-4 py-2.5 text-xs text-ink-muted">
                        {(u.by_payment_method || []).length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {(u.by_payment_method || []).map((m) => {
                              const name = locale === 'ar' ? m.name_ar : (m.name_en || m.name_ar)
                              return (
                                <span key={`${m.code}-${m.id ?? 'none'}`} className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[11px]">
                                  <span>{name}</span>
                                  <b className="text-ink">{money(m.amount)}</b>
                                </span>
                              )
                            })}
                          </div>
                        ) : '—'}
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-xs text-ink-subtle">{t('reports.noUsers')}</td></tr>
                  )}
                </tbody>
                {byUser.length ? (
                  <tfoot>
                    <tr className="border-t border-line bg-surface-muted/50 font-bold">
                      <td className="px-4 py-2.5 text-xs text-ink" colSpan={2}>{locale === 'ar' ? 'الإجمالي' : 'Total'}</td>
                      <td className="px-4 py-2.5 text-end text-xs text-ink">{formatNumber(byUser.reduce((s, r) => s + Number(r.count || 0), 0), locale)}</td>
                      <td className="px-4 py-2.5 text-end text-xs text-scarlet-700">{money(byUser.reduce((s, r) => s + Number(r.amount || 0), 0))}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-3">
            <div className="card xl:col-span-2">
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <Stethoscope className="h-4 w-4 text-scarlet-700" />
                  <h2 className="text-sm font-bold text-ink">{t('reports.doctorNurseEntitlements')}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="info">{t('reports.doctor')}: {formatNumber(staffTotals.doctorCount, locale)}</Badge>
                  <Badge tone="success">{t('reports.nurse')}: {formatNumber(staffTotals.nurseCount, locale)}</Badge>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-surface-muted text-[10px] uppercase tracking-wide text-ink-muted">
                      <th className="px-4 py-2.5 text-start font-bold">#</th>
                      <th className="px-4 py-2.5 text-start font-bold">{t('reports.staffName')}</th>
                      <th className="px-4 py-2.5 text-start font-bold">{t('reports.staffRole')}</th>
                      <th className="px-4 py-2.5 text-start font-bold">{locale === 'ar' ? 'التخصص' : 'Specialty'}</th>
                      <th className="px-4 py-2.5 text-end font-bold">{t('reports.servicesCount')}</th>
                      <th className="px-4 py-2.5 text-end font-bold">{t('reports.entitlementAmount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byStaff.length ? byStaff.map((s, i) => (
                      <tr key={`${s.role}-${s.id}`} className="border-t border-line">
                        <td className="px-4 py-2.5 text-xs text-ink-subtle">{i + 1}</td>
                        <td className="px-4 py-2.5 text-xs font-semibold text-ink">{s.name || '—'}</td>
                        <td className="px-4 py-2.5"><Badge tone={s.role === 'doctor' ? 'info' : 'success'}>{s.role === 'doctor' ? t('reports.doctor') : t('reports.nurse')}</Badge></td>
                        <td className="px-4 py-2.5 text-xs text-ink-muted">{s.specialty || '—'}</td>
                        <td className="px-4 py-2.5 text-end text-xs font-bold text-ink">{formatNumber(Number(s.count || 0), locale)}</td>
                        <td className="px-4 py-2.5 text-end text-xs font-extrabold text-scarlet-700">{money(s.amount)}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-ink-subtle">{t('reports.noEntitlements')}</td></tr>
                    )}
                  </tbody>
                  {byStaff.length ? (
                    <tfoot>
                      <tr className="border-t border-line bg-surface-muted/50 font-bold">
                        <td className="px-4 py-2.5 text-xs text-ink" colSpan={4}>{locale === 'ar' ? 'الإجمالي' : 'Total'}</td>
                        <td className="px-4 py-2.5 text-end text-xs text-ink">{formatNumber(byStaff.reduce((s, r) => s + Number(r.count || 0), 0), locale)}</td>
                        <td className="px-4 py-2.5 text-end text-xs text-scarlet-700">{money(byStaff.reduce((s, r) => s + Number(r.amount || 0), 0))}</td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </div>

            <div className="card">
              <div className="border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-scarlet-700" />
                  <h2 className="text-sm font-bold text-ink">{t('reports.paymentMethodsSummary')}</h2>
                </div>
              </div>
              <div className="divide-y divide-line">
                {byPaymentMethod.length ? byPaymentMethod.map((p) => {
                  const name = locale === 'ar' ? p.name_ar : (p.name_en || p.name_ar)
                  return (
                    <div key={`${p.code}-${p.id ?? 'none'}`} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink">{name}</p>
                        <p className="text-[11px] text-ink-muted">{formatNumber(Number(p.count || 0), locale)} {t('reports.count')}</p>
                      </div>
                      <span className="text-xs font-extrabold text-ink">{money(p.amount)}</span>
                    </div>
                  )
                }) : <div className="px-5 py-10 text-center text-xs text-ink-subtle">{t('reports.noPayments')}</div>}
              </div>
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <div className="card">
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-scarlet-700" />
                  <h2 className="text-sm font-bold text-ink">{t('reports.departmentsSummary')}</h2>
                </div>
                <Badge tone="neutral">{formatNumber(byDepartment.length, locale)}</Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-surface-muted text-[10px] uppercase tracking-wide text-ink-muted">
                      <th className="px-4 py-2.5 text-start font-bold">{t('reports.department')}</th>
                      <th className="px-4 py-2.5 text-end font-bold">{t('reports.patientsCount')}</th>
                      <th className="px-4 py-2.5 text-end font-bold">{t('reports.departmentIncome')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byDepartment.length ? byDepartment.map((d) => {
                      const name = locale === 'ar' ? d.name_ar : (d.name_en || d.name_ar)
                      return (
                        <tr key={d.id ?? name} className="border-t border-line">
                          <td className="px-4 py-2.5 text-xs font-semibold text-ink">{name || '—'}</td>
                          <td className="px-4 py-2.5 text-end text-xs font-bold text-ink">{formatNumber(Number(d.count || 0), locale)}</td>
                          <td className="px-4 py-2.5 text-end text-xs font-extrabold text-scarlet-700">{money(d.amount)}</td>
                        </tr>
                      )
                    }) : (
                      <tr><td colSpan={3} className="px-4 py-10 text-center text-xs text-ink-subtle">{t('reports.noDepartments')}</td></tr>
                    )}
                  </tbody>
                  {byDepartment.length ? (
                    <tfoot>
                      <tr className="border-t border-line bg-surface-muted/50 font-bold">
                        <td className="px-4 py-2.5 text-xs text-ink">{locale === 'ar' ? 'الإجمالي' : 'Total'}</td>
                        <td className="px-4 py-2.5 text-end text-xs text-ink">{formatNumber(byDepartment.reduce((s, r) => s + Number(r.count || 0), 0), locale)}</td>
                        <td className="px-4 py-2.5 text-end text-xs text-scarlet-700">{money(byDepartment.reduce((s, r) => s + Number(r.amount || 0), 0))}</td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <Receipt className="h-4 w-4 text-scarlet-700" />
                <h2 className="text-sm font-bold text-ink">{t('reports.financialSummary')}</h2>
              </div>
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                {[
                  [t('reports.openingBalance'), totals?.opening_balance],
                  [t('reports.gross'), totals?.gross],
                  [t('reports.discount'), totals?.discount],
                  [t('reports.totalNet'), totals?.net],
                  [t('reports.patientAmount'), totals?.patient_amount],
                  [t('reports.insuranceAmount'), totals?.insurance_amount],
                  [t('reports.collected'), totals?.collected],
                  [t('reports.outstanding'), totals?.outstanding],
                  [t('reports.expectedCash'), totals?.expected_cash],
                  [t('reports.paidReceipts'), totals?.paid_receipts_count, true],
                  [t('reports.unpaidReceipts'), totals?.unpaid_receipts_count, true],
                  [t('reports.receiptsCount'), totals?.receipts_count, true],
                ].map(([label, value, plain]) => (
                  <div key={String(label)} className="rounded-xl border border-line bg-surface-muted/30 px-3 py-2.5">
                    <p className="text-[11px] font-semibold text-ink-muted">{label as string}</p>
                    <p className="mt-1 text-sm font-extrabold text-ink">
                      {plain ? formatNumber(Number(value || 0), locale) : money(value)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
