import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, UserCog } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { api, parseApiError } from '@/lib/api'
import { useMeta } from '@/hooks/useMeta'
import type { ApiEnvelope, ChartAccount, Employee, User } from '@/lib/types'

type StaffForm = {
  employee_number: string
  name: string
  staff_type: string
  specialty: string
  job_title: string
  department_id: string
  basic_salary: string
  commission_percent: string
  salary_mode: string
  salary_account_id: string
  hired_on: string
  status: string
  user_id: string
}

const emptyForm: StaffForm = {
  employee_number: '',
  name: '',
  staff_type: 'doctor',
  specialty: '',
  job_title: '',
  department_id: '',
  basic_salary: '0',
  commission_percent: '0',
  salary_mode: 'none',
  salary_account_id: '',
  hired_on: '',
  status: 'active',
  user_id: '',
}

const staffTypeLabels: Record<string, string> = {
  doctor: 'طبيب',
  nurse: 'ممرض / ممرضة',
}

const jobTitleOptions = ['استشاري', 'أخصائي', 'نائب أخصائي', 'ممرض', 'ممرضة', 'فني']

const specialtyOptions = [
  'استشاري جراحة عامة',
  'استشاري باطنية',
  'استشاري عظام',
  'استشاري قلب',
  'استشاري أطفال',
  'استشاري نساء وتوليد',
  'استشاري تخدير',
  'استشاري أشعة',
  'أخصائي جراحة عامة',
  'أخصائي باطنية',
  'أخصائي عظام',
  'أخصائي قلب',
  'أخصائي أطفال',
  'أخصائي نساء وتوليد',
  'أخصائي مختبر',
  'أخصائي أشعة',
  'نائب أخصائي عظام',
  'نائب أخصائي باطنية',
  'ممرض تمريض عام',
  'ممرض طوارئ',
  'ممرضة عمليات',
  'ممرضة عناية مركزة',
  'فني مختبر',
  'فني أشعة',
]

const salaryModeLabels: Record<string, string> = {
  none: 'لا يوجد',
  fixed: 'أجر ثابت',
  monthly: 'مرتب شهري',
}

function staffTypeLabel(value?: string | null): string {
  return value ? staffTypeLabels[value] ?? value : '—'
}

function salaryModeLabel(value?: string | null): string {
  return value ? salaryModeLabels[value] ?? value : salaryModeLabels.none
}

export function StaffSettings() {
  const queryClient = useQueryClient()
  const { data: meta } = useMeta()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Employee | null>(null)
  const [form, setForm] = useState<StaffForm>(emptyForm)

  const employeesQuery = useQuery({
    queryKey: ['employees', 'settings'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Employee[]>>('/employees', { params: { per_page: 200 } })
      return data.data
    },
  })

  const usersQuery = useQuery({
    queryKey: ['users', 'settings'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<User[]>>('/users', { params: { per_page: 200 } })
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

  const departments = meta?.departments ?? []

  const salaryAccounts = useMemo(() => {
    const accounts = accountsQuery.data ?? []
    const parentIds = new Set(accounts.filter((account) => account.parent_id).map((account) => account.parent_id))
    return accounts.filter(
      (account) => account.type === 'expense' && account.is_active && !parentIds.has(account.id),
    )
  }, [accountsQuery.data])

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        employee_number: form.employee_number.trim(),
        name: form.name.trim(),
        staff_type: form.staff_type || null,
        specialty: form.specialty || null,
        job_title: form.job_title || null,
        department_id: form.department_id ? Number(form.department_id) : null,
        department: form.department_id
          ? departments.find((department) => String(department.id) === form.department_id)?.name_ar ?? null
          : null,
        basic_salary: Number(form.basic_salary || 0),
        commission_percent: Number(form.commission_percent || 0),
        salary_mode: form.salary_mode,
        salary_account_id: form.salary_account_id ? Number(form.salary_account_id) : null,
        hired_on: form.hired_on || null,
        status: form.status,
        user_id: form.user_id ? Number(form.user_id) : null,
      }
      if (editing) await api.patch(`/employees/${editing.id}`, payload)
      else await api.post('/employees', payload)
    },
    onSuccess: () => {
      toast.success('تم الحفظ بنجاح')
      setOpen(false)
      setEditing(null)
      setForm(emptyForm)
      void queryClient.invalidateQueries({ queryKey: ['employees'] })
      void queryClient.invalidateQueries({ queryKey: ['users'] })
      void queryClient.invalidateQueries({ queryKey: ['meta'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || 'تعذر الحفظ'),
  })

  const toggleMutation = useMutation({
    mutationFn: async (employee: Employee) => {
      await api.patch(`/employees/${employee.id}`, { status: employee.status === 'active' ? 'inactive' : 'active' })
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['employees'] }),
  })

  const rows = employeesQuery.data ?? []
  const users = usersQuery.data ?? []
  const linkedUserIds = new Set(rows.map((employee) => employee.user_id).filter(Boolean))

  const openEdit = (employee: Employee) => {
    setEditing(employee)
    const matchedDepartment = departments.find(
      (department) => department.id === employee.department_id || department.name_ar === employee.department,
    )
    setForm({
      employee_number: employee.employee_number,
      name: employee.name,
      staff_type: employee.staff_type ?? 'doctor',
      specialty: employee.specialty ?? '',
      job_title: employee.job_title ?? '',
      department_id: matchedDepartment ? String(matchedDepartment.id) : '',
      basic_salary: String(employee.basic_salary),
      commission_percent: String(employee.commission_percent),
      salary_mode: employee.salary_mode ?? 'none',
      salary_account_id: employee.salary_account_id ? String(employee.salary_account_id) : '',
      hired_on: employee.hired_on ?? '',
      status: employee.status,
      user_id: employee.user_id ? String(employee.user_id) : '',
    })
    setOpen(true)
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button onClick={() => { setEditing(null); setForm(emptyForm); setOpen(true) }}>
          <Plus className="h-4 w-4" /> إضافة طبيب/ممرض
        </Button>
      </div>
      <div className="table-shell">
        {employeesQuery.isLoading ? <TableSkeleton rows={6} /> : rows.length ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>الاسم</th><th>النوع</th><th>التخصص / المسمى</th><th>القسم</th>
                <th>نظام الأجر</th><th>حساب الاستحقاق</th><th>الحالة</th><th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((employee) => {
                const department = departments.find(
                  (item) => item.id === employee.department_id || item.name_ar === employee.department,
                )
                return (
                  <tr key={employee.id}>
                    <td className="font-semibold">{employee.name}</td>
                    <td>{staffTypeLabel(employee.staff_type)}</td>
                    <td>{employee.specialty || employee.job_title || '—'}</td>
                    <td>{department?.name_ar ?? employee.department ?? '—'}</td>
                    <td>{salaryModeLabel(employee.salary_mode)}</td>
                    <td>{employee.salary_account?.code ?? salaryAccounts.find((account) => account.id === employee.salary_account_id)?.code ?? '—'}</td>
                    <td>
                      <Badge tone={employee.status === 'active' ? 'success' : 'neutral'} dot>
                        {employee.status === 'active' ? 'نشط' : 'غير نشط'}
                      </Badge>
                    </td>
                    <td className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(employee)}>تعديل</Button>
                      <Button size="sm" variant="ghost" onClick={() => toggleMutation.mutate(employee)}>
                        {employee.status === 'active' ? 'إلغاء النشاط' : 'تفعيل'}
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : <EmptyState icon={UserCog} title="لا يوجد أطباء أو ممرضون" />}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'تعديل بيانات الطبيب / الممرض' : 'إضافة طبيب / ممرض'}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>حفظ</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="رقم الموظف" required>
            <Input value={form.employee_number} onChange={(e) => setForm({ ...form, employee_number: e.target.value })} />
          </Field>
          <Field label="الاسم" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="النوع" required>
            <Select value={form.staff_type} onChange={(e) => setForm({ ...form, staff_type: e.target.value })}>
              <option value="doctor">طبيب</option>
              <option value="nurse">ممرض / ممرضة</option>
            </Select>
          </Field>
          <Field label="المسمى الوظيفي">
            <Select value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })}>
              <option value="">اختر المسمى</option>
              {jobTitleOptions.map((title) => <option key={title} value={title}>{title}</option>)}
            </Select>
          </Field>
          <Field label="التخصص" className="sm:col-span-2">
            <Select value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })}>
              <option value="">اختر التخصص</option>
              {form.specialty && !specialtyOptions.includes(form.specialty)
                ? <option value={form.specialty}>{form.specialty}</option>
                : null}
              {specialtyOptions.map((specialty) => <option key={specialty} value={specialty}>{specialty}</option>)}
            </Select>
          </Field>
          <Field label="القسم الذي يعمل فيه">
            <Select value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })}>
              <option value="">بدون</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name_ar}</option>)}
            </Select>
          </Field>
          <Field label="نظام الأجر">
            <Select value={form.salary_mode} onChange={(e) => setForm({ ...form, salary_mode: e.target.value })}>
              <option value="none">لا يوجد</option>
              <option value="fixed">أجر ثابت</option>
              <option value="monthly">مرتب شهري</option>
            </Select>
          </Field>
          <Field label={form.salary_mode === 'monthly' ? 'الراتب الشهري' : 'الأجر الثابت'}>
            <Input type="number" min="0" value={form.basic_salary} onChange={(e) => setForm({ ...form, basic_salary: e.target.value })} />
          </Field>
          <Field label="نسبة العمولة %">
            <Input type="number" min="0" max="100" value={form.commission_percent} onChange={(e) => setForm({ ...form, commission_percent: e.target.value })} />
          </Field>
          <Field label="حساب الاستحقاق في شجرة الحسابات" className="sm:col-span-2">
            <Select
              value={form.salary_account_id}
              onChange={(e) => setForm({ ...form, salary_account_id: e.target.value })}
            >
              <option value="">بدون</option>
              {salaryAccounts.map((account) => (
                <option key={account.id} value={account.id}>{account.code} - {account.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="تاريخ التعيين">
            <Input type="date" value={form.hired_on} onChange={(e) => setForm({ ...form, hired_on: e.target.value })} />
          </Field>
          <Field label="حساب المستخدم (للظهور في الاستقبال)">
            <Select value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
              <option value="">بدون</option>
              {users.filter((user) => !linkedUserIds.has(user.id) || user.id === Number(form.user_id)).map((user) => (
                <option key={user.id} value={user.id}>{user.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="الحالة">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="active">نشط</option>
              <option value="inactive">غير نشط</option>
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  )
}
