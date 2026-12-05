import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  Headphones,
  Search,
  Stethoscope,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader, EmptyState } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { PatientPicker } from '@/components/patients/PatientPicker'
import { api, parseApiError } from '@/lib/api'
import type { ApiEnvelope, Encounter, EncounterServiceItem, Patient, PatientDetail } from '@/lib/types'
import { nameOf, patientDisplayName } from '@/lib/format'
import { useLocale } from '@/hooks/useLocale'
import { useAuthStore } from '@/stores/auth'
import { useMeta } from '@/hooks/useMeta'
import { cn } from '@/lib/utils'

interface EncounterForm {
  patient: Patient | null
  branch_id: string
  department_id: string
  doctor_id: string
  type: string
  chief_complaint: string
}

interface OnDutyResponse {
  shift: { shift_number?: string | null; status?: string | null } | null
  doctor_names: string[]
  nurse_names: string[]
  departments: Array<{
    session_id: number
    department_id: number
    department_name_ar?: string | null
    department_name_en?: string | null
    doctor_name?: string | null
    nurse_name?: string | null
  }>
}

type Period = 'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom'

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function today() {
  return isoDate(new Date())
}

function firstOfMonth() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
}

function daysAgo(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return isoDate(date)
}

function timeOf(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function EncountersPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const user = useAuthStore((state) => state.user)
  const { data: meta } = useMeta()

  const [createOpen, setCreateOpen] = useState(searchParams.get('new') === '1')
  const [form, setForm] = useState<EncounterForm>(() => ({
    patient: null,
    branch_id: user?.branch_id ? String(user.branch_id) : '',
    department_id: user?.department_id ? String(user.department_id) : '',
    doctor_id: '',
    type: 'outpatient',
    chief_complaint: '',
  }))

  const [nameSearch, setNameSearch] = useState('')
  const [period, setPeriod] = useState<Period>('today')
  const [dateFrom, setDateFrom] = useState(today)
  const [dateTo, setDateTo] = useState(today)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [serviceDrafts, setServiceDrafts] = useState<Record<number, { doctor_id: string; nurse_ids: string[] }>>({})
  const [assignOpen, setAssignOpen] = useState<Record<number, 'doctor' | 'nurse' | null>>({})

  const initialPatientId = searchParams.get('patient_id') ? Number(searchParams.get('patient_id')) : null

  const { data: initialPatient } = useQuery({
    queryKey: ['patient', initialPatientId, 'encounter-summary'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PatientDetail>>(`/patients/${initialPatientId}`)
      return data.data.patient
    },
    enabled: Boolean(initialPatientId) && createOpen,
  })

  const selectedPatient = form.patient ?? initialPatient ?? null

  const branchId = Number(user?.branch_id ?? 0) || undefined
  const departmentId = user?.department_id ? Number(user.department_id) : undefined

  const range = useMemo(() => {
    switch (period) {
      case 'today':
        return { from: today(), to: today() }
      case 'yesterday':
        return { from: daysAgo(1), to: daysAgo(1) }
      case 'week':
        return { from: daysAgo(6), to: today() }
      case 'month':
        return { from: firstOfMonth(), to: today() }
      case 'all':
        return { from: '', to: '' }
      default:
        return { from: dateFrom, to: dateTo }
    }
  }, [period, dateFrom, dateTo])

  const ownDepartment = useMemo(() => {
    const list = meta?.departments ?? []
    if (!departmentId) return null
    return list.find((department) => department.id === departmentId) ?? null
  }, [meta, departmentId])

  const onDutyQuery = useQuery({
    queryKey: ['encounters', 'on-duty', branchId, departmentId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<OnDutyResponse>>('/encounters/on-duty', {
        params: {
          ...(branchId ? { branch_id: branchId } : {}),
          ...(departmentId ? { department_id: departmentId } : {}),
        },
      })
      return data.data
    },
    enabled: Boolean(branchId),
    refetchInterval: 15_000,
  })

  const encountersQuery = useQuery({
    queryKey: ['encounters', 'clinic', branchId, departmentId, range.from, range.to],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Encounter[]>>('/encounters', {
        params: {
          department_id: departmentId,
          status: 'open,in_progress,completed',
          per_page: 100,
          date_from: range.from || undefined,
          date_to: range.to || undefined,
          ...(branchId ? { branch_id: branchId } : {}),
        },
      })
      return data.data
    },
    enabled: Boolean(branchId),
    refetchInterval: 8_000,
    refetchOnWindowFocus: true,
  })

  const statusMeta = (encounter: Encounter) => {
    if (encounter.is_signed || encounter.status === 'completed') {
      return {
        label: t('clinic.statusVisited'),
        tone: 'success' as const,
        card: 'border-success-200 bg-success-50/50 hover:border-success-300',
        dot: 'bg-success-500',
      }
    }
    if (encounter.status === 'in_progress') {
      return {
        label: t('clinic.statusInVisit'),
        tone: 'scarlet' as const,
        card: 'border-scarlet-300 bg-scarlet-50/70 hover:border-scarlet-400',
        dot: 'bg-scarlet-500',
      }
    }
    return {
      label: t('clinic.statusWaiting'),
      tone: 'warning' as const,
      card: 'border-warning-200 bg-warning-50/60 hover:border-warning-300',
      dot: 'bg-warning-500',
    }
  }

  const statusRank = (encounter: Encounter) => {
    if (encounter.status === 'in_progress') return 0
    if (encounter.status === 'open') return 1
    return 2
  }

  const patientQueue = useMemo(() => {
    const list = encountersQuery.data ?? []
    const term = nameSearch.trim().toLowerCase()
    return list
      .filter((encounter) => {
        if (!term) return true
        const patient = encounter.patient
        const haystack = [
          patientDisplayName(patient, locale),
          patient?.full_name_ar,
          patient?.full_name_en,
          patient?.mrn,
          patient?.phone,
          patient?.alt_phone,
          patient?.national_id,
          encounter.encounter_number,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return haystack.includes(term)
      })
      .sort((a, b) => {
        const rank = statusRank(a) - statusRank(b)
        if (rank !== 0) return rank
        return a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : 0
      })
  }, [encountersQuery.data, nameSearch, locale])

  const selected = useMemo(
    () => patientQueue.find((encounter) => encounter.id === selectedId) ?? null,
    [patientQueue, selectedId],
  )

  const servicesQuery = useQuery({
    queryKey: ['encounters', 'services', selectedId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<EncounterServiceItem[]>>(`/encounters/${selectedId}/services`, {
        params: { current: 1 },
      })
      return data.data
    },
    enabled: Boolean(selectedId),
  })

  const staff = meta?.doctors ?? []
  const doctors = staff.filter((member) => member.staff_type !== 'nurse')
  const nurses = staff.filter((member) => member.staff_type === 'nurse')

  const createMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<Encounter>>('/encounters', {
        patient_id: selectedPatient?.id,
        branch_id: Number(form.branch_id),
        department_id: Number(form.department_id),
        doctor_id: form.doctor_id ? Number(form.doctor_id) : null,
        type: form.type,
        chief_complaint: form.chief_complaint || null,
      })
      return data.data
    },
    onSuccess: (encounter) => {
      toast.success(t('encounters.encounterStarted'))
      void queryClient.invalidateQueries({ queryKey: ['encounters'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      setCreateOpen(false)
      const next = new URLSearchParams(searchParams)
      next.delete('new')
      next.delete('patient_id')
      setSearchParams(next, { replace: true })
      navigate(`/encounters/${encounter.id}`)
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const startExamMutation = useMutation({
    mutationFn: async (encounter: Encounter) => {
      if (encounter.status === 'open') {
        // The backend also moves the linked queue ticket into service so the
        // waiting screen announces the patient in Arabic.
        await api.patch(`/encounters/${encounter.id}`, { status: 'in_progress' })
      }
      return encounter
    },
    onSuccess: (encounter) => {
      toast.success(t('clinic.startExamSuccess'))
      void queryClient.invalidateQueries({ queryKey: ['encounters'] })
      void queryClient.invalidateQueries({ queryKey: ['queues'] })
      void queryClient.invalidateQueries({ queryKey: ['queue-board'] })
      void queryClient.invalidateQueries({ queryKey: ['public-queue'] })
      navigate(`/encounters/${encounter.id}`)
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const assignMutation = useMutation({
    mutationFn: async (item: EncounterServiceItem) => {
      const draft = serviceDrafts[item.id] ?? { doctor_id: '', nurse_ids: [] }
      await api.patch(`/encounters/${selectedId}/services/${item.id}`, {
        doctor_id: draft.doctor_id ? Number(draft.doctor_id) : null,
        nurse_ids: draft.nurse_ids.map(Number),
      })
    },
    onSuccess: () => {
      toast.success(t('clinic.assignmentSaved'))
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'services', selectedId] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const closeCreate = () => {
    setCreateOpen(false)
    const next = new URLSearchParams(searchParams)
    next.delete('new')
    next.delete('patient_id')
    setSearchParams(next, { replace: true })
  }

  const departments = useMemo(() => {
    if (!meta) return []
    return form.branch_id
      ? meta.departments.filter((department) => department.branch_id === Number(form.branch_id))
      : meta.departments
  }, [meta, form.branch_id])

  const onDuty = onDutyQuery.data
  const doctorNames = onDuty?.doctor_names ?? []
  const nurseNames = onDuty?.nurse_names ?? []

  const draftFor = (item: EncounterServiceItem) =>
    serviceDrafts[item.id] ?? {
      doctor_id: item.doctor_id ? String(item.doctor_id) : '',
      nurse_ids: (item.nurse_ids ?? []).map(String),
    }

  const setDraft = (item: EncounterServiceItem, patch: Partial<{ doctor_id: string; nurse_ids: string[] }>) => {
    setServiceDrafts((current) => ({
      ...current,
      [item.id]: { ...draftFor(item), ...patch },
    }))
  }

  const periodLabel = (value: Period) => {
    const labels: Record<Period, string> = {
      today: t('clinic.periodToday'),
      yesterday: t('clinic.periodYesterday'),
      week: t('clinic.periodWeek'),
      month: t('clinic.periodMonth'),
      all: t('clinic.periodAll'),
      custom: t('clinic.periodCustom'),
    }
    return labels[value]
  }

  if (encountersQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-ink-muted">
        <Stethoscope className="h-5 w-5 animate-spin text-scarlet-700" />
        {t('common.loading')}
      </div>
    )
  }

  return (
    <div>
      <PageHeader title={t('clinic.title')} subtitle={t('clinic.subtitle')} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card flex items-start gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-scarlet-50 text-scarlet-700">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.myDepartment')}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{ownDepartment ? nameOf(ownDepartment, locale) : '—'}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{t('clinic.department')}: {ownDepartment?.code ?? '—'}</p>
          </div>
        </div>
        <div className="card flex items-start gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-scarlet-50 text-scarlet-700">
            <UserRound className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.doctorOnDuty')}</p>
            <p className="mt-0.5 truncate text-sm font-bold text-ink">
              {doctorNames.length ? doctorNames.join(' · ') : t('clinic.noneOnDuty')}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {t('clinic.shift')}: {onDuty?.shift?.shift_number ?? '—'}
            </p>
          </div>
        </div>
        <div className="card flex items-start gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-scarlet-50 text-scarlet-700">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.nursesOnDuty')}</p>
            <p className="mt-0.5 line-clamp-2 text-sm font-bold text-ink">
              {nurseNames.length ? nurseNames.join(' · ') : t('clinic.noneOnDuty')}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{t('clinic.onDuty')}</p>
          </div>
        </div>
        <div className="card flex items-start gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-scarlet-50 text-scarlet-700">
            <Clock3 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.waitingPatients')}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{patientQueue.length}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{t('clinic.patientList')}</p>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div className="card overflow-hidden">
          <div className="space-y-3 border-b border-line px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-scarlet-700" />
                <h2 className="text-sm font-bold text-ink">{t('clinic.patientList')}</h2>
              </div>
              <Badge tone="neutral">{patientQueue.length}</Badge>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
              <Input
                value={nameSearch}
                onChange={(event) => setNameSearch(event.target.value)}
                placeholder={t('clinic.searchPatient')}
                className="ps-9 pe-9"
                autoComplete="off"
                autoFocus
              />
              {nameSearch ? (
                <button
                  type="button"
                  onClick={() => setNameSearch('')}
                  className="absolute end-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-ink-subtle transition hover:bg-surface-sunken hover:text-ink"
                  aria-label={t('common.clear')}
                  title={t('common.clear')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            {nameSearch ? (
              <p className="text-[11px] font-medium text-ink-subtle">
                {t('clinic.filterResults', { count: patientQueue.length })}
              </p>
            ) : null}
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 shrink-0 text-ink-subtle" />
              <Select
                value={period}
                onChange={(event) => setPeriod(event.target.value as Period)}
                className="h-9 flex-1"
                aria-label={t('clinic.period')}
              >
                {(['today', 'yesterday', 'week', 'month', 'all', 'custom'] as Period[]).map((value) => (
                  <option key={value} value={value}>{periodLabel(value)}</option>
                ))}
              </Select>
            </div>
            {period === 'custom' ? (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                  className="h-9 w-full"
                  aria-label={t('clinic.dateFrom')}
                />
                <span className="text-xs text-ink-subtle">—</span>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                  className="h-9 w-full"
                  aria-label={t('clinic.dateTo')}
                />
              </div>
            ) : null}
          </div>

          <div className="max-h-[calc(100vh-14rem)] space-y-2 overflow-y-auto p-3">
            {patientQueue.length ? (
              patientQueue.map((encounter) => {
                const meta = statusMeta(encounter)
                const isSelected = selectedId === encounter.id
                return (
                  <div
                    key={encounter.id}
                    className={cn(
                      'w-full rounded-xl border p-3 text-start transition',
                      meta.card,
                      isSelected && 'ring-2 ring-scarlet-300 ring-offset-1',
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedId(encounter.id)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-start"
                      >
                        <Avatar name={patientDisplayName(encounter.patient, locale)} size="sm" tone="neutral" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="flex min-w-0 items-center gap-1 truncate text-sm font-bold text-ink">
                              <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', meta.dot)} />
                              {patientDisplayName(encounter.patient, locale)}
                            </p>
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                            {encounter.patient?.mrn}
                            {encounter.patient?.age !== null && encounter.patient?.age !== undefined ? ` · ${encounter.patient.age} ${t('common.years')}` : ''}
                          </p>
                          <p className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-ink-subtle">
                            <span className="truncate">{timeOf(encounter.started_at)} · {encounter.doctor?.name ?? t('clinic.noneOnDuty')}</span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" />
                          </p>
                        </div>
                      </button>
                      {encounter.status !== 'completed' && !encounter.is_signed ? (
                        <button
                          type="button"
                          title={locale === 'ar' ? 'بدء الزيارة' : 'Start visit'}
                          aria-label={locale === 'ar' ? 'بدء الزيارة' : 'Start visit'}
                          onClick={(e) => { e.stopPropagation(); startExamMutation.mutate(encounter) }}
                          disabled={startExamMutation.isPending && startExamMutation.variables?.id === encounter.id}
                          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-scarlet-200 bg-white text-scarlet-700 shadow-sm transition hover:bg-scarlet-50 hover:text-scarlet-800 disabled:opacity-60"
                        >
                          <Headphones className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                )
              })
            ) : (
              <EmptyState icon={Stethoscope} title={t('clinic.noPatients')} className="py-10" />
            )}
          </div>
        </div>

        <div className="card overflow-hidden">
          {selected ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-scarlet-800 text-sm font-bold text-white">
                    {patientDisplayName(selected.patient, locale).charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-ink">{patientDisplayName(selected.patient, locale)}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {selected.patient?.mrn}
                      {selected.patient?.age !== null && selected.patient?.age !== undefined ? ` · ${selected.patient.age} ${t('common.years')}` : ''}
                      {selected.patient?.gender ? ` · ${locale === 'ar' ? (selected.patient.gender === 'female' ? 'أنثى' : 'ذكر') : (selected.patient.gender === 'female' ? 'Female' : 'Male')}` : ''}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone={statusMeta(selected).tone}>{statusMeta(selected).label}</Badge>
                      {selected.department ? <Badge tone="info">{nameOf(selected.department, locale)}</Badge> : null}
                      <Badge tone="neutral">{selected.encounter_number}</Badge>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selected.status === 'open' ? (
                    <Button
                      size="sm"
                      loading={startExamMutation.isPending && startExamMutation.variables?.id === selected.id}
                      onClick={() => startExamMutation.mutate(selected)}
                    >
                      <Headphones className="h-4 w-4" />
                      {t('clinic.startExam')}
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => navigate(`/encounters/${selected.id}`)}>
                      <FileText className="h-4 w-4" />
                      {t('clinic.openFile')}
                    </Button>
                  )}
                  {selected.status === 'completed' ? (
                    <Badge tone="success" dot><CheckCircle2 className="h-3 w-3" />{t('clinic.statusVisited')}</Badge>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-muted/30 px-5 py-3">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-scarlet-700" />
                  <h3 className="text-sm font-bold text-ink">{t('clinic.requiredServices')}</h3>
                </div>
                {servicesQuery.isLoading ? <span className="text-[11px] text-ink-subtle">{t('common.loading')}</span> : null}
              </div>

              <div className="max-h-[calc(100vh-28rem)] space-y-2 overflow-y-auto p-4">
                {(servicesQuery.data ?? []).length ? (
                  (servicesQuery.data ?? []).map((item) => {
                    const draft = draftFor(item)
                    const quantity = item.quantity && item.quantity > 1 ? item.quantity : 1
                    const assignMode = assignOpen[item.id] ?? null
                    return (
                      <div key={item.id} className="rounded-xl border border-line bg-surface p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Badge tone={item.kind === 'service' ? 'scarlet' : item.kind === 'lab' ? 'warning' : 'info'}>
                              {t(`encounters.requestKind.${item.kind}`)}
                            </Badge>
                            <p className="truncate text-sm font-semibold text-ink">
                              {locale === 'ar' ? item.name_ar : item.name_en || item.name_ar}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                            {quantity > 1 ? <Badge tone="neutral">×{quantity}</Badge> : null}
                            <span>{item.price}</span>
                            <Badge tone={item.is_paid ? 'success' : 'neutral'}>{item.is_paid ? t('clinic.paid') : t('clinic.unpaid')}</Badge>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                          <span className="inline-flex items-center gap-1">
                            {t('encounters.doctor')}: <span className="font-semibold text-ink">{item.doctor_name ?? '—'}</span>
                            <button
                              type="button"
                              title={t('encounters.assignDoctor')}
                              aria-label={t('encounters.assignDoctor')}
                              onClick={() => setAssignOpen((c) => ({ ...c, [item.id]: c[item.id] === 'doctor' ? null : 'doctor' }))}
                              className={cn(
                                'rounded-md p-1 transition',
                                assignMode === 'doctor' ? 'bg-scarlet-100 text-scarlet-700' : 'text-ink-subtle hover:bg-scarlet-50 hover:text-scarlet-700',
                              )}
                            >
                              <Stethoscope className="h-3.5 w-3.5" />
                            </button>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {t('encounters.selectNurses')}: <span className="font-semibold text-ink">{item.nurse_names?.length ? item.nurse_names.join(' · ') : '—'}</span>
                            <button
                              type="button"
                              title={t('encounters.assignNurse')}
                              aria-label={t('encounters.assignNurse')}
                              onClick={() => setAssignOpen((c) => ({ ...c, [item.id]: c[item.id] === 'nurse' ? null : 'nurse' }))}
                              className={cn(
                                'rounded-md p-1 transition',
                                assignMode === 'nurse' ? 'bg-scarlet-100 text-scarlet-700' : 'text-ink-subtle hover:bg-scarlet-50 hover:text-scarlet-700',
                              )}
                            >
                              <Users className="h-3.5 w-3.5" />
                            </button>
                          </span>
                          {item.receipt_number ? <span>{t('encounters.callReceipt')}: <span className="font-semibold text-ink">{item.receipt_number}</span></span> : null}
                        </div>
                        {assignMode ? (
                          <div className="mt-2.5 flex flex-col gap-2 border-t border-line pt-2.5 sm:flex-row sm:items-end">
                            {assignMode === 'doctor' ? (
                              <Field label={t('encounters.assignedDoctor')} className="flex-1">
                                <Select value={draft.doctor_id} onChange={(event) => setDraft(item, { doctor_id: event.target.value })}>
                                  <option value="">{t('clinic.selectDoctor')}</option>
                                  {doctors.map((doctor) => (
                                    <option key={doctor.id} value={doctor.id}>
                                      {doctor.name}{doctor.department ? ` — ${nameOf(doctor.department, locale)}` : ''}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                            ) : (
                              <Field label={t('encounters.assignedNurses')} className="flex-1">
                                <select
                                  multiple
                                  value={draft.nurse_ids}
                                  onChange={(event) => setDraft(item, { nurse_ids: Array.from(event.target.selectedOptions, (option) => option.value) })}
                                  className="min-h-[2.5rem] w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-scarlet-500 focus:outline-none focus:ring-2 focus:ring-scarlet-500/20"
                                >
                                  {nurses.map((nurse) => (
                                    <option key={nurse.id} value={nurse.id}>
                                      {nurse.name}{nurse.department ? ` — ${nameOf(nurse.department, locale)}` : ''}
                                    </option>
                                  ))}
                                </select>
                              </Field>
                            )}
                            <Button
                              size="sm"
                              loading={assignMutation.isPending && assignMutation.variables?.id === item.id}
                              onClick={() => assignMutation.mutate(item)}
                            >
                              {t('common.save')}
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    )
                  })
                ) : (
                  <EmptyState icon={FileText} title={t('clinic.noRequiredServices')} className="py-10" />
                )}
              </div>
            </>
          ) : (
            <EmptyState
              icon={UserRound}
              title={t('clinic.selectPatientTitle')}
              description={t('clinic.selectPatientHint')}
              className="py-24"
            />
          )}
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={closeCreate}
        title={t('encounters.startEncounter')}
        description={t('encounters.subtitle')}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={closeCreate}>{t('common.cancel')}</Button>
            <Button
              loading={createMutation.isPending}
              disabled={!selectedPatient || !form.branch_id || !form.department_id}
              onClick={() => createMutation.mutate()}
            >
              <Stethoscope className="h-4 w-4" />
              {t('encounters.startEncounter')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label={t('encounters.patient')} required>
            <PatientPicker value={selectedPatient} onChange={(patient) => setForm({ ...form, patient })} autoFocus />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('common.branch')} required>
              <Select
                value={form.branch_id}
                onChange={(event) => setForm({ ...form, branch_id: event.target.value, department_id: '', doctor_id: '' })}
              >
                <option value="">{t('common.branch')}</option>
                {(meta?.branches ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>{nameOf(branch, locale)}</option>
                ))}
              </Select>
            </Field>
            <Field label={t('encounters.department')} required>
              <Select
                value={form.department_id}
                onChange={(event) => setForm({ ...form, department_id: event.target.value, doctor_id: '' })}
              >
                <option value="">{t('appointments.selectDepartment')}</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>{nameOf(department, locale)}</option>
                ))}
              </Select>
            </Field>
            <Field label={t('encounters.doctor')}>
              <Select value={form.doctor_id} onChange={(event) => setForm({ ...form, doctor_id: event.target.value })}>
                <option value="">{t('appointments.selectDoctor')}</option>
                {doctors.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>{doctor.name}</option>
                ))}
              </Select>
            </Field>
            <Field label={t('appointments.type')}>
              <Select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                <option value="outpatient">{locale === 'ar' ? 'عيادة خارجية' : 'Outpatient'}</option>
                <option value="emergency">{locale === 'ar' ? 'طوارئ' : 'Emergency'}</option>
                <option value="inpatient">{locale === 'ar' ? 'تنويم' : 'Inpatient'}</option>
                <option value="surgery">{locale === 'ar' ? 'جراحة' : 'Surgery'}</option>
                <option value="icu">{locale === 'ar' ? 'عناية مركزة' : 'ICU'}</option>
                <option value="dental">{locale === 'ar' ? 'أسنان' : 'Dental'}</option>
              </Select>
            </Field>
          </div>
          <Field label={t('encounters.chiefComplaint')}>
            <Textarea
              rows={2}
              value={form.chief_complaint}
              onChange={(event) => setForm({ ...form, chief_complaint: event.target.value })}
            />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
