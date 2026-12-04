import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Search,
  Stethoscope,
  UserRound,
  Users,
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

function firstOfMonth() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
}

function today() {
  return new Date().toISOString().slice(0, 10)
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
  const [dateFrom, setDateFrom] = useState(firstOfMonth)
  const [dateTo, setDateTo] = useState(today)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [serviceDrafts, setServiceDrafts] = useState<Record<number, { doctor_id: string; nurse_ids: string[] }>>({})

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
  })

  const encountersQuery = useQuery({
    queryKey: ['encounters', 'clinic', branchId, departmentId, dateFrom, dateTo, nameSearch],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Encounter[]>>('/encounters', {
        params: {
          department_id: departmentId,
          open: 1,
          per_page: 100,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          search: nameSearch.trim() || undefined,
          ...(branchId ? { branch_id: branchId } : {}),
        },
      })
      return data.data
    },
    enabled: Boolean(branchId && departmentId),
  })

  const patientQueue = useMemo(() => {
    const list = encountersQuery.data ?? []
    const term = nameSearch.trim().toLowerCase()
    return list
      .filter((encounter) => !encounter.doctor_id || encounter.doctor_id === user?.id)
      .filter((encounter) => {
        if (!term) return true
        const name = patientDisplayName(encounter.patient, locale).toLowerCase()
        return name.includes(term) || (encounter.patient?.mrn ?? '').toLowerCase().includes(term)
      })
      .sort((a, b) => (a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : 0))
  }, [encountersQuery.data, user?.id, nameSearch, locale])

  const servicesQuery = useQuery({
    queryKey: ['encounters', 'services', expandedId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<EncounterServiceItem[]>>(`/encounters/${expandedId}/services`)
      return data.data
    },
    enabled: Boolean(expandedId),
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
      await api.patch(`/encounters/${encounter.id}`, { status: 'in_progress' })
      return encounter
    },
    onSuccess: (encounter) => {
      toast.success(t('clinic.startExamSuccess'))
      void queryClient.invalidateQueries({ queryKey: ['encounters'] })
      navigate(`/encounters/${encounter.id}`)
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const assignMutation = useMutation({
    mutationFn: async (item: EncounterServiceItem) => {
      const draft = serviceDrafts[item.id] ?? { doctor_id: '', nurse_ids: [] }
      await api.patch(`/encounters/${expandedId}/services/${item.id}`, {
        doctor_id: draft.doctor_id ? Number(draft.doctor_id) : null,
        nurse_ids: draft.nurse_ids.map(Number),
      })
    },
    onSuccess: () => {
      toast.success(t('clinic.assignmentSaved'))
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'services', expandedId] })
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
            <Stethoscope className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.waitingPatients')}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{patientQueue.length}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{t('clinic.patientList')}</p>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-scarlet-700" />
            <h2 className="text-sm font-bold text-ink">{t('clinic.patientList')}</h2>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
              <Input
                value={nameSearch}
                onChange={(event) => setNameSearch(event.target.value)}
                placeholder={t('clinic.searchPatient')}
                className="ps-9 sm:w-56"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarRange className="h-4 w-4 text-ink-subtle" />
              <Input
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                className="w-36"
                aria-label={t('clinic.dateFrom')}
              />
              <span className="text-xs text-ink-subtle">—</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                className="w-36"
                aria-label={t('clinic.dateTo')}
              />
            </div>
          </div>
        </div>
        <div className="divide-y divide-line">
          {patientQueue.length ? (
            patientQueue.map((encounter) => {
              const expanded = expandedId === encounter.id
              const services = expanded ? servicesQuery.data ?? [] : []

              return (
                <div key={encounter.id}>
                  <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                      onClick={() => setExpandedId(expanded ? null : encounter.id)}
                    >
                      <Avatar name={patientDisplayName(encounter.patient, locale)} size="sm" tone="neutral" />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 truncate text-sm font-bold text-ink">
                          {patientDisplayName(encounter.patient, locale)}
                          {expanded ? <ChevronUp className="h-3.5 w-3.5 text-ink-subtle" /> : <ChevronDown className="h-3.5 w-3.5 text-ink-subtle" />}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {encounter.patient?.mrn} · {encounter.patient?.age ?? ''} {t('common.years')}
                          {encounter.patient?.gender ? ` · ${locale === 'ar' ? (encounter.patient.gender === 'female' ? 'أنثى' : 'ذكر') : (encounter.patient.gender === 'female' ? 'Female' : 'Male')}` : ''}
                        </p>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      {encounter.department ? <Badge tone="info">{nameOf(encounter.department, locale)}</Badge> : null}
                      <Button
                        variant="ghost"
                        size="icon"
                        title={t('clinic.startExam')}
                        onClick={() => startExamMutation.mutate(encounter)}
                        loading={startExamMutation.isPending && startExamMutation.variables?.id === encounter.id}
                      >
                        <Stethoscope className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {expanded ? (
                    <div className="border-t border-line bg-surface-muted/40 px-5 py-4">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-xs font-bold text-ink-muted">{t('clinic.requiredServices')}</p>
                        {servicesQuery.isLoading ? <span className="text-[11px] text-ink-subtle">{t('common.loading')}</span> : null}
                      </div>
                      {services.length ? (
                        <div className="space-y-2">
                          {services.map((item) => {
                            const draft = draftFor(item)
                            const needsAssignment = !item.doctor_id || !(item.nurse_ids?.length)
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
                                    <span>{item.price}</span>
                                    <Badge tone={item.is_paid ? 'success' : 'neutral'}>{item.is_paid ? t('clinic.paid') : t('clinic.unpaid')}</Badge>
                                  </div>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                                  <span>{t('encounters.doctor')}: <span className="font-semibold text-ink">{item.doctor_name ?? '—'}</span></span>
                                  <span>{t('clinic.nurseOnDuty')}: <span className="font-semibold text-ink">{item.nurse_names?.length ? item.nurse_names.join(' · ') : '—'}</span></span>
                                </div>
                                {needsAssignment ? (
                                  <div className="mt-2.5 flex flex-col gap-2 border-t border-line pt-2.5 sm:flex-row sm:items-end">
                                    <Field label={t('encounters.doctor')} className="flex-1">
                                      <Select
                                        value={draft.doctor_id}
                                        onChange={(event) => setDraft(item, { doctor_id: event.target.value })}
                                      >
                                        <option value="">{t('clinic.selectDoctor')}</option>
                                        {doctors.map((doctor) => (
                                          <option key={doctor.id} value={doctor.id}>
                                            {doctor.name}{doctor.department ? ` — ${nameOf(doctor.department, locale)}` : ''}
                                          </option>
                                        ))}
                                      </Select>
                                    </Field>
                                    <Field label={t('clinic.nurseOnDuty')} className="flex-1">
                                      <Select
                                        value={draft.nurse_ids[0] ?? ''}
                                        onChange={(event) => setDraft(item, { nurse_ids: event.target.value ? [event.target.value] : [] })}
                                      >
                                        <option value="">{t('clinic.selectNurse')}</option>
                                        {nurses.map((nurse) => (
                                          <option key={nurse.id} value={nurse.id}>
                                            {nurse.name}{nurse.department ? ` — ${nameOf(nurse.department, locale)}` : ''}
                                          </option>
                                        ))}
                                      </Select>
                                    </Field>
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
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-ink-subtle">{t('clinic.noRequiredServices')}</p>
                      )}
                    </div>
                  ) : null}
                </div>
              )
            })
          ) : (
            <EmptyState icon={Stethoscope} title={t('clinic.noPatients')} />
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
                {(meta?.doctors ?? []).map((doctor) => (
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
