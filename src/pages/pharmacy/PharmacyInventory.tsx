import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowRightLeft, Boxes, SlidersHorizontal, Warehouse } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader, StatCard } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { Tabs } from '@/components/ui/Tabs'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDate, formatDateTime } from '@/lib/format'
import { itemLabel, useMoney, usePharmacy } from './shared'

export function PharmacyInventory() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { branchId, locale, permissions } = usePharmacy()
  const money = useMoney()

  const [tab, setTab] = useState('batches')
  const [search, setSearch] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [page, setPage] = useState(1)

  const [warehouseModal, setWarehouseModal] = useState(false)
  const [whForm, setWhForm] = useState({ code: '', name_ar: '', name_en: '', is_default: false })
  const [adjustModal, setAdjustModal] = useState(false)
  const [adjustForm, setAdjustForm] = useState({ medication_id: '', medication_batch_id: '', new_quantity: '', reason: '' })
  const [transferModal, setTransferModal] = useState(false)
  const [transferForm, setTransferForm] = useState({ medication_id: '', from_warehouse_id: '', to_warehouse_id: '', quantity: '', reason: '' })

  const warehouses = useQuery({
    queryKey: ['pharmacy', 'warehouses', branchId],
    queryFn: () => pharmacyApi.warehouses({ branch_id: branchId }),
    enabled: permissions.inventoryView,
  })
  const medications = useQuery({
    queryKey: ['pharmacy', 'medications-all'],
    queryFn: () => pharmacyApi.medications({ per_page: 100 }),
    enabled: permissions.inventoryView,
  })
  const batches = useQuery({
    queryKey: ['pharmacy', 'batches', branchId, search, warehouseId, page],
    queryFn: () => pharmacyApi.batches({ branch_id: branchId, search, warehouse_id: warehouseId, page, per_page: 25 }),
    enabled: permissions.inventoryView && tab === 'batches',
  })
  const movements = useQuery({
    queryKey: ['pharmacy', 'movements', branchId, warehouseId, page],
    queryFn: () => pharmacyApi.movements({ branch_id: branchId, warehouse_id: warehouseId, page, per_page: 25 }),
    enabled: permissions.inventoryView && tab === 'movements',
  })
  const alerts = useQuery({
    queryKey: ['pharmacy', 'alerts', branchId],
    queryFn: () => pharmacyApi.alerts({ branch_id: branchId }),
    enabled: permissions.inventoryView && tab === 'alerts',
  })
  const valuation = useQuery({
    queryKey: ['pharmacy', 'valuation', branchId, warehouseId],
    queryFn: () => pharmacyApi.valuation({ branch_id: branchId, warehouse_id: warehouseId }),
    enabled: permissions.inventoryView && tab === 'valuation',
  })

  const medMap = useMemo(() => new Map((medications.data?.data ?? []).map((m) => [m.id, m])), [medications.data])
  const whList = warehouses.data?.data ?? []
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    queryClient.invalidateQueries({ queryKey: ['medications'] })
  }

  const createWarehouse = useMutation({
    mutationFn: () => pharmacyApi.createWarehouse({ ...whForm, branch_id: branchId ?? undefined }),
    onSuccess: () => { toast.success(t('pharmacy.inventory.addWarehouse')); setWarehouseModal(false); setWhForm({ code: '', name_ar: '', name_en: '', is_default: false }); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const toggleDefault = useMutation({
    mutationFn: (id: number) => pharmacyApi.updateWarehouse(id, { is_default: false }),
    onSuccess: () => { toast.success(t('common.saved')); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const adjust = useMutation({
    mutationFn: () => pharmacyApi.adjustStock({
      branch_id: branchId,
      warehouse_id: warehouseId || undefined,
      medication_id: Number(adjustForm.medication_id),
      medication_batch_id: adjustForm.medication_batch_id ? Number(adjustForm.medication_batch_id) : undefined,
      new_quantity: Number(adjustForm.new_quantity),
      reason: adjustForm.reason,
    }),
    onSuccess: () => { toast.success(t('pharmacy.inventory.adjust')); setAdjustModal(false); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const transfer = useMutation({
    mutationFn: () => pharmacyApi.transferStock({
      medication_id: Number(transferForm.medication_id),
      from_warehouse_id: Number(transferForm.from_warehouse_id),
      to_warehouse_id: Number(transferForm.to_warehouse_id),
      quantity: Number(transferForm.quantity),
      reason: transferForm.reason || undefined,
    }),
    onSuccess: () => { toast.success(t('pharmacy.inventory.transfer')); setTransferModal(false); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          items={[
            { id: 'batches', label: t('pharmacy.inventory.batches') },
            { id: 'warehouses', label: t('pharmacy.inventory.warehouses') },
            { id: 'movements', label: t('pharmacy.inventory.movements') },
            { id: 'alerts', label: t('pharmacy.inventory.alerts') },
            { id: 'valuation', label: t('pharmacy.inventory.valuation') },
          ]}
          value={tab}
          onChange={(id) => { setTab(id); setPage(1) }}
        />
        {permissions.inventoryManage ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setAdjustModal(true)}><SlidersHorizontal className="h-4 w-4" />{t('pharmacy.inventory.adjust')}</Button>
            <Button variant="outline" size="sm" onClick={() => setTransferModal(true)}><ArrowRightLeft className="h-4 w-4" />{t('pharmacy.inventory.transfer')}</Button>
            <Button size="sm" onClick={() => setWarehouseModal(true)}>{t('pharmacy.inventory.addWarehouse')}</Button>
          </div>
        ) : null}
      </div>

      {tab === 'batches' || tab === 'movements' ? (
        <Card>
          <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
            {tab === 'batches' ? (
              <Field label={t('common.search')} className="min-w-56 flex-1">
                <Input placeholder={t('pharmacy.inventory.batchNumber')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
              </Field>
            ) : null}
            <Field label={t('pharmacy.inventory.warehouses')} className="w-52">
              <Select value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setPage(1) }}>
                <option value="">{t('common.all')}</option>
                {whList.map((w) => <option key={w.id} value={w.id}>{itemLabel(w, locale)}</option>)}
              </Select>
            </Field>
          </div>
          {tab === 'batches' ? (
            batches.isLoading ? <TableSkeleton /> : !batches.data?.data.length ? (
              <EmptyState icon={Boxes} title={t('pharmacy.inventory.noBatches')} />
            ) : (
              <div className="table-shell border-0 shadow-none">
                <table className="data-table">
                  <thead><tr>
                    <th>{t('pharmacy.pos.medication')}</th>
                    <th>{t('pharmacy.inventory.warehouses')}</th>
                    <th>{t('pharmacy.inventory.batchNumber')}</th>
                    <th>{t('pharmacy.inventory.expiresAt')}</th>
                    <th className="text-end">{t('pharmacy.inventory.onHand')}</th>
                    <th className="text-end">{t('pharmacy.inventory.cost')}</th>
                    <th className="text-end">{t('pharmacy.catalog.salePrice')}</th>
                  </tr></thead>
                  <tbody>
                    {batches.data.data.map((b) => (
                      <tr key={b.id}>
                        <td><p className="font-semibold">{itemLabel(b.medication, locale)}</p><p className="text-xs text-ink-subtle">{b.medication?.code}</p></td>
                        <td>{itemLabel(b.warehouse, locale)}</td>
                        <td className="font-mono text-xs font-bold">{b.batch_number}</td>
                        <td>
                          <span className={b.is_expired ? 'font-bold text-danger-600' : ''}>
                            {b.expires_at ? formatDate(b.expires_at, locale) : '—'}
                          </span>
                        </td>
                        <td className="text-end font-bold">{money(b.quantity_on_hand)}</td>
                        <td className="text-end">{money(b.purchase_price)}</td>
                        <td className="text-end">{money(b.sale_price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : movements.isLoading ? <TableSkeleton /> : !movements.data?.data.length ? (
            <EmptyState icon={Boxes} title={t('pharmacy.inventory.noMovements')} />
          ) : (
            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead><tr>
                  <th>{t('pharmacy.inventory.occurredAt')}</th>
                  <th>{t('pharmacy.pos.medication')}</th>
                  <th>{t('pharmacy.inventory.movementType')}</th>
                  <th className="text-end">{t('pharmacy.inventory.quantity')}</th>
                  <th>{t('pharmacy.inventory.reference')}</th>
                  <th>{t('pharmacy.inventory.performer')}</th>
                  <th>{t('pharmacy.catalog.notes')}</th>
                </tr></thead>
                <tbody>
                  {movements.data.data.map((m) => (
                    <tr key={m.id}>
                      <td className="text-xs">{formatDateTime(m.occurred_at, locale)}</td>
                      <td>{itemLabel(m.medication, locale)}</td>
                      <td><span className="font-mono text-xs font-semibold">{m.movement_type}</span></td>
                      <td className={`text-end font-bold ${Number(m.quantity) < 0 ? 'text-danger-600' : 'text-success-700'}`}>{money(m.quantity)}</td>
                      <td className="text-xs text-ink-subtle">{[m.reference_type, m.reference_id].filter(Boolean).join(' #') || '—'}</td>
                      <td>{m.performer?.name ?? '—'}</td>
                      <td className="text-xs text-ink-subtle">{m.notes ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            page={(tab === 'batches' ? batches.data : movements.data)?.meta?.pagination?.current_page ?? page}
            lastPage={(tab === 'batches' ? batches.data : movements.data)?.meta?.pagination?.last_page ?? 1}
            total={(tab === 'batches' ? batches.data : movements.data)?.meta?.pagination?.total ?? 0}
            from={(tab === 'batches' ? batches.data : movements.data)?.meta?.pagination?.from ?? null}
            to={(tab === 'batches' ? batches.data : movements.data)?.meta?.pagination?.to ?? null}
            onChange={setPage}
          />
        </Card>
      ) : null}

      {tab === 'warehouses' ? (
        <Card>
          <CardHeader title={t('pharmacy.inventory.warehouses')} />
          {warehouses.isLoading ? <TableSkeleton /> : !whList.length ? (
            <EmptyState icon={Warehouse} title={t('common.noData')} />
          ) : (
            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead><tr>
                  <th>{t('pharmacy.inventory.warehouseCode')}</th>
                  <th>{t('pharmacy.inventory.warehouseNameAr')}</th>
                  <th>{t('pharmacy.inventory.warehouseNameEn')}</th>
                  <th>{t('pharmacy.inventory.isDefault')}</th>
                  <th>{t('pharmacy.catalog.status')}</th>
                </tr></thead>
                <tbody>
                  {whList.map((w) => (
                    <tr key={w.id}>
                      <td className="font-mono text-xs font-bold">{w.code}</td>
                      <td className="font-semibold">{w.name_ar}</td>
                      <td>{w.name_en ?? '—'}</td>
                      <td>
                        {w.is_default ? <span className="font-bold text-scarlet-700">✓</span>
                          : permissions.inventoryManage ? (
                            <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`${t('pharmacy.inventory.isDefault')}?`)) toggleDefault.mutate(w.id) }}>
                              {t('pharmacy.inventory.isDefault')}
                            </Button>
                          ) : '—'}
                      </td>
                      <td>{w.is_active ? t('pharmacy.status.active') : t('pharmacy.status.inactive')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'alerts' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label={t('pharmacy.inventory.expiring')} value={alerts.data?.counts.expiring ?? 0} icon={AlertTriangle} tone="warning" loading={alerts.isLoading} />
            <StatCard label={t('pharmacy.inventory.expired')} value={alerts.data?.counts.expired ?? 0} icon={AlertTriangle} tone="danger" loading={alerts.isLoading} />
            <StatCard label={t('pharmacy.inventory.lowStock')} value={alerts.data?.counts.low_stock ?? 0} icon={Boxes} tone="scarlet" loading={alerts.isLoading} />
          </div>
          {alerts.isLoading ? <TableSkeleton /> : !alerts.data || (!alerts.data.expiring.length && !alerts.data.expired.length && !alerts.data.low_stock.length) ? (
            <Card><EmptyState icon={Boxes} title={t('pharmacy.inventory.noAlerts')} /></Card>
          ) : (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <Card>
                <CardHeader title={t('pharmacy.inventory.expiring')} />
                <div className="table-shell border-0 shadow-none">
                  <table className="data-table">
                    <thead><tr><th>{t('pharmacy.pos.medication')}</th><th>{t('pharmacy.inventory.batchNumber')}</th><th>{t('pharmacy.inventory.expiresAt')}</th><th className="text-end">{t('pharmacy.inventory.onHand')}</th></tr></thead>
                    <tbody>
                      {[...alerts.data.expired, ...alerts.data.expiring].map((b) => (
                        <tr key={b.id}>
                          <td className="font-semibold">{itemLabel(b.medication, locale)}</td>
                          <td className="font-mono text-xs">{b.batch_number}</td>
                          <td className={b.is_expired ? 'font-bold text-danger-600' : 'text-warning-700'}>{b.expires_at ? formatDate(b.expires_at, locale) : '—'}</td>
                          <td className="text-end font-bold">{money(b.quantity_on_hand)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card>
                <CardHeader title={t('pharmacy.inventory.lowStock')} />
                <div className="table-shell border-0 shadow-none">
                  <table className="data-table">
                    <thead><tr><th>{t('pharmacy.pos.medication')}</th><th>{t('pharmacy.catalog.code')}</th><th className="text-end">{t('pharmacy.inventory.onHand')}</th><th className="text-end">{t('pharmacy.catalog.minStock')}</th></tr></thead>
                    <tbody>
                      {alerts.data.low_stock.map((m) => (
                        <tr key={m.id}>
                          <td className="font-semibold">{itemLabel(m, locale)}</td>
                          <td className="font-mono text-xs">{m.code}</td>
                          <td className="text-end font-bold text-danger-600">{money(m.stock_quantity)}</td>
                          <td className="text-end">{money(Math.max(Number(m.reorder_level ?? 0), Number(m.min_stock ?? 0)))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </div>
      ) : null}

      {tab === 'valuation' ? (
        <Card>
          <CardHeader
            title={t('pharmacy.inventory.valuation')}
            action={
              <Select className="w-48" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                <option value="">{t('common.all')}</option>
                {whList.map((w) => <option key={w.id} value={w.id}>{itemLabel(w, locale)}</option>)}
              </Select>
            }
          />
          {valuation.isLoading ? <TableSkeleton /> : !valuation.data?.items.length ? (
            <EmptyState icon={Boxes} title={t('common.noData')} />
          ) : (
            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead><tr>
                  <th>{t('pharmacy.pos.medication')}</th>
                  <th className="text-end">{t('pharmacy.inventory.quantity')}</th>
                  <th className="text-end">{t('pharmacy.inventory.costValue')}</th>
                  <th className="text-end">{t('pharmacy.inventory.saleValue')}</th>
                </tr></thead>
                <tbody>
                  {valuation.data.items.map((row) => (
                    <tr key={row.medication_id}>
                      <td className="font-semibold">{itemLabel(medMap.get(row.medication_id), locale)}</td>
                      <td className="text-end">{money(row.quantity)}</td>
                      <td className="text-end">{money(row.cost_value)}</td>
                      <td className="text-end">{money(row.sale_value)}</td>
                    </tr>
                  ))}
                  <tr className="bg-surface-muted font-extrabold">
                    <td>{t('pharmacy.inventory.total')}</td>
                    <td className="text-end">{money(valuation.data.totals.quantity)}</td>
                    <td className="text-end">{money(valuation.data.totals.cost_value)}</td>
                    <td className="text-end">{money(valuation.data.totals.sale_value)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      <Modal
        open={warehouseModal}
        onClose={() => setWarehouseModal(false)}
        title={t('pharmacy.inventory.addWarehouse')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setWarehouseModal(false)}>{t('common.cancel')}</Button><Button loading={createWarehouse.isPending} onClick={() => createWarehouse.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="space-y-3">
          <Field label={t('pharmacy.inventory.warehouseCode')} required><Input value={whForm.code} onChange={(e) => setWhForm({ ...whForm, code: e.target.value })} /></Field>
          <Field label={t('pharmacy.inventory.warehouseNameAr')} required><Input value={whForm.name_ar} onChange={(e) => setWhForm({ ...whForm, name_ar: e.target.value })} /></Field>
          <Field label={t('pharmacy.inventory.warehouseNameEn')}><Input value={whForm.name_en} onChange={(e) => setWhForm({ ...whForm, name_en: e.target.value })} /></Field>
          <Field label={t('pharmacy.inventory.isDefault')}><Input type="checkbox" className="w-auto" checked={whForm.is_default} onChange={(e) => setWhForm({ ...whForm, is_default: e.target.checked })} /></Field>
        </div>
      </Modal>

      <Modal
        open={adjustModal}
        onClose={() => setAdjustModal(false)}
        title={t('pharmacy.inventory.adjust')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setAdjustModal(false)}>{t('common.cancel')}</Button><Button loading={adjust.isPending} onClick={() => adjust.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="space-y-3">
          <Field label={t('pharmacy.pos.medication')} required>
            <Select value={adjustForm.medication_id} onChange={(e) => setAdjustForm({ ...adjustForm, medication_id: e.target.value, medication_batch_id: '' })}>
              <option value="">{t('pharmacy.pos.selectMedication')}</option>
              {(medications.data?.data ?? []).map((m) => <option key={m.id} value={m.id}>{itemLabel(m, locale)} ({m.code})</option>)}
            </Select>
          </Field>
          <Field label={t('pharmacy.inventory.batchNumber')}>
            <Select value={adjustForm.medication_batch_id} onChange={(e) => setAdjustForm({ ...adjustForm, medication_batch_id: e.target.value })}>
              <option value="">{t('common.all')}</option>
              {(batches.data?.data ?? []).filter((b) => String(b.medication_id) === adjustForm.medication_id).map((b) => (
                <option key={b.id} value={b.id}>{b.batch_number} ({money(b.quantity_on_hand)})</option>
              ))}
            </Select>
          </Field>
          <Field label={t('pharmacy.inventory.newQuantity')} required>
            <Input type="number" step="0.001" min="0" value={adjustForm.new_quantity} onChange={(e) => setAdjustForm({ ...adjustForm, new_quantity: e.target.value })} />
          </Field>
          <Field label={t('pharmacy.inventory.adjustmentReason')} required>
            <Input required value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={transferModal}
        onClose={() => setTransferModal(false)}
        title={t('pharmacy.inventory.transfer')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setTransferModal(false)}>{t('common.cancel')}</Button><Button loading={transfer.isPending} onClick={() => transfer.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="space-y-3">
          <Field label={t('pharmacy.pos.medication')} required>
            <Select value={transferForm.medication_id} onChange={(e) => setTransferForm({ ...transferForm, medication_id: e.target.value })}>
              <option value="">{t('pharmacy.pos.selectMedication')}</option>
              {(medications.data?.data ?? []).map((m) => <option key={m.id} value={m.id}>{itemLabel(m, locale)} ({m.code})</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('pharmacy.inventory.fromWarehouse')} required>
              <Select value={transferForm.from_warehouse_id} onChange={(e) => setTransferForm({ ...transferForm, from_warehouse_id: e.target.value })}>
                <option value="">—</option>
                {whList.map((w) => <option key={w.id} value={w.id}>{itemLabel(w, locale)}</option>)}
              </Select>
            </Field>
            <Field label={t('pharmacy.inventory.toWarehouse')} required>
              <Select value={transferForm.to_warehouse_id} onChange={(e) => setTransferForm({ ...transferForm, to_warehouse_id: e.target.value })}>
                <option value="">—</option>
                {whList.map((w) => <option key={w.id} value={w.id}>{itemLabel(w, locale)}</option>)}
              </Select>
            </Field>
          </div>
          <Field label={t('pharmacy.inventory.quantity')} required>
            <Input type="number" step="0.001" min="0.001" value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })} />
          </Field>
          <Field label={t('pharmacy.catalog.notes')}>
            <Input value={transferForm.reason} onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
