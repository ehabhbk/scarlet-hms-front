import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, LockKeyhole, UnlockKeyhole } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader, StatCard } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDateTime } from '@/lib/format'
import type { PharmacyShift } from '@/lib/types'
import { PharmacyStatus, useMoney, usePharmacy } from './shared'

export function PharmacyShifts() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { branchId, locale, permissions, refresh } = usePharmacy()
  const money = useMoney()

  const [page, setPage] = useState(1)
  const [openModal, setOpenModal] = useState(false)
  const [openingCash, setOpeningCash] = useState('0')
  const [notes, setNotes] = useState('')
  const [closing, setClosing] = useState<PharmacyShift | null>(null)
  const [actualCash, setActualCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')

  const current = useQuery({
    queryKey: ['pharmacy', 'current-shift', branchId],
    queryFn: () => pharmacyApi.currentShift({ branch_id: branchId }),
    enabled: permissions.view,
  })
  const shifts = useQuery({
    queryKey: ['pharmacy', 'shifts', branchId, page],
    queryFn: () => pharmacyApi.shifts({ branch_id: branchId, page, per_page: 20 }),
    enabled: permissions.view,
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    refresh()
  }

  const open = useMutation({
    mutationFn: () => pharmacyApi.openShift({ branch_id: branchId, opening_cash: Number(openingCash) || 0, notes: notes || undefined }),
    onSuccess: () => { toast.success(t('pharmacy.shifts.openShift')); setOpenModal(false); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const close = useMutation({
    mutationFn: () => pharmacyApi.closeShift(closing!.id, {
      actual_cash: actualCash === '' ? undefined : Number(actualCash),
      notes: closeNotes || undefined,
    }),
    onSuccess: () => { toast.success(t('pharmacy.shifts.closeShift')); setClosing(null); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label={t('pharmacy.shifts.currentShift')} value={current.data ? t('pharmacy.status.open') : t('pharmacy.shifts.noOpenShift')} icon={CalendarClock} tone={current.data ? 'success' : 'warning'} />
        <StatCard label={t('pharmacy.shifts.openingCash')} value={money(current.data?.opening_cash)} icon={UnlockKeyhole} tone="info" />
        <StatCard label={t('pharmacy.shifts.expectedCash')} value={money(current.data?.expected_cash)} icon={LockKeyhole} tone="scarlet" />
      </div>

      <Card>
        <CardHeader
          title={t('pharmacy.shifts.title')}
          subtitle={t('pharmacy.shifts.subtitle')}
          action={permissions.shiftManage && !current.data ? <Button onClick={() => setOpenModal(true)}><UnlockKeyhole className="h-4 w-4" />{t('pharmacy.shifts.openShift')}</Button> : undefined}
        />
        {shifts.isLoading ? <TableSkeleton /> : !shifts.data?.data.length ? (
          <EmptyState icon={CalendarClock} title={t('pharmacy.shifts.noShifts')} />
        ) : (
          <div className="table-shell border-0 shadow-none">
            <table className="data-table">
              <thead><tr>
                <th>{t('pharmacy.shifts.currentShift')}</th>
                <th>{t('pharmacy.shifts.openedBy')}</th>
                <th>{t('pharmacy.shifts.openedAt')}</th>
                <th>{t('pharmacy.shifts.closedAt')}</th>
                <th className="text-end">{t('pharmacy.shifts.openingCash')}</th>
                <th className="text-end">{t('pharmacy.shifts.expectedCash')}</th>
                <th className="text-end">{t('pharmacy.shifts.actualCash')}</th>
                <th className="text-end">{t('pharmacy.shifts.variance')}</th>
                <th>{t('pharmacy.catalog.status')}</th>
                <th className="text-end">{t('common.actions')}</th>
              </tr></thead>
              <tbody>
                {shifts.data.data.map((shift) => (
                  <tr key={shift.id}>
                    <td className="font-mono text-xs font-bold text-scarlet-700">#{shift.id}</td>
                    <td>{shift.operator?.name ?? '—'}</td>
                    <td className="text-xs">{formatDateTime(shift.opened_at, locale)}</td>
                    <td className="text-xs">{shift.closed_at ? formatDateTime(shift.closed_at, locale) : '—'}</td>
                    <td className="text-end">{money(shift.opening_cash)}</td>
                    <td className="text-end font-semibold">{money(shift.expected_cash)}</td>
                    <td className="text-end">{shift.actual_cash != null ? money(shift.actual_cash) : '—'}</td>
                    <td className={`text-end font-bold ${Number(shift.variance ?? 0) !== 0 ? 'text-danger-600' : ''}`}>
                      {shift.variance != null ? money(shift.variance) : '—'}
                    </td>
                    <td><PharmacyStatus status={shift.status} /></td>
                    <td className="text-end">
                      {permissions.shiftManage && shift.status === 'open' ? (
                        <Button size="sm" variant="secondary" onClick={() => {
                          setClosing(shift)
                          setActualCash(String(shift.expected_cash))
                          setCloseNotes('')
                        }}>
                          {t('pharmacy.shifts.closeShift')}
                        </Button>
                      ) : <span className="text-xs text-ink-subtle">{shift.closer?.name ?? '—'}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={shifts.data?.meta?.pagination?.current_page ?? page}
          lastPage={shifts.data?.meta?.pagination?.last_page ?? 1}
          total={shifts.data?.meta?.pagination?.total ?? 0}
          from={shifts.data?.meta?.pagination?.from ?? null}
          to={shifts.data?.meta?.pagination?.to ?? null}
          onChange={setPage}
        />
      </Card>

      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title={t('pharmacy.shifts.openShift')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpenModal(false)}>{t('common.cancel')}</Button><Button loading={open.isPending} onClick={() => open.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="space-y-3">
          <Field label={t('pharmacy.shifts.openingCash')} required><Input type="number" step="0.01" min="0" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} /></Field>
          <Field label={t('pharmacy.shifts.notes')}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(closing)}
        onClose={() => setClosing(null)}
        title={t('pharmacy.shifts.closeShift')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setClosing(null)}>{t('common.cancel')}</Button><Button loading={close.isPending} onClick={() => { if (window.confirm(t('pharmacy.shifts.closeConfirm'))) close.mutate() }}>{t('common.confirm')}</Button></div>}
      >
        <div className="space-y-3">
          <div className="rounded-xl bg-surface-muted/60 p-3 text-sm">
            <div className="flex justify-between"><span className="text-ink-muted">{t('pharmacy.shifts.expectedCash')}</span><span className="font-bold">{money(closing?.expected_cash)}</span></div>
          </div>
          <Field label={t('pharmacy.shifts.actualCash')}>
            <Input type="number" step="0.01" min="0" value={actualCash} onChange={(e) => setActualCash(e.target.value)} />
          </Field>
          <Field label={t('pharmacy.shifts.notes')}><Textarea value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  )
}
