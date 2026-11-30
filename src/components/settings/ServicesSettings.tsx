import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Stethoscope, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { api, parseApiError } from '@/lib/api'
import type { ApiEnvelope, ChartAccount, Service } from '@/lib/types'

type DueMode = '' | 'percent' | 'fixed'
type StaffType = 'doctor' | 'nurse'
type EntitlementForm = {
  key: string
  staff_type: StaffType
  due_mode: 'percent' | 'fixed'
  due_value: string
  insured_due_mode: DueMode
  insured_due_value: string
}
type ServiceForm = {
  name: string
  category: string
  price: string
  is_price_variable: boolean
  revenue_account_id: string
  entitlements: EntitlementForm[]
  is_active: boolean
}

const newEntitlement = (staffType: StaffType): EntitlementForm => ({
  key: `ent-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  staff_type: staffType,
  due_mode: 'percent',
  due_value: '100',
  insured_due_mode: '',
  insured_due_value: '',
})

const emptyForm: ServiceForm = {
  name: '',
  category: '',
  price: '0',
  is_price_variable: false,
  revenue_account_id: '',
  entitlements: [],
  is_active: true,
}

const dueModeOptions = [
  { value: 'percent', label: 'نسبة مئوية' },
  { value: 'fixed', label: 'مبلغ ثابت' },
]

const staffTypeOptions: { value: StaffType; label: string }[] = [
  { value: 'doctor', label: 'طبيب' },
  { value: 'nurse', label: 'ممرضة' },
]

export function ServicesSettings() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Service | null>(null)
  const [form, setForm] = useState<ServiceForm>(emptyForm)

  const servicesQuery = useQuery({
    queryKey: ['services', 'settings'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Service[]>>('/services', { params: { per_page: 100 } })
      return data.data
    },
  })

  const accountsQuery = useQuery({
    queryKey: ['chart-of-accounts'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<{ accounts: ChartAccount[] }>>('/accounting/chart-of-accounts')
      return data.data.accounts
    },
  })

  const revenueAccounts = (accountsQuery.data ?? []).filter(
    (account) => account.type === 'revenue' && account.is_active,
  )

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name_ar: form.name,
        name_en: form.name,
        category: form.category || null,
        price: Number(form.price || 0),
        is_price_variable: form.is_price_variable,
        revenue_account_id: form.revenue_account_id ? Number(form.revenue_account_id) : null,
        entitlements: form.entitlements.map((rule) => ({
          staff_type: rule.staff_type,
          due_mode: rule.due_mode,
          due_value: Number(rule.due_value || 0),
          insured_due_mode: rule.insured_due_mode || null,
          insured_due_value: rule.insured_due_mode ? Number(rule.insured_due_value || 0) : null,
        })),
        is_active: form.is_active,
      }
      if (editing) await api.patch(`/services/${editing.id}`, payload)
      else await api.post('/services', payload)
    },
    onSuccess: () => {
      toast.success('تم حفظ الخدمة بنجاح')
      setOpen(false)
      setEditing(null)
      setForm(emptyForm)
      void queryClient.invalidateQueries({ queryKey: ['services'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || 'تعذر الحفظ'),
  })

  const toggleMutation = useMutation({
    mutationFn: async (service: Service) => { await api.patch(`/services/${service.id}`, { is_active: !service.is_active }) },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['services'] }),
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => { await api.delete(`/services/${id}`) },
    onSuccess: () => {
      toast.success('تم حذف الخدمة')
      void queryClient.invalidateQueries({ queryKey: ['services'] })
    },
  })

  const rows = servicesQuery.data ?? []
  const usedTypes = new Set(form.entitlements.map((rule) => rule.staff_type))
  const nextStaffType: StaffType | null = !usedTypes.has('doctor')
    ? 'doctor'
    : !usedTypes.has('nurse') ? 'nurse' : null

  const updateEntitlement = (key: string, patch: Partial<EntitlementForm>) => {
    setForm((current) => ({
      ...current,
      entitlements: current.entitlements.map((rule) => rule.key === key ? { ...rule, ...patch } : rule),
    }))
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button onClick={() => { setEditing(null); setForm(emptyForm); setOpen(true) }}>
          <Plus className="h-4 w-4" /> إضافة خدمة
        </Button>
      </div>
      <div className="table-shell">
        {servicesQuery.isLoading ? <TableSkeleton rows={6} /> : rows.length ? (
          <table className="data-table">
            <thead><tr><th>اسم الخدمة</th><th>التصنيف</th><th>السعر</th><th>متغير</th><th>حساب الإيراد</th><th>الاستحقاقات</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
            <tbody>
              {rows.map((service) => (
                <tr key={service.id}>
                  <td className="font-semibold">{service.name_ar}</td>
                  <td>{service.category ?? '—'}</td>
                  <td>{service.price}</td>
                  <td>{service.is_price_variable ? 'نعم' : '—'}</td>
                  <td>
                    {revenueAccounts.find((account) => account.id === service.revenue_account_id)?.code ?? '—'}
                  </td>
                  <td>
                    <Badge tone="neutral">
                      {service.entitlements?.length
                        ? service.entitlements.map((rule) => staffTypeOptions.find((option) => option.value === rule.staff_type)?.label).join(' + ')
                        : 'لا يوجد'}
                    </Badge>
                  </td>
                  <td>
                    <Badge tone={service.is_active ? 'success' : 'neutral'} dot>
                      {service.is_active ? 'نشطة' : 'غير نشطة'}
                    </Badge>
                  </td>
                  <td className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => {
                      setEditing(service)
                      setForm({
                        name: service.name_ar,
                        category: service.category ?? '',
                        price: String(service.price),
                        is_price_variable: Boolean(service.is_price_variable),
                        revenue_account_id: service.revenue_account_id ? String(service.revenue_account_id) : '',
                        entitlements: (service.entitlements ?? []).map((rule, index) => ({
                          key: `ent-${rule.id ?? index}`,
                          staff_type: rule.staff_type,
                          due_mode: rule.due_mode ?? 'percent',
                          due_value: String(rule.due_value ?? 0),
                          insured_due_mode: rule.insured_due_mode ?? '',
                          insured_due_value: rule.insured_due_value == null ? '' : String(rule.insured_due_value),
                        })),
                        is_active: service.is_active,
                      })
                      setOpen(true)
                    }}>تعديل</Button>
                    <Button size="sm" variant="ghost" onClick={() => toggleMutation.mutate(service)}>
                      {service.is_active ? 'إلغاء النشاط' : 'تفعيل'}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger-600" onClick={() => deleteMutation.mutate(service.id)}>حذف</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState icon={Stethoscope} title="لا توجد خدمات" description="استخدم زر «إضافة خدمة» لإنشاء خدمة جديدة." />}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'تعديل الخدمة' : 'إضافة خدمة'}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>حفظ</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="اسم الخدمة" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="التصنيف"><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
          <Field label="السعر"><Input type="number" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="سعر متغير">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.is_price_variable}
                onChange={(e) => setForm({ ...form, is_price_variable: e.target.checked })}
                className="h-4 w-4 accent-scarlet-700"
              />
              {form.is_price_variable ? 'نعم' : 'ثابت'}
            </label>
          </Field>
          <Field label="حساب الإيراد في شجرة الحسابات">
            <Select
              value={form.revenue_account_id}
              onChange={(e) => setForm({ ...form, revenue_account_id: e.target.value })}
            >
              <option value="">الافتراضي (4010)</option>
              {revenueAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code} - {account.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-surface-muted/20 p-3">
            <div>
              <p className="text-xs font-bold text-ink">استحقاقات الخدمة</p>
              <p className="text-[11px] text-ink-subtle">الاستحقاقات تظهر بعد الضغط على «إضافة استحقاق». يمكن إضافة طبيب أو ممرضة أو كلاهما.</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!nextStaffType}
              onClick={() => {
                if (!nextStaffType) return
                setForm((current) => ({ ...current, entitlements: [...current.entitlements, newEntitlement(nextStaffType)] }))
              }}
            >
              <Plus className="h-4 w-4" /> إضافة استحقاق
            </Button>
          </div>

          {form.entitlements.length ? (
            <div className="sm:col-span-2 rounded-xl border border-line bg-surface-muted/40 p-3 space-y-3">
                {form.entitlements.map((rule, index) => (
                  <div key={rule.key} className="rounded-xl border border-line bg-surface p-3">
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-xs font-bold text-ink">استحقاق #{index + 1}</p>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger-600"
                        onClick={() => setForm((current) => ({
                          ...current,
                          entitlements: current.entitlements.filter((entry) => entry.key !== rule.key),
                        }))}
                      >
                        <Trash2 className="h-4 w-4" /> إزالة
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="النوع">
                        <Select
                          value={rule.staff_type}
                          onChange={(e) => updateEntitlement(rule.key, { staff_type: e.target.value as StaffType })}
                        >
                          {staffTypeOptions.map((option) => (
                            <option
                              key={option.value}
                              value={option.value}
                              disabled={option.value !== rule.staff_type && usedTypes.has(option.value)}
                            >
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="الطريقة">
                        <Select
                          value={rule.due_mode}
                          onChange={(e) => updateEntitlement(rule.key, { due_mode: e.target.value as 'percent' | 'fixed' })}
                        >
                          {dueModeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </Select>
                      </Field>
                      <Field label={rule.due_mode === 'percent' ? 'النسبة (%)' : 'المبلغ الثابت'}>
                        <Input
                          type="number"
                          min="0"
                          max={rule.due_mode === 'percent' ? 100 : undefined}
                          value={rule.due_value}
                          onChange={(e) => updateEntitlement(rule.key, { due_value: e.target.value })}
                        />
                      </Field>
                      <Field label="طريقة الحساب للمؤمّن">
                        <Select
                          value={rule.insured_due_mode}
                          onChange={(e) => updateEntitlement(rule.key, { insured_due_mode: e.target.value as DueMode })}
                        >
                          <option value="">كما في الحالة العادية</option>
                          {dueModeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </Select>
                      </Field>
                      {rule.insured_due_mode ? (
                        <Field label={rule.insured_due_mode === 'percent' ? 'النسبة (%) للمؤمّن' : 'المبلغ الثابت للمؤمّن'}>
                          <Input
                            type="number"
                            min="0"
                            max={rule.insured_due_mode === 'percent' ? 100 : undefined}
                            value={rule.insured_due_value}
                            onChange={(e) => updateEntitlement(rule.key, { insured_due_value: e.target.value })}
                          />
                        </Field>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-ink-muted">
                لا توجد استحقاقات لهذه الخدمة. اضغط «إضافة استحقاق» لإنشاء واحد.
              </p>
            )}
          </div>

          <Field label="الحالة">
            <Select value={form.is_active ? 'active' : 'inactive'} onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}>
              <option value="active">نشطة</option>
              <option value="inactive">غير نشطة</option>
            </Select>
          </Field>
      </Modal>
    </div>
  )
}
