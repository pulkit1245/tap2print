/**
 * Hand-written domain models for the endpoints the web client consumes.
 *
 * The generated {@link paths} types remain the source of truth for the raw
 * openapi-fetch client (including request bodies and query params). These
 * interfaces tighten the response shapes where Spring's schema export marks
 * every field optional.
 */

export type Role = "SHOPKEEPER" | "CUSTOMER";
export type JobStatus =
  | "CREATED"
  | "UPLOADING"
  | "UPLOAD_FAILED"
  | "SCHEDULED"
  | "QUEUED"
  | "PRINTING"
  | "PRINT_FAILED"
  | "PRINTED"
  | "CANCELLED"
  | "EXPIRED";
export type ColorMode = "BW" | "COLOR";
export type Platform = "WINDOWS" | "ANDROID" | "IOS" | "WEB";
export type FailureReason = "PAPER_JAM" | "OUT_OF_PAPER" | "PRINTER_OFFLINE" | "WRONG_OUTPUT" | "OTHER";
export type ReceiptType = "ORIGINAL" | "REPRINT";
export type ShopMemberRole = "OWNER" | "STAFF";
export type MemberStatus = "ACTIVE" | "REMOVED";
export type AttemptStatus = "IN_PROGRESS" | "COMPLETED" | "FAILED" | "ABANDONED";
export type AttemptType = "ORIGINAL" | "REPRINT";
export type CloudStatus = "NONE" | "UPLOADED" | "DELETED";
export type PaymentMethod = "CASH" | "UPI";
export type PaymentStatus = "UNPAID" | "PENDING_VERIFICATION" | "PAID";
export type ShopEventType =
  | "JOB_CREATED"
  | "JOB_QUEUED"
  | "JOB_CLAIMED"
  | "JOB_PRINTED"
  | "JOB_FAILED"
  | "JOB_REQUEUED"
  | "JOB_CANCELLED"
  | "JOB_EXPIRED"
  | "DEVICE_REVOKED"
  | "PAYMENT_UPDATED";

export interface UserSummary {
  id: string;
  email: string;
  displayName: string;
  role: Role;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  user: UserSummary;
}

export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
  role: Role;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ShopSettings {
  supportedPaperSizes: string[];
  pricePerPageBwMinor: number;
  pricePerPageColorMinor: number;
  duplexDiscountPercent: number;
  maxFileSizeMb: number;
  maxPagesPerJob: number;
  upiId: string | null;
  deleteLocalAfterPrint: boolean;
  upiPayeeName: string | null;
  acceptsCash: boolean;
  acceptsUpi: boolean;
}

export interface ShopMember {
  userId: string;
  role: ShopMemberRole;
  status: MemberStatus;
  addedAt: string;
}

export interface Shop {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  settings: ShopSettings;
  members: ShopMember[];
  subscriptionStatus: "TRIAL";
  createdAt: string;
  updatedAt: string;
}

/** Alias matching the backend DTO name. */
export type ShopResponse = Shop;
export type ShopSettingsResponse = ShopSettings;
export type ShopMemberResponse = ShopMember;

export interface CreateShopRequest {
  name: string;
  address?: string;
  phone?: string;
  timezone?: string;
}

export interface UpdateShopSettingsRequest {
  supportedPaperSizes?: string[];
  pricePerPageBwMinor?: number;
  pricePerPageColorMinor?: number;
  duplexDiscountPercent?: number;
  maxFileSizeMb?: number;
  maxPagesPerJob?: number;
  upiId?: string;
  deleteLocalAfterPrint?: boolean;
  upiPayeeName?: string;
  acceptsCash?: boolean;
  acceptsUpi?: boolean;
}

export interface DeviceResponse {
  id: string;
  shopId: string;
  userId: string;
  platform: Platform;
  name: string;
  pushToken: string | null;
  lastSeenAt: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface RegisterDeviceRequest {
  platform: Platform;
  name: string;
  pushToken?: string;
}

export interface QrSessionCreatedResponse {
  sessionId: string;
  url: string;
  expiresAt: string;
}

export interface PrintOptionsRequest {
  copies: number;
  color: ColorMode;
  paperSize: string;
  duplex: boolean;
  pageRange?: string;
}

export type JobOptionsResponse = PrintOptionsRequest;

export interface JobDocumentResponse {
  filenameSanitized: string;
  contentType: string;
  sizeBytes: number;
  pageCount: number;
  cloudStatus: CloudStatus;
}

export interface PrintingJobResponse {
  id: string;
  shopId: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  scheduledFor: string | null;
  source: "WALK_IN" | "CUSTOMER_QR";
  customerLabel: string | null;
  options: JobOptionsResponse;
  document: JobDocumentResponse;
  pickupVerifiedAt: string | null;
  pickupLocked: boolean;
  documentDeletedAt: string | null;
  version: number;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus;
  amountDueMinor: number;
  paymentReference: string | null;
  paidAt: string | null;
}

export interface JobDocumentRequest {
  filename: string;
  contentType: string;
  sizeBytes: number;
  pageCount: number;
  checksumSha256?: string;
}

export interface CreateWalkInJobRequest {
  customerLabel?: string;
  options: PrintOptionsRequest;
  document: JobDocumentRequest;
}

export interface WalkInJobCreatedResponse {
  job: PrintingJobResponse;
  pickupCode: string | null;
}

export interface ClaimResponse {
  jobId: string;
  attemptId: string;
  leaseExpiresAt: string;
}

export interface PrintAttemptResponse {
  id: string;
  jobId: string;
  shopId: string;
  attemptNumber: number;
  type: AttemptType;
  deviceId: string;
  status: AttemptStatus;
  printerLabel: string | null;
  startedAt: string;
  endedAt: string | null;
  failureReason: FailureReason | null;
  failureNote: string | null;
}

export interface ReceiptResponse {
  id: string;
  receiptNumber: string;
  shopId: string;
  shopName: string;
  jobId: string;
  printAttemptId: string;
  originalReceiptId: string | null;
  type: ReceiptType;
  pages: number;
  copies: number;
  color: ColorMode;
  duplex: boolean;
  amountMinor: number;
  currency: string;
  issuedAt: string;
  documentDeletedAt: string | null;
  upiUri: string | null;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus;
  amountDueMinor: number;
  paymentReference: string | null;
  paidAt: string | null;
}

export interface DownloadAuthorizationResponse {
  url: string;
  sizeBytes: number;
  checksumSha256: string;
  expiresAt: string;
}

export interface PublicQrInfoResponse {
  shopName: string;
  paperSizes: string[];
  pricePerPageBwMinor: number;
  pricePerPageColorMinor: number;
  maxFileSizeMb: number;
  maxPagesPerJob: number;
  maxUploads: number;
  remainingUploads: number;
  expiresAt: string;
  upiEnabled: boolean;
  cashEnabled: boolean;
  upiId: string | null;
  upiPayeeName: string | null;
}

export interface PublicUploadPartRequest {
  filename: string;
  contentType: string;
  sizeBytes: number;
}

export interface PublicUploadRequest {
  filename: string;
  contentType: string;
  sizeBytes: number;
  options: PrintOptionsRequest;
  scheduledFor?: string;
  customerLabel?: string;
  parts?: PublicUploadPartRequest[];
}

export interface PublicUploadPartUpload {
  index: number;
  uploadUrl: string;
  expiresInSeconds: number;
}

export interface PublicUploadCreatedResponse {
  jobId: string;
  uploadUrl: string;
  uploadToken: string;
  expiresInSeconds: number;
  uploads?: PublicUploadPartUpload[] | null;
}

export interface PublicUploadCompleteResponse {
  trackingToken: string;
  pickupCode: string;
  expiresAt: string;
}

export interface PublicTimelineEntry {
  status: JobStatus;
  at: string;
}

export interface PublicTrackingResponse {
  status: JobStatus;
  timeline: PublicTimelineEntry[];
  expiresAt: string;
  documentDeletedAt: string | null;
  shopName: string;
  options: JobOptionsResponse;
  pageCount: number;
  amountDueMinor: number;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus;
  paymentReference: string | null;
  paidAt: string | null;
  upiEnabled: boolean;
  cashEnabled: boolean;
  upiId: string | null;
  upiPayeeName: string | null;
}

export interface SelectPaymentMethodRequest {
  method: PaymentMethod;
}

export interface UpiSubmittedRequest {
  reference?: string;
}

export interface UpiIntentResponse {
  upiUri: string;
  amountMinor: number;
  currency: string;
  upiId: string;
  payeeName: string;
}

export interface MarkPaidRequest {
  method: PaymentMethod;
  reference?: string;
}

export interface ShopEventResponse {
  id: string;
  shopId: string;
  seq: number;
  type: ShopEventType;
  jobId: string | null;
  createdAt: string;
}

export interface PickupVerificationResponse {
  jobId: string;
  pickupVerifiedAt: string;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}
