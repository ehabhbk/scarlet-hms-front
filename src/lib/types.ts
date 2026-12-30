export type Locale = 'ar' | 'en'
export type Theme = 'light' | 'dark' | 'system'
export type Gender = 'male' | 'female' | 'other'

export interface ApiMeta {
  pagination?: {
    current_page: number
    per_page: number
    total: number
    last_page: number
    from: number | null
    to: number | null
  }
  request_id?: string
}

export interface ApiEnvelope<T> {
  success: boolean
  message: string
  data: T
  meta?: ApiMeta
  errors?: Record<string, unknown>
  code?: string
}

export interface Branch {
  id: number
  code: string
  name_ar: string
  name_en: string
  name: string
  type: string
  phone?: string | null
  email?: string | null
  address?: string | null
  city?: string | null
  timezone?: string
  is_active: boolean
}

export interface Department {
  id: number
  branch_id: number
  parent_id?: number | null
  code: string
  name_ar: string
  name_en: string
  name: string
  type: string
  location?: string | null
  phone?: string | null
  sort_order?: number
  is_active: boolean
}

export interface Role {
  id: number
  name: string
  name_ar: string
  name_en: string
  display_name?: string
  description?: string | null
  is_system: boolean
  permissions?: Permission[]
  permissions_count?: number
  users_count?: number
}

export interface Permission {
  id: number
  name: string
  module: string
  name_ar: string
  name_en: string
}

export interface User {
  id: number
  name: string
  username: string
  email?: string | null
  phone?: string | null
  locale: Locale
  theme: Theme
  job_title?: string | null
  staff_type?: 'doctor' | 'nurse' | null
  specialty?: string | null
  salary_mode?: 'none' | 'fixed' | 'monthly' | null
  salary_account_id?: number | null
  salary_account?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en'> | null
  avatar_path?: string | null
  is_active: boolean
  last_login_at?: string | null
  branch_id?: number | null
  department_id?: number | null
  branch?: Branch | null
  department?: Department | null
  branches?: Branch[]
  roles: Pick<Role, 'id' | 'name' | 'name_ar' | 'name_en'>[]
  role_names: string[]
  permissions: string[]
  display_role?: string | null
  initials: string
}

export interface PatientAllergy {
  id: number
  patient_id: number
  allergen: string
  reaction?: string | null
  severity: 'mild' | 'moderate' | 'severe' | 'life_threatening'
  status: string
  recorded_by?: string | null
  created_at: string
}

export interface PatientCondition {
  id: number
  patient_id: number
  type: string
  code?: string | null
  name_ar: string
  name_en?: string | null
  diagnosed_on?: string | null
  status: string
  notes?: string | null
  recorded_by?: string | null
  created_at: string
}

export interface Patient {
  id: number
  mrn: string
  first_name_ar: string
  last_name_ar: string
  first_name_en?: string | null
  last_name_en?: string | null
  full_name_ar: string
  full_name_en: string
  display_name: string
  national_id?: string | null
  passport_number?: string | null
  gender: Gender
  date_of_birth: string
  age: number | null
  phone?: string | null
  alt_phone?: string | null
  email?: string | null
  marital_status?: string | null
  nationality?: string | null
  blood_type?: string | null
  address?: string | null
  city?: string | null
  emergency_contact_name?: string | null
  emergency_contact_phone?: string | null
  emergency_contact_relation?: string | null
  status: 'active' | 'inactive' | 'deceased' | 'merged'
  notes?: string | null
  registration_branch?: Branch | null
  allergies?: PatientAllergy[]
  conditions?: PatientCondition[]
  has_allergy_alert?: boolean
  appointments_count?: number
  encounters_count?: number
  last_visit_at?: string | null
  created_at: string
  updated_at: string
}

export interface PatientDetail {
  patient: Patient
  insurances?: PatientInsurance[]
  recent_encounters: Encounter[]
  upcoming_appointments: Appointment[]
}

export interface TimelineItem {
  id: string
  type: 'encounter' | 'appointment' | 'vitals' | 'diagnosis' | 'clinical_note' | 'allergy' | 'condition'
  at: string
  status: string
  title_ar: string
  title_en: string
  subtitle_ar?: string | null
  subtitle_en?: string | null
  reference_id: number
  meta?: Record<string, unknown>
}

export interface Appointment {
  id: number
  appointment_number: string
  patient_id: number
  patient?: Patient
  branch_id: number
  branch?: Branch
  department_id: number
  department?: Department
  doctor_id?: number | null
  doctor?: User | null
  scheduled_at: string
  scheduled_date: string
  scheduled_time: string
  duration_minutes: number
  type: string
  status: 'booked' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'
  reason?: string | null
  notes?: string | null
  checked_in_at?: string | null
  completed_at?: string | null
  cancelled_at?: string | null
  cancellation_reason?: string | null
  queue_ticket?: QueueTicket | null
  created_by?: number | null
  requested_by?: string | null
  created_at: string
}

export interface QueueTicket {
  id: number
  queue_date: string
  number: number
  prefix: string
  display_number: string
  status: 'waiting' | 'called' | 'in_progress' | 'completed' | 'skipped' | 'no_show'
  priority: 'normal' | 'urgent' | 'emergency'
  patient_id: number
  patient?: Patient
  branch_id: number
  department_id: number
  department?: Department
  doctor_id?: number | null
  doctor?: User | null
  appointment_id?: number | null
  encounter_id?: number | null
  encounter?: Encounter | null
  called_at?: string | null
  started_at?: string | null
  completed_at?: string | null
  skip_reason?: string | null
  waiting_since?: number | null
  created_at: string
}

export interface QueueBoard {
  date: string
  counts: Record<string, number>
  tickets: QueueTicket[]
}

export interface PublicQueueTicket {
  id?: number
  number: string
  status: string
  priority: string
  called_at?: string | null
  department_ar?: string
  department_en?: string
  doctor?: string
  patient_name?: string
  patient_name_ar?: string
  patient_name_en?: string
}

export interface PublicQueueBoard {
  date: string
  current: PublicQueueTicket | null
  called: PublicQueueTicket[]
  next: PublicQueueTicket[]
  waiting_count: number
}

export interface VitalSign {
  id: number
  patient_id: number
  encounter_id?: number | null
  temperature_c?: string | number | null
  heart_rate?: number | null
  respiratory_rate?: number | null
  systolic_bp?: number | null
  diastolic_bp?: number | null
  blood_pressure?: string | null
  oxygen_saturation?: number | null
  weight_kg?: string | number | null
  height_cm?: string | number | null
  bmi?: string | number | null
  pain_score?: number | null
  notes?: string | null
  recorded_by?: string | null
  recorded_at: string
  flags?: string[]
}

export interface PatientVital extends VitalSign {
  encounter_number?: string | null
  encounter_started_at?: string | null
}

export interface EncounterServiceItem {
  id: number
  visit_id: number
  receipt_number?: string | null
  kind: 'service' | 'lab' | 'radiology'
  code?: string | null
  name_ar: string
  name_en?: string | null
  price: number
  quantity?: number
  net_price?: number
  patient_amount?: number
  paid_amount?: number
  requested_by?: number | null
  doctor_id?: number | null
  doctor_name?: string | null
  nurse_id?: number | null
  nurse_ids?: number[]
  nurse_names?: string[]
  is_paid: boolean
}

export interface EncounterCatalogs {
  services: Array<Pick<Service, 'id' | 'code' | 'name_ar' | 'name_en' | 'category' | 'price'>>
  lab_tests: Array<Pick<LabTest, 'id' | 'code' | 'name_ar' | 'name_en' | 'category' | 'unit' | 'price'>>
  radiology_studies: Array<Pick<RadiologyStudy, 'id' | 'code' | 'name_ar' | 'name_en' | 'modality' | 'price'>>
}

export interface Diagnosis {
  id: number
  patient_id: number
  encounter_id?: number | null
  icd10_code?: string | null
  name_ar: string
  name_en?: string | null
  type: 'primary' | 'secondary'
  certainty: 'suspected' | 'confirmed' | 'rule_out'
  notes?: string | null
  diagnosed_by?: string | null
  created_at: string
}

export interface ClinicalNote {
  id: number
  patient_id: number
  encounter_id?: number | null
  type: string
  content: string
  status: 'draft' | 'signed' | 'amended'
  author?: string | null
  signed_at?: string | null
  is_signed: boolean
  created_at: string
}

export interface EncounterHistoryData {
  current_complaint?: string | null
  current_illness?: {
    pain_location?: string | null
    spread?: string | null
    accompanying_symptoms?: string | null
    repetition?: string | null
    aggravating_factors?: string | null
    relieving_factors?: string | null
    pain_extent?: string | null
  } | null
  previous_illness?: string | null
  surgical_history?: {
    chronic_diseases?: string | null
    previous_surgeries?: string | null
    previous_hospitalization?: string | null
    vaccinations?: string | null
  } | null
  drug_history?: string | null
  allergies?: string | null
  family_history?: string | null
  social_history?: string | null
}

export interface Encounter {
  id: number
  encounter_number: string
  patient_id: number
  patient?: Patient
  insurance?: { provider?: string | null; policy_number?: string | null; coverage_percent?: number | string | null } | null
  branch_id: number
  branch?: Branch
  department_id: number
  department?: Department
  doctor_id?: number | null
  doctor?: User | null
  nurse_id?: number | null
  nurse?: User | null
  appointment_id?: number | null
  appointment?: Appointment | null
  type: string
  status: 'open' | 'in_progress' | 'completed' | 'cancelled'
  started_at: string
  ended_at?: string | null
  chief_complaint?: string | null
  history?: string | null
  history_data?: EncounterHistoryData | null
  examination?: string | null
  examination_data?: Record<string, string | null> | null
  assessment?: string | null
  plan?: string | null
  disposition?: string | null
  is_signed: boolean
  signed_at?: string | null
  signed_by?: string | null
  vital_signs?: VitalSign[]
  diagnoses?: Diagnosis[]
  clinical_notes?: ClinicalNote[]
  created_at: string
  updated_at: string
}

export interface AuditLog {
  id: number
  user_id?: number | null
  user?: string | null
  event: string
  auditable_type?: string | null
  auditable_id?: number | null
  description?: string | null
  old_values?: Record<string, unknown> | null
  new_values?: Record<string, unknown> | null
  ip_address?: string | null
  user_agent?: string | null
  request_id?: string | null
  created_at: string
}

export interface Setting {
  id: number
  group: string
  key: string
  value: unknown
  type: string
  is_public: boolean
  updated_at?: string
}

export interface PaymentMethod {
  id: number
  code: string
  name_ar: string
  name_en?: string | null
  account_id: number
  account?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en' | 'type'> | null
  is_active: boolean
}

export interface PaymentMethodsBootstrap {
  payment_methods: PaymentMethod[]
  accounts: Array<Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en' | 'type' | 'is_active'>>
}

export interface OptionItem {
  value: string
  ar: string
  en: string
}

export interface MetaBootstrap {
  user: User
  branches: Branch[]
  departments: Department[]
  doctors: Array<{
    id: number
    name: string
    job_title?: string | null
    staff_type?: 'doctor' | 'nurse' | null
    specialty?: string | null
    salary_mode?: 'none' | 'fixed' | 'monthly' | null
    salary_account_id?: number | null
    salary_account?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en'> | null
    branch_id?: number | null
    department_id?: number | null
    branch?: Pick<Branch, 'id' | 'name_ar' | 'name_en'> | null
    department?: Pick<Department, 'id' | 'name_ar' | 'name_en'> | null
  }>
  roles: Role[]
  permissions: Permission[]
  settings: Setting[]
  options: Record<string, OptionItem[] | string[]>
}

export interface PublicMeta {
  brand: {
    name: string
    name_ar: string
    legal_name: string
    tagline_ar: string
    tagline_en: string
    logo_url?: string | null
    palette: Record<string, string>
  }
  branches: Branch[]
  departments: Department[]
  settings: Setting[]
  options: Record<string, OptionItem[] | string[]>
}

export interface DashboardSummary {
  generated_at: string
  branch_id: number | null
  stats: {
    total_patients: number
    new_patients_today: number
    appointments_today: number
    checked_in_today: number
    completed_appointments: number
    waiting_now: number
    called_now: number
    in_consultation: number
    open_encounters: number
    my_appointments_today: number
  }
  queue_counts: Record<string, number>
  appointment_counts: Record<string, number>
  recent_patients: Patient[]
  today_appointments: Appointment[]
  weekly_registrations: Array<{ date: string; label: string; count: number }>
  department_load: Array<{ department_id: number; name_ar: string; name_en: string; count: number }>
}

export interface LoginResponse {
  token: string
  token_type: string
  user: User
}

export interface AppointmentSummary {
  date: string
  total: number
  counts: Record<string, number>
}


// Enterprise modules — Pharmacy
export interface Medication {
  id: number
  code: string
  name_ar: string
  name_en?: string | null
  generic_name?: string | null
  form?: string | null
  strength?: string | null
  unit?: string | null
  unit_price: number
  stock_quantity: number
  reorder_level: number
  is_active: boolean
  barcode?: string | null
  brand_name?: string | null
  scientific_name?: string | null
  category?: string | null
  drug_class?: string | null
  active_ingredient?: string | null
  dosage_form?: string | null
  manufacturer?: string | null
  origin_country?: string | null
  purchase_unit?: string | null
  sale_unit?: string | null
  conversion_factor?: number
  purchase_price?: number
  sale_price?: number
  effective_sale_price?: number
  min_stock?: number
  max_stock?: number
  rack_location?: string | null
  item_type?: 'drug' | 'supply'
  status?: 'active' | 'inactive' | 'discontinued'
  notes?: string | null
  batches_count?: number
}

export interface PrescriptionItem {
  id: number
  prescription_id: number
  medication_id: number
  medication?: Medication
  dosage?: string | null
  frequency?: string | null
  duration?: string | null
  quantity: number
  instructions?: string | null
  dispensed_quantity: number
  remaining_quantity: number
  status: 'pending' | 'partial' | 'dispensed' | 'cancelled' | 'unavailable'
  unit_price?: number | null
  dispense_notes?: string | null
}

export interface Dispense {
  id: number
  prescription_id: number
  prescription_item_id?: number | null
  medication_id: number
  medication?: Medication
  quantity: number
  unit_price: number
  total_price: number
  dispensed_by?: number | null
  dispensed_at?: string | null
}

export interface InsuranceProviderRef {
  id: number
  name: string
}

export interface Prescription {
  id: number
  prescription_number: string
  patient_id: number
  patient?: Patient
  encounter_id?: number | null
  appointment_id?: number | null
  branch_id: number
  branch?: Branch
  doctor_id?: number | null
  doctor?: User | null
  status: 'pending' | 'partially_dispensed' | 'dispensed' | 'cancelled'
  source?: 'clinic' | 'external'
  sent_to_pharmacy_at?: string | null
  pharmacist_notes?: string | null
  insurance_provider_id?: number | null
  insurance_provider?: InsuranceProviderRef | null
  notes?: string | null
  prescribed_at?: string | null
  dispensed_at?: string | null
  dispensed_by?: number | null
  items?: PrescriptionItem[]
  dispenses?: Dispense[]
  sales?: PharmacySale[]
  created_at: string
}

export interface PharmacyWarehouse {
  id: number
  branch_id: number
  code: string
  name_ar: string
  name_en?: string | null
  is_default: boolean
  is_active: boolean
}

export interface MedicationBatch {
  id: number
  medication_id: number
  warehouse_id: number
  medication?: Medication
  warehouse?: PharmacyWarehouse
  batch_number: string
  manufactured_at?: string | null
  expires_at?: string | null
  purchase_price: number
  sale_price: number
  quantity_on_hand: number
  quantity_reserved: number
  available_quantity: number
  is_expired: boolean
  is_active: boolean
}

export interface StockMovement {
  id: number
  branch_id: number
  warehouse_id?: number | null
  medication_id: number
  medication_batch_id?: number | null
  medication?: Medication
  batch?: MedicationBatch
  warehouse?: PharmacyWarehouse
  movement_type: string
  quantity: number
  unit_cost: number
  unit_price: number
  reference_type?: string | null
  reference_id?: number | null
  notes?: string | null
  performed_by?: number | null
  performer?: User
  occurred_at: string
}

export interface Supplier {
  id: number
  code: string
  name: string
  contact_person?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  tax_number?: string | null
  opening_balance: number
  is_active: boolean
  notes?: string | null
}

export interface PurchaseOrderItem {
  id: number
  purchase_order_id: number
  medication_id: number
  medication?: Medication
  quantity: number
  received_quantity: number
  unit_cost: number
  discount_amount: number
  tax_amount: number
  line_total: number
}

export interface PurchaseOrder {
  id: number
  po_number: string
  branch_id: number
  warehouse_id?: number | null
  supplier_id: number
  supplier?: Supplier
  status: 'draft' | 'approved' | 'partial' | 'received' | 'cancelled'
  ordered_at?: string | null
  expected_at?: string | null
  subtotal: number
  discount_total: number
  tax_total: number
  total: number
  notes?: string | null
  items?: PurchaseOrderItem[]
  created_at: string
}

export interface GoodsReceiptItem {
  id: number
  goods_receipt_id: number
  purchase_order_item_id?: number | null
  medication_id: number
  medication?: Medication
  medication_batch_id?: number | null
  batch?: MedicationBatch
  batch_number?: string | null
  expires_at?: string | null
  quantity: number
  free_quantity: number
  unit_cost: number
  sale_price: number
  discount_amount: number
  tax_amount: number
  line_total: number
}

export interface GoodsReceipt {
  id: number
  grn_number: string
  purchase_order_id?: number | null
  supplier_id: number
  supplier?: Supplier
  branch_id: number
  warehouse_id?: number | null
  invoice_number?: string | null
  received_at?: string | null
  payment_type: string
  status: string
  subtotal: number
  discount_total: number
  tax_total: number
  total: number
  paid_amount: number
  due_amount: number
  notes?: string | null
  items?: GoodsReceiptItem[]
  created_at: string
}

export interface SupplierPayment {
  id: number
  supplier_id: number
  supplier?: Supplier
  goods_receipt_id?: number | null
  amount: number
  method: string
  reference?: string | null
  paid_at?: string | null
  notes?: string | null
}

export interface PharmacyShift {
  id: number
  branch_id: number
  warehouse_id?: number | null
  opened_by: number
  operator?: User
  closed_by?: number | null
  closer?: User
  opening_cash: number
  expected_cash: number
  actual_cash?: number | null
  variance?: number | null
  status: 'open' | 'closed'
  opened_at: string
  closed_at?: string | null
  notes?: string | null
}

export interface PharmacySaleItem {
  id: number
  pharmacy_sale_id: number
  medication_id: number
  medication?: Medication
  medication_batch_id?: number | null
  prescription_item_id?: number | null
  quantity: number
  returned_quantity: number
  unit_price: number
  discount_amount: number
  tax_amount: number
  line_total: number
  insurance_covered: number
  patient_share: number
}

export interface PharmacySalePayment {
  id: number
  pharmacy_sale_id: number
  method: string
  amount: number
  reference?: string | null
  paid_at?: string | null
}

export interface PharmacySale {
  id: number
  sale_number: string
  branch_id: number
  warehouse_id?: number | null
  shift_id?: number | null
  patient_id?: number | null
  patient?: Patient
  prescription_id?: number | null
  prescription?: Prescription
  doctor_id?: number | null
  insurance_provider_id?: number | null
  insurance_provider?: InsuranceProviderRef | null
  sale_type: 'walk_in' | 'prescription'
  status: 'completed' | 'cancelled' | 'returned' | 'partial_return'
  subtotal: number
  discount_total: number
  tax_total: number
  total: number
  insurance_amount: number
  patient_amount: number
  paid_amount: number
  due_amount: number
  payment_method?: string | null
  notes?: string | null
  sold_by?: number | null
  soldBy?: User
  sold_at: string
  items?: PharmacySaleItem[]
  payments?: PharmacySalePayment[]
  returns?: PharmacySaleReturn[]
}

export interface PharmacySaleReturnItem {
  id: number
  pharmacy_sale_return_id: number
  pharmacy_sale_item_id: number
  medication_id: number
  medication?: Medication
  quantity: number
  restock: boolean
  condition: 'good' | 'damaged' | 'expired'
  line_total: number
}

export interface PharmacySaleReturn {
  id: number
  return_number: string
  pharmacy_sale_id: number
  sale?: PharmacySale
  branch_id: number
  shift_id?: number | null
  total_amount: number
  insurance_amount: number
  patient_amount: number
  reason?: string | null
  status: string
  items?: PharmacySaleReturnItem[]
  returned_at: string
}

export interface StocktakeItem {
  id: number
  stocktake_id: number
  medication_id: number
  medication?: Medication
  medication_batch_id?: number | null
  batch?: MedicationBatch
  system_quantity: number
  counted_quantity?: number | null
  variance_quantity: number
  unit_cost: number
  variance_value: number
  reason?: string | null
}

export interface Stocktake {
  id: number
  stocktake_number: string
  branch_id: number
  warehouse_id?: number | null
  status: 'draft' | 'in_progress' | 'approved' | 'cancelled'
  is_partial: boolean
  notes?: string | null
  approved_at?: string | null
  items?: StocktakeItem[]
  created_at: string
}

export interface PharmacyDashboard {
  period: { from: string; to: string }
  sales: { count: number; total: number; insurance_amount: number; patient_amount: number; paid_amount: number }
  returns: { count: number; total: number }
  purchases: { count: number; total: number; due: number }
  alerts: { expiring_90_days: number; expired: number; low_stock: number }
  pending_prescriptions: number
  top_medications: Array<{ id: number; code: string; name_ar: string; name_en?: string; quantity: number; revenue: number }>
  daily_sales: Array<{ day: string; sales_count: number; total: number; insurance_amount: number }>
}

export interface PharmacyAlerts {
  expiring: MedicationBatch[]
  expired: MedicationBatch[]
  low_stock: Medication[]
  counts: { expiring: number; expired: number; low_stock: number }
}

export interface PharmacyValuation {
  items: Array<{ medication_id: number; quantity: number; cost_value: number; sale_value: number }>
  totals: { quantity: number; cost_value: number; sale_value: number }
}

export interface InvoiceItem {
  id: number
  invoice_id: number
  description: string
  code?: string | null
  unit_price: number
  quantity: number
  total: number
}

export interface Payment {
  id: number
  invoice_id: number
  payment_number: string
  method: string
  amount: number
  reference?: string | null
  paid_at?: string | null
  collected_by?: number | null
  collector?: User | null
  notes?: string | null
}

export interface Refund {
  id: number
  invoice_id: number
  payment_id?: number | null
  amount: number
  reason?: string | null
  status: 'pending' | 'approved' | 'rejected'
  approved_by?: number | null
  approved_at?: string | null
}

export interface Invoice {
  id: number
  invoice_number: string
  patient_id: number
  patient?: Patient
  branch_id: number
  branch?: Branch
  department_id?: number | null
  department?: Department
  encounter_id?: number | null
  appointment_id?: number | null
  status: 'draft' | 'issued' | 'paid' | 'partial' | 'cancelled'
  subtotal: number
  discount: number
  tax: number
  total: number
  paid: number
  balance: number
  currency: string
  issued_at?: string | null
  due_at?: string | null
  notes?: string | null
  items?: InvoiceItem[]
  payments?: Payment[]
  refunds?: Refund[]
  created_at: string
}

export interface InsuranceProvider {
  id: number
  code: string
  name: string
  contact_phone?: string | null
  contact_email?: string | null
  coverage_percent: number
  patient_share_percent?: number
  company_share_percent?: number
  is_active: boolean
  contracts_count?: number
  claims_count?: number
  subsidiaries_count?: number
  contracts?: InsuranceContract[]
  claims?: InsuranceClaim[]
  subsidiaries?: InsuranceSubsidiary[]
  relations?: InsuranceProviderRelation[]
  contract_items?: InsuranceContractService[]
  coverages?: InsuranceProviderCoverage[]
  classes?: InsuranceProviderClass[]
}

export interface InsuranceProviderClass {
  id: number
  insurance_provider_id: number
  name: string
  patient_share_percent: number
  company_share_percent: number
  is_active: boolean
  created_at?: string
}

export interface InsuranceProviderCoverage {
  id: number
  insurance_provider_id: number
  category: string
  patient_share_percent: number
  company_share_percent: number
  is_active: boolean
  created_at?: string
}

export interface InsuranceSubsidiary {
  id: number
  insurance_provider_id: number
  code?: string | null
  name: string
  contact_phone?: string | null
  is_active: boolean
  created_at?: string
}

export interface InsuranceProviderRelation {
  id: number
  insurance_provider_id: number
  related_provider_id: number
  related_provider?: InsuranceProvider
  relation_type: string
  label?: string | null
  notes?: string | null
  patient_share_percent?: number | null
  company_share_percent?: number | null
  created_at?: string
}

export interface PatientInsurance {
  id: number
  patient_id: number
  patient?: Patient
  insurance_provider_id: number
  provider?: InsuranceProvider
  policy_number: string
  guarantor_name?: string | null
  insurance_relation_type?: string | null
  insurance_subsidiary_id?: number | null
  insurance_class_id?: number | null
  insurance_class?: InsuranceProviderClass | null
  valid_from?: string | null
  valid_to?: string | null
  status: string
}

export interface InsuranceClaim {
  id: number
  claim_number: string
  patient_id: number
  patient?: Patient
  insurance_provider_id: number
  provider?: InsuranceProvider
  invoice_id?: number | null
  invoice?: Invoice
  claimed_amount: number
  approved_amount: number
  status: 'submitted' | 'approved' | 'rejected'
  notes?: string | null
  submitted_at?: string | null
  decided_at?: string | null
  created_at: string
}

export interface LabTest {
  id: number
  code: string
  name_ar: string
  name_en?: string | null
  category?: string | null
  unit?: string | null
  reference_range?: string | null
  default_value?: string | null
  price: number
  is_active: boolean
}

export interface LabResultValue {
  id: number
  lab_order_item_id: number
  lab_test_parameter_id: number
  parameter?: LabTestParameter
  value?: string | null
  flag?: string | null
}

export interface LabOrderItem {
  id: number
  lab_order_id: number
  lab_test_id: number
  test?: LabTest & { parameters?: LabTestParameter[]; devices?: LabDevice[] }
  assigned_device?: LabDevice | null
  order?: LabOrder | null
  values?: LabResultValue[]
  status: 'pending' | 'entered' | 'approved'
  result_value?: string | null
  result_unit?: string | null
  flag?: string | null
  notes?: string | null
  sample_collected_at?: string | null
  sample_collected_by?: number | null
  sample_collector_user?: User | null
  entered_by?: number | null
  entered_by_user?: User | null
  entered_at?: string | null
  approved_by?: number | null
  approved_by_user?: User | null
  approved_at?: string | null
  printed_at?: string | null
  printed_by?: number | null
  printed_by_user?: User | null
  source?: 'manual' | 'device'
  source_device_id?: number | null
  source_device?: LabDevice | null
  source_message_id?: number | null
  imported_at?: string | null
  is_paid?: boolean
}

export interface LabOrder {
  id: number
  order_number: string
  registration_number?: number | string | null
  patient_id: number
  patient?: Patient
  encounter_id?: number | null
  branch_id: number
  branch?: Branch
  doctor_id?: number | null
  doctor?: User | null
  status: 'ordered' | 'in_progress' | 'completed' | 'cancelled'
  ordered_at?: string | null
  completed_at?: string | null
  notes?: string | null
  items?: LabOrderItem[]
  created_at: string
}

export interface LabWorklistOrder {
  id: number
  order_number: string
  registration_number?: number | string | null
  visit_number?: number | null
  status: string
  ordered_at?: string | null
  notes?: string | null
  patient?: Patient | null
  registration_branch?: Branch | null
  doctor?: User | null
  branch?: Branch | null
  tests_count: number
  result_status?: 'printed' | 'approved' | 'entered' | 'empty'
  all_approved?: boolean
  payment?: {
    invoice_number: string
    status: Invoice['status']
    total: number
    paid: number
    balance: number
    currency: string
  } | null
  insurance?: {
    provider?: InsuranceProvider | null
    policy_number: string
    valid_to?: string | null
    status: string
  } | null
  items: LabOrderItem[]
}

export interface LabCollectionOrder {
  id: number
  order_number: string
  registration_number?: number | string | null
  status: LabOrder['status']
  ordered_at?: string | null
  notes?: string | null
  patient?: Patient | null
  registration_branch?: Branch | null
  doctor?: User | null
  branch?: Branch | null
  tests_count: number
  collected_count: number
  pending_count: number
  collection_status: 'pending' | 'partial' | 'collected'
  first_collected_at?: string | null
  payment?: LabWorklistOrder['payment']
  insurance?: LabWorklistOrder['insurance']
  items: LabOrderItem[]
}

export interface RadiologyOrder {
  id: number
  order_number: string
  patient_id: number
  patient?: Patient
  encounter_id?: number | null
  branch_id: number
  branch?: Branch
  doctor_id?: number | null
  doctor?: User | null
  modality?: string | null
  study_description: string
  status: 'ordered' | 'result_received' | 'completed' | 'cancelled'
  ordered_at?: string | null
  completed_at?: string | null
  report?: string | null
  reported_by?: number | null
  reporter?: User | null
  source?: 'manual' | 'device'
  source_device_id?: number | null
  source_device?: RadiologyDevice | null
  source_message_id?: number | null
  radiology_study_id?: number | null
  study?: RadiologyStudy | null
  images?: RadiologyImage[]
  result_received_at?: string | null
  created_at: string
}

export interface RadiologyImage {
  id: number
  radiology_order_id?: number | null
  radiology_device_id?: number | null
  radiology_device_message_id?: number | null
  device?: Pick<RadiologyDevice, 'id' | 'code' | 'name'> | null
  path: string
  sop_uid?: string | null
  study_uid?: string | null
  modality?: string | null
  mime_type: string
  received_at?: string | null
}

export interface RadiologyWorklistOrder extends RadiologyOrder {
  printed_at?: string | null
  printer?: User | null
  result_status: 'printed' | 'approved' | 'received' | 'entered' | 'empty' | 'cancelled'
  registration_branch?: Branch | null
  source_message?: Pick<RadiologyDeviceMessage, 'id' | 'status' | 'parsed_summary' | 'received_at'> | null
  payment?: LabWorklistOrder['payment']
  insurance?: LabWorklistOrder['insurance']
}

export interface RadiologyDeviceData {
  order: RadiologyOrder
  devices: (RadiologyDevice & { mapped_reason?: 'study' | 'modality' })[]
  messages: RadiologyDeviceMessage[]
  images: RadiologyImage[]
  polls?: {
    device: Pick<RadiologyDevice, 'id' | 'code' | 'name'>
    result: {
      ok: boolean
      frames: number
      imported: number
      error?: string | null
      protocol?: string | null
      query_sent?: string | null
    }
  }[]
}


// Accounting
export interface Account {
  id: number
  code: string
  name_ar: string
  name_en?: string | null
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'
  parent_id?: number | null
  parent?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en'> | null
  is_active: boolean
  notes?: string | null
}

export interface JournalLine {
  id: number
  journal_entry_id: number
  account_id: number
  account?: Account
  debit: number
  credit: number
  description?: string | null
}

export interface JournalEntry {
  id: number
  entry_number: string
  entry_date: string
  description: string
  reference_type?: string | null
  reference_id?: number | null
  status: string
  posted_by?: number | null
  lines?: JournalLine[]
  created_at: string
}


// Finance reports and expenses
export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'

export interface ChartAccount {
  id: number
  parent_id: number | null
  code: string
  name: string
  name_ar?: string | null
  name_en?: string | null
  type: AccountType
  opening_balance: number
  balance: number
  is_active: boolean
  notes?: string | null
}

export interface TrialBalanceRow {
  account_id: number
  id: number
  code: string
  name: string
  name_ar?: string | null
  name_en?: string | null
  type: AccountType
  opening_balance: number
  debit: number
  credit: number
  balance: number
}

export interface StatementRow {
  id: number
  code: string
  name: string
  name_ar?: string | null
  name_en?: string | null
  amount: number
}

export interface IncomeStatement {
  from: string | null
  to: string | null
  revenue: StatementRow[]
  expense: StatementRow[]
  total_revenue: number
  total_expense: number
  net_income: number
}

export interface BalanceSheet {
  as_of: string
  assets: StatementRow[]
  liabilities: StatementRow[]
  equity: StatementRow[]
  total_assets: number
  total_liabilities: number
  total_equity: number
  total_liabilities_equity: number
}

export interface LedgerLine {
  date: string
  entry_number: string
  reference: string | null
  account_id: number
  account_code: string | null
  account_name: string | null
  description: string | null
  debit: number
  credit: number
  balance: number
}

export interface LedgerPerAccount {
  id: number
  code: string
  name: string
  debit: number
  credit: number
  opening: number
  closing: number
}

export interface LedgerResponse {
  account: ChartAccount
  include_children: boolean
  account_ids: number[]
  opening_balance: number
  lines: LedgerLine[]
  closing_balance: number
  total_debit: number
  total_credit: number
  per_account: LedgerPerAccount[]
}

export interface JournalLineRecord {
  id: number
  journal_entry_id: number
  account_id: number
  account?: {
    id: number
    code: string
    name: string
    name_ar?: string | null
    name_en?: string | null
  } | null
  account_code?: string | null
  account_name?: string | null
  debit: number
  credit: number
  description: string | null
}

export interface JournalRecord {
  id: number
  entry_number: string
  entry_date: string
  description: string | null
  reference: string | null
  reference_type?: string | null
  reference_id?: number | null
  status: string
  creator?: { id: number; name: string } | null
  lines: JournalLineRecord[]
  created_at?: string
}

export interface FinanceExpense {
  id: number
  category: string
  account_id: number
  account?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en' | 'type'> | null
  amount: number
  expense_date: string
  description?: string | null
  receipt?: string | null
  payment_method: string
  is_approved: boolean
  creator?: { id: number; name: string } | null
}

export interface ReceptionVisitItem {
  id: number
  type: 'service' | 'lab' | 'radiology'
  code?: string | null
  name_ar: string
  name_en?: string | null
  price: number
  discount_type?: 'percent' | 'amount' | null
  discount_value?: number
  discount_amount?: number
  net_price?: number
  patient_amount?: number
  paid_amount?: number
  insurance_amount?: number
  quantity: number
  reference_id?: number | null
  reference_number?: string | null
  doctor_id?: number | null
  doctor_name?: string | null
  nurse_id?: number | null
  nurse_name?: string | null
  nurse_ids?: number[] | null
  nurse_names?: string[]
  encounter_id?: number | null
}

export interface ReceptionDepartment {
  id: number
  code?: string | null
  name_ar: string
  name_en?: string | null
  name: string
  is_active: boolean
  is_open: boolean
  is_open_by_other?: boolean
  opened_by_user_id?: number | null
  session_id?: number | null
  doctor_id?: number | null
  doctor_name?: string | null
  nurse_id?: number | null
  nurse_name?: string | null
  opened_by_name?: string | null
  opened_at?: string | null
}

export interface ReceptionShift {
  id: number
  shift_number: string
  branch_id: number
  shift_date?: string | null
  status: 'open' | 'closed'
  opened_at?: string | null
  closed_at?: string | null
  opened_by_name?: string | null
  closed_by_name?: string | null
  opening_balance: number
}

export type ReceptionShiftBrief = ReceptionShift

export interface ReceptionStaffMember {
  id: number
  name: string
  username: string
  job_title?: string | null
  staff_type?: 'doctor' | 'nurse' | null
  specialty?: string | null
  salary_mode?: 'none' | 'fixed' | 'monthly' | null
  salary_account_id?: number | null
  salary_account?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en'> | null
  department_id?: number | null
  department?: Pick<Department, 'id' | 'name_ar' | 'name_en'> | null
  is_online?: boolean
  roles: Array<Pick<Role, 'id' | 'name' | 'name_ar' | 'name_en'>>
}

export interface ReceptionShiftTotals {
  gross: number
  discount: number
  net: number
  patient_amount: number
  insurance_amount: number
  collected: number
  outstanding: number
  opening_balance: number
  expected_cash: number
  receipts_count: number
  paid_receipts_count: number
  unpaid_receipts_count: number
  sent_entitlement?: number
  by_payment_method: Array<{ id: number | null; code: string; name_ar: string; name_en?: string | null; amount: number; count: number }>
  by_user: Array<{ id: number | null; name: string; username: string; amount: number; count: number; by_payment_method?: Array<{ id: number | null; code: string; name_ar: string; name_en?: string | null; amount: number; count: number }> }>
  by_department: Array<{ id: number | null; name_ar: string; name_en?: string | null; amount: number; count: number }>
  by_insurance_provider: Array<{ id: number; name: string; amount: number; count: number }>
  by_staff: Array<{
    id: number
    name: string
    role: 'doctor' | 'nurse'
    staff_type?: 'doctor' | 'nurse' | null
    specialty?: string | null
    salary_mode?: 'none' | 'fixed' | 'monthly' | null
    salary_account_id?: number | null
    salary_account?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en'> | null
    amount: number
    count: number
    patients?: number
    department_id?: number | null
    department_name_ar?: string | null
    department_name_en?: string | null
  }>
}

export interface ReceptionShiftSummary {
  shift: ReceptionShift
  can_close: boolean
  open_departments: Array<{
    id: number
    department_id: number
    name_ar?: string | null
    name_en?: string | null
    doctor_id?: number | null
    doctor_name?: string | null
    nurse_id?: number | null
    nurse_name?: string | null
    opened_by_name?: string | null
    opened_at?: string | null
  }>
  totals: ReceptionShiftTotals
}

export interface ReceptionVisit {
  id: number
  receipt_number: string
  registration_number?: number | string | null
  is_editable?: boolean
  kind: 'registration' | 'service' | 'extra'
  parent_visit_id?: number | null
  shift_id?: number | null
  shift_number?: string | null
  queue_ticket_id?: number | null
  queue_number: number
  queue_label: string
  queue_status?: string | null
  queue_date?: string | null
  patient: {
    id: number | null
    mrn?: string | null
    name_ar: string
    name_en: string
    gender?: string | null
    age?: number | null
    phone?: string | null
    address?: string | null
    insurance_provider_id?: number | null
    policy_number?: string | null
    guarantor_name?: string | null
    insurance_relation_type?: string | null
    insurance_subsidiary_id?: number | null
    insurance_class_id?: number | null
    insurance_class_name?: string | null
  }
  patient_name: string
  department: {
    id: number | null
    name_ar: string
    name_en?: string | null
  }
  department_name: string
  service: {
    id: number | null
    code?: string | null
    name_ar: string
    name_en?: string | null
  } | null
  service_name: string | null
  service_price: number
  items: ReceptionVisitItem[]
  amount: number
  patient_amount?: number
  insurance_company_amount?: number
  discount_amount?: number
  insurance_provider?: InsuranceProvider | null
  insurance_claim_number?: string | null
  payment_method: {
    id: number | null
    code: string
    name_ar: string
    name_en?: string | null
  } | null
  payment_method_name: string | null
  invoice_number?: string | null
  payment_number?: string | null
  payments?: Array<{
    id: number
    payment_number: string
    reception_visit_item_id?: number | null
    code: string
    name_ar: string
    name_en?: string | null
    amount: number
  }>
  collected_by: {
    id: number | null
    name?: string | null
    username: string
  }
  collected_by_name: string
  notes?: string | null
  created_at?: string | null
}

// HR / Inpatient / Insurance contracts / Devices
export interface Employee {
  id: number
  user_id?: number | null
  employee_number: string
  name: string
  staff_type?: 'doctor' | 'nurse' | null
  specialty?: string | null
  department?: string | null
  department_id?: number | null
  employee_department?: Pick<Department, 'id' | 'code' | 'name_ar' | 'name_en'> | null
  job_title?: string | null
  basic_salary: number
  commission_percent: number
  salary_mode?: 'none' | 'fixed' | 'monthly' | null
  salary_account_id?: number | null
  salary_account?: Pick<Account, 'id' | 'code' | 'name_ar' | 'name_en'> | null
  hired_on?: string | null
  status: string
}

export interface Ward {
  id: number
  branch_id: number
  branch?: Branch
  code: string
  name_ar: string
  name_en?: string | null
  type: string
}

export interface Bed {
  id: number
  ward_id: number
  ward?: Ward
  code: string
  status: string
}

export interface Admission {
  id: number
  patient_id: number
  patient?: Patient
  bed_id?: number | null
  bed?: Bed
  doctor_id?: number | null
  doctor?: User | null
  status: string
  admitted_at?: string | null
  discharged_at?: string | null
  diagnosis?: string | null
  notes?: string | null
}

export interface InsuranceContract {
  id: number
  insurance_provider_id: number
  provider?: InsuranceProvider
  contract_number: string
  start_date?: string | null
  end_date?: string | null
  patient_share_percent: number
  company_share_percent: number
  terms?: string | null
  status: string
  services?: InsuranceContractService[]
}

export interface InsuranceContractService {
  id: number
  insurance_contract_id: number
  category?: 'service' | 'lab' | 'radiology' | 'pharmacy'
  item_id?: number | null
  service_code: string
  service_name: string
  price: number
  patient_share_percent?: number | null
  company_share_percent?: number | null
  requires_approval?: boolean
}

export interface LabDevice {
  id: number
  code: string
  name: string
  manufacturer?: string | null
  model?: string | null
  protocol: string
  host?: string | null
  port?: number | null
  status: string
  last_sync_at?: string | null
  direction?: 'push' | 'pull' | 'bidirectional'
  poll_enabled?: boolean
  poll_interval_seconds?: number
  poll_query?: string | null
  poll_query_encoding?: 'literal' | 'hex' | 'base64'
  protocol_detected?: string | null
  last_poll_at?: string | null
  last_error?: string | null
  tests?: LabTest[]
}

export interface ClinicalDevice {
  id: number
  code: string
  name: string
  category: 'emergency' | 'operating_room' | 'icu' | 'ward' | 'other'
  protocol: string
  host?: string | null
  port?: number | null
  direction: 'push' | 'pull' | 'bidirectional'
  poll_enabled: boolean
  poll_interval_seconds: number
  poll_query?: string | null
  poll_query_encoding: 'literal' | 'hex' | 'base64'
  protocol_detected?: string | null
  status: string
  last_poll_at?: string | null
  last_error?: string | null
  messages_count?: number
}

export interface ClinicalDeviceMessage {
  id: number
  clinical_device_id: number
  patient_id?: number | null
  protocol?: string | null
  message_id?: string | null
  patient_mrn?: string | null
  reference?: string | null
  raw_message: string
  parsed_summary?: string | null
  status: string
  received_at: string
}


// Services & Radiology studies
export interface ServiceEntitlement {
  id?: number
  staff_type: 'doctor' | 'nurse'
  due_mode: 'percent' | 'fixed'
  due_value: number
  insured_due_mode?: 'percent' | 'fixed' | null
  insured_due_value?: number | null
}

export interface Service {
  id: number
  code: string
  name_ar: string
  name_en?: string | null
  category?: string | null
  price: number
  revenue_account_id?: number | null
  doctor_due_mode?: 'percent' | 'fixed' | null
  doctor_due_value?: number | null
  doctor_insured_due_mode?: 'percent' | 'fixed' | null
  doctor_insured_due_value?: number | null
  nurse_due_mode?: 'percent' | 'fixed' | null
  nurse_due_value?: number | null
  nurse_insured_due_mode?: 'percent' | 'fixed' | null
  nurse_insured_due_value?: number | null
  entitlements?: ServiceEntitlement[]
  is_price_variable?: boolean
  is_active: boolean
}

export interface RadiologyStudy {
  id: number
  code: string
  name_ar: string
  name_en?: string | null
  modality?: string | null
  price: number
  is_active: boolean
}

export interface RadiologyDevice {
  id: number
  code: string
  name: string
  manufacturer?: string | null
  model?: string | null
  protocol: string
  ae_title?: string | null
  host?: string | null
  port?: number | null
  modality?: string | null
  status: string
  last_sync_at?: string | null
  direction?: 'push' | 'pull' | 'bidirectional'
  poll_enabled?: boolean
  poll_interval_seconds?: number
  poll_query?: string | null
  poll_query_encoding?: 'literal' | 'hex' | 'base64'
  protocol_detected?: string | null
  last_poll_at?: string | null
  last_error?: string | null
  studies?: RadiologyStudy[]
}

export interface RadiologyDeviceMessage {
  id: number
  radiology_device_id: number
  device?: RadiologyDevice
  raw_message: string
  status: string
  message_id?: string | null
  parsed_summary?: string | null
  received_at?: string | null
}


// Deep modules
export interface LabTestParameter {
  id: number
  lab_test_id: number
  code: string
  name_ar: string
  name_en?: string | null
  unit?: string | null
  reference_range?: string | null
  default_value?: string | null
  sort_order: number
}

export interface LabDeviceMessage {
  id: number
  lab_device_id: number
  device?: LabDevice
  raw_message: string
  status: string
  parsed_summary?: string | null
  received_at?: string | null
}

export interface LabDeviceValue {
  parameter_id: number
  code: string
  name_ar: string
  value: string
  unit?: string | null
  flag?: string | null
}

export interface LabDeviceFetchResult {
  lab_order_item_id: number
  device: LabDevice | null
  message: {
    id: number
    status: string
    received_at?: string | null
    parsed_summary?: string | null
  } | null
  values: LabDeviceValue[]
}

export interface LabDeviceFetchResponse {
  polls: Array<{
    device: { id: number; code: string; name: string }
    result: {
      ok: boolean
      frames: number
      imported: number
      error: string | null
      protocol: string | null
      query_sent: string | null
    }
  }>
  values: LabDeviceFetchResult[]
}

export interface Surgery {
  id: number
  patient_id: number
  patient?: Patient
  doctor_id?: number | null
  doctor?: User | null
  procedure_name: string
  scheduled_at?: string | null
  started_at?: string | null
  ended_at?: string | null
  status: string
  notes?: string | null
}

export interface MaternityRecord {
  id: number
  patient_id: number
  patient?: Patient
  doctor_id?: number | null
  doctor?: User | null
  edd?: string | null
  status: string
  notes?: string | null
}

export interface NurseryRecord {
  id: number
  patient_id: number
  patient?: Patient
  bed_id?: number | null
  bed?: Bed
  admitted_at?: string | null
  discharged_at?: string | null
  weight_kg?: number | null
  notes?: string | null
}
