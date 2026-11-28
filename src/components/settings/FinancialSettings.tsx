import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { api, parseApiError } from '@/lib/api'
import type { ApiEnvelope, PaymentMethod, PaymentMethodsBootstrap } from '@/lib/types'

type PaymentMethodForm = {
  code: string
  name_ar: string
  name_en: string
  account_id: string
  is_active: boolean
}

const emptyForm: PaymentMethodForm = {
  code: '',
  name_ar: '',
  name_en: '',
  account_id: '',
  is_active: true,
}

export function FinancialSettings() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<PaymentMethod | null>(null)
  const [form, setForm] = useState<PaymentMethodForm>(emptyForm)

  const methodsQuery = useQuery({
    queryKey: ['payment-methods'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PaymentMethodsBootstrap>>('/payment-methods')
      return data.data
    },
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['payment-methods'] })
    void queryClient.invalidateQueries({ queryKey: ['expenses'] })
    void queryClient.invalidateQueries({ queryKey: ['reception-visits'] })
  }

  const methodMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        account_id: Number(form.account_id),
      }
      if (editing) {
        await api.put(`/payment-methods/${editing.id}`, payload)
      } else {
        await api.post('/payment-methods', payload)
      }
    },
    onSuccess: () => {
      toast.success(editing ? 'تم تحديث طريقة الدفع' : 'تمت إضافة طريقة الدفع')
      setOpen(false)
      setEditing(null)
      setForm(emptyForm)
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => api.delete(`/payment-methods/${id}`),
    onSuccess: () => {
      toast.success('تم حذف طريقة الدفع')
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const openForm = (method?: PaymentMethod) => {
    setEditing(method ?? null)
    setForm(
      method
        ? {
            code: method.code,
            name_ar: method.name_ar,
            name_en: method.name_en ?? '',
            account_id: String(method.account_id),
            is_active: method.is_active,
          }
        : { ...emptyForm, account_id: String(methodsQuery.data?.accounts[0]?.id ?? '') },
    )
    setOpen(true)
  }

  const methods = methodsQuery.data?.payment_methods ?? []
  const accounts = methodsQuery.data?.accounts ?? []

  if (methodsQuery.isLoading) return <TableSkeleton rows={6} />

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
        <div>
          <h2 className="text-base font-bold text-ink">طرق الدفع وحساباتها</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            كل طريقة دفع مرتبطة بحساب من شجرة الحسابات، ويُستخدم هذا الحساب عند قيد التحصيل.
          </p>
        </div>
        <Button onClick={() => openForm()}>
          <Plus className="h-4 w-4" />
          إضافة طريقة دفع
        </Button>
      </div>

      {methods.length === 0 ? (
        <EmptyState icon={Wallet} title="لا توجد طرق دفع" description="أضف طريقة دفع واربطها بحساب في شجرة الحسابات." />
      ) : (
        <div className="table-shell border-0">
          <table className="data-table">
            <thead>
              <tr>
                <th>الرمز</th>
                <th>الاسم</th>
                <th>الحساب المرتبط</th>
                <th>الحالة</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {methods.map((method) => (
                <tr key={method.id}>
                  <td className="font-mono text-xs font-bold">{method.code}</td>
                  <td className="font-semibold">{method.name_ar}</td>
                  <td>
                    {method.account
                      ? `${method.account.code} - ${method.account.name_ar || method.account.name_en}`
                      : '-'}
                  </td>
                  <td>
                    <Badge tone={method.is_active ? 'success' : 'neutral'} dot>
                      {method.is_active ? 'نشطة' : 'معطلة'}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openForm(method)}
                        className="rounded-lg p-1.5 text-ink-subtle hover:bg-surface-muted hover:text-ink"
                        aria-label="تعديل"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm('حذف طريقة الدفع؟')) deleteMutation.mutate(method.id)
                        }}
                        className="rounded-lg p-1.5 text-danger-600 hover:bg-danger-50"
                        aria-label="حذف"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'تعديل طريقة دفع' : 'إضافة طريقة دفع'}
        size="md"
      >
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            methodMutation.mutate()
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="الرمز" required hint="يُستخدم في الفواتير والقيود، مثل cash أو bank">
              <Input
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
                required
              />
            </Field>
            <Field label="الاسم (عربي)" required>
              <Input
                value={form.name_ar}
                onChange={(event) => setForm({ ...form, name_ar: event.target.value })}
                required
              />
            </Field>
          </div>
          <Field label="الاسم (إنجليزي)">
            <Input value={form.name_en} onChange={(event) => setForm({ ...form, name_en: event.target.value })} />
          </Field>
          <Field label="الحساب في شجرة الحسابات" required hint="اختر حساب أصل مثل النقد أو البنك أو الصندوق">
            <Select
              value={form.account_id}
              onChange={(event) => setForm({ ...form, account_id: event.target.value })}
              required
            >
              <option value="">اختر الحساب</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code} - {account.name_ar || account.name_en}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/40 px-3 py-2.5">
            <span className="text-sm font-semibold text-ink">طريقة الدفع نشطة</span>
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(event) => setForm({ ...form, is_active: event.target.checked })}
              className="h-4 w-4 accent-scarlet-700"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" loading={methodMutation.isPending}>
              حفظ
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
