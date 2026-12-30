import { api } from './api'
import type {
  ApiEnvelope,
  ApiMeta,
  GoodsReceipt,
  Medication,
  MedicationBatch,
  PharmacyAlerts,
  PharmacyDashboard,
  PharmacySale,
  PharmacySaleReturn,
  PharmacyShift,
  PharmacyValuation,
  PharmacyWarehouse,
  Prescription,
  PurchaseOrder,
  StockMovement,
  Stocktake,
  Supplier,
  SupplierPayment,
} from './types'

export interface PharmacyListResult<T> {
  data: T[]
  meta?: ApiMeta
}

function unwrap<T>(response: { data: ApiEnvelope<T> }): T {
  return response.data.data
}

function unwrapList<T>(response: { data: ApiEnvelope<T[]> & { meta?: ApiMeta } }): PharmacyListResult<T> {
  return { data: response.data.data ?? [], meta: response.data.meta }
}

export interface PharmacyQuery {
  [key: string]: string | number | boolean | null | undefined
}

function clean(params?: PharmacyQuery): Record<string, string | number | boolean> | undefined {
  if (!params) return undefined
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') out[key] = value
  }
  return out
}

export const pharmacyApi = {
  dashboard: async (params?: PharmacyQuery) => unwrap(await api.get<ApiEnvelope<PharmacyDashboard>>('pharmacy/dashboard', { params: clean(params) })),
  alerts: async (params?: PharmacyQuery) => unwrap(await api.get<ApiEnvelope<PharmacyAlerts>>('pharmacy/alerts', { params: clean(params) })),
  valuation: async (params?: PharmacyQuery) => unwrap(await api.get<ApiEnvelope<PharmacyValuation>>('pharmacy/valuation', { params: clean(params) })),
  reports: async <T = unknown>(params?: PharmacyQuery) => unwrap(await api.get<ApiEnvelope<T>>('pharmacy/reports', { params: clean(params) })),
  reportExportUrl: (params: PharmacyQuery) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(clean(params) ?? {})) {
      query.set(key, String(value))
    }
    return `${api.defaults.baseURL}/pharmacy/reports/export?${query.toString()}`
  },
  downloadReport: async (params: PharmacyQuery): Promise<{ blob: Blob; filename: string }> => {
    const response = await api.get<Blob>('pharmacy/reports/export', {
      params: clean(params),
      responseType: 'blob',
    })
    const disposition = String(response.headers['content-disposition'] ?? '')
    const match = disposition.match(/filename="?([^";]+)"?/i)
    return {
      blob: response.data,
      filename: match?.[1] ?? `pharmacy-${params.type ?? 'sales'}.${params.format === 'pdf' ? 'pdf' : 'csv'}`,
    }
  },

  medications: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<Medication[]>>('medications', { params: clean(params) })),
  medication: async (id: number) => unwrap(await api.get<ApiEnvelope<Medication>>(`medications/${id}`)),
  createMedication: async (
    payload: Partial<Medication> & {
      initial_quantity?: number
      initial_batch_number?: string
      initial_expires_at?: string
      branch_id?: number
    },
  ) => unwrap(await api.post<ApiEnvelope<Medication>>('medications', payload)),
  updateMedication: async (id: number, payload: Partial<Medication>) =>
    unwrap(await api.patch<ApiEnvelope<Medication>>(`medications/${id}`, payload)),
  deleteMedication: async (id: number) => unwrap(await api.delete<ApiEnvelope<null>>(`medications/${id}`)),

  prescriptions: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<Prescription[]>>('prescriptions', { params: clean(params) })),
  prescription: async (id: number) => unwrap(await api.get<ApiEnvelope<Prescription>>(`prescriptions/${id}`)),
  dispensePrescription: async (id: number, payload: Record<string, unknown>) =>
    unwrap(await api.post<ApiEnvelope<{ prescription: Prescription; sale: PharmacySale }>>(`prescriptions/${id}/dispense`, payload)),
  cancelPrescription: async (id: number) => unwrap(await api.post<ApiEnvelope<Prescription>>(`prescriptions/${id}/cancel`)),

  warehouses: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<PharmacyWarehouse[]>>('pharmacy/warehouses', { params: clean(params) })),
  createWarehouse: async (payload: Partial<PharmacyWarehouse>) =>
    unwrap(await api.post<ApiEnvelope<PharmacyWarehouse>>('pharmacy/warehouses', payload)),
  updateWarehouse: async (id: number, payload: Partial<PharmacyWarehouse>) =>
    unwrap(await api.patch<ApiEnvelope<PharmacyWarehouse>>(`pharmacy/warehouses/${id}`, payload)),
  batches: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<MedicationBatch[]>>('pharmacy/batches', { params: clean(params) })),
  movements: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<StockMovement[]>>('pharmacy/movements', { params: clean(params) })),
  adjustStock: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<unknown>>('pharmacy/stock/adjust', payload)),
  transferStock: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<unknown>>('pharmacy/stock/transfer', payload)),

  suppliers: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<Supplier[]>>('pharmacy/suppliers', { params: clean(params) })),
  createSupplier: async (payload: Partial<Supplier>) => unwrap(await api.post<ApiEnvelope<Supplier>>('pharmacy/suppliers', payload)),
  updateSupplier: async (id: number, payload: Partial<Supplier>) => unwrap(await api.patch<ApiEnvelope<Supplier>>(`pharmacy/suppliers/${id}`, payload)),
  purchaseOrders: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<PurchaseOrder[]>>('pharmacy/purchase-orders', { params: clean(params) })),
  createPurchaseOrder: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<PurchaseOrder>>('pharmacy/purchase-orders', payload)),
  approvePurchaseOrder: async (id: number) => unwrap(await api.post<ApiEnvelope<PurchaseOrder>>(`pharmacy/purchase-orders/${id}/approve`)),
  cancelPurchaseOrder: async (id: number) => unwrap(await api.post<ApiEnvelope<PurchaseOrder>>(`pharmacy/purchase-orders/${id}/cancel`)),
  goodsReceipts: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<GoodsReceipt[]>>('pharmacy/goods-receipts', { params: clean(params) })),
  createGoodsReceipt: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<GoodsReceipt>>('pharmacy/goods-receipts', payload)),
  supplierPayments: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<SupplierPayment[]>>('pharmacy/supplier-payments', { params: clean(params) })),
  createSupplierPayment: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<SupplierPayment>>('pharmacy/supplier-payments', payload)),

  sales: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<PharmacySale[]>>('pharmacy/sales', { params: clean(params) })),
  sale: async (id: number) => unwrap(await api.get<ApiEnvelope<PharmacySale>>(`pharmacy/sales/${id}`)),
  createSale: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<PharmacySale>>('pharmacy/sales', payload)),
  saleReturns: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<PharmacySaleReturn[]>>('pharmacy/sale-returns', { params: clean(params) })),
  createSaleReturn: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<PharmacySaleReturn>>('pharmacy/sale-returns', payload)),

  shifts: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<PharmacyShift[]>>('pharmacy/shifts', { params: clean(params) })),
  currentShift: async (params?: PharmacyQuery) => unwrap(await api.get<ApiEnvelope<PharmacyShift | null>>('pharmacy/shifts/current', { params: clean(params) })),
  openShift: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<PharmacyShift>>('pharmacy/shifts/open', payload)),
  closeShift: async (id: number, payload: Record<string, unknown>) =>
    unwrap(await api.post<ApiEnvelope<PharmacyShift>>(`pharmacy/shifts/${id}/close`, payload)),

  stocktakes: async (params?: PharmacyQuery) => unwrapList(await api.get<ApiEnvelope<Stocktake[]>>('pharmacy/stocktakes', { params: clean(params) })),
  stocktake: async (id: number) => unwrap(await api.get<ApiEnvelope<Stocktake>>(`pharmacy/stocktakes/${id}`)),
  createStocktake: async (payload: Record<string, unknown>) => unwrap(await api.post<ApiEnvelope<Stocktake>>('pharmacy/stocktakes', payload)),
  recordCounts: async (id: number, payload: Record<string, unknown>) =>
    unwrap(await api.post<ApiEnvelope<Stocktake>>(`pharmacy/stocktakes/${id}/counts`, payload)),
  approveStocktake: async (id: number) => unwrap(await api.post<ApiEnvelope<Stocktake>>(`pharmacy/stocktakes/${id}/approve`)),
  cancelStocktake: async (id: number) => unwrap(await api.post<ApiEnvelope<Stocktake>>(`pharmacy/stocktakes/${id}/cancel`)),
}
