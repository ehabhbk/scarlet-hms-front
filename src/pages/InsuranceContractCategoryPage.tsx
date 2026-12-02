import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Check, Copy, Download, FileDown, FlaskConical, Pencil, Pill, Plus, ScanLine, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { PageHeader, TableSkeleton } from '@/components/ui/PageHeader'
import { api, parseApiError } from '@/lib/api'
import { useFinance } from '@/lib/finance'
import { usePermission } from '@/hooks/useMeta'
import type { ApiEnvelope, InsuranceContract, InsuranceContractService, InsuranceProvider, LabTest, Medication, RadiologyStudy, Service } from '@/lib/types'

type Category = 'service' | 'lab' | 'radiology' | 'pharmacy'

const CATEGORY_META: Record<Category, { ar: string; en: string; icon: typeof Building2 }> = {
  service: { ar: 'عقود خدمات', en: 'Service Contracts', icon: Building2 },
  lab: { ar: 'عقود المختبر', en: 'Lab Contracts', icon: FlaskConical },
  radiology: { ar: 'عقود الأشعة', en: 'Radiology Contracts', icon: ScanLine },
  pharmacy: { ar: 'عقود الصيدلية', en: 'Pharmacy Contracts', icon: Pill },
}

function catalogPrice(item: Service | LabTest | Medication | RadiologyStudy): number {
  return Number((item as { price?: number; unit_price?: number }).price ?? (item as { unit_price?: number }).unit_price ?? 0)
}

export function InsuranceContractCategoryPage() {
  const { locale } = useFinance()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const canManage = usePermission('insurance.manage')
  const { providerId, category: categoryParam } = useParams<{ providerId: string; category: string }>()
  const category = (['service', 'lab', 'radiology', 'pharmacy'].includes(categoryParam ?? '') ? categoryParam : 'service') as Category
  const meta = CATEGORY_META[category]
  const Icon = meta.icon

  const [itemForm, setItemForm] = useState({ item_id: '', price: '', patient_share_percent: '', company_share_percent: '' })
  const [copyOpen, setCopyOpen] = useState(false)
  const [copySourceId, setCopySourceId] = useState<number | null>(null)
  const [editingItem, setEditingItem] = useState<InsuranceContractService | null>(null)
  const [editForm, setEditForm] = useState({ price: '', patient_share_percent: '', company_share_percent: '', requires_approval: false })

  const providerQuery = useQuery({
    queryKey: ['insurance-provider', providerId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider>>(`/insurance-providers/${providerId}`)
      return data.data
    },
    enabled: !!providerId,
  })
  const provider = providerQuery.data

  const catalogQuery = useQuery({
    queryKey: ['insurance-catalog', category],
    queryFn: async () => {
      const url = category === 'service' ? '/services' : category === 'lab' ? '/lab-tests' : category === 'radiology' ? '/radiology-studies' : '/medications'
      const { data } = await api.get<ApiEnvelope<Array<Service | LabTest | Medication | RadiologyStudy>>>(url, { params: { per_page: 200, is_active: true } })
      return data.data
    },
  })
  const catalog = catalogQuery.data ?? []

  const allContractsQuery = useQuery({
    queryKey: ['insurance-contracts', 'all'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceContract[]>>('/insurance-contracts', { params: { per_page: 100 } })
      return data.data
    },
    enabled: copyOpen,
  })

  const contractItems = useMemo(() => {
    const items = provider?.contract_items ?? provider?.contracts?.flatMap((c) => c.services ?? []) ?? []
    return items.filter((i) => (i.category ?? 'service') === category)
  }, [provider, category])

  const contract = provider?.contracts?.find((c) => (c.services ?? []).some((s) => (s.category ?? 'service') === category))

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['insurance-provider', providerId] })
    void queryClient.invalidateQueries({ queryKey: ['insurance-providers'] })
    void queryClient.invalidateQueries({ queryKey: ['insurance-contracts'] })
  }

  const importMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/insurance-providers/${providerId}/contracts/import`, { category, replace_existing: false })
    },
    onSuccess: () => { invalidate(); toast.success(locale === 'ar' ? 'تم استيراد العناصر' : 'Items imported') },
    onError: (e) => toast.error(parseApiError(e).message),
  })

  const addMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/insurance-providers/${providerId}/contract-items`, {
        category,
        item_id: itemForm.item_id ? Number(itemForm.item_id) : null,
        price: itemForm.price === '' ? null : Number(itemForm.price),
        patient_share_percent: itemForm.patient_share_percent === '' ? null : Number(itemForm.patient_share_percent),
        company_share_percent: itemForm.company_share_percent === '' ? null : Number(itemForm.company_share_percent),
      })
    },
    onSuccess: () => { setItemForm({ item_id: '', price: '', patient_share_percent: '', company_share_percent: '' }); invalidate(); toast.success(locale === 'ar' ? 'تمت الإضافة' : 'Added') },
    onError: (e) => toast.error(parseApiError(e).message),
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => { await api.delete(`/insurance-contract-services/${id}`) },
    onSuccess: () => { invalidate(); toast.success(locale === 'ar' ? 'تم الحذف' : 'Deleted') },
    onError: (e) => toast.error(parseApiError(e).message),
  })

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingItem) return
      await api.patch(`/insurance-contract-services/${editingItem.id}`, {
        price: editForm.price === '' ? 0 : Number(editForm.price),
        patient_share_percent: editForm.patient_share_percent === '' ? 0 : Number(editForm.patient_share_percent),
        company_share_percent: editForm.company_share_percent === '' ? 0 : Number(editForm.company_share_percent),
        requires_approval: editForm.requires_approval,
      })
    },
    onSuccess: () => { setEditingItem(null); invalidate(); toast.success(locale === 'ar' ? 'تم التحديث' : 'Updated') },
    onError: (e) => toast.error(parseApiError(e).message),
  })

  const copyMutation = useMutation({
    mutationFn: async () => {
      if (!copySourceId) return
      await api.post(`/insurance-providers/${providerId}/contracts/copy`, { contract_id: copySourceId, category })
    },
    onSuccess: () => { setCopyOpen(false); setCopySourceId(null); invalidate(); toast.success(locale === 'ar' ? 'تم النسخ' : 'Copied') },
    onError: (e) => toast.error(parseApiError(e).message),
  })

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); window.URL.revokeObjectURL(url)
  }

  const exportContract = async (type: 'csv' | 'pdf') => {
    if (!contract) return
    const { data } = await api.get(`/insurance-contracts/${contract.id}/${type}`, { params: { category }, responseType: 'blob' })
    triggerDownload(new Blob([data], { type: type === 'pdf' ? 'application/pdf' : 'text/csv' }), `contract-${contract.contract_number}-${category}.${type}`)
  }

  const onCatalogChange = (value: string) => {
    const selected = catalog.find((c) => String(c.id) === value)
    setItemForm((f) => ({
      ...f,
      item_id: value,
      price: selected ? String(catalogPrice(selected)) : '',
      patient_share_percent: f.patient_share_percent || String(provider?.patient_share_percent ?? ''),
      company_share_percent: f.company_share_percent || String(provider?.company_share_percent ?? ''),
    }))
  }

  const title = locale === 'ar'
    ? `${meta.ar.replace('عقود ', 'عقود ')} ${provider?.name ?? ''}`.replace('عقود خدمات', 'عقود خدمات شركة').replace('عقود المختبر', 'عقود مختبر شركة').replace('عقود الأشعة', 'عقود أشعة شركة').replace('عقود الصيدلية', 'عقود صيدلية شركة')
    : `${meta.en} - ${provider?.name ?? ''}`

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={provider ? provider.code : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate('/insurance')}>{locale === 'ar' ? 'رجوع للشركات' : 'Back to companies'}</Button>
            <Button variant="outline" onClick={() => importMutation.mutate()} loading={importMutation.isPending} disabled={!canManage}>
              <Upload className="h-4 w-4" /> {locale === 'ar' ? 'استيراد الكل' : 'Import all'}
            </Button>
            <Button variant="outline" onClick={() => setCopyOpen(true)} disabled={!canManage}>
              <Copy className="h-4 w-4" /> {locale === 'ar' ? 'نسخ من شركة' : 'Copy from company'}
            </Button>
            {contract ? (
              <>
                <Button variant="outline" onClick={() => void exportContract('csv')}><Download className="h-4 w-4" /> {locale === 'ar' ? 'تصدير إكسل' : 'Export Excel'}</Button>
                <Button variant="outline" onClick={() => void exportContract('pdf')}><FileDown className="h-4 w-4" /> {locale === 'ar' ? 'تصدير PDF' : 'Export PDF'}</Button>
              </>
            ) : null}
          </div>
        }
      />

      {providerQuery.isLoading ? <TableSkeleton rows={8} /> : (
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-surface-muted/20 p-3">
            <p className="mb-2 flex items-center gap-2 text-xs font-extrabold text-ink">
              <Icon className="h-4 w-4 text-scarlet-700" />
              {locale === 'ar' ? `إضافة عنصر إلى ${meta.ar}` : `Add item to ${meta.en}`}
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={locale === 'ar' ? 'العنصر' : 'Catalog item'} className="sm:col-span-2">
                <Select value={itemForm.item_id} onChange={(e) => onCatalogChange(e.target.value)}>
                  <option value="">{locale === 'ar' ? 'اختر من القائمة' : 'Choose from catalog'}</option>
                  {catalog.map((item) => (
                    <option key={item.id} value={item.id}>{(item as any).code ? `${(item as any).code} — ` : ''}{(item as any).name_ar ?? (item as any).name}</option>
                  ))}
                </Select>
              </Field>
              <Field label={locale === 'ar' ? 'السعر' : 'Price'}>
                <Input type="number" min={0} value={itemForm.price} onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient %'}>
                  <Input type="number" min={0} max={100} value={itemForm.patient_share_percent} onChange={(e) => setItemForm({ ...itemForm, patient_share_percent: e.target.value })} />
                </Field>
                <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company %'}>
                  <Input type="number" min={0} max={100} value={itemForm.company_share_percent} onChange={(e) => setItemForm({ ...itemForm, company_share_percent: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="mt-2 flex justify-end">
              <Button size="sm" onClick={() => addMutation.mutate()} loading={addMutation.isPending} disabled={!itemForm.item_id || !canManage}>
                <Plus className="h-3.5 w-3.5" /> {locale === 'ar' ? 'إضافة للعقد' : 'Add to contract'}
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-line">
            {contractItems.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-muted">{locale === 'ar' ? 'لا توجد عناصر في هذا العقد بعد.' : 'No items in this contract yet.'}</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{locale === 'ar' ? 'الرمز' : 'Code'}</th>
                    <th>{locale === 'ar' ? 'العنصر' : 'Item'}</th>
                    <th>{locale === 'ar' ? 'السعر' : 'Price'}</th>
                    <th>{locale === 'ar' ? 'تحمل المريض' : 'Patient'}</th>
                    <th>{locale === 'ar' ? 'تحمل الشركة' : 'Company'}</th>
                    <th>{locale === 'ar' ? 'موافقة' : 'Approval'}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {contractItems.map((item) => (
                    <tr key={item.id}>
                      <td className="font-mono text-xs">{item.service_code}</td>
                      <td className="font-semibold text-ink">{item.service_name}</td>
                      <td className="tabular-nums">{Number(item.price).toFixed(2)}</td>
                      <td className="tabular-nums">{Number(item.patient_share_percent ?? 0)}%</td>
                      <td className="tabular-nums">{Number(item.company_share_percent ?? 0)}%</td>
                      <td><Badge tone={item.requires_approval ? 'warning' : 'neutral'}>{item.requires_approval ? (locale === 'ar' ? 'يتطلب موافقة' : 'Required') : (locale === 'ar' ? 'لا' : 'No')}</Badge></td>
                      <td className="text-end">
                        {canManage ? (
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" onClick={() => { setEditingItem(item); setEditForm({ price: String(item.price ?? ''), patient_share_percent: String(item.patient_share_percent ?? ''), company_share_percent: String(item.company_share_percent ?? ''), requires_approval: Boolean(item.requires_approval) }) }}>
                              <Pencil className="h-4 w-4 text-scarlet-700" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => deleteMutation.mutate(item.id)} loading={deleteMutation.isPending}>
                              <Trash2 className="h-4 w-4 text-danger-600" />
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <Modal open={copyOpen} onClose={() => { setCopyOpen(false); setCopySourceId(null) }} title={locale === 'ar' ? 'نسخ من شركة أخرى' : 'Copy from another company'}>
        <div className="space-y-3">
          <Field label={locale === 'ar' ? 'العقد المصدر' : 'Source contract'}>
            <Select value={String(copySourceId ?? '')} onChange={(e) => setCopySourceId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{locale === 'ar' ? 'اختر عقداً' : 'Choose a contract'}</option>
              {(allContractsQuery.data ?? [])
                .filter((c) => c.insurance_provider_id !== Number(providerId))
                .filter((c) => (c.services ?? []).some((s) => (s.category ?? 'service') === category))
                .map((c) => <option key={c.id} value={c.id}>{c.provider?.name ? `${c.provider.name} — ` : ''}{c.contract_number}</option>)}
            </Select>
          </Field>
          <Button onClick={() => copyMutation.mutate()} loading={copyMutation.isPending} disabled={!copySourceId}>
            <Check className="h-4 w-4" /> {locale === 'ar' ? 'نسخ' : 'Copy'}
          </Button>
        </div>
      </Modal>

      <Modal open={Boolean(editingItem)} onClose={() => setEditingItem(null)} title={locale === 'ar' ? 'تعديل عنصر العقد' : 'Edit contract item'}
        footer={<><Button variant="outline" onClick={() => setEditingItem(null)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button><Button onClick={() => updateMutation.mutate()} loading={updateMutation.isPending}><Check className="h-4 w-4" /> {locale === 'ar' ? 'حفظ' : 'Save'}</Button></>}>
        {editingItem ? (
          <div className="space-y-3">
            <p className="rounded-xl bg-surface-muted/50 px-3 py-2 text-xs font-bold text-ink">{editingItem.service_code} · {editingItem.service_name}</p>
            <Field label={locale === 'ar' ? 'السعر' : 'Price'}><Input type="number" min={0} value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient %'}><Input type="number" min={0} max={100} value={editForm.patient_share_percent} onChange={(e) => setEditForm({ ...editForm, patient_share_percent: e.target.value })} /></Field>
              <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company %'}><Input type="number" min={0} max={100} value={editForm.company_share_percent} onChange={(e) => setEditForm({ ...editForm, company_share_percent: e.target.value })} /></Field>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-line bg-surface p-2.5 text-xs font-semibold text-ink">
              <input type="checkbox" checked={editForm.requires_approval} onChange={(e) => setEditForm({ ...editForm, requires_approval: e.target.checked })} />
              {locale === 'ar' ? 'يتطلب موافقة الشركة' : 'Requires company approval'}
            </label>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
