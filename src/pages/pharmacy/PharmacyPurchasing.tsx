import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, ClipboardPlus, Plus, Trash2, Truck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { Tabs } from '@/components/ui/Tabs'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDate, formatDateTime } from '@/lib/format'
import type { PurchaseOrder, Supplier } from '@/lib/types'
import { itemLabel, PharmacyStatus, useMoney, usePharmacy } from './shared'

interface PoLine { medication_id: string; quantity: string; unit_cost: string; discount_amount: string; tax_amount: string }
interface GrnLine {
  purchase_order_item_id?: number
  medication_id: string
  batch_number: string
  expires_at: string
  quantity: string
  free_quantity: string
  unit_cost: string
  sale_price: string
  discount_amount: string
  tax_amount: string
}

const blankPoLine: PoLine = { medication_id: '', quantity: '1', unit_cost: '0', discount_amount: '0', tax_amount: '0' }
const blankGrnLine: GrnLine = { medication_id: '', batch_number: '', expires_at: '', quantity: '1', free_quantity: '0', unit_cost: '0', sale_price: '0', discount_amount: '0', tax_amount: '0' }

export function PharmacyPurchasing() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { branchId, locale, warehouses, permissions } = usePharmacy()
  const money = useMoney()

  const [tab, setTab] = useState('orders')
  const [page, setPage] = useState(1)
  const [supplierModal, setSupplierModal] = useState(false)
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null)
  const [supplierForm, setSupplierForm] = useState({ code: '', name: '', contact_person: '', phone: '', email: '', address: '', tax_number: '' })
  const [orderModal, setOrderModal] = useState(false)
  const [orderForm, setOrderForm] = useState({ supplier_id: '', warehouse_id: '', expected_at: '', notes: '', items: [blankPoLine] as PoLine[] })
  const [receiptSource, setReceiptSource] = useState<PurchaseOrder | null>(null)
  const [directReceipt, setDirectReceipt] = useState(false)
  const [receiptForm, setReceiptForm] = useState({
    purchase_order_id: '', supplier_id: '', warehouse_id: '', invoice_number: '', payment_type: 'credit', paid_amount: '0', notes: '',
    items: [blankGrnLine] as GrnLine[],
  })
  const [paymentModal, setPaymentModal] = useState(false)
  const [paymentForm, setPaymentForm] = useState({ supplier_id: '', goods_receipt_id: '', amount: '', method: 'cash', reference: '', notes: '' })

  const suppliers = useQuery({
    queryKey: ['pharmacy', 'suppliers', page],
    queryFn: () => pharmacyApi.suppliers({ page, per_page: 25 }),
    enabled: permissions.purchasingView,
  })
  const orders = useQuery({
    queryKey: ['pharmacy', 'purchase-orders', branchId, page],
    queryFn: () => pharmacyApi.purchaseOrders({ branch_id: branchId, page, per_page: 20 }),
    enabled: permissions.purchasingView && tab === 'orders',
  })
  const receipts = useQuery({
    queryKey: ['pharmacy', 'goods-receipts', branchId, page],
    queryFn: () => pharmacyApi.goodsReceipts({ branch_id: branchId, page, per_page: 20 }),
    enabled: permissions.purchasingView && tab === 'receipts',
  })
  const payments = useQuery({
    queryKey: ['pharmacy', 'supplier-payments', page],
    queryFn: () => pharmacyApi.supplierPayments({ page, per_page: 25 }),
    enabled: permissions.purchasingView && tab === 'payments',
  })
  const medications = useQuery({
    queryKey: ['pharmacy', 'medications-all'],
    queryFn: () => pharmacyApi.medications({ per_page: 100 }),
    enabled: permissions.purchasingManage,
  })

  const medList = medications.data?.data ?? []
  const supplierList = suppliers.data?.data ?? []
  const defaultWarehouse = warehouses.find((w) => w.is_default) ?? warehouses[0]
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    queryClient.invalidateQueries({ queryKey: ['medications'] })
  }

  const saveSupplier = useMutation({
    mutationFn: () => editingSupplier
      ? pharmacyApi.updateSupplier(editingSupplier.id, supplierForm)
      : pharmacyApi.createSupplier(supplierForm),
    onSuccess: () => { toast.success(t('common.saved')); setSupplierModal(false); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const createOrder = useMutation({
    mutationFn: () => pharmacyApi.createPurchaseOrder({
      branch_id: branchId,
      supplier_id: Number(orderForm.supplier_id),
      warehouse_id: orderForm.warehouse_id ? Number(orderForm.warehouse_id) : defaultWarehouse?.id,
      expected_at: orderForm.expected_at || undefined,
      notes: orderForm.notes || undefined,
      items: orderForm.items.filter((i) => i.medication_id).map((i) => ({
        medication_id: Number(i.medication_id),
        quantity: Number(i.quantity),
        unit_cost: Number(i.unit_cost) || 0,
        discount_amount: Number(i.discount_amount) || 0,
        tax_amount: Number(i.tax_amount) || 0,
      })),
    }),
    onSuccess: () => { toast.success(t('pharmacy.purchasing.createOrder')); setOrderModal(false); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const approveOrder = useMutation({
    mutationFn: (id: number) => pharmacyApi.approvePurchaseOrder(id),
    onSuccess: () => { toast.success(t('pharmacy.purchasing.approve')); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const cancelOrder = useMutation({
    mutationFn: (id: number) => pharmacyApi.cancelPurchaseOrder(id),
    onSuccess: () => { toast.success(t('pharmacy.purchasing.cancel')); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const createReceipt = useMutation({
    mutationFn: () => pharmacyApi.createGoodsReceipt({
      branch_id: branchId,
      purchase_order_id: receiptForm.purchase_order_id ? Number(receiptForm.purchase_order_id) : undefined,
      supplier_id: receiptForm.purchase_order_id ? undefined : Number(receiptForm.supplier_id),
      warehouse_id: receiptForm.warehouse_id ? Number(receiptForm.warehouse_id) : defaultWarehouse?.id,
      invoice_number: receiptForm.invoice_number || undefined,
      payment_type: receiptForm.payment_type,
      paid_amount: Number(receiptForm.paid_amount) || 0,
      notes: receiptForm.notes || undefined,
      items: receiptForm.items.filter((i) => i.medication_id).map((i) => ({
        purchase_order_item_id: i.purchase_order_item_id,
        medication_id: Number(i.medication_id),
        batch_number: i.batch_number || undefined,
        expires_at: i.expires_at || undefined,
        quantity: Number(i.quantity),
        free_quantity: Number(i.free_quantity) || 0,
        unit_cost: Number(i.unit_cost) || 0,
        sale_price: Number(i.sale_price) || 0,
        discount_amount: Number(i.discount_amount) || 0,
        tax_amount: Number(i.tax_amount) || 0,
      })),
    }),
    onSuccess: () => { toast.success(t('pharmacy.purchasing.receive')); setReceiptSource(null); setDirectReceipt(false); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })
  const createPayment = useMutation({
    mutationFn: () => pharmacyApi.createSupplierPayment({
      supplier_id: paymentForm.supplier_id ? Number(paymentForm.supplier_id) : undefined,
      goods_receipt_id: paymentForm.goods_receipt_id ? Number(paymentForm.goods_receipt_id) : undefined,
      amount: Number(paymentForm.amount),
      method: paymentForm.method,
      reference: paymentForm.reference || undefined,
      notes: paymentForm.notes || undefined,
    }),
    onSuccess: () => { toast.success(t('pharmacy.purchasing.addPayment')); setPaymentModal(false); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const openSupplier = (s: Supplier | null) => {
    setEditingSupplier(s)
    setSupplierForm(s ? {
      code: s.code, name: s.name, contact_person: s.contact_person ?? '', phone: s.phone ?? '',
      email: s.email ?? '', address: s.address ?? '', tax_number: s.tax_number ?? '',
    } : { code: '', name: '', contact_person: '', phone: '', email: '', address: '', tax_number: '' })
    setSupplierModal(true)
  }

  const openReceive = (order: PurchaseOrder | null) => {
    setReceiptSource(order)
    setDirectReceipt(order === null)
    if (order) {
      setReceiptForm({
        purchase_order_id: String(order.id),
        supplier_id: String(order.supplier_id),
        warehouse_id: String(order.warehouse_id ?? ''),
        invoice_number: '',
        payment_type: 'credit',
        paid_amount: '0',
        notes: '',
        items: (order.items ?? []).map((item) => ({
          purchase_order_item_id: item.id,
          medication_id: String(item.medication_id),
          batch_number: '',
          expires_at: '',
          quantity: String(Math.max(0, Number(item.quantity) - Number(item.received_quantity ?? 0))),
          free_quantity: '0',
          unit_cost: String(item.unit_cost ?? 0),
          sale_price: String(medList.find((m) => m.id === item.medication_id)?.sale_price ?? 0),
          discount_amount: '0',
          tax_amount: '0',
        })),
      })
    } else {
      setReceiptForm({
        purchase_order_id: '', supplier_id: '', warehouse_id: '', invoice_number: '', payment_type: 'credit',
        paid_amount: '0', notes: '', items: [{ ...blankGrnLine }],
      })
    }
  }

  const medName = (id: number) => itemLabel(medList.find((m) => m.id === id), locale)

  const orderTotal = useMemo(() => orderForm.items.reduce((sum, i) => sum
    + Math.max(0, (Number(i.quantity) || 0) * (Number(i.unit_cost) || 0) - (Number(i.discount_amount) || 0) + (Number(i.tax_amount) || 0)), 0), [orderForm.items])

  const setOrderLine = (index: number, patch: Partial<PoLine>) =>
    setOrderForm((prev) => ({ ...prev, items: prev.items.map((l, i) => i === index ? { ...l, ...patch } : l) }))

  const setReceiptLine = (index: number, patch: Partial<GrnLine>) =>
    setReceiptForm((prev) => ({ ...prev, items: prev.items.map((l, i) => i === index ? { ...l, ...patch } : l) }))

  const activeQuery = tab === 'suppliers' ? suppliers : tab === 'orders' ? orders : tab === 'receipts' ? receipts : payments

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          items={[
            { id: 'orders', label: t('pharmacy.purchasing.orders') },
            { id: 'receipts', label: t('pharmacy.purchasing.receipts') },
            { id: 'suppliers', label: t('pharmacy.purchasing.suppliers') },
            { id: 'payments', label: t('pharmacy.purchasing.payments') },
          ]}
          value={tab}
          onChange={(id) => { setTab(id); setPage(1) }}
        />
        {permissions.purchasingManage ? (
          <div className="flex flex-wrap gap-2">
            {tab === 'orders' ? <Button size="sm" onClick={() => setOrderModal(true)}><Plus className="h-4 w-4" />{t('pharmacy.purchasing.createOrder')}</Button> : null}
            {tab === 'receipts' ? <Button size="sm" onClick={() => openReceive(null)}><Plus className="h-4 w-4" />{t('pharmacy.purchasing.receive')}</Button> : null}
            {tab === 'suppliers' ? <Button size="sm" onClick={() => openSupplier(null)}><Plus className="h-4 w-4" />{t('pharmacy.purchasing.addSupplier')}</Button> : null}
            {tab === 'payments' ? <Button size="sm" onClick={() => setPaymentModal(true)}><Plus className="h-4 w-4" />{t('pharmacy.purchasing.addPayment')}</Button> : null}
          </div>
        ) : null}
      </div>

      <Card>
        {tab === 'orders' ? (
          <>
            <CardHeader title={t('pharmacy.purchasing.orders')} />
            {orders.isLoading ? <TableSkeleton /> : !orders.data?.data.length ? (
              <EmptyState icon={ClipboardPlus} title={t('pharmacy.purchasing.noOrders')} />
            ) : (
              <div className="table-shell border-0 shadow-none">
                <table className="data-table">
                  <thead><tr>
                    <th>{t('pharmacy.purchasing.poNumber')}</th>
                    <th>{t('pharmacy.purchasing.supplier')}</th>
                    <th>{t('pharmacy.purchasing.orderDate')}</th>
                    <th>{t('pharmacy.catalog.status')}</th>
                    <th className="text-end">{t('pharmacy.pos.total')}</th>
                    <th className="text-end">{t('common.actions')}</th>
                  </tr></thead>
                  <tbody>
                    {orders.data.data.map((order) => (
                      <tr key={order.id}>
                        <td className="font-mono text-xs font-bold text-scarlet-700">{order.po_number}</td>
                        <td>{order.supplier?.name ?? '—'}</td>
                        <td className="text-xs">{formatDate(order.ordered_at ?? order.created_at, locale)}</td>
                        <td><PharmacyStatus status={order.status} /></td>
                        <td className="text-end font-bold">{money(order.total)}</td>
                        <td className="text-end">
                          <div className="inline-flex gap-1">
                            {permissions.purchasingManage && order.status === 'approved' ? (
                              <Button size="sm" variant="secondary" onClick={() => approveOrder.mutate(order.id)}><CheckCircle className="h-3.5 w-3.5" />{t('pharmacy.purchasing.approve')}</Button>
                            ) : null}
                            {permissions.purchasingManage && ['draft', 'approved', 'partial'].includes(order.status) ? (
                              <Button size="sm" variant="outline" onClick={() => openReceive(order)}>{t('pharmacy.purchasing.receive')}</Button>
                            ) : null}
                            {permissions.purchasingManage && order.status !== 'received' && order.status !== 'cancelled' ? (
                              <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(t('pharmacy.purchasing.cancel'))) cancelOrder.mutate(order.id) }}><XCircle className="h-3.5 w-3.5" /></Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}

        {tab === 'receipts' ? (
          <>
            <CardHeader title={t('pharmacy.purchasing.receipts')} />
            {receipts.isLoading ? <TableSkeleton /> : !receipts.data?.data.length ? (
              <EmptyState icon={Truck} title={t('pharmacy.purchasing.noReceipts')} />
            ) : (
              <div className="table-shell border-0 shadow-none">
                <table className="data-table">
                  <thead><tr>
                    <th>{t('pharmacy.purchasing.grnNumber')}</th>
                    <th>{t('pharmacy.purchasing.receivedAt')}</th>
                    <th>{t('pharmacy.purchasing.supplier')}</th>
                    <th>{t('pharmacy.purchasing.invoiceNumber')}</th>
                    <th>{t('pharmacy.purchasing.paymentType')}</th>
                    <th className="text-end">{t('pharmacy.pos.total')}</th>
                    <th className="text-end">{t('pharmacy.purchasing.paidAmount')}</th>
                    <th className="text-end">{t('pharmacy.purchasing.dueAmount')}</th>
                  </tr></thead>
                  <tbody>
                    {receipts.data.data.map((grn) => (
                      <tr key={grn.id}>
                        <td className="font-mono text-xs font-bold text-scarlet-700">{grn.grn_number}</td>
                        <td className="text-xs">{formatDate(grn.received_at, locale)}</td>
                        <td>{grn.supplier?.name ?? '—'}</td>
                        <td>{grn.invoice_number ?? '—'}</td>
                        <td>{grn.payment_type}</td>
                        <td className="text-end font-bold">{money(grn.total)}</td>
                        <td className="text-end">{money(grn.paid_amount)}</td>
                        <td className="text-end text-danger-600 font-semibold">{money(grn.due_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}

        {tab === 'suppliers' ? (
          <>
            <CardHeader title={t('pharmacy.purchasing.suppliers')} />
            {suppliers.isLoading ? <TableSkeleton /> : !supplierList.length ? (
              <EmptyState icon={Truck} title={t('pharmacy.purchasing.noSuppliers')} />
            ) : (
              <div className="table-shell border-0 shadow-none">
                <table className="data-table">
                  <thead><tr>
                    <th>{t('pharmacy.purchasing.supplierCode')}</th>
                    <th>{t('pharmacy.purchasing.supplierName')}</th>
                    <th>{t('pharmacy.purchasing.contactPerson')}</th>
                    <th>{t('pharmacy.purchasing.phone')}</th>
                    <th>{t('pharmacy.purchasing.taxNumber')}</th>
                    <th className="text-end">{t('common.actions')}</th>
                  </tr></thead>
                  <tbody>
                    {supplierList.map((s) => (
                      <tr key={s.id}>
                        <td className="font-mono text-xs font-bold">{s.code}</td>
                        <td className="font-semibold">{s.name}</td>
                        <td>{s.contact_person ?? '—'}</td>
                        <td>{s.phone ?? '—'}</td>
                        <td>{s.tax_number ?? '—'}</td>
                        <td className="text-end">{permissions.purchasingManage ? <Button size="sm" variant="ghost" onClick={() => openSupplier(s)}>{t('common.edit')}</Button> : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}

        {tab === 'payments' ? (
          <>
            <CardHeader title={t('pharmacy.purchasing.payments')} />
            {payments.isLoading ? <TableSkeleton /> : !payments.data?.data.length ? (
              <EmptyState icon={Truck} title={t('pharmacy.purchasing.noPayments')} />
            ) : (
              <div className="table-shell border-0 shadow-none">
                <table className="data-table">
                  <thead><tr>
                    <th>{t('pharmacy.purchasing.paidAt')}</th>
                    <th>{t('pharmacy.purchasing.supplier')}</th>
                    <th>{t('pharmacy.purchasing.amount')}</th>
                    <th>{t('pharmacy.purchasing.method')}</th>
                    <th>{t('pharmacy.purchasing.reference')}</th>
                  </tr></thead>
                  <tbody>
                    {payments.data.data.map((p) => (
                      <tr key={p.id}>
                        <td className="text-xs">{p.paid_at ? formatDateTime(p.paid_at, locale) : '—'}</td>
                        <td className="font-semibold">{p.supplier?.name ?? '—'}</td>
                        <td className="font-bold">{money(p.amount)}</td>
                        <td>{p.method}</td>
                        <td>{p.reference ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}

        <Pagination
          page={activeQuery.data?.meta?.pagination?.current_page ?? page}
          lastPage={activeQuery.data?.meta?.pagination?.last_page ?? 1}
          total={activeQuery.data?.meta?.pagination?.total ?? 0}
          from={activeQuery.data?.meta?.pagination?.from ?? null}
          to={activeQuery.data?.meta?.pagination?.to ?? null}
          onChange={setPage}
        />
      </Card>

      <Modal
        open={supplierModal}
        onClose={() => setSupplierModal(false)}
        title={editingSupplier ? t('pharmacy.purchasing.editSupplier') : t('pharmacy.purchasing.addSupplier')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setSupplierModal(false)}>{t('common.cancel')}</Button><Button loading={saveSupplier.isPending} onClick={() => saveSupplier.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('pharmacy.purchasing.supplierCode')} required><Input value={supplierForm.code} onChange={(e) => setSupplierForm({ ...supplierForm, code: e.target.value })} /></Field>
          <Field label={t('pharmacy.purchasing.supplierName')} required><Input value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} /></Field>
          <Field label={t('pharmacy.purchasing.contactPerson')}><Input value={supplierForm.contact_person} onChange={(e) => setSupplierForm({ ...supplierForm, contact_person: e.target.value })} /></Field>
          <Field label={t('pharmacy.purchasing.phone')}><Input value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} /></Field>
          <Field label={t('pharmacy.purchasing.email')}><Input type="email" value={supplierForm.email} onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })} /></Field>
          <Field label={t('pharmacy.purchasing.taxNumber')}><Input value={supplierForm.tax_number} onChange={(e) => setSupplierForm({ ...supplierForm, tax_number: e.target.value })} /></Field>
          <Field label={t('pharmacy.purchasing.address')} className="sm:col-span-2"><Input value={supplierForm.address} onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal
        open={orderModal}
        onClose={() => setOrderModal(false)}
        title={t('pharmacy.purchasing.createOrder')}
        size="2xl"
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOrderModal(false)}>{t('common.cancel')}</Button><Button loading={createOrder.isPending} onClick={() => createOrder.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t('pharmacy.purchasing.supplier')} required>
              <Select value={orderForm.supplier_id} onChange={(e) => setOrderForm({ ...orderForm, supplier_id: e.target.value })}>
                <option value="">—</option>
                {supplierList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label={t('pharmacy.purchasing.expectedAt')}><Input type="date" value={orderForm.expected_at} onChange={(e) => setOrderForm({ ...orderForm, expected_at: e.target.value })} /></Field>
            <Field label={t('pharmacy.purchasing.receipts')}>
              <Select value={orderForm.warehouse_id} onChange={(e) => setOrderForm({ ...orderForm, warehouse_id: e.target.value })}>
                <option value="">{itemLabel(defaultWarehouse, locale) ?? '—'}</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{itemLabel(w, locale)}</option>)}
              </Select>
            </Field>
          </div>
          <div className="table-shell border-0 shadow-none">
            <table className="data-table">
              <thead><tr>
                <th>{t('pharmacy.pos.medication')}</th>
                <th>{t('pharmacy.purchasing.orderedQty')}</th>
                <th>{t('pharmacy.purchasing.unitCost')}</th>
                <th>{t('pharmacy.purchasing.discount')}</th>
                <th>{t('pharmacy.purchasing.tax')}</th>
                <th />
              </tr></thead>
              <tbody>
                {orderForm.items.map((line, index) => (
                  <tr key={index}>
                    <td>
                      <Select className="w-56" value={line.medication_id} onChange={(e) => setOrderLine(index, { medication_id: e.target.value })}>
                        <option value="">{t('pharmacy.pos.selectMedication')}</option>
                        {medList.map((m) => <option key={m.id} value={m.id}>{itemLabel(m, locale)} ({m.code})</option>)}
                      </Select>
                    </td>
                    <td><Input className="w-20" type="number" step="0.001" min="0.001" value={line.quantity} onChange={(e) => setOrderLine(index, { quantity: e.target.value })} /></td>
                    <td><Input className="w-24" type="number" step="0.01" min="0" value={line.unit_cost} onChange={(e) => setOrderLine(index, { unit_cost: e.target.value })} /></td>
                    <td><Input className="w-20" type="number" step="0.01" min="0" value={line.discount_amount} onChange={(e) => setOrderLine(index, { discount_amount: e.target.value })} /></td>
                    <td><Input className="w-20" type="number" step="0.01" min="0" value={line.tax_amount} onChange={(e) => setOrderLine(index, { tax_amount: e.target.value })} /></td>
                    <td><Button variant="ghost" size="icon" onClick={() => setOrderForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }))}><Trash2 className="h-4 w-4 text-danger-600" /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between">
            <Button variant="outline" size="sm" onClick={() => setOrderForm((prev) => ({ ...prev, items: [...prev.items, { ...blankPoLine }] }))}><Plus className="h-4 w-4" />{t('pharmacy.pos.addItem')}</Button>
            <span className="font-bold">{t('pharmacy.pos.total')}: {money(orderTotal)}</span>
          </div>
          <Field label={t('pharmacy.catalog.notes')}><Textarea value={orderForm.notes} onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(receiptSource) || directReceipt}
        onClose={() => { setReceiptSource(null); setDirectReceipt(false) }}
        title={`${t('pharmacy.purchasing.receive')}${receiptSource ? ` · ${receiptSource.po_number}` : ''}`}
        size="2xl"
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => { setReceiptSource(null); setDirectReceipt(false) }}>{t('common.cancel')}</Button><Button loading={createReceipt.isPending} onClick={() => createReceipt.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {!receiptSource ? (
              <Field label={t('pharmacy.purchasing.supplier')} required>
                <Select value={receiptForm.supplier_id} onChange={(e) => setReceiptForm({ ...receiptForm, supplier_id: e.target.value })}>
                  <option value="">—</option>
                  {supplierList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label={t('pharmacy.purchasing.invoiceNumber')}><Input value={receiptForm.invoice_number} onChange={(e) => setReceiptForm({ ...receiptForm, invoice_number: e.target.value })} /></Field>
            <Field label={t('pharmacy.purchasing.paymentType')}>
              <Select value={receiptForm.payment_type} onChange={(e) => setReceiptForm({ ...receiptForm, payment_type: e.target.value })}>
                <option value="credit">{t('pharmacy.pos.credit')}</option>
                <option value="cash">{t('pharmacy.pos.cash')}</option>
                <option value="card">{t('pharmacy.pos.card')}</option>
                <option value="bank_transfer">Bank transfer</option>
              </Select>
            </Field>
            <Field label={t('pharmacy.purchasing.paidAmount')}><Input type="number" step="0.01" min="0" value={receiptForm.paid_amount} onChange={(e) => setReceiptForm({ ...receiptForm, paid_amount: e.target.value })} /></Field>
          </div>
          <div className="table-shell border-0 shadow-none">
            <table className="data-table">
              <thead><tr>
                <th>{t('pharmacy.pos.medication')}</th>
                <th>{t('pharmacy.inventory.batchNumber')}</th>
                <th>{t('pharmacy.inventory.expiresAt')}</th>
                <th>{t('pharmacy.inventory.quantity')}</th>
                <th>{t('pharmacy.purchasing.freeQty')}</th>
                <th>{t('pharmacy.purchasing.unitCost')}</th>
                <th>{t('pharmacy.catalog.salePrice')}</th>
                <th />
              </tr></thead>
              <tbody>
                {receiptForm.items.map((line, index) => (
                  <tr key={index}>
                    <td>
                      {line.purchase_order_item_id ? (
                        <span className="font-semibold">{medName(Number(line.medication_id))}</span>
                      ) : (
                        <Select className="w-48" value={line.medication_id} onChange={(e) => setReceiptLine(index, { medication_id: e.target.value })}>
                          <option value="">{t('pharmacy.pos.selectMedication')}</option>
                          {medList.map((m) => <option key={m.id} value={m.id}>{itemLabel(m, locale)} ({m.code})</option>)}
                        </Select>
                      )}
                    </td>
                    <td><Input className="w-28" value={line.batch_number} onChange={(e) => setReceiptLine(index, { batch_number: e.target.value })} /></td>
                    <td><Input className="w-36" type="date" value={line.expires_at} onChange={(e) => setReceiptLine(index, { expires_at: e.target.value })} /></td>
                    <td><Input className="w-20" type="number" step="0.001" min="0" value={line.quantity} onChange={(e) => setReceiptLine(index, { quantity: e.target.value })} /></td>
                    <td><Input className="w-20" type="number" step="0.001" min="0" value={line.free_quantity} onChange={(e) => setReceiptLine(index, { free_quantity: e.target.value })} /></td>
                    <td><Input className="w-24" type="number" step="0.01" min="0" value={line.unit_cost} onChange={(e) => setReceiptLine(index, { unit_cost: e.target.value })} /></td>
                    <td><Input className="w-24" type="number" step="0.01" min="0" value={line.sale_price} onChange={(e) => setReceiptLine(index, { sale_price: e.target.value })} /></td>
                    <td>{!line.purchase_order_item_id ? <Button variant="ghost" size="icon" onClick={() => setReceiptForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }))}><Trash2 className="h-4 w-4 text-danger-600" /></Button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!receiptSource ? <Button variant="outline" size="sm" onClick={() => setReceiptForm((prev) => ({ ...prev, items: [...prev.items, { ...blankGrnLine }] }))}><Plus className="h-4 w-4" />{t('pharmacy.pos.addItem')}</Button> : null}
          <Field label={t('pharmacy.catalog.notes')}><Textarea value={receiptForm.notes} onChange={(e) => setReceiptForm({ ...receiptForm, notes: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal
        open={paymentModal}
        onClose={() => setPaymentModal(false)}
        title={t('pharmacy.purchasing.addPayment')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setPaymentModal(false)}>{t('common.cancel')}</Button><Button loading={createPayment.isPending} onClick={() => createPayment.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('pharmacy.purchasing.supplier')}>
            <Select value={paymentForm.supplier_id} onChange={(e) => setPaymentForm({ ...paymentForm, supplier_id: e.target.value })}>
              <option value="">—</option>
              {supplierList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label={t('pharmacy.purchasing.receipts')}>
            <Select value={paymentForm.goods_receipt_id} onChange={(e) => setPaymentForm({ ...paymentForm, goods_receipt_id: e.target.value })}>
              <option value="">—</option>
              {(receipts.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.grn_number} · {money(r.due_amount)}</option>)}
            </Select>
          </Field>
          <Field label={t('pharmacy.purchasing.amount')} required><Input type="number" step="0.01" min="0.01" value={paymentForm.amount} onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })} /></Field>
          <Field label={t('pharmacy.purchasing.method')}>
            <Select value={paymentForm.method} onChange={(e) => setPaymentForm({ ...paymentForm, method: e.target.value })}>
              <option value="cash">{t('pharmacy.pos.cash')}</option>
              <option value="card">{t('pharmacy.pos.card')}</option>
              <option value="bank_transfer">Bank transfer</option>
            </Select>
          </Field>
          <Field label={t('pharmacy.purchasing.reference')}><Input value={paymentForm.reference} onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })} /></Field>
          <Field label={t('pharmacy.catalog.notes')}><Input value={paymentForm.notes} onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  )
}
