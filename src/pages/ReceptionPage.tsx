import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  Banknote,
  Bell,
  Building2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  ExternalLink,
  FileBarChart,
  FlaskConical,
  Lock,
  Pencil,
  Percent,
  Play,
  Plus,
  Printer,
  Receipt,
  ScanLine,
  Search,
  Shield,
  Square,
  Stethoscope,
  Ticket,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  Unlock,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { TableSkeleton } from '@/components/ui/PageHeader'
import { useAnyPermission, useCurrentUser, useMeta, usePermission } from '@/hooks/useMeta'
import { api, parseApiError } from '@/lib/api'
import { useFinance } from '@/lib/finance'
import { todayInput } from '@/lib/format'
import { useUiStore } from '@/stores/ui'
import { cn } from '@/lib/utils'
import type {
  ApiEnvelope,
  InsuranceProvider,
  LabTest,
  PaymentMethodsBootstrap,
  RadiologyStudy,
  ReceptionDepartment,
  ReceptionShiftBrief,
  ReceptionShiftSummary,
  ReceptionStaffMember,
  ReceptionVisit,
  ReceptionVisitItem,
  Service,
} from '@/lib/types'
import { printThermalReceipt } from '@/utils/printThermalReceipt'

type PatientForm = {
  name: string
  phone: string
  gender: string
  age: string
  address: string
  insurance_provider_id: string
  policy_number: string
  guarantor_name: string
  insurance_class_id: string
}

type AddKind = 'service' | 'lab' | 'radiology'
type DiscountInput = { type: 'percent' | 'amount'; value: string }
type CatalogKind = 'services' | 'lab-tests' | 'radiology-studies'
type CatalogForm = { name_ar: string; name_en: string; price: string; code: string }
type PaymentRow = { key: string; payment_method_id: string; amount: string }

type DraftItem = {
  key: string
  type: AddKind
  id: number
  name: string
  price: number
  is_price_variable?: boolean
}

type PatientGroup = {
  patient: ReceptionVisit['patient']
  visits: ReceptionVisit[]
}

type PublicQueueTicket = {
  number: string
  status: string
  department_ar?: string | null
  department_en?: string | null
}

type PublicQueueBoard = {
  current: PublicQueueTicket | null
  next: PublicQueueTicket[]
  waiting_count: number
}

type ItemTarget = { item: ReceptionVisitItem; visit: ReceptionVisit }

type ReceptionReportOption = {
  id: string
  kind: 'user' | 'staff'
  name: string
  amount: number
  count: number
  role?: 'doctor' | 'nurse'
  by_payment_method?: Array<{ id: number | null; code: string; name_ar: string; name_en?: string | null; amount: number; count: number }>
}
type ActionMode = 'doctor' | 'nurse' | 'discount' | 'payment'
type ActionTarget = ItemTarget & { mode: ActionMode }

const emptyPatient: PatientForm = {
  name: '',
  phone: '',
  gender: 'male',
  age: '',
  address: '',
  insurance_provider_id: '',
  policy_number: '',
  guarantor_name: '',
  insurance_class_id: '',
}

const emptyCatalog: CatalogForm = { name_ar: '', name_en: '', price: '', code: '' }
const discountKey = (type: AddKind, id: number) => `${type}-${id}`
const toggleId = (values: number[], id: number) =>
  values.includes(id) ? values.filter((value) => value !== id) : [...values, id]
const itemName = (item: { name_ar?: string | null; name_en?: string | null }, locale: string) =>
  (locale === 'ar' ? item.name_ar || item.name_en : item.name_en || item.name_ar) ?? ''

const itemLabel = (
  item: { name_ar?: string | null; name_en?: string | null; code?: string | null },
  locale: string,
  codeFirst = false,
) => (codeFirst && item.code ? item.code : itemName(item, locale))
const moneyNumber = (value: number) => Math.round(value * 100) / 100

const relationTypeLabels: Record<string, string> = {
  sister: 'شركة شقيقة',
  parent: 'شركة أم',
  subsidiary: 'شركة تابعة',
  partner: 'شريك',
}

const dueAmount = (mode: string | null | undefined, value: number | null | undefined, net: number) => {
  const numeric = Number(value ?? 100)
  return moneyNumber(mode === 'fixed' ? numeric : (net * numeric) / 100)
}

const serviceEntitlements = (service: Service | undefined, net: number, insured: boolean) => {
  if (!service) return { doctor: net, nurse: net }

  const resolve = (type: 'doctor' | 'nurse') => {
    const rule = service.entitlements?.find((entry) => entry.staff_type === type)
    if (rule) {
      const mode = insured && rule.insured_due_mode
        ? rule.insured_due_mode
        : rule.due_mode ?? 'percent'
      const value = insured && rule.insured_due_mode
        ? rule.insured_due_value ?? rule.due_value ?? 0
        : rule.due_value ?? 0
      return Math.max(0, dueAmount(mode, value, net))
    }
    const mode = insured && service[`${type}_insured_due_mode`]
      ? service[`${type}_insured_due_mode`]
      : service[`${type}_due_mode`] ?? 'percent'
    const value = insured && service[`${type}_insured_due_mode`]
      ? service[`${type}_insured_due_value`] ?? service[`${type}_due_value`] ?? 100
      : service[`${type}_due_value`] ?? 100
    return Math.max(0, dueAmount(mode, value, net))
  }

  return { doctor: resolve('doctor'), nurse: resolve('nurse') }
}

const splitName = (name: string): [string, string] => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts.shift() ?? ''
  return [first, parts.join(' ') || first]
}
const newPaymentRow = (methodId = '', amount = ''): PaymentRow => ({
  key: `pay-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  payment_method_id: methodId,
  amount,
})
const resolvedPaymentRowsFn = (rows: PaymentRow[], target: number): PaymentRow[] =>
  rows.length === 1 ? [{ ...rows[0], amount: target.toFixed(2) }] : rows

const sectionMeta: Record<AddKind, { labelAr: string; labelEn: string; icon: typeof Stethoscope }> = {
  service: { labelAr: 'الخدمات', labelEn: 'Services', icon: Stethoscope },
  lab: { labelAr: 'الفحوصات المختبرية', labelEn: 'Laboratory tests', icon: FlaskConical },
  radiology: { labelAr: 'الأشعة والموجات', labelEn: 'Radiology & ultrasound', icon: ScanLine },
}

export function ReceptionPage() {
  const { t } = useTranslation()
  const { locale, money, date, organization } = useFinance()
  const { data: meta } = useMeta()
  const currentUser = useCurrentUser()
  const queryClient = useQueryClient()
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed)
  const departmentsScrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    document.documentElement.classList.add('hide-scrollbar')
    return () => document.documentElement.classList.remove('hide-scrollbar')
  }, [])

  const canManageShift = usePermission('reception.shift.manage')
  const canDiscount = usePermission('reception.discount')
  const canDeletePayment = usePermission('reception.payment.delete')
  const canOverrideDepartments = usePermission('reception.departments.override')
  const canManage = useAnyPermission(['reception.manage', 'payments.collect'])
  const canUpdatePatient = usePermission('patients.update')
  const canQueueManage = usePermission('queues.manage')
  const canCallQueue = canManage || canQueueManage

  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null)
  const [shiftModalOpen, setShiftModalOpen] = useState(false)
  const [departmentsModalOpen, setDepartmentsModalOpen] = useState(false)
  const [defaultDoctorDepartment, setDefaultDoctorDepartment] = useState<ReceptionShiftSummary['open_departments'][number] | null>(null)
  const [defaultDoctorId, setDefaultDoctorId] = useState('')
  const [defaultNurseId, setDefaultNurseId] = useState('')
  const [departmentDoctorSelections, setDepartmentDoctorSelections] = useState<Record<number, string>>({})
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('')
  const [patientFormOpen, setPatientFormOpen] = useState(false)
  const [patientForm, setPatientForm] = useState<PatientForm>(emptyPatient)
  const [editingPatientId, setEditingPatientId] = useState<number | null>(null)
  const [editPatientForm, setEditPatientForm] = useState<PatientForm>(emptyPatient)
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null)
  const [globalSearch, setGlobalSearch] = useState('')
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false)
  const [pinnedVisit, setPinnedVisit] = useState<ReceptionVisit | null>(null)
  const [insuranceRelationType, setInsuranceRelationType] = useState('')
  const [insuranceSubsidiaryId, setInsuranceSubsidiaryId] = useState('')
  const [insuranceClassId, setInsuranceClassId] = useState('')
  const [editInsuranceRelationType, setEditInsuranceRelationType] = useState('')
  const [editInsuranceSubsidiaryId, setEditInsuranceSubsidiaryId] = useState('')
  const [editInsuranceClassId, setEditInsuranceClassId] = useState('')

  const [addKind, setAddKind] = useState<AddKind | null>(null)
  const [serviceIds, setServiceIds] = useState<number[]>([])
  const [labIds, setLabIds] = useState<number[]>([])
  const [studyIds, setStudyIds] = useState<number[]>([])
  const [draftQuantities, setDraftQuantities] = useState<Record<string, number>>({})
  const [draftPrices, setDraftPrices] = useState<Record<string, number>>({})
  const [addSearch, setAddSearch] = useState('')

  const [paymentRows, setPaymentRows] = useState<PaymentRow[]>([newPaymentRow()])
  const [printAfterCharge, setPrintAfterCharge] = useState(false)
  const [actionTarget, setActionTarget] = useState<ActionTarget | null>(null)
  const [actionForm, setActionForm] = useState({
    doctor_id: '',
    nurse_ids: [] as number[],
    discount_type: 'percent' as DiscountInput['type'],
    discount_value: '',
  })
  const [payModal, setPayModal] = useState<{
    scope: 'item' | 'section'
    kind?: AddKind
    entries: Array<{ item: ReceptionVisitItem; visit: ReceptionVisit }>
  } | null>(null)
  const [payDiscountStep, setPayDiscountStep] = useState(false)
  const [payDiscountForm, setPayDiscountForm] = useState<{ discount_type: DiscountInput['type']; discount_value: string }>({
    discount_type: 'percent',
    discount_value: '',
  })
  const [payQuantityDraft, setPayQuantityDraft] = useState<string>('1')

  const [shiftForm, setShiftForm] = useState({ opening_balance: '', notes: '' })
  const [catalogKind] = useState<CatalogKind>('services')
  const [catalogForm, setCatalogForm] = useState<CatalogForm>(emptyCatalog)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ItemTarget | null>(null)
  const [payAllOpen, setPayAllOpen] = useState(false)
  const [payAllRows, setPayAllRows] = useState<PaymentRow[]>([newPaymentRow()])
  const [payAllPrint, setPayAllPrint] = useState(false)
  const [payAllDiscountStep, setPayAllDiscountStep] = useState(false)
  const [payAllDiscountForm, setPayAllDiscountForm] = useState<{ discount_type: DiscountInput['type']; discount_value: string }>({ discount_type: 'percent', discount_value: '' })
  const [cashModalOpen, setCashModalOpen] = useState(false)
  const [reportModalOpen, setReportModalOpen] = useState(false)
  const [clinicReportOpen, setClinicReportOpen] = useState(false)
  const [entitlementModalOpen, setEntitlementModalOpen] = useState(false)
  const [entitlementSendOpen, setEntitlementSendOpen] = useState(false)
  const [entitlementTarget, setEntitlementTarget] = useState<{
    id: number
    name: string
    role: 'doctor' | 'nurse'
    amount: number
    count: number
    patients?: number
    department_id?: number | null
    department_name_ar?: string | null
    department_name_en?: string | null
  } | null>(null)
  const [entitlementMethods, setEntitlementMethods] = useState<Array<{ key: string; code: string; amount: string }>>([{ key: 'ent-1', code: 'cash', amount: '' }])

  const settingValue = (key: string): unknown => {
    const setting = meta?.settings.find((item) => item.key === key)
    return setting?.value ?? null
  }
  const receiptWidth = String(settingValue('reception_receipt_width') ?? '80') === '58' ? '58' : '80'
  const autoPrint = settingValue('reception_auto_print_receipt') === true
  const allowPreviousEdits = settingValue('reception_allow_edit_previous_shifts') === true

  const shiftsQuery = useQuery({
    queryKey: ['reception', 'shifts'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionShiftBrief[]>>('/reception/shifts', { params: { per_page: 50 } })
      return data.data
    },
  })

  const shiftQuery = useQuery({
    queryKey: ['reception', 'shift', selectedShiftId ?? 'current'],
    queryFn: async () => {
      const url = selectedShiftId ? `/reception/shifts/${selectedShiftId}` : '/reception/shifts/current'
      const { data } = await api.get<ApiEnvelope<ReceptionShiftSummary | null>>(url, { params: { mine: 1 } })
      return data.data
    },
  })

  const shift = shiftQuery.data
  const shiftNumber = shift?.shift?.shift_number ?? '—'
  const activeShiftId = selectedShiftId ?? shift?.shift?.id ?? null
  const shiftDate = shift?.shift?.shift_date ?? todayInput()
  const viewingHistory = selectedShiftId !== null && shift?.shift?.status === 'closed'
  const shiftOpen = shift?.shift?.status === 'open'

  const shiftTotals = shift?.totals
  const staffByRole = shiftTotals?.by_staff ?? []
  const netIncome = moneyNumber(Number(shiftTotals?.net ?? 0))

  const [reportUserId, setReportUserId] = useState('')

  const reportUserOptions = useMemo(() => {
    const items: ReceptionReportOption[] = []
    for (const entry of shiftTotals?.by_user ?? []) {
      if (!entry.id) continue
      items.push({
        id: `user-${entry.id}`,
        kind: 'user',
        name: entry.name,
        amount: Number(entry.amount ?? 0),
        count: Number(entry.count ?? 0),
        by_payment_method: entry.by_payment_method ?? [],
      })
    }
    for (const entry of staffByRole) {
      if (!entry.id) continue
      items.push({
        id: `staff-${entry.id}`,
        kind: 'staff',
        name: entry.name,
        amount: Number(entry.amount || 0),
        count: Number(entry.count || 0),
        role: entry.role,
      })
    }
    return items
  }, [shiftTotals, staffByRole])

  const effectiveReportEntry = useMemo<ReceptionReportOption | null>(() => {
    const found = reportUserOptions.find((item) => item.id === reportUserId) ?? null
    if (found) {
      return found
    }

    const fallback = shiftTotals?.by_user.find((entry) => entry.id === currentUser?.id) ?? null
    if (fallback) {
      return {
        id: `user-${fallback.id}`,
        kind: 'user',
        name: fallback.name,
        amount: Number(fallback.amount ?? 0),
        count: Number(fallback.count ?? 0),
        by_payment_method: fallback.by_payment_method ?? [],
      }
    }

    return null
  }, [reportUserOptions, reportUserId, shiftTotals, currentUser?.id])

  const userCollected = moneyNumber(Number(effectiveReportEntry?.amount ?? 0))
  const userReceipts = Number(effectiveReportEntry?.count ?? 0)
  const methodRevenue = effectiveReportEntry?.by_payment_method ?? []
  const selectedStaffId = effectiveReportEntry?.kind === 'staff' ? Number(effectiveReportEntry.id.replace('staff-', '')) : null
  const doctorReceivables = staffByRole.filter((entry) => entry.role === 'doctor' && (!selectedStaffId || entry.id === selectedStaffId))
  const nurseReceivables = staffByRole.filter((entry) => entry.role === 'nurse' && (!selectedStaffId || entry.id === selectedStaffId))
  const receivablesTotal = moneyNumber(doctorReceivables.concat(nurseReceivables).reduce((sum, entry) => sum + Number(entry.amount || 0), 0))

  const departmentsQuery = useQuery({
    queryKey: ['reception', 'departments', shiftDate],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionDepartment[]>>('/reception/departments', {
        params: { date: shiftDate },
      })
      return data.data
    },
  })

  const providersQuery = useQuery({
    queryKey: ['insurance-providers', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider[]>>('/insurance-providers?per_page=100')
      return data.data
    },
  })

  const selectedInsuranceProviderId = patientForm.insurance_provider_id ? Number(patientForm.insurance_provider_id) : null
  const selectedInsuranceProviderQuery = useQuery({
    queryKey: ['insurance-provider', selectedInsuranceProviderId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider>>(`/insurance-providers/${selectedInsuranceProviderId}`)
      return data.data
    },
    enabled: selectedInsuranceProviderId !== null,
  })
  const selectedInsuranceProvider = selectedInsuranceProviderQuery.data

  const editInsuranceProviderId = editPatientForm.insurance_provider_id
    ? Number(editPatientForm.insurance_provider_id)
    : null
  const editInsuranceProviderQuery = useQuery({
    queryKey: ['insurance-provider', editInsuranceProviderId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider>>(`/insurance-providers/${editInsuranceProviderId}`)
      return data.data
    },
    enabled: editInsuranceProviderId !== null,
  })
  const editInsuranceProvider = editInsuranceProviderQuery.data

  const servicesQuery = useQuery({
    queryKey: ['services', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Service[]>>('/services?per_page=100&is_active=true')
      return data.data
    },
  })

  const methodsQuery = useQuery({
    queryKey: ['payment-methods'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PaymentMethodsBootstrap>>('/payment-methods?active_only=1')
      return data.data
    },
  })

  const labTestsQuery = useQuery({
    queryKey: ['lab-tests', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<LabTest[]>>('/lab-tests?per_page=100&is_active=true')
      return data.data
    },
  })

  const studiesQuery = useQuery({
    queryKey: ['radiology-studies', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<RadiologyStudy[]>>('/radiology-studies?per_page=100&is_active=true')
      return data.data
    },
  })

  const staffQuery = useQuery({
    queryKey: ['reception', 'staff', selectedDepartmentId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionStaffMember[]>>('/reception/staff', {
        params: { department_id: Number(selectedDepartmentId) },
      })
      return data.data
    },
    enabled: Boolean(selectedDepartmentId),
  })

  const departmentStaffQuery = useQuery({
    queryKey: ['reception', 'staff', 'all'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionStaffMember[]>>('/reception/staff')
      return data.data
    },
    enabled: departmentsModalOpen || Boolean(defaultDoctorDepartment),
  })

  const shiftVisitsQuery = useQuery({
    queryKey: ['reception-visits', 'shift', activeShiftId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionVisit[]>>('/reception/visits', {
        params: { shift_id: activeShiftId ?? undefined, per_page: 100 },
      })
      return data.data
    },
    enabled: Boolean(activeShiftId),
  })

  const queueBoardQuery = useQuery({
    queryKey: ['reception', 'public-queue', currentUser?.branch_id, selectedDepartmentId, shiftDate, activeShiftId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PublicQueueBoard>>(`/public/queues/${currentUser?.branch_id}`, {
        params: {
          department_id: Number(selectedDepartmentId) || undefined,
          date: shiftDate,
          shift_id: activeShiftId ?? undefined,
        },
      })
      return data.data
    },
    enabled: Boolean(currentUser?.branch_id && selectedDepartmentId),
    refetchInterval: 4000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  })

  const globalSearchTerm = globalSearch.trim()
  const globalSearchQuery = useQuery({
    queryKey: ['reception', 'global-search', globalSearchTerm],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionVisit[]>>('/reception/visits', {
        params: { search: globalSearchTerm, per_page: 100 },
      })
      return data.data
    },
    enabled: globalSearchTerm.length >= 2,
  })
  const globalSearchResults = useMemo(
    () => (globalSearchTerm.length >= 2 ? globalSearchQuery.data ?? [] : [])
      .slice()
      .sort((a, b) => b.id - a.id),
    [globalSearchTerm, globalSearchQuery.data],
  )

  const departments = departmentsQuery.data ?? []
  const openDepartments = shift?.open_departments ?? []
  const selectedDepartment = departments.find((item) => String(item.id) === selectedDepartmentId)
  const providers = providersQuery.data ?? []
  const services = servicesQuery.data ?? []
  const methods = methodsQuery.data?.payment_methods ?? []
  const labTests = labTestsQuery.data ?? []
  const studies = studiesQuery.data ?? []
  const staff = staffQuery.data ?? []
  const doctors = staff.filter((member) => member.roles.some((role) => role.name !== 'nurse'))
  const nurses = staff.filter((member) => member.roles.some((role) => role.name === 'nurse'))
  const allDepartmentDoctors = (departmentStaffQuery.data ?? []).filter((member) =>
    member.roles.some((role) => role.name !== 'nurse'),
  )

  const shiftVisits = shiftVisitsQuery.data ?? []
  const departmentVisits = useMemo(() => {
    if (! pinnedVisit || shiftVisits.some((visit) => visit.id === pinnedVisit.id)) return shiftVisits
    return [pinnedVisit, ...shiftVisits]
  }, [shiftVisits, pinnedVisit])

  const patientCounts = useMemo(() => {
    const counts = new Map<number, Set<number>>()
    for (const visit of departmentVisits) {
      const departmentId = visit.department?.id
      const patientId = visit.patient?.id
      if (! departmentId || ! patientId) continue
      const set = counts.get(departmentId) ?? new Set<number>()
      set.add(patientId)
      counts.set(departmentId, set)
    }
    return counts
  }, [departmentVisits])

  const patientGroups = useMemo<PatientGroup[]>(() => {
    const byPatient = new Map<number, PatientGroup>()
    for (const visit of departmentVisits) {
      if (Number(selectedDepartmentId) && visit.department?.id !== Number(selectedDepartmentId)) continue
      const patientId = visit.patient?.id
      if (! patientId) continue
      const group = byPatient.get(patientId) ?? { patient: visit.patient, visits: [] }
      group.visits.push(visit)
      byPatient.set(patientId, group)
    }
    const latestVisitId = (group: PatientGroup) => group.visits.reduce((max, visit) => Math.max(max, visit.id), 0)
    return [...byPatient.values()].sort((a, b) => latestVisitId(b) - latestVisitId(a))
  }, [departmentVisits, selectedDepartmentId])

  const selectedGroup = pinnedVisit
    ? { patient: pinnedVisit.patient, visits: [pinnedVisit] }
    : patientGroups.find((group) => group.patient.id === selectedPatientId) ?? null
  const selectedPatientVisits = selectedGroup?.visits ?? []
  const nextQueueNumber = queueBoardQuery.data?.next?.[0]?.number ?? null
  const queueAheadCount = (queueLabel: string) => {
    const index = queueBoardQuery.data?.next.findIndex((ticket) => ticket.number === queueLabel) ?? -1
    return index > 0 ? index : 0
  }
  const isPatientNext = (queueLabel: string) => Boolean(nextQueueNumber && nextQueueNumber === queueLabel)
  const coveragePercent = Number(providers.find((provider) => provider.id === (
    selectedGroup?.patient.insurance_provider_id
    ?? selectedPatientVisits[0]?.patient.insurance_provider_id
  ))?.coverage_percent ?? 0)

  const visitPaidAmount = (visit: ReceptionVisit) => moneyNumber(
    (visit.payments ?? []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
  )
  const visitPatientAmount = (visit: ReceptionVisit) => moneyNumber(
    Number(visit.patient_amount ?? visit.amount ?? 0),
  )

  const patientTotals = useMemo(() => {
    const total = moneyNumber(selectedPatientVisits.reduce((sum, visit) => sum + visitPatientAmount(visit), 0))
    const paid = moneyNumber(selectedPatientVisits.reduce((sum, visit) => sum + visitPaidAmount(visit), 0))
    return {
      total,
      paid,
      remaining: moneyNumber(Math.max(0, total - paid)),
      gross: moneyNumber(selectedPatientVisits.reduce((sum, visit) => sum + Number(visit.service_price ?? 0), 0)),
      discount: moneyNumber(selectedPatientVisits.reduce((sum, visit) => sum + Number(visit.discount_amount ?? 0), 0)),
      insurance: moneyNumber(selectedPatientVisits.reduce((sum, visit) => sum + Number(visit.insurance_company_amount ?? 0), 0)),
    }
  }, [selectedPatientVisits])

  const clinicReport = useMemo(() => {
    const visits = patientGroups.flatMap((group) => group.visits)
    const patients = patientGroups.map((group) => ({
      id: group.patient.id,
      name: group.patient.name_ar || group.patient.name_en,
      queue: group.visits[0].queue_label,
      total: moneyNumber(group.visits.reduce((sum, visit) => sum + visitPatientAmount(visit), 0)),
      paid: moneyNumber(group.visits.reduce((sum, visit) => sum + visitPaidAmount(visit), 0)),
    }))
    const itemCounts: Record<'service' | 'lab' | 'radiology', number> = { service: 0, lab: 0, radiology: 0 }
    const dues = new Map<string, { id: number; name: string; role: 'doctor' | 'nurse'; amount: number }>()
    const servicesById = new Map((servicesQuery.data ?? []).map((service) => [service.id, service]))
    let gross = 0
    let discount = 0
    let paid = 0

    const addDue = (id: number, role: 'doctor' | 'nurse', amount: number) => {
      const key = `${role}-${id}`
      const current = dues.get(key) ?? { id, name: staff.find((member) => member.id === id)?.name ?? `#${id}`, role, amount: 0 }
      current.amount = moneyNumber(current.amount + amount)
      dues.set(key, current)
    }

    for (const visit of visits) {
      paid = moneyNumber(paid + visitPaidAmount(visit))
      for (const item of visit.items ?? []) {
        const kind = item.type === 'lab' ? 'lab' : item.type === 'radiology' ? 'radiology' : 'service'
        itemCounts[kind] += 1
        gross = moneyNumber(gross + Number(item.price || 0))
        discount = moneyNumber(discount + Number(item.discount_amount || 0))
        if (item.type !== 'service') continue
        const net = Number(item.net_price || 0)
        if (net <= 0) continue
        const insured = Boolean(visit.insurance_provider?.id || visit.patient?.insurance_provider_id)
          || Number(visit.insurance_company_amount || 0) > 0
          || Number(item.insurance_amount || 0) > 0
        const entitlements = serviceEntitlements(servicesById.get(Number(item.reference_id)), net, insured)
        if (item.doctor_id) addDue(item.doctor_id, 'doctor', entitlements.doctor)
        const nurseIds = item.nurse_ids?.length
          ? item.nurse_ids
          : item.nurse_id ? [item.nurse_id] : []
        if (nurseIds.length > 0) {
          const share = moneyNumber(entitlements.nurse / nurseIds.length)
          for (const nurseId of nurseIds) addDue(nurseId, 'nurse', share)
        }
      }
    }

    const dueList = [...dues.values()].filter((entry) => entry.amount > 0)
    return {
      patients,
      patientCount: patients.length,
      itemCounts,
      itemCount: itemCounts.service + itemCounts.lab + itemCounts.radiology,
      gross,
      discount,
      net: moneyNumber(gross - discount),
      paid,
      dues: dueList,
      duesTotal: moneyNumber(dueList.reduce((sum, entry) => sum + entry.amount, 0)),
    }
  }, [patientGroups, staff, servicesQuery.data])

  const payAllVisits = selectedPatientVisits.filter((visit) =>
    moneyNumber(visitPatientAmount(visit) - visitPaidAmount(visit)) > 0.01)
  const payAllTarget = moneyNumber(payAllVisits.reduce((sum, visit) => sum + visitPatientAmount(visit), 0))
  const resolvedPayAllRows = resolvedPaymentRowsFn(payAllRows, payAllTarget)
  const payAllEntered = moneyNumber(resolvedPayAllRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0))

  const draftItems = useMemo<DraftItem[]>(() => {
    const result: DraftItem[] = []
    for (const service of services) {
      if (! serviceIds.includes(service.id)) continue
      result.push({
        key: discountKey('service', service.id),
        type: 'service',
        id: service.id,
        name: itemName(service, locale),
        price: Number(service.price),
        is_price_variable: Boolean(service.is_price_variable),
      })
    }
    for (const test of labTests) {
      if (! labIds.includes(test.id)) continue
      result.push({
        key: discountKey('lab', test.id),
        type: 'lab',
        id: test.id,
        name: itemLabel(test, locale, true),
        price: Number(test.price),
      })
    }
    for (const study of studies) {
      if (! studyIds.includes(study.id)) continue
      result.push({
        key: discountKey('radiology', study.id),
        type: 'radiology',
        id: study.id,
        name: itemName(study, locale),
        price: Number(study.price),
      })
    }
    return result
  }, [services, labTests, studies, serviceIds, labIds, studyIds, locale])

  const draftGross = moneyNumber(draftItems.reduce((sum, item) => {
    const quantity = draftQuantities[item.key] ?? 1
    const price = item.is_price_variable ? (draftPrices[item.key] ?? item.price) : item.price
    return sum + price * quantity
  }, 0))
  const paymentTarget = payModal
    ? moneyNumber(payModal.entries.reduce((sum, { item }) => sum + Math.max(0, Number(item.patient_amount || 0) - Number(item.paid_amount || 0)), 0))
    : 0
  const resolvedPaymentRows = resolvedPaymentRowsFn(paymentRows, paymentTarget)
  const paidTotal = moneyNumber(resolvedPaymentRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0))

  const catalogItems = addKind === 'service' ? services : addKind === 'lab' ? labTests : studies
  const selectedCatalogIds = addKind === 'service' ? serviceIds : addKind === 'lab' ? labIds : studyIds
  const toggleCatalogId = (id: number) => {
    if (addKind === 'service') setServiceIds((current) => toggleId(current, id))
    if (addKind === 'lab') setLabIds((current) => toggleId(current, id))
    if (addKind === 'radiology') setStudyIds((current) => toggleId(current, id))
  }
  const filteredCatalog = catalogItems.filter((item) => {
    const needle = addSearch.trim().toLowerCase()
    return ! needle || `${item.name_ar} ${item.name_en ?? ''} ${item.code ?? ''}`.toLowerCase().includes(needle)
  })

  const assignedItems = selectedPatientVisits.flatMap((visit) =>
    (visit.items ?? []).map((item) => ({ item, visit })),
  )

  const assignedCatalogIds = new Set(
    assignedItems
      .filter(({ item }) => item.type === (addKind === 'service' ? 'service' : addKind === 'lab' ? 'lab' : 'radiology'))
      .map(({ item }) => Number(item.reference_id)),
  )

  const canEditVisit = (visit: ReceptionVisit) => Boolean(visit.is_editable) && canManage

  const invalidateReception = () => {
    void queryClient.invalidateQueries({ queryKey: ['reception'] })
    void queryClient.invalidateQueries({ queryKey: ['reception-visits'] })
    void queryClient.invalidateQueries({ queryKey: ['services'] })
    void queryClient.invalidateQueries({ queryKey: ['lab-tests'] })
    void queryClient.invalidateQueries({ queryKey: ['radiology-studies'] })
    void queryClient.invalidateQueries({ queryKey: ['patients'] })
    void queryClient.invalidateQueries({ queryKey: ['journal-entries'] })
    void queryClient.invalidateQueries({ queryKey: ['chart-of-accounts'] })
    void queryClient.invalidateQueries({ queryKey: ['insurance-claims'] })
    // A paid reception request/test becomes visible on the laboratory and
    // radiology worklists immediately; refresh those caches so a study that was
    // just requested from the clinic and paid here never looks "missing".
    void queryClient.invalidateQueries({ queryKey: ['radiology-worklist'] })
    void queryClient.invalidateQueries({ queryKey: ['lab-worklist'] })
    void queryClient.invalidateQueries({ queryKey: ['lab-collection-worklist'] })
    void queryClient.invalidateQueries({ queryKey: ['encounters'] })
  }

  const resetAddDraft = () => {
    setServiceIds([])
    setLabIds([])
    setStudyIds([])
    setAddSearch('')
    setDraftQuantities({})
    setDraftPrices({})
  }

  const resetPaymentDraft = () => {
    setPaymentRows([newPaymentRow(methods[0] ? String(methods[0].id) : '')])
    setPrintAfterCharge(false)
  }

  type ReceiptRef = { item: ReceptionVisitItem; visit: ReceptionVisit }

  const printReceiptRefs = (refs: ReceiptRef[], title: string) => {
    const uniqueVisits = [...new Map(refs.map((ref) => [ref.visit.id, ref.visit])).values()]
    const firstVisit = refs[0]?.visit
    if (! firstVisit) return

    const lines: Array<{ label: string; value: string; strong?: boolean }> = [
      {
        label: locale === 'ar' ? 'اسم المريض' : 'Patient',
        value: locale === 'ar' ? firstVisit.patient_name : firstVisit.patient.name_en || firstVisit.patient.name_ar,
      },
      { label: locale === 'ar' ? 'القسم' : 'Department', value: itemName(firstVisit.department, locale) },
      { label: locale === 'ar' ? 'رقم الدور' : 'Queue number', value: firstVisit.queue_label, strong: true },
    ]

    const groups: AddKind[] = ['service', 'lab', 'radiology']
    for (const kind of groups) {
      const group = refs.filter((ref) => ref.item.type === kind)
      if (! group.length) continue
      lines.push({
        label: locale === 'ar' ? sectionMeta[kind].labelAr : sectionMeta[kind].labelEn,
        value: group.map(({ item }) => (
          kind === 'service'
            ? itemName(item, locale) || item.code || '—'
            : itemLabel(item, locale, true)
        )).join(' · '),
        strong: true,
      })
    }

    const allItemCount = uniqueVisits.reduce((sum, visit) => sum + (visit.items?.length ?? 0), 0)
    const fullReceipt = refs.length === allItemCount
    const itemsTotal = moneyNumber(refs.reduce((sum, ref) => sum + Number(ref.item.net_price ?? ref.item.price ?? 0), 0))
    const patientTotal = moneyNumber(uniqueVisits.reduce((sum, visit) => sum + visitPatientAmount(visit), 0))
    const total = fullReceipt ? patientTotal : itemsTotal
    const payments = uniqueVisits.flatMap((visit) => visit.payments ?? [])
    const paid = moneyNumber(payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0))
    const remaining = moneyNumber(Math.max(0, total - paid))

    const paymentNames = [...new Set(payments.map((payment) => (
      locale === 'ar' ? payment.name_ar : payment.name_en || payment.name_ar
    )).filter(Boolean))]
    if (paymentNames.length) {
      lines.push({
        label: locale === 'ar' ? 'طريقة الدفع' : 'Payment method',
        value: paymentNames.join(' · '),
      })
    }
    const insuranceCompany = uniqueVisits.find((visit) => visit.insurance_provider)?.insurance_provider
    if (insuranceCompany) {
      lines.push({ label: locale === 'ar' ? 'شركة التأمين' : 'Insurance company', value: insuranceCompany.name })
    }

    lines.push({
      label: locale === 'ar' ? 'رقم الإيصال' : 'Receipt ID',
      value: uniqueVisits.map((visit) => `${visit.receipt_number} (#${visit.id})`).join(' · '),
    })
    const collectorNames = [...new Set(uniqueVisits
      .map((visit) => visit.collected_by_name || visit.collected_by?.name || '')
      .filter(Boolean))]
    lines.push({
      label: locale === 'ar' ? 'تم التحصيل بواسطة' : 'Collected by',
      value: collectorNames.join(' · ') || '—',
    })

    const printed = printThermalReceipt({
      title,
      organization,
      locale,
      width: receiptWidth,
      lines,
      totals: [
        { label: locale === 'ar' ? 'الإجمالي' : 'Total', value: money(total), strong: true },
        { label: locale === 'ar' ? 'المدفوع' : 'Paid', value: money(paid), strong: false },
        { label: locale === 'ar' ? 'المتبقي' : 'Remaining', value: money(remaining), strong: false },
      ],
      footerNote: [
        ...uniqueVisits.map((visit) => visit.invoice_number ? `INV: ${visit.invoice_number}` : ''),
        ...uniqueVisits.map((visit) => visit.insurance_claim_number ? `CLM: ${visit.insurance_claim_number}` : ''),
        ...uniqueVisits.map((visit) => visit.payment_number ? `PAY: ${visit.payment_number}` : ''),
      ].filter(Boolean).join(' · ') || undefined,
    })

    if (! printed) {
      toast.error(locale === 'ar' ? 'يرجى السماح بالنوافذ المنبثقة لطباعة الإيصال' : 'Please allow pop-ups to print the receipt')
    }
  }

  const printReceipt = (visit: ReceptionVisit) => {
    printReceiptRefs(
      (visit.items ?? []).map((item) => ({ item, visit })),
      locale === 'ar' ? 'إيصال استقبال' : 'Reception receipt',
    )
  }

  const printPatientReceipt = (kind?: AddKind, onlyItem?: ReceptionVisitItem) => {
    const refs = selectedPatientVisits.flatMap((visit) =>
      (visit.items ?? [])
        .filter((item) => ! kind || item.type === kind)
        .filter((item) => ! onlyItem || item.id === onlyItem.id)
        .map((item) => ({ item, visit })),
    )
    if (! refs.length) {
      toast.error(locale === 'ar' ? 'لا توجد عناصر لطباعتها.' : 'There are no items to print.')
      return
    }
    const title = onlyItem
      ? itemLabel(onlyItem, locale, true)
      : kind
        ? `${locale === 'ar' ? sectionMeta[kind].labelAr : sectionMeta[kind].labelEn} — ${locale === 'ar' ? 'إيصال' : 'Receipt'}`
        : (locale === 'ar' ? 'إيصال استقبال' : 'Reception receipt')
    printReceiptRefs(refs, title)
  }

  const openShiftMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<ReceptionShiftSummary>>('/reception/shifts/open', {
        opening_balance: shiftForm.opening_balance ? Number(shiftForm.opening_balance) : 0,
        notes: shiftForm.notes || null,
      })
      return data.data
    },
    onSuccess: () => {
      setShiftModalOpen(false)
      setShiftForm({ opening_balance: '', notes: '' })
      setSelectedShiftId(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم فتح الوردية' : 'Shift opened')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const closeShiftMutation = useMutation({
    mutationFn: async () => {
      if (! shift) throw new Error('No open shift')
      const { data } = await api.post<ApiEnvelope<ReceptionShiftSummary>>(`/reception/shifts/${shift.shift.id}/close`)
      return data.data
    },
    onSuccess: () => {
      invalidateReception()
      setSelectedDepartmentId('')
      setSelectedPatientId(null)
      toast.success(locale === 'ar' ? 'تم إغلاق الوردية' : 'Shift closed')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const departmentActionMutation = useMutation({
    mutationFn: async ({ departmentId, action, doctorId }: { departmentId: number; action: 'open' | 'close'; doctorId?: string }) => {
      const payload = action === 'open' && doctorId ? { doctor_id: Number(doctorId) } : {}
      const { data } = await api.post<ApiEnvelope<unknown>>(`/reception/departments/${departmentId}/${action}`, payload)
      return data
    },
    onSuccess: (_data, variables) => {
      invalidateReception()
      if (variables.action === 'close' && String(variables.departmentId) === selectedDepartmentId) {
        setSelectedDepartmentId('')
        setSelectedPatientId(null)
      }
      toast.success(variables.action === 'open'
        ? (locale === 'ar' ? 'تم فتح القسم' : 'Department opened')
        : (locale === 'ar' ? 'تم إغلاق القسم' : 'Department closed'))
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const defaultDoctorMutation = useMutation({
    mutationFn: async ({ departmentId, doctorId, nurseId }: { departmentId: number; doctorId: string; nurseId: string }) => {
      const { data } = await api.patch<ApiEnvelope<unknown>>(`/reception/departments/${departmentId}/default-doctor`, {
        doctor_id: doctorId ? Number(doctorId) : null,
        nurse_id: nurseId ? Number(nurseId) : null,
      })
      return data
    },
    onSuccess: () => {
      invalidateReception()
      setDefaultDoctorDepartment(null)
      toast.success(locale === 'ar' ? 'تم تحديث الطبيب الافتراضي' : 'Default doctor updated')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const registerMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<ReceptionVisit>>('/reception/visits', {
        department_id: Number(selectedDepartmentId),
        name: patientForm.name.trim(),
        phone: patientForm.phone.trim(),
        gender: patientForm.gender,
        age: Number(patientForm.age),
        address: patientForm.address.trim(),
        insurance_provider_id: patientForm.insurance_provider_id ? Number(patientForm.insurance_provider_id) : null,
        policy_number: patientForm.policy_number.trim() || null,
        guarantor_name: patientForm.guarantor_name.trim() || null,
        insurance_relation_type: insuranceRelationType || null,
        insurance_subsidiary_id: insuranceSubsidiaryId ? Number(insuranceSubsidiaryId) : null,
        insurance_class_id: insuranceClassId ? Number(insuranceClassId) : null,
      })
      return data.data
    },
    onSuccess: (visit) => {
      setPatientForm(emptyPatient)
      setInsuranceRelationType('')
      setInsuranceSubsidiaryId('')
      setInsuranceClassId('')
      setPatientFormOpen(false)
      setSelectedPatientId(visit.patient.id ?? null)
      invalidateReception()
      toast.success(
        locale === 'ar'
          ? `تم حفظ المريض وإعطاؤه الدور ${visit.queue_label}`
          : `Patient saved with queue number ${visit.queue_label}`,
      )
      if (autoPrint) printReceipt(visit)
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const catalogMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<unknown>>(`/reception/catalog/${catalogKind}`, {
        name_ar: catalogForm.name_ar.trim(),
        name_en: catalogForm.name_en.trim() || null,
        price: Number(catalogForm.price),
        code: catalogForm.code.trim() || null,
      })
      return data.data
    },
    onSuccess: () => {
      setCatalogOpen(false)
      setCatalogForm(emptyCatalog)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تمت الإضافة للقائمة' : 'Catalog item added')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const addItemsMutation = useMutation({
    mutationFn: async () => {
      if (! selectedPatientVisits[0]) throw new Error('No patient selected')
      const { data } = await api.post<ApiEnvelope<ReceptionVisit>>(
        `/reception/visits/${selectedPatientVisits[0].id}/items`,
        {
          service_ids: serviceIds,
          lab_test_ids: labIds,
          radiology_study_ids: studyIds,
          assign_only: true,
          quantities: draftItems.map((item) => ({
            type: item.type,
            id: item.id,
            quantity: draftQuantities[item.key] ?? 1,
            price: item.is_price_variable ? (draftPrices[item.key] ?? item.price) : undefined,
          })),
        },
      )
      return data.data
    },
    onSuccess: (visit) => {
      setAddKind(null)
      resetAddDraft()
      invalidateReception()
      toast.success(
        locale === 'ar'
          ? `تم إسناد العناصر للمريض على الإيصال ${visit.receipt_number}`
          : `Items assigned to patient on receipt ${visit.receipt_number}`,
      )
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const collectPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!payModal || payModal.entries.length === 0) throw new Error('No payment target')
      const rows = resolvedPaymentRows.filter((row) => Number(row.amount) > 0 && row.payment_method_id)
      if (rows.length === 0) throw new Error('No payment rows')

      // Allocate total payment rows across items in order of remaining due.
      const entries = payModal.entries.map(({ item, visit }) => ({
        item,
        visit,
        remaining: moneyNumber(Math.max(0, Number(item.patient_amount || 0) - Number(item.paid_amount || 0))),
      })).filter((entry) => entry.remaining > 0.01)

      const totalRemaining = moneyNumber(entries.reduce((sum, e) => sum + e.remaining, 0))
      const resultVisits: ReceptionVisit[] = []

      // Build per-item payment allocations.
      const allocations = new Map<number, Array<{ payment_method_id: number; amount: number }>>()
      for (const entry of entries) allocations.set(entry.item.id, [])

      // Distribute each payment row across items proportionally by remaining.
      for (const row of rows) {
        let rowAmount = moneyNumber(Number(row.amount))
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i]
          const share = i === entries.length - 1
            ? rowAmount
            : moneyNumber((Number(row.amount) * entry.remaining) / (totalRemaining || 1))
          const amount = Math.min(rowAmount, Math.max(0, share))
          if (amount > 0.01) {
            allocations.get(entry.item.id)!.push({ payment_method_id: Number(row.payment_method_id), amount: moneyNumber(amount) })
            rowAmount = moneyNumber(rowAmount - amount)
          }
        }
      }

      // Merge same-method allocations per item and post.
      for (const entry of entries) {
        const raw = allocations.get(entry.item.id) ?? []
        const merged = new Map<number, number>()
        for (const p of raw) merged.set(p.payment_method_id, moneyNumber((merged.get(p.payment_method_id) ?? 0) + p.amount))
        const payments = [...merged.entries()]
          .map(([payment_method_id, amount]) => ({ payment_method_id, amount: moneyNumber(amount) }))
          .filter((p) => p.amount > 0.01)
        if (payments.length === 0) continue
        // Adjust last payment to match exact remaining to avoid rounding drift.
        const sum = moneyNumber(payments.reduce((s, p) => s + p.amount, 0))
        const drift = moneyNumber(entry.remaining - sum)
        if (Math.abs(drift) >= 0.01) payments[payments.length - 1].amount = moneyNumber(payments[payments.length - 1].amount + drift)
        payments[payments.length - 1].amount = Math.max(0.01, payments[payments.length - 1].amount)

        const { data } = await api.post<ApiEnvelope<ReceptionVisit>>(
          `/reception/visits/${entry.visit.id}/payments`,
          { item_id: entry.item.id, payments },
        )
        if (data.data) resultVisits.push(data.data)
      }

      return resultVisits
    },
    onSuccess: (visits) => {
      const shouldPrint = printAfterCharge
      setPayModal(null)
      setPayDiscountStep(false)
      resetPaymentDraft()
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم السداد وتحديث الإيصال' : 'Payment collected and receipt updated')
      if (shouldPrint || autoPrint) {
        const unique = [...new Map(visits.map((v) => [v.id, v])).values()]
        unique.forEach((visit) => printReceipt(visit))
      }
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const applyPayDiscountMutation = useMutation({
    mutationFn: async () => {
      if (!payModal) throw new Error('No payment modal')
      const targets = payModal.scope === 'item'
        ? payModal.entries.slice(0, 1)
        : payModal.entries
      const discountValue = payDiscountForm.discount_value === '' ? 0 : Number(payDiscountForm.discount_value)
      const results: Array<{ item: ReceptionVisitItem; visit: ReceptionVisit }> = []
      for (const target of targets) {
        const { data } = await api.patch<ApiEnvelope<ReceptionVisit>>(`/reception/items/${target.item.id}`, {
          discount_type: payDiscountForm.discount_type,
          discount_value: discountValue,
        })
        const updatedItem = data.data?.items?.find((entry) => entry.id === target.item.id) ?? target.item
        const visit = data.data ?? target.visit
        results.push({ item: updatedItem, visit })
      }
      return results
    },
    onSuccess: (results) => {
      setPayModal((current) => current ? { ...current, entries: results } : current)
      setPayDiscountStep(false)
      if (results[0]) setPayQuantityDraft(String(results[0].item.quantity ?? 1))
      const total = moneyNumber(results.reduce((sum, { item }) => sum + Math.max(0, Number(item.patient_amount || 0) - Number(item.paid_amount || 0)), 0))
      setPaymentRows([newPaymentRow(methods[0] ? String(methods[0].id) : '', total > 0 ? total.toFixed(2) : '')])
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم تطبيق الخصم' : 'Discount applied')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const applyPayAllDiscountMutation = useMutation({
    mutationFn: async () => {
      const value = payAllDiscountForm.discount_value === '' ? 0 : Number(payAllDiscountForm.discount_value)
      for (const visit of payAllVisits) {
        for (const item of (visit.items ?? [])) {
          const remaining = Math.max(0, Number(item.patient_amount || 0) - Number(item.paid_amount || 0))
          if (remaining <= 0.01) continue
          await api.patch(`/reception/items/${item.id}`, {
            discount_type: payAllDiscountForm.discount_type,
            discount_value: value,
          })
        }
      }
    },
    onSuccess: () => {
      setPayAllDiscountStep(false)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم تطبيق الخصم' : 'Discount applied')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const payAllMutation = useMutation({
    mutationFn: async () => {
      if (payAllVisits.length === 0) throw new Error('No unpaid receipts')
      const { data } = await api.post<ApiEnvelope<ReceptionVisit[]>>('/reception/visits/pay-all', {
        visit_ids: payAllVisits.map((visit) => visit.id),
        payments: resolvedPayAllRows
          .filter((row) => Number(row.amount) > 0)
          .map((row) => ({
            payment_method_id: Number(row.payment_method_id),
            amount: Number(row.amount),
          })),
      })
      return data.data
    },
    onSuccess: (visits) => {
      const shouldPrint = payAllPrint
      setPayAllOpen(false)
      setPayAllRows([newPaymentRow(methods[0] ? String(methods[0].id) : '')])
      setPayAllPrint(false)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم سداد كل المستحقات' : 'All outstanding receipts paid')
      if (shouldPrint || autoPrint) visits.forEach((visit) => printReceipt(visit))
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const updateItemMutation = useMutation({
    mutationFn: async () => {
      if (! actionTarget || actionTarget.mode === 'payment') throw new Error('No item selected')
      const payload = actionTarget.mode === 'doctor'
        ? { doctor_id: actionForm.doctor_id ? Number(actionForm.doctor_id) : null }
        : actionTarget.mode === 'nurse'
          ? { nurse_ids: actionForm.nurse_ids }
          : {
            discount_type: actionForm.discount_type,
            discount_value: actionForm.discount_value === '' ? 0 : Number(actionForm.discount_value),
          }
      const { data } = await api.patch<ApiEnvelope<ReceptionVisit>>(`/reception/items/${actionTarget.item.id}`, payload)
      return data.data
    },
    onSuccess: (visit) => {
      const target = actionTarget

      if (target && target.mode === 'discount') {
        const updatedItem = visit?.items?.find((entry) => entry.id === target.item.id)
        const nextItem = updatedItem ?? target.item
        setActionTarget({ ...target, mode: 'payment', item: nextItem })
        setPaymentRows([{
          key: `pay-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          payment_method_id: methods[0] ? String(methods[0].id) : '',
          amount: String(Math.max(0, Number(nextItem.patient_amount || 0) - Number(nextItem.paid_amount || 0))),
        }])
        invalidateReception()
        toast.success(locale === 'ar' ? 'تم تطبيق الخصم وتحديث القيد' : 'Discount applied and journal adjusted')
        return
      }

      setActionTarget(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم الحفظ وتحديث القيد' : 'Saved and journal adjusted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteItemMutation = useMutation({
    mutationFn: async (target: ItemTarget) => {
      const { data } = await api.delete<ApiEnvelope<ReceptionVisit>>(`/reception/items/${target.item.id}`)
      return data.data
    },
    onSuccess: () => {
      setDeleteTarget(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم حذف العنصر وإزالة أثره المحاسبي' : 'Item deleted with accounting effect removed')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deletePaymentMutation = useMutation({
    mutationFn: async ({ visit, itemId }: { visit: ReceptionVisit; itemId?: number }) => {
      const { data } = await api.delete<ApiEnvelope<ReceptionVisit>>(`/reception/visits/${visit.id}/payment`, {
        data: itemId ? { item_id: itemId } : undefined,
      })
      return data.data
    },
    onSuccess: () => {
      setDeleteTarget(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم حذف الدفعة' : 'Payment deleted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const sendEntitlementMutation = useMutation({
    mutationFn: async (payload: { staff_id: number; methods: Array<{ method: string; amount: number }> }) => {
      const { data } = await api.post<ApiEnvelope<{ sent: Array<Record<string, unknown>>; staff_id: number; amount: number; due: number }>>(
        `/reception/shifts/${activeShiftId}/entitlements/send`,
        payload,
      )
      return data.data
    },
    onSuccess: () => {
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم إرسال الاستحقاق بنجاح' : 'Entitlement sent successfully')
      setEntitlementSendOpen(false)
      setEntitlementModalOpen(false)
    },
    onError: (error) => toast.error(parseApiError(error).message || (locale === 'ar' ? 'تعذر إرسال الاستحقاق' : 'Failed to send entitlement')),
  })

  const updatePatientMutation = useMutation({
    mutationFn: async () => {
      if (! editingPatientId) throw new Error('No patient selected')
      const [firstName, lastName] = splitName(editPatientForm.name.trim())
      const { data } = await api.patch<ApiEnvelope<ReceptionVisit['patient']>>(`/patients/${editingPatientId}`, {
        first_name_ar: firstName,
        last_name_ar: lastName,
        gender: editPatientForm.gender,
        age: Number(editPatientForm.age || 0),
        phone: editPatientForm.phone.trim(),
        address: editPatientForm.address.trim(),
        insurance_provider_id: editPatientForm.insurance_provider_id
          ? Number(editPatientForm.insurance_provider_id)
          : null,
        policy_number: editPatientForm.policy_number.trim() || null,
        guarantor_name: editPatientForm.guarantor_name.trim() || null,
        insurance_relation_type: editInsuranceRelationType || null,
        insurance_subsidiary_id: editInsuranceSubsidiaryId ? Number(editInsuranceSubsidiaryId) : null,
        insurance_class_id: editInsuranceClassId ? Number(editInsuranceClassId) : null,
      })
      return data.data
    },
    onSuccess: () => {
      setEditingPatientId(null)
      setEditPatientForm(emptyPatient)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم تعديل بيانات المريض' : 'Patient details updated')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const callQueueMutation = useMutation({
    mutationFn: async (visit: ReceptionVisit) => {
      const { data } = await api.post<ApiEnvelope<{ display_number: string }>>(
        `/reception/visits/${visit.id}/queue/call`,
      )
      return data.data
    },
    onSuccess: (result) => {
      toast.success(locale === 'ar' ? `تم نداء المريض ${result.display_number}` : `Called patient ${result.display_number}`)
      invalidateReception()
      void queryClient.invalidateQueries({ queryKey: ['reception', 'public-queue'] })
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const handleRegister = (event: FormEvent) => {
    event.preventDefault()
    if (! selectedDepartmentId || ! selectedDepartment?.is_open || ! shiftOpen) return
    registerMutation.mutate()
  }

  const openAdd = (kind: AddKind) => {
    resetAddDraft()
    setAddKind(kind)
  }

  const closeAdd = () => {
    setAddKind(null)
    resetAddDraft()
  }

  const handleAdd = (event: FormEvent) => {
    event.preventDefault()
    if (! selectedGroup || draftGross <= 0) return
    addItemsMutation.mutate()
  }

  const fillPaymentTarget = () => {
    setPaymentRows((rows) => rows.map((row, index) => ({
      ...row,
      amount: index === 0 ? paymentTarget.toFixed(2) : '',
    })))
  }

  const splitPaymentTarget = () => {
    setPaymentRows((rows) => [
      { ...rows[0], amount: '' },
      newPaymentRow(methods[0] ? String(methods[0].id) : ''),
    ])
  }

  const splitPayAll = () => {
    setPayAllRows((rows) => [
      { ...rows[0], amount: '' },
      newPaymentRow(methods[0] ? String(methods[0].id) : ''),
    ])
  }

  const selectShift = (id: string) => {
    setSelectedShiftId(id ? Number(id) : null)
    setSelectedDepartmentId('')
    setSelectedPatientId(null)
    setPinnedVisit(null)
    setPatientFormOpen(false)
  }

  const selectDepartment = (id: number) => {
    setSelectedDepartmentId(String(id))
    setSelectedPatientId(null)
    setPinnedVisit(null)
    setPatientFormOpen(false)
  }

  const scrollDepartments = (forward: boolean) => {
    const element = departmentsScrollRef.current
    if (! element) return
    const isRtl = getComputedStyle(element).direction === 'rtl'
    element.scrollBy({
      left: (forward ? 1 : -1) * (isRtl ? -1 : 1) * 260,
      behavior: 'smooth',
    })
  }

  const selectPatient = (group: PatientGroup) => {
    setSelectedPatientId(group.patient.id ?? null)
    setPinnedVisit(null)
  }

  const selectGlobalVisit = (visit: ReceptionVisit) => {
    setPinnedVisit(visit)
    setSelectedShiftId(visit.shift_id ?? null)
    setSelectedDepartmentId(visit.department?.id ? String(visit.department.id) : '')
    setSelectedPatientId(visit.patient?.id ?? null)
    setGlobalSearchOpen(false)
    setPatientFormOpen(false)
  }

  const openPatientEdit = (group: PatientGroup) => {
    const patient = group.patient
    if (! patient.id) return
    setEditingPatientId(patient.id)
    setEditPatientForm({
      name: patient.name_ar || patient.name_en || '',
      phone: patient.phone ?? '',
      gender: patient.gender || 'male',
      age: patient.age ? String(patient.age) : '',
      address: patient.address ?? '',
      insurance_provider_id: patient.insurance_provider_id ? String(patient.insurance_provider_id) : '',
      policy_number: patient.policy_number ?? '',
      guarantor_name: patient.guarantor_name ?? '',
      insurance_class_id: patient.insurance_class_id ? String(patient.insurance_class_id) : '',
    })
    setEditInsuranceRelationType(patient.insurance_relation_type ?? '')
    setEditInsuranceSubsidiaryId(patient.insurance_subsidiary_id ? String(patient.insurance_subsidiary_id) : '')
    setEditInsuranceClassId(patient.insurance_class_id ? String(patient.insurance_class_id) : '')
  }

  const openWaitingScreen = () => {
    if (! currentUser?.branch_id) return
    window.open(`/display/${currentUser.branch_id}`, '_blank', 'noopener,noreferrer')
  }

  const openPaymentModal = (
    entries: Array<{ item: ReceptionVisitItem; visit: ReceptionVisit }>,
    scope: 'item' | 'section',
    kind?: AddKind,
  ) => {
    const total = moneyNumber(entries.reduce((sum, { item }) => sum + Math.max(0, Number(item.patient_amount || 0) - Number(item.paid_amount || 0)), 0))
    setPayModal({ scope, kind, entries })
    setPayDiscountStep(false)
    setPayQuantityDraft(String(entries[0]?.item.quantity ?? 1))
    setPaymentRows([newPaymentRow(methods[0] ? String(methods[0].id) : '', total > 0 ? total.toFixed(2) : '')])
    setPrintAfterCharge(false)
  }

  const openAction = (target: ItemTarget, mode: ActionMode) => {
    if (mode === 'payment') {
      openPaymentModal([target], 'item')
      return
    }
    if (mode === 'discount') {
      openPaymentModal([target], 'item')
      setPayDiscountStep(true)
      setPayDiscountForm({
        discount_type: target.item.discount_type ?? 'percent',
        discount_value: target.item.discount_value ? String(target.item.discount_value) : '',
      })
      return
    }
    setActionTarget({ ...target, mode })
    setActionForm({
      doctor_id: target.item.doctor_id ? String(target.item.doctor_id) : '',
      nurse_ids: target.item.nurse_ids?.length
        ? target.item.nurse_ids
        : target.item.nurse_id ? [target.item.nurse_id] : [],
      discount_type: target.item.discount_type ?? 'percent',
      discount_value: target.item.discount_value ? String(target.item.discount_value) : '',
    })
  }

  const openPayAll = () => {
    setPayAllRows([newPaymentRow(methods[0] ? String(methods[0].id) : '')])
    setPayAllPrint(false)
    setPayAllDiscountStep(false)
    setPayAllDiscountForm({ discount_type: 'percent', discount_value: '' })
    setPayAllOpen(true)
  }

  const fillPayAll = () => {
    setPayAllRows((rows) => rows.map((row, index) => ({
      ...row,
      amount: index === 0 ? payAllTarget.toFixed(2) : '',
    })))
  }

  const catalogTitle = catalogKind === 'services'
    ? (locale === 'ar' ? 'خدمة جديدة' : 'New service')
    : catalogKind === 'lab-tests'
      ? (locale === 'ar' ? 'فحص مختبر جديد' : 'New lab test')
      : (locale === 'ar' ? 'فحص أشعة/موجات جديد' : 'New radiology study')
  const ActiveSectionIcon = addKind ? sectionMeta[addKind].icon : null

  const selectableList = (
    items: Array<Service | LabTest | RadiologyStudy>,
    selected: number[],
    toggle: (id: number) => void,
    codeFirst = false,
  ) => (
    <div className="grid gap-2 sm:grid-cols-2">
      {items.map((item) => {
        const active = selected.includes(item.id)
        return (
          <label
            key={item.id}
            className={`rounded-xl border px-3 py-2 text-xs transition ${assignedCatalogIds.has(item.id) ? 'cursor-not-allowed border-line bg-surface-muted/40 opacity-60' : active ? 'cursor-pointer border-scarlet-500 bg-scarlet-50 shadow-sm' : 'cursor-pointer border-line bg-surface hover:border-scarlet-200'}`}
            title={assignedCatalogIds.has(item.id) ? (locale === 'ar' ? 'هذا العنصر مضاف في هذه الزيارة' : 'Already added in this visit') : undefined}
          >
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={active || assignedCatalogIds.has(item.id)}
                disabled={assignedCatalogIds.has(item.id)}
                onChange={() => {
                  if (assignedCatalogIds.has(item.id)) {
                    toast.error(locale === 'ar' ? 'هذا الفحص/الخدمة/الأشعة مضاف في هذه الزيارة. يمكن تسجيل المريض مرة أخرى وإضافته.' : 'This item is already added in this visit. Register the patient again to add it.')
                    return
                  }
                  toggle(item.id)
                }}
                className="mt-0.5"
              />
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{itemLabel(item, locale, codeFirst)}</span>
              <span className="shrink-0 font-bold tabular-nums text-scarlet-700">{money(Number(item.price))}</span>
              {active ? <Check className="h-3.5 w-3.5 shrink-0 text-scarlet-700" /> : null}
            </span>
          </label>
        )
      })}
      {items.length === 0 ? (
        <p className="col-span-full py-5 text-center text-xs text-ink-muted">
          {locale === 'ar' ? 'لا توجد نتائج مطابقة.' : 'No matching items.'}
        </p>
      ) : null}
    </div>
  )

  const renderSection = (kind: AddKind) => {
    const meta = sectionMeta[kind]
    const Icon = meta.icon
    const sectionItems = assignedItems.filter(({ item }) => item.type === kind)
    const label = locale === 'ar' ? meta.labelAr : meta.labelEn

    const actionButton = (
      title: string,
      onClick: () => void,
      ActionIcon: typeof Stethoscope,
      tone: 'primary' | 'success' | 'danger' = 'primary',
    ) => (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`rounded-lg p-2 transition ${
          tone === 'danger'
            ? 'text-danger-600 hover:bg-danger-50'
            : tone === 'success'
              ? 'text-success-700 hover:bg-success-50'
              : 'text-scarlet-700 hover:bg-scarlet-50'
        }`}
      >
        <ActionIcon className="h-4 w-4" />
      </button>
    )

    return (
      <div key={kind} className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Icon className="h-5 w-5 text-scarlet-700" />
            <h3 className="text-sm font-extrabold text-ink">{label}</h3>
            <Badge tone="neutral">{sectionItems.length}</Badge>
            <span className="text-xs font-bold tabular-nums text-scarlet-700">
              {moneyNumber(sectionItems.reduce((sum, { item }) => sum + Number(item.net_price ?? item.price), 0))}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const unpaid = sectionItems.filter(({ item }) => Number(item.paid_amount || 0) < Number(item.patient_amount || 0) - 0.01)
                if (unpaid.length) openPaymentModal(unpaid, 'section', kind)
              }}
              disabled={!sectionItems.some(({ item }) => Number(item.paid_amount || 0) < Number(item.patient_amount || 0) - 0.01)}
              title={locale === 'ar' ? 'سداد كل العناصر غير المسددة في هذا القسم' : 'Pay all unpaid items in this section'}
            >
              <Wallet className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => printPatientReceipt(kind)}
              disabled={sectionItems.length === 0}
              title={locale === 'ar' ? `طباعة إيصال ${sectionMeta[kind].labelAr}` : `Print ${sectionMeta[kind].labelEn} receipt`}
            >
              <Printer className="h-4 w-4" />
              {locale === 'ar' ? 'طباعة' : 'Print'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => openAdd(kind)}
              disabled={! shiftOpen || ! selectedDepartment?.is_open}
              title={locale === 'ar' ? 'إضافة' : 'Add'}
            >
              {kind === 'service' ? <Stethoscope className="h-4 w-4" /> : kind === 'lab' ? <FlaskConical className="h-4 w-4" /> : <ScanLine className="h-4 w-4" />}
              <Plus className="h-3 w-3" />
            </Button>
          </div>
        </div>

        <div className="divide-y divide-line">
          {sectionItems.length === 0 ? (
            <p className="px-4 py-7 text-center text-sm text-ink-muted">
              {locale === 'ar' ? 'لا توجد عناصر مسندة بعد.' : 'No assigned items yet.'}
            </p>
          ) : sectionItems.map(({ item, visit }) => {
            const editable = canEditVisit(visit)
            const due = moneyNumber(visitPatientAmount(visit) - visitPaidAmount(visit))
            const itemPaid = Number(item.paid_amount || 0) >= Number(item.patient_amount || 0) - 0.01
            const paid = itemPaid || due <= 0.01
            const nurseNames = item.nurse_names ?? (item.nurse_name ? [item.nurse_name] : [])
            return (
              <div key={item.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 ${paid ? 'bg-success-50' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold text-ink">{itemLabel(item, locale, kind === 'lab')}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                    <span className="font-mono">{visit.receipt_number}</span>
                    <Badge tone={visitPatientAmount(visit) <= 0.01 ? 'neutral' : paid ? 'success' : 'warning'} dot>
                      {visitPatientAmount(visit) <= 0.01
                        ? (locale === 'ar' ? 'بدون مبلغ' : 'No charge')
                        : paid
                          ? (locale === 'ar' ? 'تم السداد' : 'Paid')
                          : (locale === 'ar' ? 'بانتظار السداد' : 'Unpaid')}
                    </Badge>
                    {item.doctor_name ? (
                      <span className="font-semibold text-ink">{locale === 'ar' ? 'الطبيب' : 'Dr'}: {item.doctor_name}</span>
                    ) : null}
                    {nurseNames.length > 0 ? (
                      <span className="font-semibold text-ink">
                        {locale === 'ar' ? 'الممرضون' : 'Nurses'}: {nurseNames.join('، ')}
                      </span>
                    ) : null}
                    {Number(item.insurance_amount || 0) > 0 ? (
                      <span className="font-semibold text-sky-700">
                        {locale === 'ar' ? 'السعر' : 'Price'}: {money(Number(item.net_price ?? item.price))}
                        {' · '}
                        {locale === 'ar' ? 'التأمين' : 'Insurance'}: {money(Number(item.insurance_amount || 0))}
                        {' · '}
                        {locale === 'ar' ? 'على المريض' : 'Patient'}: {money(Number(item.patient_amount || 0))}
                      </span>
                    ) : null}
                    {Number(item.discount_amount) > 0 ? (
                      <span className="font-bold text-danger-600">
                        {locale === 'ar' ? 'الخصم' : 'Discount'}: {money(Number(item.discount_amount))}
                      </span>
                    ) : null}
                    {paid && visit.payments?.length ? (
                      <span>
                        {visit.payments.map((payment) => (
                          `${locale === 'ar' ? payment.name_ar : payment.name_en || payment.name_ar}: ${money(Number(payment.amount))}`
                        )).join(' · ')}
                      </span>
                    ) : null}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="ms-1 text-sm font-extrabold tabular-nums text-scarlet-800">
                    {money(Number(item.net_price ?? item.price))}
                  </span>
                  {editable && kind === 'service' ? (
                    <>
                      {actionButton(
                        locale === 'ar' ? 'اختيار الطبيب' : 'Choose doctor',
                        () => openAction({ item, visit }, 'doctor'),
                        Stethoscope,
                      )}
                      {actionButton(
                        locale === 'ar' ? 'اختيار الممرضين' : 'Choose nurses',
                        () => openAction({ item, visit }, 'nurse'),
                        Users,
                      )}
                    </>
                  ) : null}
                  {editable && canDiscount && ! paid ? (
                    actionButton(
                      locale === 'ar' ? 'الخصم' : 'Discount',
                      () => openAction({ item, visit }, 'discount'),
                      Percent,
                    )
                  ) : null}
                  {editable && !paid ? (
                    actionButton(
                      locale === 'ar' ? 'السداد' : 'Collect payment',
                      () => openAction({ item, visit }, 'payment'),
                      Wallet,
                      'success',
                    )
                  ) : null}
                  {actionButton(
                    locale === 'ar' ? 'طباعة إيصال هذا العنصر' : 'Print this item receipt',
                    () => printPatientReceipt(undefined, item),
                    Printer,
                  )}
                  {editable && canDeletePayment ? (
                    actionButton(
                      locale === 'ar' ? 'حذف' : 'Delete',
                      () => setDeleteTarget({ item, visit }),
                      Trash2,
                      'danger',
                    )
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const dashboardActions = [
    {
      key: 'revenue',
      label: locale === 'ar' ? 'الإيرادات' : 'Revenue',
      hint: money(userCollected),
      icon: Banknote,
      iconClass: 'bg-success-50 text-success-700',
      onClick: () => setCashModalOpen(true),
    },
    {
      key: 'report',
      label: locale === 'ar' ? 'التقرير' : 'Report',
      hint: money(netIncome),
      icon: FileBarChart,
      iconClass: 'bg-scarlet-50 text-scarlet-700',
      onClick: () => setReportModalOpen(true),
    },
    {
      key: 'entitlements',
      label: locale === 'ar' ? 'الاستحقاقات' : 'Entitlements',
      hint: money(receivablesTotal),
      icon: Stethoscope,
      iconClass: 'bg-scarlet-50 text-scarlet-700',
      onClick: () => setEntitlementModalOpen(true),
    },
  ]

  const revenueCard = (
    <Card className="flex self-start flex-col overflow-hidden rounded-2xl">
      <div className="shrink-0 border-b border-line bg-surface-muted/30 px-3 py-2.5">
        <h2 className="text-sm font-extrabold text-ink">
          {locale === 'ar' ? 'لوحة الوردية' : 'Shift dashboard'}
        </h2>
        <p className="mt-0.5 text-[11px] text-ink-muted">
          {locale === 'ar' ? 'اختصارات سريعة' : 'Quick shortcuts'}
        </p>
      </div>
      <div className="space-y-2 p-3">
        {dashboardActions.map(({ key, label, hint, icon: Icon, iconClass, onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-3 text-right transition hover:border-scarlet-200 hover:bg-surface-muted/50"
          >
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${iconClass}`}>
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-extrabold text-ink">{label}</span>
              <span className="mt-0.5 block truncate text-xs font-bold tabular-nums text-ink-muted">{hint}</span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-2">
        <div className="relative z-40 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-2 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-scarlet-50 text-scarlet-700">
              <Ticket className="h-4 w-4" />
            </span>
            <h1 className="text-base font-extrabold text-ink">{t('nav.reception')}</h1>
          </div>

          <div
            className="relative min-w-[240px] flex-1 md:max-w-xl"
            onBlur={(event) => {
              if (! event.currentTarget.contains(event.relatedTarget)) setGlobalSearchOpen(false)
            }}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
              <Input
                value={globalSearch}
                onChange={(event) => {
                  setGlobalSearch(event.target.value)
                  setGlobalSearchOpen(true)
                }}
                onFocus={() => setGlobalSearchOpen(true)}
                placeholder={locale === 'ar' ? 'بحث شامل عن مريض أو زيارة...' : 'Search all patients and visits...'}
                aria-label={locale === 'ar' ? 'بحث شامل' : 'Global search'}
                className="h-10 ps-9 pe-9 text-sm"
              />
              {globalSearch ? (
                <button
                  type="button"
                  onClick={() => {
                    setGlobalSearch('')
                    setGlobalSearchOpen(false)
                  }}
                  title={locale === 'ar' ? 'مسح البحث' : 'Clear search'}
                  aria-label={locale === 'ar' ? 'مسح البحث' : 'Clear search'}
                  className="absolute end-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-ink-subtle transition hover:bg-surface-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {globalSearchOpen && globalSearchTerm.length >= 2 ? (
              <div className="absolute start-0 top-full z-50 mt-1 max-h-[380px] w-full overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-2xl">
                <div className="flex items-center justify-between px-2 py-1.5 text-[11px] font-bold text-ink-muted">
                  <span>{locale === 'ar' ? 'نتائج البحث في كل الأقسام والورديات' : 'Results across all departments and shifts'}</span>
                  <Badge tone="neutral">{globalSearchResults.length}</Badge>
                </div>
                {globalSearchQuery.isLoading ? (
                  <TableSkeleton rows={4} />
                ) : globalSearchResults.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-ink-muted">
                    {locale === 'ar' ? 'لا توجد زيارات مطابقة.' : 'No matching visits.'}
                  </p>
                ) : globalSearchResults.map((visit) => {
                  const itemCount = (visit.items ?? []).length
                  return (
                    <button
                      key={visit.id}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => selectGlobalVisit(visit)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border-b border-line px-3 py-2 text-right transition last:border-b-0 hover:bg-scarlet-50"
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <b className="truncate text-xs font-extrabold text-ink">
                            {visit.patient.name_ar || visit.patient.name_en || '—'}
                          </b>
                          <Badge tone="info" dot>{visit.queue_label}</Badge>
                          <Badge tone="neutral">{visit.receipt_number}</Badge>
                        </span>
                        <span className="mt-1 block truncate text-[11px] text-ink-muted">
                          {visit.patient.mrn ?? '—'} · {visit.patient.phone ?? '—'} · {itemName(visit.department, locale)}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-ink-subtle" dir="ltr">
                          {visit.shift_number ?? '—'} · {date(visit.queue_date)}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-bold text-scarlet-700">
                        {itemCount} {locale === 'ar' ? 'عنصر' : 'items'}
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 items-center gap-3">
          {shiftOpen ? (
            <Button
              variant="danger"
              onClick={() => closeShiftMutation.mutate()}
              loading={closeShiftMutation.isPending}
              disabled={! canManageShift || ! shift?.can_close}
              title={shift?.can_close ? '' : (locale === 'ar' ? 'أغلق كل الأقسام أولاً' : 'Close all departments first')}
            >
              <Square className="h-4 w-4" />
              {locale === 'ar' ? 'إغلاق الوردية' : 'Close shift'}
            </Button>
          ) : (
            <Button onClick={() => setShiftModalOpen(true)} disabled={! canManageShift}>
              <Play className="h-4 w-4" />
              {locale === 'ar' ? 'فتح الوردية' : 'Open shift'}
            </Button>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-extrabold text-ink sm:text-lg">
                {shiftOpen ? (locale === 'ar' ? 'الوردية مفتوحة' : 'Shift is open') : (locale === 'ar' ? 'لا توجد وردية مفتوحة' : 'No open shift')}
              </p>
              <Badge tone={shiftOpen ? 'success' : 'neutral'} dot>{shiftNumber}</Badge>
              {viewingHistory ? <Badge tone="warning">{locale === 'ar' ? 'ورديات سابقة' : 'History'}</Badge> : null}
            </div>
            <p className="mt-1 truncate text-xs font-semibold text-ink-muted">
              {shift?.shift
                ? `${locale === 'ar' ? 'فتحت بواسطة' : 'Opened by'} ${shift.shift.opened_by_name ?? '—'} · ${date(shift.shift.opened_at)}`
                : (locale === 'ar' ? 'افتح وردية جديدة قبل تسجيل المرضى.' : 'Open a new shift before registering patients.')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedShiftId ? String(selectedShiftId) : ''}
            onChange={(event) => selectShift(event.target.value)}
            aria-label={locale === 'ar' ? 'عرض وردية' : 'View shift'}
            className="h-10 min-w-[200px] text-sm font-semibold"
          >
            <option value="">{locale === 'ar' ? 'الوردية الحالية' : 'Current shift'}</option>
            {(shiftsQuery.data ?? []).map((item) => (
              <option key={item.id} value={item.id}>{item.shift_number} · {item.shift_date ?? '—'}</option>
            ))}
          </Select>
          {viewingHistory && ! allowPreviousEdits ? (
            <span className="rounded-lg border border-warning-200 bg-warning-50 px-2 py-1.5 text-[10px] text-warning-800">
              {locale === 'ar' ? 'قراءة فقط' : 'Read only'}
            </span>
          ) : null}
        </div>
        </div>
      </div>

      <Card className="mt-1.5 rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-muted/30 px-3 py-1.5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-scarlet-700" />
            <h2 className="text-xs font-extrabold text-ink">{locale === 'ar' ? 'الأقسام المفتوحة' : 'Open departments'}</h2>
            <Badge tone={openDepartments.length > 0 ? 'success' : 'neutral'}>{openDepartments.length}</Badge>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollDepartments(false)}
              disabled={! shiftOpen || openDepartments.length < 2}
              title={locale === 'ar' ? 'الأقسام السابقة' : 'Previous departments'}
              aria-label={locale === 'ar' ? 'الأقسام السابقة' : 'Previous departments'}
              className="grid h-7 w-7 place-items-center rounded-lg border border-line text-ink-muted transition hover:bg-surface-muted disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollDepartments(true)}
              disabled={! shiftOpen || openDepartments.length < 2}
              title={locale === 'ar' ? 'الأقسام التالية' : 'Next departments'}
              aria-label={locale === 'ar' ? 'الأقسام التالية' : 'Next departments'}
              className="grid h-7 w-7 place-items-center rounded-lg border border-line text-ink-muted transition hover:bg-surface-muted disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDepartmentsModalOpen(true)}
              disabled={! shiftOpen}
              title={locale === 'ar' ? 'فتح قسم' : 'Open department'}
              aria-label={locale === 'ar' ? 'فتح قسم' : 'Open department'}
              className="grid h-7 w-7 place-items-center rounded-lg bg-scarlet-800 text-white transition hover:bg-scarlet-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Unlock className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div ref={departmentsScrollRef} className="hide-scrollbar flex gap-2 overflow-x-auto p-1.5">
          {! shiftOpen ? (
            <div className="w-full rounded-lg bg-surface-muted/50 px-3 py-2 text-center text-[11px] font-semibold text-ink-muted">
              {locale === 'ar' ? 'افتح الوردية أولاً لعرض الأقسام.' : 'Open a shift first to show departments.'}
            </div>
          ) : openDepartments.length === 0 ? (
            <div className="w-full rounded-lg border border-dashed border-line px-3 py-2 text-center text-[11px] font-semibold text-ink-muted">
              {locale === 'ar' ? 'لا توجد أقسام مفتوحة حالياً.' : 'No departments are open right now.'}
            </div>
          ) : openDepartments.map((openDepartment) => {
            const active = String(openDepartment.department_id) === selectedDepartmentId
            const count = patientCounts.get(openDepartment.department_id)?.size ?? 0
            return (
              <div key={openDepartment.id} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => selectDepartment(openDepartment.department_id)}
                  className={`flex min-w-[210px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-right transition ${
                    active ? 'border-scarlet-500 bg-scarlet-50' : 'border-line bg-surface hover:border-scarlet-200'
                  }`}
                >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-success-50 text-success-700">
                  <Building2 className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-extrabold text-ink">
                    {locale === 'ar'
                      ? openDepartment.name_ar || openDepartment.name_en
                      : openDepartment.name_en || openDepartment.name_ar}
                  </span>
                  <span className="block truncate text-[10px] font-semibold text-ink-muted">
                    {openDepartment.opened_by_name ?? '—'} · {date(openDepartment.opened_at)}
                  </span>
                </span>
                <span className="rounded-md bg-scarlet-50 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums text-scarlet-700">
                  {count} {locale === 'ar' ? 'مريض' : 'pts'}
                </span>
               </button>
               <button
                 type="button"
                 onClick={(event) => {
                   event.stopPropagation()
                   setDefaultDoctorDepartment(openDepartment)
                   const deptDoctors = allDepartmentDoctors.filter((member) =>
                     member.department_id === openDepartment.department_id &&
                     member.roles.some((role) => role.name !== 'nurse'),
                   )
                   const deptNurses = allDepartmentDoctors.filter((member) =>
                     member.department_id === openDepartment.department_id &&
                     member.roles.some((role) => role.name === 'nurse'),
                   )
                   const onlineDoctors = deptDoctors.filter((member) => member.is_online)
                   const onlineNurses = deptNurses.filter((member) => member.is_online)
                   setDefaultDoctorId(
                     openDepartment.doctor_id
                       ? String(openDepartment.doctor_id)
                       : onlineDoctors.length === 1
                         ? String(onlineDoctors[0].id)
                         : '',
                   )
                   setDefaultNurseId(
                     openDepartment.nurse_id
                       ? String(openDepartment.nurse_id)
                       : onlineNurses.length === 1
                         ? String(onlineNurses[0].id)
                         : '',
                   )
                 }}
                 className="absolute -top-1 -left-1 grid h-6 w-6 place-items-center rounded-full bg-white text-scarlet-700 shadow ring-1 ring-scarlet-200 transition hover:bg-scarlet-50"
                 title={locale === 'ar' ? 'تحديد الطبيب الافتراضي' : 'Set default doctor'}
               >
                 <Stethoscope className="h-3.5 w-3.5" />
               </button>
             </div>
             )
          })}
        </div>
      </Card>
      </div>

      <div className={cn(
        'mx-auto grid min-h-0 w-full flex-1 items-stretch gap-3 px-1 py-2 xl:grid-cols-[minmax(280px,28%)_minmax(0,1fr)_minmax(220px,20%)]',
        sidebarCollapsed ? 'max-w-none' : 'max-w-[1400px]',
      )}>
        {! selectedDepartment ? (
          <Card className="self-start p-8 text-center xl:col-span-2">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-scarlet-50 text-scarlet-700">
              <UserRound className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-ink">
              {locale === 'ar' ? 'اختر قسماً مفتوحاً للبدء' : 'Choose an open department to begin'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-ink-muted">
              {locale === 'ar'
                ? 'اضغط على القسم من البطاقة أعلاه، أو افتح نافذة الأقسام لتفعيل قسم جديد.'
                : 'Choose a department from the card above, or open the departments window to activate a new one.'}
            </p>
          </Card>
        ) : (
          <>
            <Card className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface-muted/40 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 shrink-0 text-scarlet-700" />
                  <h2 className="truncate text-sm font-extrabold text-ink">{selectedDepartment.name}</h2>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {selectedDepartment.code} · {patientGroups.length} {locale === 'ar' ? 'مريض' : 'patients'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="icon"
                  variant="secondary"
                  onClick={() => setPatientFormOpen(true)}
                  disabled={! shiftOpen || ! selectedDepartment.is_open}
                  title={locale === 'ar' ? 'تسجيل مريض جديد' : 'Register new patient'}
                >
                  <UserPlus className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setClinicReportOpen(true)}
                  title={locale === 'ar' ? 'تقرير العيادة' : 'Clinic report'}
                >
                  <FileBarChart className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={openWaitingScreen}
                  disabled={! currentUser?.branch_id}
                  title={locale === 'ar' ? 'شاشة الانتظار' : 'Waiting screen'}
                >
                  <ExternalLink className="h-4 w-4" />
                </Button>
                {selectedDepartment.is_open_by_other ? (
                  <Badge tone="warning" dot>{locale === 'ar' ? 'مفتوح عند مستخدم آخر' : 'Open by another user'}</Badge>
                ) : (
                  <Badge tone={selectedDepartment.is_open ? 'success' : 'neutral'} dot>
                    {selectedDepartment.is_open ? (locale === 'ar' ? 'مفتوح' : 'Open') : (locale === 'ar' ? 'مغلق' : 'Closed')}
                  </Badge>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {shiftVisitsQuery.isLoading ? (
                <TableSkeleton rows={4} />
              ) : patientGroups.length === 0 ? (
                <div className="py-8 text-center text-xs text-ink-muted">
                  <UserRound className="mx-auto mb-1.5 h-6 w-6 text-ink-subtle" />
                  {locale === 'ar' ? 'لا يوجد مرضى مسجلون بعد.' : 'No patients registered yet.'}
                </div>
              ) : (
                <div className="mt-1 space-y-1">
                  {patientGroups.map((group) => {
                    const active = group.patient.id === selectedPatientId
                    const visit = group.visits[0]
                    const queueLabel = visit.queue_label
                    const ahead = queueAheadCount(queueLabel)
                    const next = isPatientNext(queueLabel)
                    return (
                      <div
                        key={group.patient.id}
                        className={`relative rounded-lg border transition ${
                          active
                            ? 'border-scarlet-500 bg-scarlet-50 shadow-sm'
                            : 'border-line bg-surface hover:border-scarlet-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => selectPatient(group)}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 pe-16 text-right"
                        >
                          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-extrabold ${
                            active ? 'bg-scarlet-800 text-white' : 'bg-surface-muted text-scarlet-700'
                          }`}>
                            {String(group.patient.name_ar || group.patient.name_en || '?').slice(0, 1)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1 truncate text-xs font-extrabold text-ink">
                              <span className="truncate">{group.patient.name_ar || group.patient.name_en}</span>
                              {group.patient.insurance_provider_id ? (
                                <span title={locale === 'ar' ? 'مريض تأمين' : 'Insured patient'}>
                                  <Shield className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                                </span>
                              ) : null}
                            </span>
                            <span className="mt-0.5 block truncate text-[10px] text-ink-muted">
                              {group.patient.mrn ?? '—'} · {group.patient.phone ?? '—'} · {locale === 'ar' ? 'عمر' : 'Age'} {group.patient.age ?? '—'}
                            </span>
                            <span className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-scarlet-700">
                              <Ticket className="h-3 w-3" />
                              {queueLabel}
                              <span className="font-semibold text-ink-muted">
                                {next
                                  ? (locale === 'ar' ? '· الدور الآن' : '· You are next')
                                  : ahead > 0
                                    ? (locale === 'ar' ? `· قبلك ${ahead}` : `· ${ahead} ahead`)
                                    : (locale === 'ar' ? '· في الانتظار' : '· Waiting')}
                              </span>
                            </span>
                          </span>
                          <Badge tone={next ? 'success' : 'info'}>{queueLabel}</Badge>
                        </button>
                        <div className="absolute end-1 top-1 flex items-center gap-0.5">
                          {canUpdatePatient ? (
                            <button
                              type="button"
                              onClick={() => openPatientEdit(group)}
                              title={locale === 'ar' ? 'تعديل بيانات المريض' : 'Edit patient details'}
                              aria-label={locale === 'ar' ? 'تعديل بيانات المريض' : 'Edit patient details'}
                              className="grid h-7 w-7 place-items-center rounded-lg text-ink-muted transition hover:bg-scarlet-50 hover:text-scarlet-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          {canCallQueue && next && visit.queue_ticket_id ? (
                            <button
                              type="button"
                              onClick={() => callQueueMutation.mutate(visit)}
                              disabled={callQueueMutation.isPending}
                              title={locale === 'ar' ? 'نداء المريض على شاشة الانتظار' : 'Call patient on waiting screen'}
                              aria-label={locale === 'ar' ? 'نداء المريض على شاشة الانتظار' : 'Call patient on waiting screen'}
                              className="grid h-7 w-7 place-items-center rounded-lg bg-success-50 text-success-700 transition hover:bg-success-100 disabled:opacity-50"
                            >
                              <Bell className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </Card>

          {selectedGroup && selectedPatientVisits[0] ? (
            <Card className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl">
              <div className="flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-line bg-surface-muted/30 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-ink">{selectedGroup.patient.name_ar || selectedGroup.patient.name_en}</h2>
                    <Badge tone="info">{selectedPatientVisits[0].queue_label}</Badge>
                    {coveragePercent > 0 ? (
                      <Badge tone="warning">{locale === 'ar' ? 'تأمين' : 'Insurance'} {coveragePercent}%</Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    {selectedGroup.patient.mrn ?? '—'} · {selectedGroup.patient.phone ?? '—'} · {locale === 'ar' ? 'عمر' : 'Age'} {selectedGroup.patient.age ?? '—'}
                    {' · '}{selectedGroup.patient.gender === 'female'
                      ? (locale === 'ar' ? 'أنثى' : 'Female')
                      : selectedGroup.patient.gender === 'male'
                        ? (locale === 'ar' ? 'ذكر' : 'Male')
                        : (locale === 'ar' ? 'أخرى' : 'Other')}
                  </p>
                  {selectedGroup.patient.address ? (
                    <p className="mt-0.5 truncate text-[11px] text-ink-muted">{selectedGroup.patient.address}</p>
                  ) : null}
                </div>
                <Button variant="ghost" size="sm" onClick={() => {
                  setSelectedPatientId(null)
                  setPinnedVisit(null)
                }}>
                  <X className="h-3.5 w-3.5" />
                  {locale === 'ar' ? 'إغلاق' : 'Close'}
                </Button>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {renderSection('service')}
                {renderSection('lab')}
                {renderSection('radiology')}
              </div>

              <div className="shrink-0 border-t border-line bg-surface-muted/30 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm font-extrabold text-ink sm:text-base">
                    <span>
                      {locale === 'ar' ? 'الإجمالي' : 'Total'}:{' '}
                      <b className="text-lg text-scarlet-800 sm:text-xl">{money(patientTotals.total)}</b>
                    </span>
                    <span>
                      {locale === 'ar' ? 'المدفوع' : 'Paid'}:{' '}
                      <b className="text-lg text-success-700 sm:text-xl">{money(patientTotals.paid)}</b>
                    </span>
                    <span>
                      {locale === 'ar' ? 'المتبقي' : 'Remaining'}:{' '}
                      <b className="text-lg text-danger-600 sm:text-xl">{money(patientTotals.remaining)}</b>
                    </span>
                  </div>
                  <Button
                    size="sm"
                    onClick={openPayAll}
                    disabled={payAllVisits.length === 0 || ! selectedPatientVisits.some(canEditVisit)}
                    loading={payAllMutation.isPending}
                  >
                    <Wallet className="h-4 w-4" />
                    {locale === 'ar' ? 'دفع الكل' : 'Pay all'}
                  </Button>
                </div>
                {patientTotals.discount > 0 || patientTotals.insurance > 0 ? (
                  <p className="mt-2 text-[11px] text-ink-muted">
                    {patientTotals.discount > 0
                      ? `${locale === 'ar' ? 'الخصم' : 'Discount'}: ${money(patientTotals.discount)}`
                      : ''}
                    {patientTotals.discount > 0 && patientTotals.insurance > 0 ? ' · ' : ''}
                    {patientTotals.insurance > 0
                      ? `${locale === 'ar' ? 'تحمل التأمين' : 'Insurance share'}: ${money(patientTotals.insurance)}`
                      : ''}
                  </p>
                ) : null}
              </div>
            </Card>
          ) : (
            <Card className="rounded-2xl p-8 text-center text-xs text-ink-muted">
              <UserRound className="mx-auto mb-2 h-7 w-7 text-ink-subtle" />
              {locale === 'ar'
                ? 'اختر مريضاً من القائمة لعرض الخدمات والفحوصات والأشعة.'
                : 'Choose a patient from the list to show services, lab tests and radiology.'}
            </Card>
          )}
          </>
        )}
        {revenueCard}
      </div>

      <Modal
        open={patientFormOpen}
        onClose={() => setPatientFormOpen(false)}
        title={locale === 'ar' ? 'تسجيل مريض جديد' : 'Register new patient'}
        description={selectedDepartment?.name}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setPatientFormOpen(false)}>
              {locale === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" form="register-patient-form" loading={registerMutation.isPending}>
              <Check className="h-4 w-4" />
              {locale === 'ar' ? 'حفظ المريض' : 'Save patient'}
            </Button>
          </>
        }
      >
        <form id="register-patient-form" onSubmit={handleRegister} className="grid gap-3 sm:grid-cols-2">
          <Field label={locale === 'ar' ? 'اسم المريض' : 'Patient name'} required>
            <Input value={patientForm.name} onChange={(event) => setPatientForm({ ...patientForm, name: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'رقم الهاتف' : 'Phone'} required>
            <Input value={patientForm.phone} onChange={(event) => setPatientForm({ ...patientForm, phone: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'النوع' : 'Gender'} required>
            <Select value={patientForm.gender} onChange={(event) => setPatientForm({ ...patientForm, gender: event.target.value })} required>
              <option value="male">{locale === 'ar' ? 'ذكر' : 'Male'}</option>
              <option value="female">{locale === 'ar' ? 'أنثى' : 'Female'}</option>
              <option value="other">{locale === 'ar' ? 'أخرى' : 'Other'}</option>
            </Select>
          </Field>
          <Field label={locale === 'ar' ? 'العمر' : 'Age'} required>
            <Input type="number" min={0} max={120} value={patientForm.age} onChange={(event) => setPatientForm({ ...patientForm, age: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'العنوان' : 'Address'} required>
            <Input value={patientForm.address} onChange={(event) => setPatientForm({ ...patientForm, address: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'شركة التأمين (اختياري)' : 'Insurance company (optional)'}>
            <Select
              value={patientForm.insurance_provider_id}
              onChange={(event) => {
                const value = event.target.value
                setPatientForm({ ...patientForm, insurance_provider_id: value, policy_number: '', guarantor_name: '', insurance_class_id: '' })
                setInsuranceRelationType('')
                setInsuranceSubsidiaryId('')
                setInsuranceClassId('')
              }}
            >
              <option value="">{locale === 'ar' ? 'بدون تأمين' : 'No insurance'}</option>
              {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
            </Select>
          </Field>
          {patientForm.insurance_provider_id ? (
            <>
              <Field label={locale === 'ar' ? 'رقم بطاقة التأمين' : 'Insurance card number'}>
                <Input value={patientForm.policy_number} onChange={(event) => setPatientForm({ ...patientForm, policy_number: event.target.value })} />
              </Field>
              {selectedInsuranceProvider?.relations?.length ? (
                <>
                  <Field label={locale === 'ar' ? 'اسم الضامن' : 'Guarantor name'}>
                    <Input value={patientForm.guarantor_name} onChange={(event) => setPatientForm({ ...patientForm, guarantor_name: event.target.value })} />
                  </Field>
                  <Field label={locale === 'ar' ? 'نوع العلاقة' : 'Relation type'}>
                    <Select value={insuranceRelationType} onChange={(event) => setInsuranceRelationType(event.target.value)}>
                      <option value="">{locale === 'ar' ? 'بدون علاقة' : 'No relation'}</option>
                      {selectedInsuranceProvider.relations.map((relation) => {
                        const value = relation.label || relation.relation_type
                        const label = relation.label || relationTypeLabels[relation.relation_type] || relation.relation_type
                        return <option key={relation.id} value={value}>{label} ({Number(relation.patient_share_percent ?? 0)}% / {Number(relation.company_share_percent ?? 0)}%)</option>
                      })}
                    </Select>
                  </Field>
                </>
              ) : null}
              {selectedInsuranceProvider?.classes?.length ? (
                <Field label={locale === 'ar' ? 'الفئة / الدرجة' : 'Class / category'}>
                  <Select value={insuranceClassId} onChange={(event) => setInsuranceClassId(event.target.value)}>
                    <option value="">{locale === 'ar' ? 'اختر الفئة' : 'Choose class'}</option>
                    {selectedInsuranceProvider.classes.filter((cls) => cls.is_active).map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({locale === 'ar' ? `المريض ${cls.patient_share_percent}% · الشركة ${cls.company_share_percent}%` : `Patient ${cls.patient_share_percent}% · Company ${cls.company_share_percent}%`})
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              {selectedInsuranceProvider?.subsidiaries?.length ? (
                <Field label={locale === 'ar' ? 'الشركة الفرعية' : 'Subsidiary'}>
                  <Select value={insuranceSubsidiaryId} onChange={(event) => setInsuranceSubsidiaryId(event.target.value)}>
                    <option value="">{locale === 'ar' ? 'بدون فرع' : 'No subsidiary'}</option>
                    {selectedInsuranceProvider.subsidiaries.map((subsidiary) => (
                      <option key={subsidiary.id} value={String(subsidiary.id)}>{subsidiary.name}</option>
                    ))}
                  </Select>
                </Field>
              ) : null}
            </>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={editingPatientId !== null}
        onClose={() => setEditingPatientId(null)}
        title={locale === 'ar' ? 'تعديل بيانات المريض' : 'Edit patient details'}
        description={selectedDepartment?.name}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditingPatientId(null)}>
              {locale === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" form="edit-patient-form" loading={updatePatientMutation.isPending}>
              <Check className="h-4 w-4" />
              {locale === 'ar' ? 'حفظ التعديلات' : 'Save changes'}
            </Button>
          </>
        }
      >
        <form id="edit-patient-form" onSubmit={(event) => {
          event.preventDefault()
          updatePatientMutation.mutate()
        }} className="grid gap-3 sm:grid-cols-2">
          <Field label={locale === 'ar' ? 'اسم المريض' : 'Patient name'} required>
            <Input value={editPatientForm.name} onChange={(event) => setEditPatientForm({ ...editPatientForm, name: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'رقم الهاتف' : 'Phone'} required>
            <Input value={editPatientForm.phone} onChange={(event) => setEditPatientForm({ ...editPatientForm, phone: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'النوع' : 'Gender'} required>
            <Select value={editPatientForm.gender} onChange={(event) => setEditPatientForm({ ...editPatientForm, gender: event.target.value })} required>
              <option value="male">{locale === 'ar' ? 'ذكر' : 'Male'}</option>
              <option value="female">{locale === 'ar' ? 'أنثى' : 'Female'}</option>
              <option value="other">{locale === 'ar' ? 'أخرى' : 'Other'}</option>
            </Select>
          </Field>
          <Field label={locale === 'ar' ? 'العمر' : 'Age'} required>
            <Input type="number" min={0} max={120} value={editPatientForm.age} onChange={(event) => setEditPatientForm({ ...editPatientForm, age: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'العنوان' : 'Address'} required>
            <Input value={editPatientForm.address} onChange={(event) => setEditPatientForm({ ...editPatientForm, address: event.target.value })} required />
          </Field>
          <Field label={locale === 'ar' ? 'شركة التأمين (اختياري)' : 'Insurance company (optional)'}>
            <Select
              value={editPatientForm.insurance_provider_id}
              onChange={(event) => {
                const value = event.target.value
                setEditPatientForm({ ...editPatientForm, insurance_provider_id: value, policy_number: '', guarantor_name: '', insurance_class_id: '' })
                setEditInsuranceRelationType('')
                setEditInsuranceSubsidiaryId('')
                setEditInsuranceClassId('')
              }}
            >
              <option value="">{locale === 'ar' ? 'بدون تأمين' : 'No insurance'}</option>
              {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
            </Select>
          </Field>
          {editPatientForm.insurance_provider_id ? (
            <>
              <Field label={locale === 'ar' ? 'رقم بطاقة التأمين' : 'Insurance card number'}>
                <Input value={editPatientForm.policy_number} onChange={(event) => setEditPatientForm({ ...editPatientForm, policy_number: event.target.value })} />
              </Field>
              {editInsuranceProvider?.relations?.length ? (
                <>
                  <Field label={locale === 'ar' ? 'اسم الضامن' : 'Guarantor name'}>
                    <Input value={editPatientForm.guarantor_name} onChange={(event) => setEditPatientForm({ ...editPatientForm, guarantor_name: event.target.value })} />
                  </Field>
                  <Field label={locale === 'ar' ? 'نوع العلاقة' : 'Relation type'}>
                    <Select value={editInsuranceRelationType} onChange={(event) => setEditInsuranceRelationType(event.target.value)}>
                      <option value="">{locale === 'ar' ? 'بدون علاقة' : 'No relation'}</option>
                      {editInsuranceProvider.relations.map((relation) => {
                        const value = relation.label || relation.relation_type
                        const label = relation.label || relationTypeLabels[relation.relation_type] || relation.relation_type
                        return <option key={relation.id} value={value}>{label} ({Number(relation.patient_share_percent ?? 0)}% / {Number(relation.company_share_percent ?? 0)}%)</option>
                      })}
                    </Select>
                  </Field>
                </>
              ) : null}
              {editInsuranceProvider?.classes?.length ? (
                <Field label={locale === 'ar' ? 'الفئة / الدرجة' : 'Class / category'}>
                  <Select value={editInsuranceClassId} onChange={(event) => setEditInsuranceClassId(event.target.value)}>
                    <option value="">{locale === 'ar' ? 'اختر الفئة' : 'Choose class'}</option>
                    {editInsuranceProvider.classes.filter((cls) => cls.is_active).map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({locale === 'ar' ? `المريض ${cls.patient_share_percent}% · الشركة ${cls.company_share_percent}%` : `Patient ${cls.patient_share_percent}% · Company ${cls.company_share_percent}%`})
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              {editInsuranceProvider?.subsidiaries?.length ? (
                <Field label={locale === 'ar' ? 'الشركة الفرعية' : 'Subsidiary'}>
                  <Select value={editInsuranceSubsidiaryId} onChange={(event) => setEditInsuranceSubsidiaryId(event.target.value)}>
                    <option value="">{locale === 'ar' ? 'بدون فرع' : 'No subsidiary'}</option>
                    {editInsuranceProvider.subsidiaries.map((subsidiary) => (
                      <option key={subsidiary.id} value={String(subsidiary.id)}>{subsidiary.name}</option>
                    ))}
                  </Select>
                </Field>
              ) : null}
            </>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={clinicReportOpen}
        onClose={() => setClinicReportOpen(false)}
        title={locale === 'ar' ? 'تقرير العيادة' : 'Clinic report'}
        description={`${selectedDepartment?.name ?? '—'} · ${shiftNumber}`}
        size="2xl"
        footer={
          <Button variant="outline" onClick={() => setClinicReportOpen(false)}>
            <X className="h-4 w-4" />
            {locale === 'ar' ? 'إغلاق' : 'Close'}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-scarlet-950 via-scarlet-800 to-scarlet-700 p-5 text-white shadow-lg">
            <div className="pointer-events-none absolute -left-10 -top-12 h-40 w-40 rounded-full bg-white/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -right-10 h-48 w-48 rounded-full bg-white/5 blur-3xl" />
            <div className="relative flex flex-wrap items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20">
                  <FileBarChart className="h-8 w-8" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white/70">{locale === 'ar' ? 'صافي دخل القسم' : 'Clinic net income'}</p>
                  <p className="mt-1 text-3xl font-black tabular-nums sm:text-4xl">{money(clinicReport.net)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <Building2 className="h-4 w-4" />
                  {selectedDepartment?.name ?? '—'}
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <Ticket className="h-4 w-4" />
                  {shiftNumber}
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <CalendarDays className="h-4 w-4" />
                  {shift?.shift?.shift_date ?? '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-info-50 text-info-700"><Users className="h-4 w-4" /></span>
                <Badge tone="info">{locale === 'ar' ? 'مرضى' : 'Patients'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'عدد المرضى' : 'Patients'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{clinicReport.patientCount}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-scarlet-50 text-scarlet-700"><Stethoscope className="h-4 w-4" /></span>
                <Badge tone="neutral">{locale === 'ar' ? 'خدمات' : 'Items'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'الخدمات والفحوصات' : 'Services and tests'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{clinicReport.itemCount}</p>
              <p className="mt-0.5 text-[10px] text-ink-muted">
                {clinicReport.itemCounts.service} / {clinicReport.itemCounts.lab} / {clinicReport.itemCounts.radiology}
              </p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-success-50 text-success-700"><Wallet className="h-4 w-4" /></span>
                <Badge tone="success">{locale === 'ar' ? 'تحصيل' : 'Paid'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'المدفوع' : 'Paid'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-success-700">{money(clinicReport.paid)}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-warning-50 text-warning-800"><CircleDollarSign className="h-4 w-4" /></span>
                <Badge tone="warning">{locale === 'ar' ? 'استحقاقات' : 'Dues'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'استحقاقات الفريق' : 'Staff dues'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{money(clinicReport.duesTotal)}</p>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-info-50 text-info-700"><Users className="h-4 w-4" /></span>
                <div>
                  <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'المرضى' : 'Patients'}</h3>
                  <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'المدفوع من إجمالي كل مريض' : 'Paid out of each patient total'}</p>
                </div>
              </div>
              <div className="divide-y divide-line">
                {clinicReport.patients.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Users className="mx-auto h-7 w-7 text-ink-subtle" />
                    <p className="mt-2 text-xs font-semibold text-ink-muted">{locale === 'ar' ? 'لا يوجد مرضى.' : 'No patients.'}</p>
                  </div>
                ) : clinicReport.patients.map((patient) => {
                  const percent = Number(patient.total) > 0
                    ? Math.min(100, Math.round((Number(patient.paid) / Number(patient.total)) * 100))
                    : 0
                  return (
                    <div key={patient.id} className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-scarlet-50 text-sm font-extrabold text-scarlet-700">
                          {String(patient.name || '?').slice(0, 1)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-extrabold text-ink">{patient.name}</p>
                          <p className="mt-0.5 flex items-center gap-1 text-[10px] text-ink-muted">
                            <Ticket className="h-3 w-3" />
                            {patient.queue}
                          </p>
                        </div>
                        <div className="shrink-0 text-end">
                          <b className="block text-sm tabular-nums text-success-700">{money(patient.paid)}</b>
                          <p className="text-[10px] tabular-nums text-ink-muted">{money(patient.total)}</p>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                        <div className="h-full rounded-full bg-success-600" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-line bg-surface">
                <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-scarlet-50 text-scarlet-700"><Stethoscope className="h-4 w-4" /></span>
                  <div>
                    <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'استحقاقات أطباء وممرضين القسم' : 'Clinic doctor and nurse dues'}</h3>
                    <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'حسب الخدمات المسندة في هذه الوردية' : 'From services assigned in this shift'}</p>
                  </div>
                </div>
                <div className="space-y-2 px-4 py-3 text-xs">
                  <p className="flex items-center gap-2 font-extrabold text-scarlet-800"><Stethoscope className="h-3.5 w-3.5" />{locale === 'ar' ? 'الأطباء' : 'Doctors'}</p>
                  {clinicReport.dues.filter((entry) => entry.role === 'doctor').length === 0 ? (
                    <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'لا توجد خدمات مسندة.' : 'No assigned services.'}</p>
                  ) : clinicReport.dues.filter((entry) => entry.role === 'doctor').map((entry) => (
                    <div key={`doctor-${entry.id}`} className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                        <Stethoscope className="h-3.5 w-3.5 shrink-0 text-scarlet-700" />
                        <span className="truncate">{entry.name}</span>
                      </span>
                      <b className="shrink-0 tabular-nums text-ink">{money(entry.amount)}</b>
                    </div>
                  ))}
                  <p className="flex items-center gap-2 pt-1 font-extrabold text-success-700"><Users className="h-3.5 w-3.5" />{locale === 'ar' ? 'الممرضون' : 'Nurses'}</p>
                  {clinicReport.dues.filter((entry) => entry.role === 'nurse').length === 0 ? (
                    <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'لا توجد خدمات مسندة.' : 'No assigned services.'}</p>
                  ) : clinicReport.dues.filter((entry) => entry.role === 'nurse').map((entry) => (
                    <div key={`nurse-${entry.id}`} className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                        <Users className="h-3.5 w-3.5 shrink-0 text-success-700" />
                        <span className="truncate">{entry.name}</span>
                      </span>
                      <b className="shrink-0 tabular-nums text-ink">{money(entry.amount)}</b>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 bg-surface-muted/30 px-4 py-2.5 text-xs">
                  <span className="font-extrabold text-ink">{locale === 'ar' ? 'إجمالي الاستحقاقات' : 'Total dues'}</span>
                  <b className="tabular-nums text-scarlet-800">{money(clinicReport.duesTotal)}</b>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-surface-muted text-scarlet-700"><CircleDollarSign className="h-4 w-4" /></span>
                  <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'تفصيل وملخص القسم' : 'Clinic breakdown'}</h3>
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                    <span className="flex items-center gap-2 text-ink-muted"><Stethoscope className="h-3.5 w-3.5" />{locale === 'ar' ? 'خدمات' : 'Services'}</span>
                    <b className="tabular-nums text-ink">{clinicReport.itemCounts.service}</b>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                    <span className="flex items-center gap-2 text-ink-muted"><FlaskConical className="h-3.5 w-3.5" />{locale === 'ar' ? 'فحوصات مختبر' : 'Lab tests'}</span>
                    <b className="tabular-nums text-ink">{clinicReport.itemCounts.lab}</b>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                    <span className="flex items-center gap-2 text-ink-muted"><ScanLine className="h-3.5 w-3.5" />{locale === 'ar' ? 'أشعة وموجات' : 'Radiology'}</span>
                    <b className="tabular-nums text-ink">{clinicReport.itemCounts.radiology}</b>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                    <span className="flex items-center gap-2 text-ink-muted"><Banknote className="h-3.5 w-3.5" />{locale === 'ar' ? 'الإجمالي قبل الخصم' : 'Gross'}</span>
                    <b className="tabular-nums text-ink">{money(clinicReport.gross)}</b>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                    <span className="flex items-center gap-2 text-ink-muted"><Percent className="h-3.5 w-3.5" />{locale === 'ar' ? 'الخصم' : 'Discount'}</span>
                    <b className="tabular-nums text-danger-600">{money(clinicReport.discount)}</b>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-success-50 px-3 py-2">
                    <span className="flex items-center gap-2 font-bold text-success-800"><TrendingUp className="h-3.5 w-3.5" />{locale === 'ar' ? 'الصافي' : 'Net'}</span>
                    <b className="tabular-nums text-success-800">{money(clinicReport.net)}</b>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title={locale === 'ar' ? 'فتح الوردية' : 'Open shift'}
        footer={
          <Button variant="outline" onClick={() => setShiftModalOpen(false)}>
            {locale === 'ar' ? 'إغلاق النافذة' : 'Close window'}
          </Button>
        }
      >
        {canManageShift ? (
          <div className="space-y-3">
            <Field label={locale === 'ar' ? 'رصيد الصندوق الافتتاحي' : 'Opening cash balance'} required>
              <Input type="number" min={0} value={shiftForm.opening_balance} onChange={(event) => setShiftForm({ ...shiftForm, opening_balance: event.target.value })} />
            </Field>
            <Field label={locale === 'ar' ? 'ملاحظات' : 'Notes'}>
              <Textarea value={shiftForm.notes} onChange={(event) => setShiftForm({ ...shiftForm, notes: event.target.value })} />
            </Field>
            <Button onClick={() => openShiftMutation.mutate()} loading={openShiftMutation.isPending} className="w-full">
              <Play className="h-4 w-4" />
              {locale === 'ar' ? 'فتح الوردية' : 'Open shift'}
            </Button>
          </div>
        ) : (
          <p className="rounded-xl bg-warning-50 px-4 py-3 text-sm text-warning-800">
            {locale === 'ar' ? 'لا تملك صلاحية فتح الوردية.' : 'You do not have permission to open a shift.'}
          </p>
        )}
      </Modal>

      <Modal
        open={departmentsModalOpen}
        onClose={() => setDepartmentsModalOpen(false)}
        title={locale === 'ar' ? 'الأقسام' : 'Departments'}
        footer={
          <Button variant="outline" onClick={() => setDepartmentsModalOpen(false)}>
            {locale === 'ar' ? 'إغلاق النافذة' : 'Close window'}
          </Button>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/30 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Building2 className="h-4 w-4 text-scarlet-700" />
              {shiftNumber} · {locale === 'ar' ? 'الأقسام المفتوحة' : 'Open departments'}
              <Badge tone="success">{openDepartments.length}</Badge>
            </div>
            <span className="text-[10px] text-ink-muted">
              {locale === 'ar' ? 'اضغط على اسم القسم لعرض مرضاه' : 'Click a department name to show its patients'}
            </span>
          </div>

          {departmentsQuery.isLoading ? (
            <TableSkeleton rows={4} />
          ) : departments.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-muted">
              {locale === 'ar' ? 'لا توجد أقسام.' : 'No departments available.'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {departments.map((department) => {
                const session = openDepartments.find((item) => item.department_id === department.id)
                const openByOther = ! session && ! canOverrideDepartments && Boolean(department.is_open_by_other)
                const isOpen = Boolean(session) || openByOther
                const active = String(department.id) === selectedDepartmentId
                const count = patientCounts.get(department.id)?.size ?? 0
                return (
                  <div
                    key={department.id}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 transition ${
                      active ? 'border-scarlet-500 bg-scarlet-50' : 'border-line bg-surface'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => { selectDepartment(department.id); setDepartmentsModalOpen(false) }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-right"
                    >
                      <Building2 className={`h-4 w-4 shrink-0 ${isOpen ? 'text-success-700' : 'text-ink-subtle'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-ink">
                          {department.name}
                          <span className="ms-1.5 text-[10px] font-normal text-ink-muted">{count} {locale === 'ar' ? 'مريض' : 'pts'}</span>
                        </span>
                        <span className="block text-[10px] text-ink-muted">
                          {department.code} · {session?.opened_by_name ?? department.opened_by_name ?? '—'}
                          {session?.doctor_name ? ` · ${locale === 'ar' ? 'الطبيب' : 'Doctor'}: ${session.doctor_name}` : ''}
                        </span>
                      </span>
                      <Badge tone={openByOther ? 'warning' : isOpen ? 'success' : 'neutral'} dot>
                        {openByOther
                          ? (locale === 'ar' ? 'مفتوح عند مستخدم آخر' : 'Open by another user')
                          : isOpen
                            ? (locale === 'ar' ? 'مفتوح' : 'Open')
                            : (locale === 'ar' ? 'مغلق' : 'Closed')}
                      </Badge>
                    </button>
                    {canManage && ! openByOther ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {!isOpen ? (
                          <Select
                            value={departmentDoctorSelections[department.id] ?? ''}
                            onChange={(event) =>
                              setDepartmentDoctorSelections((current) => ({
                                ...current,
                                [department.id]: event.target.value,
                              }))
                            }
                            className="h-8 min-w-[120px] text-xs"
                          >
                            <option value="">{locale === 'ar' ? 'طبيب افتراضي (اختياري)' : 'Default doctor (optional)'}</option>
                            {allDepartmentDoctors.map((doctor) => (
                              <option key={doctor.id} value={doctor.id}>{doctor.name}</option>
                            ))}
                          </Select>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => departmentActionMutation.mutate({
                            departmentId: department.id,
                            action: isOpen ? 'close' : 'open',
                            doctorId: departmentDoctorSelections[department.id],
                          })}
                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition ${
                            isOpen ? 'text-danger-600 hover:bg-danger-50' : 'text-success-700 hover:bg-success-50'
                          }`}
                          title={isOpen ? (locale === 'ar' ? 'إغلاق القسم' : 'Close department') : (locale === 'ar' ? 'فتح القسم' : 'Open department')}
                        >
                          {isOpen ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(defaultDoctorDepartment)}
        onClose={() => setDefaultDoctorDepartment(null)}
        title={locale === 'ar' ? 'الطبيب الافتراضي للقسم' : 'Default doctor for department'}
        footer={
          <>
            <Button variant="outline" onClick={() => setDefaultDoctorDepartment(null)}>
              {locale === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              loading={defaultDoctorMutation.isPending}
              onClick={() => defaultDoctorMutation.mutate({
                departmentId: defaultDoctorDepartment?.department_id ?? 0,
                doctorId: defaultDoctorId,
                nurseId: defaultNurseId,
              })}
            >
              {locale === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={locale === 'ar' ? 'الطبيب' : 'Doctor'}>
            <Select value={defaultDoctorId} onChange={(event) => setDefaultDoctorId(event.target.value)}>
              <option value="">{locale === 'ar' ? 'بدون طبيب افتراضي' : 'No default doctor'}</option>
              {allDepartmentDoctors
                .filter((member) => member.department_id === defaultDoctorDepartment?.department_id && member.roles.some((role) => role.name !== 'nurse'))
                .map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.is_online ? '🟢' : '🔴'} {doctor.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={locale === 'ar' ? 'الممرضة' : 'Nurse'}>
            <Select value={defaultNurseId} onChange={(event) => setDefaultNurseId(event.target.value)}>
              <option value="">{locale === 'ar' ? 'بدون ممرضة افتراضية' : 'No default nurse'}</option>
              {allDepartmentDoctors
                .filter((member) => member.department_id === defaultDoctorDepartment?.department_id && member.roles.some((role) => role.name === 'nurse'))
                .map((nurse) => (
                  <option key={nurse.id} value={nurse.id}>
                    {nurse.is_online ? '🟢' : '🔴'} {nurse.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          {locale === 'ar'
            ? 'النقطة الخضراء تعني أن الموظف مسجل دخول حاليًا، والحمراء تعني غير مسجل. يظهر طبيب/ممرضة القسم فقط.'
            : 'Green dot means currently logged in; red means not. Only department staff are shown.'}
        </p>
      </Modal>


      <Modal
        open={Boolean(addKind)}
        onClose={closeAdd}
        title={
          addKind === 'service'
            ? (locale === 'ar' ? 'إضافة خدمة' : 'Add service')
            : addKind === 'lab'
              ? (locale === 'ar' ? 'إضافة فحص مختبر' : 'Add lab test')
              : (locale === 'ar' ? 'إضافة أشعة/موجات' : 'Add radiology / ultrasound')
        }
        footer={
          <>
            <Button variant="outline" onClick={closeAdd}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button
              onClick={(event) => handleAdd(event as unknown as FormEvent)}
              loading={addItemsMutation.isPending}
              disabled={draftGross <= 0}
            >
              <Ticket className="h-4 w-4" />
              {locale === 'ar' ? 'إسناد للمريض' : 'Assign to patient'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              {ActiveSectionIcon ? <ActiveSectionIcon className="h-4 w-4 text-scarlet-700" /> : null}
              {locale === 'ar' ? 'اختر من القائمة' : 'Choose from catalog'}
            </div>
                      </div>

          <div className="relative">
            <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-3.5 w-3.5 text-ink-subtle" />
            <Input value={addSearch} onChange={(event) => setAddSearch(event.target.value)} placeholder={locale === 'ar' ? 'ابحث...' : 'Search...'} className="h-9 ps-8 text-xs" />
          </div>
          {selectableList(filteredCatalog, selectedCatalogIds, toggleCatalogId, addKind === 'lab')}

          {draftItems.length > 0 ? (
            <div className="rounded-xl border border-line bg-surface-muted/30 p-3">
              <p className="mb-2 text-xs font-extrabold text-ink">
                {locale === 'ar' ? 'العناصر المختارة' : 'Selected items'}
              </p>
              <div className="space-y-1.5">
                {draftItems.map((item) => (
                  <div key={item.key} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate font-semibold text-ink">{item.name}</span>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        value={draftQuantities[item.key] ?? 1}
                        onChange={(event) =>
                          setDraftQuantities((current) => ({
                            ...current,
                            [item.key]: Math.max(1, Number(event.target.value || 1)),
                          }))
                        }
                        className="h-8 w-16 text-xs"
                      />
                      {item.is_price_variable ? (
                        <Input
                          type="number"
                          min={0}
                          value={draftPrices[item.key] ?? item.price}
                          onChange={(event) =>
                            setDraftPrices((current) => ({
                              ...current,
                              [item.key]: Number(event.target.value || 0),
                            }))
                          }
                          className="h-8 w-24 text-xs"
                        />
                      ) : (
                        <span className="shrink-0 font-bold tabular-nums text-scarlet-700">
                          {money((draftQuantities[item.key] ?? 1) * item.price)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2 border-t border-line pt-2 text-xs font-bold text-ink">
                {locale === 'ar' ? 'الإجمالي' : 'Total'}: <span className="text-scarlet-800">{money(draftGross)}</span>
              </p>
              <p className="mt-2 text-[11px] text-ink-muted">
                {locale === 'ar'
                  ? 'سيتم إسناد العناصر للمريض أولاً، ثم تظهر أدوات السداد والطبيب والممرض والخصم على كل عنصر.'
                  : 'Items are assigned first; payment, doctor, nurse and discount controls appear on each item afterwards.'}
              </p>
            </div>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title={catalogTitle}
        footer={
          <>
            <Button variant="outline" onClick={() => setCatalogOpen(false)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={() => catalogMutation.mutate()} loading={catalogMutation.isPending} disabled={! catalogForm.name_ar.trim() || Number(catalogForm.price) <= 0}>
              <Plus className="h-4 w-4" />
              {locale === 'ar' ? 'إضافة' : 'Add'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={locale === 'ar' ? 'الاسم بالعربية' : 'Arabic name'} required>
            <Input value={catalogForm.name_ar} onChange={(event) => setCatalogForm({ ...catalogForm, name_ar: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'الاسم بالإنجليزية' : 'English name'}>
            <Input value={catalogForm.name_en} onChange={(event) => setCatalogForm({ ...catalogForm, name_en: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'السعر' : 'Price'} required>
            <Input type="number" min={0} value={catalogForm.price} onChange={(event) => setCatalogForm({ ...catalogForm, price: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'الرمز (اختياري)' : 'Code (optional)'}>
            <Input value={catalogForm.code} onChange={(event) => setCatalogForm({ ...catalogForm, code: event.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(actionTarget && (actionTarget.mode === 'doctor' || actionTarget.mode === 'nurse'))}
        onClose={() => setActionTarget(null)}
        title={
          actionTarget?.mode === 'doctor'
            ? (locale === 'ar' ? 'اختيار الطبيب' : 'Choose doctor')
            : (locale === 'ar' ? 'اختيار الممرضين' : 'Choose nurses')
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setActionTarget(null)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={() => updateItemMutation.mutate()} loading={updateItemMutation.isPending}>
              <Check className="h-4 w-4" />
              {locale === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </>
        }
      >
        {actionTarget ? (
          <div className="space-y-3">
            <p className="rounded-xl bg-surface-muted/50 px-3 py-2 text-xs font-bold text-ink">
              {itemLabel(actionTarget.item, locale, actionTarget.item.type === 'lab')} · {actionTarget.visit.receipt_number}
            </p>
            {actionTarget.mode === 'doctor' ? (
              <Field label={locale === 'ar' ? 'الطبيب' : 'Doctor'}>
                <Select value={actionForm.doctor_id} onChange={(event) => setActionForm({ ...actionForm, doctor_id: event.target.value })}>
                  <option value="">{locale === 'ar' ? 'بدون طبيب' : 'No doctor'}</option>
                  {doctors.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </Select>
              </Field>
            ) : null}
            {actionTarget.mode === 'nurse' ? (
              <div>
                <p className="mb-2 text-xs font-bold text-ink">{locale === 'ar' ? 'الممرضون (متعدد)' : 'Nurses (multiple)'}</p>
                <div className="flex max-h-44 flex-wrap gap-2 overflow-auto rounded-lg border border-line bg-surface p-3">
                  {nurses.length === 0 ? (
                    <span className="text-xs text-ink-muted">{locale === 'ar' ? 'لا يوجد ممرضون.' : 'No nurses available.'}</span>
                  ) : nurses.map((member) => (
                    <label key={member.id} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-xs font-semibold text-ink">
                      <input
                        type="checkbox"
                        checked={actionForm.nurse_ids.includes(member.id)}
                        onChange={() => setActionForm({ ...actionForm, nurse_ids: toggleId(actionForm.nurse_ids, member.id) })}
                      />
                      {member.name}
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(payModal)}
        onClose={() => { setPayModal(null); setPayDiscountStep(false) }}
        title={
          payDiscountStep
            ? (locale === 'ar' ? 'تطبيق الخصم' : 'Apply discount')
            : (locale === 'ar' ? 'سداد الإيصال' : 'Collect payment')
        }
        footer={
          payDiscountStep ? (
            <>
              <Button variant="outline" onClick={() => setPayDiscountStep(false)}>{locale === 'ar' ? 'رجوع' : 'Back'}</Button>
              <Button onClick={() => applyPayDiscountMutation.mutate()} loading={applyPayDiscountMutation.isPending}>
                <Check className="h-4 w-4" />
                {locale === 'ar' ? 'تطبيق الخصم' : 'Apply discount'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => { setPayModal(null); setPayDiscountStep(false) }}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
              <Button
                onClick={() => collectPaymentMutation.mutate()}
                loading={collectPaymentMutation.isPending}
                disabled={
                  paymentTarget <= 0
                  || resolvedPaymentRows.some((row) => ! row.payment_method_id)
                  || Math.abs(paidTotal - paymentTarget) > 0.01
                }
              >
                <Check className="h-4 w-4" />
                {locale === 'ar' ? 'تأكيد السداد' : 'Confirm payment'}
              </Button>
            </>
          )
        }
      >
        {payModal ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-surface-muted/50 px-3 py-2 text-xs font-bold text-ink">
              {payModal.scope === 'section'
                ? `${sectionMeta[payModal.kind ?? 'service'][locale === 'ar' ? 'labelAr' : 'labelEn']} · ${payModal.entries.length} ${locale === 'ar' ? 'عنصر' : 'items'}`
                : `${itemLabel(payModal.entries[0]?.item ?? { name_ar: '' }, locale, payModal.entries[0]?.item.type === 'lab')} · ${payModal.entries[0]?.visit.receipt_number ?? ''}`}
            </div>

            {payDiscountStep ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={locale === 'ar' ? 'نوع الخصم' : 'Discount type'}>
                  <Select
                    value={payDiscountForm.discount_type}
                    onChange={(event) => setPayDiscountForm({ ...payDiscountForm, discount_type: event.target.value as DiscountInput['type'] })}
                  >
                    <option value="percent">{locale === 'ar' ? 'نسبة %' : 'Percent %'}</option>
                    <option value="amount">{locale === 'ar' ? 'مبلغ' : 'Amount'}</option>
                  </Select>
                </Field>
                <Field label={locale === 'ar' ? 'قيمة الخصم' : 'Discount value'}>
                  <Input
                    type="number"
                    min={0}
                    max={payDiscountForm.discount_type === 'percent' ? 100 : undefined}
                    value={payDiscountForm.discount_value}
                    onChange={(event) => setPayDiscountForm({ ...payDiscountForm, discount_value: event.target.value })}
                  />
                </Field>
              </div>
            ) : (
              <div className="rounded-xl border border-line p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-ink">
                    {paymentRows.length > 1
                      ? (locale === 'ar' ? 'تقسيم الدفع' : 'Payment split')
                      : (locale === 'ar' ? 'طريقة السداد' : 'Payment method')}
                  </p>
                  <div className="flex items-center gap-2">
                    {canDiscount ? (
                      <button
                        type="button"
                        className="rounded-lg p-2 text-scarlet-700 hover:bg-scarlet-50"
                        title={locale === 'ar' ? 'خصم' : 'Discount'}
                        onClick={() => {
                          const target = payModal.entries[0]?.item
                          setPayDiscountForm({
                            discount_type: target?.discount_type ?? 'percent',
                            discount_value: target?.discount_value ? String(target.discount_value) : '',
                          })
                          setPayDiscountStep(true)
                        }}
                      >
                        <Percent className="h-4 w-4" />
                      </button>
                    ) : null}
                    {paymentRows.length === 1 ? (
                      <Button type="button" size="sm" variant="outline" onClick={splitPaymentTarget} disabled={paymentTarget <= 0}>
                        <Plus className="h-3.5 w-3.5" />
                        {locale === 'ar' ? 'تقسيم الدفع' : 'Split payment'}
                      </Button>
                    ) : (
                      <Button type="button" size="sm" variant="ghost" onClick={fillPaymentTarget} disabled={paymentTarget <= 0}>
                        {locale === 'ar' ? 'المبلغ كاملاً' : 'Fill full amount'}
                      </Button>
                    )}
                  </div>
                </div>

                {payModal.scope === 'item' && payModal.entries[0] && payModal.entries[0].item.type !== 'lab' ? (
                  <div className="mb-3 flex items-center gap-2 rounded-lg bg-surface-muted/40 px-2 py-2">
                    <span className="text-xs font-bold text-ink">{locale === 'ar' ? 'الكمية' : 'Quantity'}</span>
                    <Input
                      type="number"
                      min={1}
                      value={payQuantityDraft}
                      onChange={(event) => setPayQuantityDraft(event.target.value)}
                      onBlur={() => {
                        const entry = payModal.entries[0]
                        const qty = Math.max(1, Number(payQuantityDraft || 1))
                        setPayQuantityDraft(String(qty))
                        if (qty === Number(entry.item.quantity || 1)) return
                        void api.patch<ApiEnvelope<ReceptionVisit>>(`/reception/items/${entry.item.id}`, { quantity: qty })
                          .then(({ data }) => {
                            const updatedItem = data.data?.items?.find((i) => i.id === entry.item.id) ?? entry.item
                            const visit = data.data ?? entry.visit
                            setPayModal((current) => current ? { ...current, entries: [{ item: updatedItem, visit }] } : current)
                            setPayQuantityDraft(String(updatedItem.quantity ?? qty))
                            const total = Math.max(0, Number(updatedItem.patient_amount || 0) - Number(updatedItem.paid_amount || 0))
                            setPaymentRows([newPaymentRow(methods[0] ? String(methods[0].id) : '', total > 0 ? total.toFixed(2) : '')])
                            invalidateReception()
                          })
                          .catch((err) => toast.error(parseApiError(err).message))
                      }}
                      className="h-8 w-20 text-xs"
                    />
                    <span className="text-[11px] text-ink-muted">
                      × {money(Number(payModal.entries[0].item.price || 0) / Math.max(1, Number(payModal.entries[0].item.quantity || 1)))}
                    </span>
                  </div>
                ) : null}

                <div className="space-y-2">
                  {paymentRows.map((row) => (
                    <div key={row.key} className="flex items-center gap-2">
                      <Select
                        value={row.payment_method_id}
                        onChange={(event) => setPaymentRows((rows) => rows.map((item) => item.key === row.key ? { ...item, payment_method_id: event.target.value } : item))}
                        className="h-9 flex-1 text-xs"
                      >
                        <option value="">{locale === 'ar' ? 'طريقة الدفع' : 'Payment method'}</option>
                        {methods.map((method) => <option key={method.id} value={method.id}>{itemName(method, locale)}</option>)}
                      </Select>
                      {paymentRows.length > 1 ? (
                        <Input
                          type="number"
                          min={0}
                          value={row.amount}
                          onChange={(event) => setPaymentRows((rows) => rows.map((item) => item.key === row.key ? { ...item, amount: event.target.value } : item))}
                          placeholder="0"
                          className="h-9 w-28 text-xs"
                        />
                      ) : (
                        <span className="grid h-9 w-28 place-items-center rounded-lg bg-surface-muted px-2 text-xs font-extrabold tabular-nums text-ink">
                          {money(paymentTarget)}
                        </span>
                      )}
                      {paymentRows.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => setPaymentRows((rows) => rows.filter((item) => item.key !== row.key))}
                          className="rounded-lg p-1.5 text-danger-600 hover:bg-danger-50"
                          title={locale === 'ar' ? 'إزالة' : 'Remove'}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {paymentRows.length > 1 ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => setPaymentRows((rows) => [...rows, newPaymentRow(methods[0] ? String(methods[0].id) : '')])}>
                      <Plus className="h-3.5 w-3.5" />
                      {locale === 'ar' ? 'طريقة دفع أخرى' : 'Another method'}
                    </Button>
                  ) : (
                    <span className="text-[11px] text-ink-muted">
                      {locale === 'ar' ? 'سيتم تحصيل المبلغ كاملاً بالطريقة المختارة.' : 'The full amount will be collected with the selected method.'}
                    </span>
                  )}
                  <span className="text-[11px] text-ink-muted">
                    {locale === 'ar' ? 'المطلوب' : 'Due'}: <b className="text-ink">{money(paymentTarget)}</b>
                    {' · '}
                    {locale === 'ar' ? 'المجموع' : 'Entered'}:{' '}
                    <b className={Math.abs(paidTotal - paymentTarget) > 0.01 ? 'text-danger-600' : 'text-success-700'}>{money(paidTotal)}</b>
                  </span>
                </div>
                <label className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-surface p-2.5 text-xs font-semibold text-ink">
                  <input type="checkbox" checked={printAfterCharge} onChange={(event) => setPrintAfterCharge(event.target.checked)} />
                  {locale === 'ar' ? 'طباعة الإيصال بعد السداد' : 'Print receipt after payment'}
                </label>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={locale === 'ar' ? 'خيارات الحذف' : 'Delete options'}
        footer={
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
        }
      >
        {deleteTarget ? (
          <div className="space-y-2">
            <p className="rounded-xl bg-surface-muted/50 px-3 py-2 text-xs font-bold text-ink">
              {itemLabel(deleteTarget.item, locale, deleteTarget.item.type === 'lab')} · {deleteTarget.visit.receipt_number}
            </p>
            {canDeletePayment && (deleteTarget.visit.payment_number || deleteTarget.visit.payments?.length) ? (
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => deletePaymentMutation.mutate({ visit: deleteTarget.visit, itemId: deleteTarget.item.id })}
                loading={deletePaymentMutation.isPending}
              >
                <Trash2 className="h-4 w-4" />
                {locale === 'ar' ? 'حذف الدفعة' : 'Delete payment'}
              </Button>
            ) : null}
            <Button
              variant="danger"
              className="w-full justify-start"
              onClick={() => deleteItemMutation.mutate(deleteTarget)}
              loading={deleteItemMutation.isPending}
            >
              <Trash2 className="h-4 w-4" />
              {locale === 'ar' ? 'حذف الخدمة/الفحص/الأشعة' : 'Delete service / test / radiology'}
            </Button>
            <p className="text-[10px] text-ink-muted">
              {locale === 'ar'
                ? 'حذف الدفعة يزيل سند التحصيل فقط. حذف العنصر يزيل أثره من القيد والإيراد.'
                : 'Deleting the payment removes only the receipt document. Deleting the item removes its accounting effect.'}
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={payAllOpen}
        onClose={() => { setPayAllOpen(false); setPayAllDiscountStep(false) }}
        title={payAllDiscountStep ? (locale === 'ar' ? 'تطبيق الخصم' : 'Apply discount') : (locale === 'ar' ? 'دفع كل المستحقات' : 'Pay all outstanding')}
        footer={
          payAllDiscountStep ? (
            <>
              <Button variant="outline" onClick={() => setPayAllDiscountStep(false)}>{locale === 'ar' ? 'رجوع' : 'Back'}</Button>
              <Button onClick={() => applyPayAllDiscountMutation.mutate()} loading={applyPayAllDiscountMutation.isPending}>
                <Check className="h-4 w-4" />
                {locale === 'ar' ? 'تطبيق الخصم' : 'Apply discount'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => { setPayAllOpen(false); setPayAllDiscountStep(false) }}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
              <Button
                onClick={() => payAllMutation.mutate()}
                loading={payAllMutation.isPending}
                disabled={payAllTarget <= 0
                  || resolvedPayAllRows.some((row) => ! row.payment_method_id)
                  || Math.abs(payAllEntered - payAllTarget) > 0.01}
              >
                <Wallet className="h-4 w-4" />
                {locale === 'ar' ? 'دفع الكل' : 'Pay all'}
              </Button>
            </>
          )
        }
      >
        <div className="space-y-3">
          <p className="rounded-xl bg-surface-muted/50 px-3 py-2 text-xs font-bold text-ink">
            {locale === 'ar' ? 'عدد الإيصالات' : 'Receipts'}: {payAllVisits.length}
            {' · '}
            {locale === 'ar' ? 'المطلوب' : 'Due'}: <b className="text-scarlet-800">{money(payAllTarget)}</b>
          </p>

          {payAllDiscountStep ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={locale === 'ar' ? 'نوع الخصم' : 'Discount type'}>
                <Select value={payAllDiscountForm.discount_type} onChange={(event) => setPayAllDiscountForm({ ...payAllDiscountForm, discount_type: event.target.value as DiscountInput['type'] })}>
                  <option value="percent">{locale === 'ar' ? 'نسبة %' : 'Percent %'}</option>
                  <option value="amount">{locale === 'ar' ? 'مبلغ' : 'Amount'}</option>
                </Select>
              </Field>
              <Field label={locale === 'ar' ? 'قيمة الخصم' : 'Discount value'}>
                <Input
                  type="number"
                  min={0}
                  max={payAllDiscountForm.discount_type === 'percent' ? 100 : undefined}
                  value={payAllDiscountForm.discount_value}
                  onChange={(event) => setPayAllDiscountForm({ ...payAllDiscountForm, discount_value: event.target.value })}
                />
              </Field>
            </div>
          ) : (
            <div className="rounded-xl border border-line p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-ink">
                  {payAllRows.length > 1
                    ? (locale === 'ar' ? 'تقسيم الدفع' : 'Payment split')
                    : (locale === 'ar' ? 'تحديد طريقة الدفع' : 'Choose payment method')}
                </p>
                <div className="flex items-center gap-2">
                  {canDiscount ? (
                    <button
                      type="button"
                      className="rounded-lg p-2 text-scarlet-700 hover:bg-scarlet-50"
                      title={locale === 'ar' ? 'خصم' : 'Discount'}
                      onClick={() => setPayAllDiscountStep(true)}
                    >
                      <Percent className="h-4 w-4" />
                    </button>
                  ) : null}
                  {payAllRows.length === 1 ? (
                    <Button type="button" size="sm" variant="outline" onClick={splitPayAll} disabled={payAllTarget <= 0}>
                      <Plus className="h-3.5 w-3.5" />
                      {locale === 'ar' ? 'تقسيم الدفع' : 'Split payment'}
                    </Button>
                  ) : (
                    <Button type="button" size="sm" variant="ghost" onClick={fillPayAll} disabled={payAllTarget <= 0}>
                      {locale === 'ar' ? 'المبلغ كاملاً' : 'Fill full amount'}
                    </Button>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                {payAllRows.map((row) => (
                  <div key={row.key} className="flex items-center gap-2">
                    <Select
                      value={row.payment_method_id}
                      onChange={(event) => setPayAllRows((rows) => rows.map((item) => item.key === row.key ? { ...item, payment_method_id: event.target.value } : item))}
                      className="h-9 flex-1 text-xs"
                    >
                      <option value="">{locale === 'ar' ? 'طريقة الدفع' : 'Payment method'}</option>
                      {methods.map((method) => <option key={method.id} value={method.id}>{itemName(method, locale)}</option>)}
                    </Select>
                    {payAllRows.length > 1 ? (
                      <Input
                        type="number"
                        min={0}
                        value={row.amount}
                        onChange={(event) => setPayAllRows((rows) => rows.map((item) => item.key === row.key ? { ...item, amount: event.target.value } : item))}
                        placeholder="0"
                        className="h-9 w-28 text-xs"
                      />
                    ) : (
                      <span className="grid h-9 w-28 place-items-center rounded-lg bg-surface-muted px-2 text-xs font-extrabold tabular-nums text-ink">
                        {money(payAllTarget)}
                      </span>
                    )}
                    {payAllRows.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setPayAllRows((rows) => rows.filter((item) => item.key !== row.key))}
                        className="rounded-lg p-1.5 text-danger-600 hover:bg-danger-50"
                        title={locale === 'ar' ? 'إزالة' : 'Remove'}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {payAllRows.length > 1 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPayAllRows((rows) => [...rows, newPaymentRow(methods[0] ? String(methods[0].id) : '')])}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {locale === 'ar' ? 'طريقة دفع أخرى' : 'Another method'}
                  </Button>
                ) : (
                  <span className="text-[11px] text-ink-muted">
                    {locale === 'ar' ? 'سيتم تحصيل المبلغ كاملاً بالطريقة المختارة.' : 'The full amount will be collected with the selected method.'}
                  </span>
                )}
                <span className="text-[11px] text-ink-muted">
                  {locale === 'ar' ? 'المجموع' : 'Entered'}:{' '}
                  <b className={Math.abs(payAllEntered - payAllTarget) > 0.01 ? 'text-danger-600' : 'text-success-700'}>
                    {money(payAllEntered)}
                  </b>
                </span>
              </div>
              <label className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-surface p-2.5 text-xs font-semibold text-ink">
                <input type="checkbox" checked={payAllPrint} onChange={(event) => setPayAllPrint(event.target.checked)} />
                {locale === 'ar' ? 'طباعة الإيصالات بعد السداد' : 'Print receipts after payment'}
              </label>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={cashModalOpen}
        onClose={() => setCashModalOpen(false)}
        title={locale === 'ar' ? 'إيرادات الوردية' : 'Shift revenue'}
        description={`${shiftNumber} · ${currentUser?.name ?? '—'}`}
        size="2xl"
        footer={
          <Button variant="outline" onClick={() => setCashModalOpen(false)}>
            <X className="h-4 w-4" />
            {locale === 'ar' ? 'إغلاق' : 'Close'}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-scarlet-950 via-scarlet-800 to-scarlet-700 p-5 text-white shadow-lg">
            <div className="pointer-events-none absolute -left-10 -top-12 h-40 w-40 rounded-full bg-white/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -right-10 h-48 w-48 rounded-full bg-white/5 blur-3xl" />
            <div className="relative flex flex-wrap items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20">
                  <Banknote className="h-8 w-8" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white/70">
                    {locale === 'ar' ? 'إجمالي إيرادات المستخدم في الوردية' : 'User revenue in this shift'}
                  </p>
                  <p className="mt-1 text-3xl font-black tabular-nums sm:text-4xl">{money(userCollected)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <UserRound className="h-4 w-4" />
                  {currentUser?.name ?? '—'}
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <CalendarDays className="h-4 w-4" />
                  {shift?.shift?.shift_date ?? '—'}
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <Ticket className="h-4 w-4" />
                  {shiftNumber}
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-success-50 text-success-700"><TrendingUp className="h-4 w-4" /></span>
                <Badge tone="success">{locale === 'ar' ? 'وردية' : 'Shift'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'إجمالي التحصيل' : 'Total collected'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{money(Number(shiftTotals?.collected ?? 0))}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-info-50 text-info-700"><CircleDollarSign className="h-4 w-4" /></span>
                <Badge tone="info">{locale === 'ar' ? 'متوقع' : 'Expected'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'الرصيد المتوقع' : 'Expected cash'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{money(Number(shiftTotals?.expected_cash ?? 0))}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-warning-50 text-warning-800"><Receipt className="h-4 w-4" /></span>
                <Badge tone="warning">{locale === 'ar' ? 'إيصالات' : 'Receipts'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'إيصالات المستخدم' : 'User receipts'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{userReceipts}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-scarlet-50 text-scarlet-700"><CreditCard className="h-4 w-4" /></span>
                <Badge tone="neutral">{locale === 'ar' ? 'طرق' : 'Methods'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'طرق الدفع المستخدمة' : 'Payment methods used'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{methodRevenue.length}</p>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-success-50 text-success-700"><Wallet className="h-4 w-4" /></span>
                <div>
                  <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'إيرادات طرق الدفع' : 'Revenue by payment method'}</h3>
                  <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'تفصيل التحصيل لكل طريقة' : 'Collection breakdown per method'}</p>
                </div>
              </div>
              <div className="divide-y divide-line">
                {methodRevenue.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Wallet className="mx-auto h-7 w-7 text-ink-subtle" />
                    <p className="mt-2 text-xs font-semibold text-ink-muted">
                      {locale === 'ar' ? 'لا توجد تحصيلات بعد.' : 'No collections yet.'}
                    </p>
                  </div>
                ) : methodRevenue.map((row) => {
                  const MethodIcon = row.code === 'cash' ? Banknote : row.code === 'bank' || row.code === 'card' ? CreditCard : Wallet
                  const percent = userCollected > 0
                    ? Math.min(100, Math.round((Number(row.amount) / userCollected) * 100))
                    : 0
                  return (
                    <div key={`${row.code}-${row.id ?? 'none'}`} className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-muted text-scarlet-700">
                          <MethodIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-extrabold text-ink">
                            {locale === 'ar' ? row.name_ar : row.name_en || row.name_ar}
                          </p>
                          <p className="mt-0.5 text-[10px] text-ink-muted">
                            {row.count} {locale === 'ar' ? 'إيصال' : 'receipts'} · {percent}%
                          </p>
                        </div>
                        <b className="shrink-0 text-sm tabular-nums text-scarlet-800">{money(Number(row.amount))}</b>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                        <div className="h-full rounded-full bg-success-600" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-line bg-surface">
                <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-scarlet-50 text-scarlet-700"><Building2 className="h-4 w-4" /></span>
                  <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'الإيرادات حسب القسم' : 'Revenue by department'}</h3>
                </div>
                <div className="divide-y divide-line">
                  {(shiftTotals?.by_department ?? []).length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-ink-muted">{locale === 'ar' ? 'لا توجد بيانات.' : 'No data.'}</p>
                  ) : (shiftTotals?.by_department ?? []).map((row) => (
                    <div key={row.id ?? 'none'} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-ink">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                        <span className="truncate">{locale === 'ar' ? row.name_ar : row.name_en || row.name_ar}</span>
                      </span>
                      <b className="shrink-0 tabular-nums text-ink">{money(Number(row.amount))}</b>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-surface-muted text-scarlet-700"><CircleDollarSign className="h-4 w-4" /></span>
                  <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'ملخص الوردية' : 'Shift summary'}</h3>
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                    <span className="flex items-center gap-2 text-ink-muted"><Banknote className="h-3.5 w-3.5" />{locale === 'ar' ? 'الإجمالي قبل الخصم' : 'Gross'}</span>
                    <b className="tabular-nums text-ink">{money(Number(shiftTotals?.gross ?? 0))}</b>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                    <span className="flex items-center gap-2 text-ink-muted"><Percent className="h-3.5 w-3.5" />{locale === 'ar' ? 'الخصم' : 'Discount'}</span>
                    <b className="tabular-nums text-danger-600">{money(Number(shiftTotals?.discount ?? 0))}</b>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-success-50 px-3 py-2">
                    <span className="flex items-center gap-2 font-bold text-success-800"><TrendingUp className="h-3.5 w-3.5" />{locale === 'ar' ? 'الصافي' : 'Net'}</span>
                    <b className="tabular-nums text-success-800">{money(netIncome)}</b>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={entitlementModalOpen}
        onClose={() => setEntitlementModalOpen(false)}
        title={locale === 'ar' ? 'استحقاقات الأطباء والممرضين' : 'Doctor and nurse entitlements'}
        description={`${shiftNumber} · ${shift?.shift?.shift_date ?? '—'}`}
        size="2xl"
        footer={
          <Button variant="outline" onClick={() => setEntitlementModalOpen(false)}>
            <X className="h-4 w-4" />
            {locale === 'ar' ? 'إغلاق' : 'Close'}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-scarlet-50 text-scarlet-700"><Stethoscope className="h-4 w-4" /></span>
                <p className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'الأطباء' : 'Doctors'}</p>
              </div>
              <p className="mt-2 text-lg font-extrabold tabular-nums text-ink">{money(doctorReceivables.reduce((sum, entry) => sum + Number(entry.amount || 0), 0))}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-success-50 text-success-700"><Users className="h-4 w-4" /></span>
                <p className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'الممرضون' : 'Nurses'}</p>
              </div>
              <p className="mt-2 text-lg font-extrabold tabular-nums text-ink">{money(nurseReceivables.reduce((sum, entry) => sum + Number(entry.amount || 0), 0))}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-warning-50 text-warning-800"><CircleDollarSign className="h-4 w-4" /></span>
                <p className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'إجمالي الاستحقاقات' : 'Total dues'}</p>
              </div>
              <p className="mt-2 text-lg font-extrabold tabular-nums text-scarlet-800">{money(receivablesTotal)}</p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-extrabold text-ink"><Stethoscope className="h-4 w-4 text-scarlet-700" />{locale === 'ar' ? 'الأطباء' : 'Doctors'}</p>
              {doctorReceivables.length === 0 ? (
                <p className="py-2 text-xs font-semibold text-ink-muted">{locale === 'ar' ? 'لا توجد استحقاقات مسندة.' : 'No assigned entitlements.'}</p>
              ) : doctorReceivables.map((row) => (
                <div key={`doctor-${row.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-ink">{row.name}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-ink-muted">
                      {locale === 'ar' ? 'الخدمات المسندة' : 'Assigned services'}: {row.count} · {locale === 'ar' ? 'المرضى' : 'Patients'}: {row.patients ?? 0}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold text-ink-muted">
                      {locale === 'ar' ? 'القسم' : 'Department'}: {locale === 'ar' ? row.department_name_ar : row.department_name_en || '—'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-start">
                      <p className="text-[10px] font-semibold text-ink-muted">{locale === 'ar' ? 'الاستحقاق' : 'Entitlement'}</p>
                      <p className="text-sm font-extrabold tabular-nums text-scarlet-800">{money(Number(row.amount))}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEntitlementTarget({
                          id: Number(row.id),
                          name: row.name,
                          role: row.role,
                          amount: Number(row.amount || 0),
                          count: Number(row.count || 0),
                          patients: row.patients,
                          department_id: row.department_id,
                          department_name_ar: row.department_name_ar,
                          department_name_en: row.department_name_en,
                        })
                        setEntitlementSendOpen(true)
                      }}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {locale === 'ar' ? 'إرسال الاستحقاق' : 'Send entitlement'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <p className="flex items-center gap-2 text-sm font-extrabold text-ink"><Users className="h-4 w-4 text-success-700" />{locale === 'ar' ? 'الممرضون' : 'Nurses'}</p>
              {nurseReceivables.length === 0 ? (
                <p className="py-2 text-xs font-semibold text-ink-muted">{locale === 'ar' ? 'لا توجد استحقاقات مسندة.' : 'No assigned entitlements.'}</p>
              ) : nurseReceivables.map((row) => (
                <div key={`nurse-${row.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-ink">{row.name}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-ink-muted">
                      {locale === 'ar' ? 'الخدمات المسندة' : 'Assigned services'}: {row.count} · {locale === 'ar' ? 'المرضى' : 'Patients'}: {row.patients ?? 0}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold text-ink-muted">
                      {locale === 'ar' ? 'القسم' : 'Department'}: {locale === 'ar' ? row.department_name_ar : row.department_name_en || '—'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-start">
                      <p className="text-[10px] font-semibold text-ink-muted">{locale === 'ar' ? 'الاستحقاق' : 'Entitlement'}</p>
                      <p className="text-sm font-extrabold tabular-nums text-scarlet-800">{money(Number(row.amount))}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEntitlementTarget({
                          id: Number(row.id),
                          name: row.name,
                          role: row.role,
                          amount: Number(row.amount || 0),
                          count: Number(row.count || 0),
                          patients: row.patients,
                          department_id: row.department_id,
                          department_name_ar: row.department_name_ar,
                          department_name_en: row.department_name_en,
                        })
                        setEntitlementSendOpen(true)
                      }}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {locale === 'ar' ? 'إرسال الاستحقاق' : 'Send entitlement'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={entitlementSendOpen}
        onClose={() => { setEntitlementSendOpen(false); setEntitlementTarget(null) }}
        title={locale === 'ar' ? 'إرسال استحقاق' : 'Send entitlement'}
        description={entitlementTarget ? `${entitlementTarget.name} · ${money(entitlementTarget.amount)}` : undefined}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" onClick={() => { setEntitlementSendOpen(false); setEntitlementTarget(null) }}>
              <X className="h-4 w-4" />
              {locale === 'ar' ? 'إغلاق' : 'Close'}
            </Button>
            <Button
              onClick={() => {
                if (!entitlementTarget) return
                const rows = entitlementMethods.filter((row) => Number(row.amount) > 0)
                sendEntitlementMutation.mutate({
                  staff_id: entitlementTarget.id,
                  methods: rows.map((row) => ({ method: row.code, amount: Number(row.amount) })),
                })
              }}
              loading={sendEntitlementMutation.isPending}
              disabled={entitlementMethods.every((row) => !(Number(row.amount) > 0))}
            >
              <Check className="h-4 w-4" />
              {locale === 'ar' ? 'تأكيد الإرسال' : 'Confirm send'}
            </Button>
          </div>
        }
      >
        {entitlementTarget ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-extrabold text-ink">{locale === 'ar' ? 'المستلم' : 'Recipient'}</span>
                <b className="text-ink">{entitlementTarget.name}</b>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="font-extrabold text-ink">{locale === 'ar' ? 'الاستحقاق المستحق' : 'Entitlement due'}</span>
                <b className="tabular-nums text-scarlet-800">{money(entitlementTarget.amount)}</b>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="font-extrabold text-ink">{locale === 'ar' ? 'الخدمات المسندة' : 'Assigned services'}</span>
                <b className="tabular-nums text-ink">{entitlementTarget.count}</b>
              </div>
            </div>

            <div className="space-y-2">
              {entitlementMethods.map((row) => (
                <div key={row.key} className="flex items-center gap-2 rounded-xl border border-line bg-surface p-2.5">
                  <Select
                    value={row.code}
                    onChange={(event) => setEntitlementMethods((rows) => rows.map((item) => (item.key === row.key ? { ...item, code: event.target.value } : item)))}
                    className="h-10 min-w-[180px] text-sm font-semibold"
                    disabled={sendEntitlementMutation.isPending}
                  >
                    {methods.map((method) => (
                      <option key={method.id} value={method.code}>{locale === 'ar' ? method.name_ar : method.name_en || method.name_ar}</option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={row.amount}
                    onChange={(event) => setEntitlementMethods((rows) => rows.map((item) => (item.key === row.key ? { ...item, amount: event.target.value } : item)))}
                    placeholder="0.00"
                    className="h-10 w-full text-sm"
                    disabled={sendEntitlementMutation.isPending}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEntitlementMethods((rows) => rows.filter((item) => item.key !== row.key))}
                    disabled={sendEntitlementMutation.isPending || entitlementMethods.length <= 1}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEntitlementMethods((rows) => [...rows, { key: `ent-${Date.now()}`, code: methods[0]?.code ?? 'cash', amount: '' }])}
                disabled={sendEntitlementMutation.isPending}
              >
                <Plus className="h-3.5 w-3.5" />
                {locale === 'ar' ? 'إضافة طريقة دفع' : 'Add payment method'}
              </Button>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-3.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-extrabold text-ink">{locale === 'ar' ? 'إجمالي الإرسال' : 'Total to send'}</span>
                <b className="tabular-nums text-scarlet-800">{money(Number(entitlementMethods.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)))}</b>
              </div>
              <p className="mt-1 text-[11px] font-semibold text-ink-muted">
                {locale === 'ar' ? 'الاستحقاق غير مرتكب بعد' : 'Entitlement not sent yet'} · {money(entitlementTarget?.amount ?? 0)}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title={locale === 'ar' ? 'تقرير المستخدم في الوردية' : 'User shift report'}
        description={`${currentUser?.name ?? '—'} · ${shiftNumber}`}
        size="2xl"
        footer={
          <Button variant="outline" onClick={() => setReportModalOpen(false)}>
            <X className="h-4 w-4" />
            {locale === 'ar' ? 'إغلاق' : 'Close'}
          </Button>
        }
      >
        <div className="space-y-4">
          {canOverrideDepartments && reportUserOptions.length > 0 ? (
            <div>
              <label className="mb-1.5 block text-xs font-bold text-ink-muted">{locale === 'ar' ? 'المستخدم أو القسم' : 'User or department'}</label>
              <Select value={reportUserId} onChange={(event) => setReportUserId(event.target.value)} className="h-10 text-sm font-semibold">
                {reportUserOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.kind === 'user'
                      ? `${option.name} · ${locale === 'ar' ? 'إيرادات' : 'Revenue'}`
                      : `${option.name} · ${option.role === 'doctor' ? (locale === 'ar' ? 'طبيب' : 'Doctor') : (locale === 'ar' ? 'ممرض' : 'Nurse')}`}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-scarlet-950 via-scarlet-800 to-scarlet-700 p-5 text-white shadow-lg">
            <div className="pointer-events-none absolute -left-10 -top-12 h-40 w-40 rounded-full bg-white/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -right-10 h-48 w-48 rounded-full bg-white/5 blur-3xl" />
            <div className="relative flex flex-wrap items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20">
                  <FileBarChart className="h-8 w-8" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white/70">{locale === 'ar' ? 'صافي دخل المستخدم' : 'User net income'}</p>
                  <p className="mt-1 text-3xl font-black tabular-nums sm:text-4xl">{money(netIncome)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <UserRound className="h-4 w-4" />
                  {effectiveReportEntry?.name ?? currentUser?.name ?? '—'} · @{currentUser?.username ?? '—'}
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <CalendarDays className="h-4 w-4" />
                  {shift?.shift?.shift_date ?? '—'}
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold ring-1 ring-white/15">
                  <Ticket className="h-4 w-4" />
                  {shiftNumber}
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-info-50 text-info-700"><Banknote className="h-4 w-4" /></span>
                <Badge tone="info">{locale === 'ar' ? 'قبل الخصم' : 'Gross'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'الإجمالي قبل الخصم' : 'Gross total'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{money(Number(shiftTotals?.gross ?? 0))}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-danger-50 text-danger-600"><Percent className="h-4 w-4" /></span>
                <Badge tone="danger">{locale === 'ar' ? 'خصم' : 'Discount'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'إجمالي الخصومات' : 'Total discounts'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-danger-600">{money(Number(shiftTotals?.discount ?? 0))}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-success-50 text-success-700"><Wallet className="h-4 w-4" /></span>
                <Badge tone="success">{locale === 'ar' ? 'تحصيل' : 'Collected'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'تحصيل المستخدم' : 'User collection'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-success-700">{money(userCollected)}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-warning-50 text-warning-800"><TrendingUp className="h-4 w-4" /></span>
                <Badge tone="warning">{locale === 'ar' ? 'صافي' : 'Net'}</Badge>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-ink-muted">{locale === 'ar' ? 'صافي الدخل' : 'Net income'}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-scarlet-800">{money(netIncome)}</p>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-success-50 text-success-700"><CreditCard className="h-4 w-4" /></span>
                <div>
                  <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'تفاصيل الإيرادات حسب طريقة الدفع' : 'Revenue by payment method'}</h3>
                  <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'التحصيل وعدد الإيصالات لكل طريقة' : 'Collection and receipt count per method'}</p>
                </div>
              </div>
              <div className="divide-y divide-line">
                {methodRevenue.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Receipt className="mx-auto h-7 w-7 text-ink-subtle" />
                    <p className="mt-2 text-xs font-semibold text-ink-muted">{locale === 'ar' ? 'لا توجد بيانات.' : 'No data.'}</p>
                  </div>
                ) : methodRevenue.map((row) => {
                  const MethodIcon = row.code === 'cash' ? Banknote : row.code === 'bank' || row.code === 'card' ? CreditCard : Wallet
                  const collected = Number(shiftTotals?.collected ?? 0)
                  const percent = collected > 0
                    ? Math.min(100, Math.round((Number(row.amount) / collected) * 100))
                    : 0
                  return (
                    <div key={`${row.code}-${row.id ?? 'none'}`} className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-muted text-scarlet-700">
                          <MethodIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-extrabold text-ink">
                            {locale === 'ar' ? row.name_ar : row.name_en || row.name_ar}
                          </p>
                          <p className="mt-0.5 text-[10px] text-ink-muted">
                            {row.count} {locale === 'ar' ? 'إيصال' : 'receipts'} · {percent}%
                          </p>
                        </div>
                        <b className="shrink-0 text-sm tabular-nums text-scarlet-800">{money(Number(row.amount))}</b>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                        <div className="h-full rounded-full bg-success-600" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-line bg-surface">
                <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-scarlet-50 text-scarlet-700"><Building2 className="h-4 w-4" /></span>
                  <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'الإيرادات حسب القسم' : 'Revenue by department'}</h3>
                </div>
                <div className="divide-y divide-line">
                  {(shiftTotals?.by_department ?? []).length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-ink-muted">{locale === 'ar' ? 'لا توجد بيانات.' : 'No data.'}</p>
                  ) : (shiftTotals?.by_department ?? []).map((row) => (
                    <div key={row.id ?? 'none'} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-ink">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                        <span className="truncate">{locale === 'ar' ? row.name_ar : row.name_en || row.name_ar}</span>
                      </span>
                      <b className="shrink-0 tabular-nums text-ink">{money(Number(row.amount))}</b>
                    </div>
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-line bg-surface">
                <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-4 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-warning-50 text-warning-800"><CircleDollarSign className="h-4 w-4" /></span>
                  <div>
                    <h3 className="text-sm font-extrabold text-ink">{locale === 'ar' ? 'استحقاقات الأطباء والممرضين' : 'Doctor and nurse dues'}</h3>
                    <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'من الخدمات المسندة في الوردية' : 'From services assigned in this shift'}</p>
                  </div>
                </div>
                <div className="space-y-2 px-4 py-3 text-xs">
                  <p className="flex items-center gap-2 font-extrabold text-scarlet-800"><Stethoscope className="h-3.5 w-3.5" />{locale === 'ar' ? 'الأطباء' : 'Doctors'}</p>
                  {doctorReceivables.length === 0 ? (
                    <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'لا توجد خدمات مسندة.' : 'No assigned services.'}</p>
                  ) : doctorReceivables.map((row) => (
                    <div key={`doctor-${row.id}`} className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                        <Stethoscope className="h-3.5 w-3.5 shrink-0 text-scarlet-700" />
                        <span className="truncate">{row.name}</span>
                        <span className="text-[10px] font-normal text-ink-muted">{row.count}</span>
                        {row.salary_account?.code ? (
                          <span className="text-[10px] font-normal text-ink-subtle">({row.salary_account.code})</span>
                        ) : null}
                      </span>
                      <b className="shrink-0 tabular-nums text-ink">{money(Number(row.amount))}</b>
                    </div>
                  ))}
                  <p className="flex items-center gap-2 pt-1 font-extrabold text-success-700"><Users className="h-3.5 w-3.5" />{locale === 'ar' ? 'الممرضون' : 'Nurses'}</p>
                  {nurseReceivables.length === 0 ? (
                    <p className="text-[11px] text-ink-muted">{locale === 'ar' ? 'لا توجد خدمات مسندة.' : 'No assigned services.'}</p>
                  ) : nurseReceivables.map((row) => (
                    <div key={`nurse-${row.id}`} className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/40 px-3 py-2">
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                        <Users className="h-3.5 w-3.5 shrink-0 text-success-700" />
                        <span className="truncate">{row.name}</span>
                        <span className="text-[10px] font-normal text-ink-muted">{row.count}</span>
                        {row.salary_account?.code ? (
                          <span className="text-[10px] font-normal text-ink-subtle">({row.salary_account.code})</span>
                        ) : null}
                      </span>
                      <b className="shrink-0 tabular-nums text-ink">{money(Number(row.amount))}</b>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 bg-surface-muted/30 px-4 py-2.5 text-xs">
                  <span className="font-extrabold text-ink">{locale === 'ar' ? 'إجمالي الاستحقاقات' : 'Total dues'}</span>
                  <b className="tabular-nums text-scarlet-800">{money(receivablesTotal)}</b>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  )
}
