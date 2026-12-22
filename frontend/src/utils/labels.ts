export type PackageType = "Monthly" | "Session" | "PT_1on1";
export type MembershipStatus = "Pending" | "Active" | "Expired" | "Cancelled";
export type PaymentMethod = "Cash" | "BankTransfer" | "Card" | "EWallet";
export type PaymentStatus = "Pending" | "Paid" | "Failed" | "Refunded";
export type GymClassStatus = "Scheduled" | "Completed" | "Cancelled";
export type ClassRegistrationStatus = "Confirmed" | "Cancelled" | "Attended";
export type PtBookingStatus =
  | "Pending"
  | "Confirmed"
  | "Cancelled"
  | "Completed";

export const PACKAGE_TYPE_LABELS: Record<PackageType, string> = {
  Monthly: "Gói tháng",
  Session: "Gói buổi",
  PT_1on1: "PT 1-1",
};

export const MEMBERSHIP_STATUS_LABELS: Record<MembershipStatus, string> = {
  Pending: "Chờ kích hoạt",
  Active: "Đang hoạt động",
  Expired: "Hết hạn",
  Cancelled: "Đã hủy",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  Cash: "Tiền mặt",
  BankTransfer: "Chuyển khoản",
  Card: "Thẻ",
  EWallet: "Ví điện tử",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  Pending: "Chờ thanh toán",
  Paid: "Đã thanh toán",
  Failed: "Thất bại",
  Refunded: "Đã hoàn tiền",
};

export const GYM_CLASS_STATUS_LABELS: Record<GymClassStatus, string> = {
  Scheduled: "Đã lên lịch",
  Completed: "Đã hoàn thành",
  Cancelled: "Đã hủy",
};

export const CLASS_REGISTRATION_STATUS_LABELS: Record<
  ClassRegistrationStatus,
  string
> = {
  Confirmed: "Đã xác nhận",
  Cancelled: "Đã hủy",
  Attended: "Đã tham gia",
};

export const PT_BOOKING_STATUS_LABELS: Record<PtBookingStatus, string> = {
  Pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  Cancelled: "Đã hủy",
  Completed: "Đã hoàn thành",
};

export function getLabel(map: Record<string, string>, value: string): string {
  return map[value] ?? value;
}
