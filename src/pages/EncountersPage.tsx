import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Plus, Stethoscope } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader, EmptyState } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Field, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { PatientPicker } from '@/components/patients/PatientPicker'
import { api, parseApiError } from '@/lib/api'
import type { ApiEnvelope, Encounter, Patient, PatientDetail, ReceptionDepartment, ReceptionShiftSummary } from '@/lib/types'
import { formatDateTime, nameOf, patientDisplayName } from '@/lib/format'
import { useLocale } from '@/hooks/useLocale'
import { useAuthStore } from '@/stores/auth'
import { useMeta, usePermission, useAnyPermission } from '@/hooks/useMeta'

interface EncounterForm {
  patient: Patient | null
  branch_id: string
  department_id: string
  doctor_id: string
  type: string
  chief_complaint: string
}

export function EncountersPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const user = useAuthStore((state) => state.user)
  const { data: meta } = useMeta()
  const canCreate = usePermission('encounters.create')
  const canViewReception = useAnyPermission(['reception.view', 'reception.manage'])

  const [createOpen, setCreateOpen] = useState(searchParams.get('new') === '1')
  const [form, setForm] = useState<EncounterForm>(() => ({
    patient: null,
    branch_id: user?.branch_id ? String(user.branch_id) : '',
    department_id: user?.department_id ? String(user.department_id) : '',
    doctor_id: '',
    type: 'outpatient',
    chief_complaint: '',
  }))

  const initialPatientId = searchParams.get('patient_id') ? Number(searchParams.get('patient_id')) : null

  const { data: initialPatient } = useQuery({
    queryKey: ['patient', initialPatientId, 'encounter-summary'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PatientDetail>>(`/patients/${initialPatientId}`)
      return data.data.patient
    },
    enabled: Boolean(initialPatientId) && createOpen && !form.patient,
  })

  useEffect(() => {
    if (initialPatient && !form.patient) {
      setForm((current) => ({ ...current, patient: initialPatient }))
    }
  }, [initialPatient, form.patient])

  const branchId = Number(user?.branch_id ?? 0) || undefined
  const departmentId = user?.department_id ? Number(user.department_id) : undefined

  const ownDepartment = useMemo(() => {
    const list = meta?.departments ?? []
    if (!departmentId) return null
    return list.find((department) => department.id === departmentId) ?? null
  }, [meta, departmentId])

  const { data: shiftSummary } = useQuery({
    queryKey: ['reception', 'shifts', 'current'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionShiftSummary>>('/reception/shifts/current')
      return data.data
    },
    enabled: canViewReception,
  })

  const { data: departmentsView } = useQuery({
    queryKey: ['reception', 'departments'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionDepartment[]>>('/reception/departments')
      return data.data
    },
    enabled: canViewReception,
  })

  const openDepartment = useMemo(() => {
    if (!departmentsView) return null
    const mine = departmentsView.find((department) => department.id === departmentId)
    if (mine?.is_open) return mine
    return departmentsView.find((department) => department.is_open) ?? null
  }, [departmentsView, departmentId])

  const { data: encounters, isLoading: encountersLoading } = useQuery({
    queryKey: ['encounters', 'clinic', branchId, departmentId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Encounter[]>>('/encounters', {
        params: {
          department_id: departmentId,
          open: 1,
          per_page: 50,
          ...(branchId ? { branch_id: branchId } : {}),
        },
      })
      return data.data
    },
    enabled: Boolean(branchId && departmentId),
  })

  const patientQueue = useMemo(() => {
    const list = encounters ?? []
    const visible = list.filter((encounter) => !encounter.doctor_id || encounter.doctor_id === user?.id)
    return [...visible].sort((a, b) => (a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : 0))
  }, [encounters, user?.id])

  const createMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<Encounter>>('/encounters', {
        patient_id: form.patient?.id,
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
      const { data } = await api.post<ApiEnvelope<Encounter>>('/encounters', {
        patient_id: encounter.patient_id,
        branch_id: Number(encounter.branch_id),
        department_id: Number(encounter.department_id),
        doctor_id: user?.id,
        type: 'outpatient',
        chief_complaint: encounter.chief_complaint,
      })
      return data.data
    },
    onSuccess: (encounter) => {
      toast.success(t('encounters.startEncounter'))
      void queryClient.invalidateQueries({ queryKey: ['encounters'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      navigate(`/encounters/${encounter.id}`)
    },
    onError: (error) => toast.error(parseApiError(error).message || t('encounters.encounterStarted')),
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

  if (encountersLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-ink-muted">
        <Stethoscope className="h-5 w-5 animate-spin text-scarlet-700" />
        {t('common.loading')}
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={t('clinic.title')}
        subtitle={t('clinic.subtitle')}
        actions={
          canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              {t('encounters.startEncounter')}
            </Button>
          ) : null
        }
      />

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
            <Stethoscope className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.currentShift')}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{shiftSummary?.shift?.shift_number ?? '—'}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{shiftSummary?.shift?.opened_at ? formatDateTime(shiftSummary.shift.opened_at, locale) : ''}</p>
          </div>
        </div>
        <div className="card flex items-start gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-scarlet-50 text-scarlet-700">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.doctorOnDuty')}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">
              {shiftSummary?.open_departments?.find((session) => session.department_id === departmentId)?.doctor_name ?? openDepartment?.doctor_name ?? '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {t('clinic.nurseOnDuty')}: {shiftSummary?.open_departments?.find((session) => session.department_id === departmentId)?.nurse_name ?? openDepartment?.nurse_name ?? '—'}
            </p>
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

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('clinic.patientList')}</h2>
            </div>
          </div>
          <div className="divide-y divide-line">
            {patientQueue.length ? (
              patientQueue.map((encounter) => (
                <div
                  key={encounter.id}
                  className="flex cursor-pointer items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-surface-muted/40"
                  onClick={() => navigate(`/encounters/${encounter.id}`)}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={patientDisplayName(encounter.patient, locale)} size="sm" tone="neutral" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">{patientDisplayName(encounter.patient, locale)}</p>
                      <p className="text-[11px] text-ink-muted">
                        {encounter.patient?.mrn} · {encounter.patient?.age ?? ''} {t('common.years')}
                        {encounter.patient?.gender ? ` · ${locale === 'ar' ? (encounter.patient.gender === 'female' ? 'أنثى' : 'ذكر') : (encounter.patient.gender === 'female' ? 'Female' : 'Male')}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {encounter.department ? <Badge tone="info">{nameOf(encounter.department, locale)}</Badge> : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      title={t('encounters.startEncounter')}
                      onClick={(event) => {
                        event.stopPropagation()
                        startExamMutation.mutate(encounter)
                      }}
                      loading={startExamMutation.isPending}
                    >
                      <Stethoscope className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState icon={Stethoscope} title={t('clinic.noPatients')} />
            )}
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-bold text-ink">{t('clinic.currentShift')}</h2>
          </div>
          <div className="space-y-3 p-5">
            {shiftSummary ? (
              <>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-surface-muted/50 p-2.5">
                    <p className="text-[10px] font-semibold text-ink-subtle">{t('clinic.shift')}</p>
                    <p className="mt-0.5 font-bold text-ink">{shiftSummary.shift.shift_number}</p>
                  </div>
                  <div className="rounded-lg bg-surface-muted/50 p-2.5">
                    <p className="text-[10px] font-semibold text-ink-subtle">{t('encounters.status')}</p>
                    <p className="mt-0.5 font-bold text-ink">{shiftSummary.shift.status}</p>
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-[11px] font-bold text-ink-muted">{t('clinic.openDepartments')}</p>
                  {shiftSummary.open_departments?.length ? (
                    <div className="space-y-2">
                      {shiftSummary.open_departments.map((session) => (
                        <div key={session.id} className="rounded-lg bg-surface-muted/50 p-2.5">
                          <p className="text-xs font-bold text-ink">
                            {session.doctor_name ?? '—'} · {session.nurse_name ?? '—'}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-subtle">{locale === 'ar' ? 'لا توجد أقسام مفتوحة' : 'No open departments'}</p>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-ink-muted">{locale === 'ar' ? 'لا يوجد مناوب حالي' : 'No current shift'}</p>
            )}
          </div>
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
              disabled={!form.patient || !form.branch_id || !form.department_id}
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
            <PatientPicker value={form.patient} onChange={(patient) => setForm({ ...form, patient })} autoFocus />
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
