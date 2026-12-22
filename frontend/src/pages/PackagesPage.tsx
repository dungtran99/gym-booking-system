import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Pencil,
  Plus,
  Power,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Ticket,
  X,
  XCircle,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { ApiResponse } from "../types/auth";
import {
  getLabel,
  MEMBERSHIP_STATUS_LABELS,
  MembershipStatus,
  PACKAGE_TYPE_LABELS,
  PackageType,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PaymentMethod,
  PaymentStatus,
} from "../utils/labels";
import {
  BANK_PAYMENT_CONFIG,
  buildPaymentTransferNote,
  generateVietQrDataUrl,
} from "../utils/vietqr";

interface PackageItem {
  id: number;
  name: string;
  packageType: PackageType;
  durationDays: number;
  totalSessions: number | null;
  price: number;
  isActive: boolean;
}

interface EffectiveMembershipItem {
  membershipId: number;
  userId: number;
  memberName: string;
  packageName: string;
  packageType: PackageType;
  startDate: string;
  endDate: string;
  sessionsLeft: number | null;
  storedStatus: MembershipStatus;
  effectiveStatus: MembershipStatus;
}

interface PaymentItem {
  id: number;
  membershipId: number;
  membershipStartDate: string;
  membershipEndDate: string;
  membershipStatus: MembershipStatus;
  memberName: string;
  packageName: string;
  packageType: PackageType;
  amount: number;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  paidAt: string;
}

interface PurchaseResponse {
  membership: {
    id: number;
    startDate: string;
    endDate: string;
    sessionsLeft: number | null;
    status: MembershipStatus;
  };
  payment: {
    id: number;
    membershipId: number;
    amount: number;
    paymentMethod: PaymentMethod;
    status: PaymentStatus;
    paidAt: string;
  };
  package: PackageItem;
  chainedFromEndDate: string | null;
}

interface MemberOption {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
}

type ActiveTab = "packages" | "memberships" | "payments";

const MEMBERSHIP_BADGE: Record<MembershipStatus, string> = {
  Pending: "bg-amber-100 text-amber-800",
  Active: "bg-emerald-100 text-emerald-700",
  Expired: "bg-rose-100 text-rose-700",
  Cancelled: "bg-slate-200 text-slate-600",
};

const PAYMENT_STATUS_BADGE: Record<PaymentStatus, string> = {
  Pending: "bg-amber-100 text-amber-800",
  Paid: "bg-emerald-100 text-emerald-700",
  Failed: "bg-rose-100 text-rose-700",
  Refunded: "bg-sky-100 text-sky-700",
};

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(amount);
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short" }).format(
    new Date(iso)
  );
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function extractIsoDate(iso: string): string {
  return iso.slice(0, 10);
}

function addDaysIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function PackagesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";

  const [activeTab, setActiveTab] = useState<ActiveTab>("packages");
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [memberships, setMemberships] = useState<EffectiveMembershipItem[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [memberOptions, setMemberOptions] = useState<MemberOption[]>([]);
  const [membershipSearch, setMembershipSearch] = useState<string>("");
  const [paymentSearch, setPaymentSearch] = useState<string>("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal mua gói / bán gói tại quầy (Admin)
  const [selectedPkg, setSelectedPkg] = useState<PackageItem | null>(null);
  const [buyerUserId, setBuyerUserId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("BankTransfer");
  const [startDate, setStartDate] = useState<string>(getTodayIsoDate());
  const [purchasing, setPurchasing] = useState(false);

  // Modal sửa gói (Admin)
  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<PackageType>("Monthly");
  const [editDurationDays, setEditDurationDays] = useState("30");
  const [editTotalSessions, setEditTotalSessions] = useState("");
  const [editPrice, setEditPrice] = useState("600000");
  const [savingEditPkg, setSavingEditPkg] = useState(false);

  // Modal QR thanh toán & duyệt thanh toán Admin
  const [qrPayment, setQrPayment] = useState<PaymentItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrLoading, setQrLoading] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [actingPaymentId, setActingPaymentId] = useState<number | null>(null);

  // Modal tạo gói (Admin)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<PackageType>("Monthly");
  const [newDurationDays, setNewDurationDays] = useState("30");
  const [newTotalSessions, setNewTotalSessions] = useState("");
  const [newPrice, setNewPrice] = useState("600000");
  const [creatingPkg, setCreatingPkg] = useState(false);
  const [togglingPkgId, setTogglingPkgId] = useState<number | null>(null);

  const todayIso = getTodayIsoDate();

  const targetBuyerUserId = isAdmin
    ? Number(buyerUserId) || null
    : user?.id ?? null;

  const latestMonthlyEndDate = useMemo(() => {
    if (!targetBuyerUserId) return null;
    const activeOrPendingMonthly = memberships.filter(
      (m) =>
        m.userId === targetBuyerUserId &&
        m.packageType === "Monthly" &&
        (m.effectiveStatus === "Active" || m.effectiveStatus === "Pending") &&
        extractIsoDate(m.endDate) >= todayIso
    );
    if (activeOrPendingMonthly.length === 0) return null;
    return activeOrPendingMonthly
      .map((m) => extractIsoDate(m.endDate))
      .sort()
      .at(-1)!;
  }, [memberships, targetBuyerUserId, todayIso]);

  const chainedMonthlyStartDate = latestMonthlyEndDate
    ? addDaysIsoDate(latestMonthlyEndDate, 1)
    : null;

  const pendingPaymentsCount = useMemo(
    () => payments.filter((p) => p.status === "Pending").length,
    [payments]
  );

  const filteredMemberships = useMemo(() => {
    const keyword = membershipSearch.trim().toLowerCase();
    if (!keyword) return memberships;
    return memberships.filter(
      (m) =>
        m.memberName.toLowerCase().includes(keyword) ||
        m.packageName.toLowerCase().includes(keyword) ||
        String(m.membershipId) === keyword ||
        `#${m.membershipId}` === keyword
    );
  }, [memberships, membershipSearch]);

  const filteredPayments = useMemo(() => {
    const keyword = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentStatusFilter && p.status !== paymentStatusFilter) return false;
      if (!keyword) return true;
      return (
        p.memberName.toLowerCase().includes(keyword) ||
        p.packageName.toLowerCase().includes(keyword) ||
        String(p.id) === keyword ||
        `#${p.id}` === keyword ||
        String(p.membershipId) === keyword
      );
    });
  }, [payments, paymentStatusFilter, paymentSearch]);

  useEffect(() => {
    if (!qrPayment) {
      setQrDataUrl("");
      setQrLoading(false);
      return;
    }
    let cancelled = false;
    setQrLoading(true);
    const note = buildPaymentTransferNote(qrPayment.id);
    generateVietQrDataUrl(qrPayment.amount, note)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      })
      .finally(() => {
        if (!cancelled) setQrLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [qrPayment]);

  const handleCopyText = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins
    }
  };

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [pkgRes, memRes, payRes, memberUsersRes] = await Promise.all([
        api.get<ApiResponse<PackageItem[]>>("/packages-memberships/packages", {
          params: isAdmin ? { includeInactive: "true" } : undefined,
        }),
        api.get<ApiResponse<EffectiveMembershipItem[]>>(
          "/packages-memberships/my-memberships"
        ),
        api.get<ApiResponse<PaymentItem[]>>("/packages-memberships/payments"),
        isAdmin
          ? api.get<ApiResponse<MemberOption[]>>("/auth/users", {
              params: { role: "Member" },
            })
          : Promise.resolve(null),
      ]);
      setPackages(pkgRes.data.data);
      setMemberships(memRes.data.data);
      setPayments(payRes.data.data);
      if (memberUsersRes) {
        setMemberOptions(memberUsersRes.data.data);
        setBuyerUserId((prev) =>
          memberUsersRes.data.data.some((m) => String(m.id) === prev)
            ? prev
            : memberUsersRes.data.data[0]
            ? String(memberUsersRes.data.data[0].id)
            : ""
        );
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!selectedPkg) return;
    if (selectedPkg.packageType === "Monthly" && chainedMonthlyStartDate) {
      setStartDate(chainedMonthlyStartDate);
    } else {
      setStartDate(getTodayIsoDate());
    }
  }, [selectedPkg, chainedMonthlyStartDate]);

  const handlePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    if (isAdmin && !buyerUserId) {
      setErrorMsg("Vui lòng chọn hội viên cần bán gói.");
      return;
    }
    setPurchasing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.post<ApiResponse<PurchaseResponse>>(
        "/packages-memberships/purchase",
        {
          packageId: selectedPkg.id,
          paymentMethod,
          startDate,
          ...(isAdmin ? { userId: Number(buyerUserId) } : {}),
        }
      );
      const created = res.data.data;
      const sessionsText =
        created.membership.sessionsLeft === null
          ? "Không giới hạn buổi"
          : `${created.membership.sessionsLeft} buổi`;
      const chainText = created.chainedFromEndDate
        ? ` (tự động nối tiếp sau ngày ${formatDate(created.chainedFromEndDate)})`
        : "";
      setSelectedPkg(null);
      await fetchAll();

      if (isAdmin) {
        const buyerName =
          memberOptions.find((m) => String(m.id) === buyerUserId)?.fullName ??
          "";
        setSuccessMsg(
          `Đã bán & kích hoạt gói "${created.package.name}" cho ${buyerName} — Thẻ #${created.membership.id} (${formatDate(
            created.membership.startDate
          )} → ${formatDate(
            created.membership.endDate
          )}${chainText}, ${sessionsText}).`
        );
        setActiveTab("memberships");
      } else {
        setSuccessMsg(
          `Đã tạo đơn mua gói "${created.package.name}" (Thẻ #${created.membership.id}, hiệu lực dự kiến ${formatDate(
            created.membership.startDate
          )} → ${formatDate(
            created.membership.endDate
          )}${chainText}, ${sessionsText}). Vui lòng quét mã QR thanh toán và chờ Admin duyệt!`
        );
        setActiveTab("payments");
        setQrPayment({
          id: created.payment.id,
          membershipId: created.membership.id,
          membershipStartDate: created.membership.startDate,
          membershipEndDate: created.membership.endDate,
          membershipStatus: created.membership.status,
          memberName: user?.fullName ?? "",
          packageName: created.package.name,
          packageType: created.package.packageType,
          amount: created.payment.amount,
          paymentMethod: created.payment.paymentMethod,
          status: created.payment.status,
          paidAt: created.payment.paidAt,
        });
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setPurchasing(false);
    }
  };

  const openEditPackageModal = (pkg: PackageItem) => {
    setEditingPkg(pkg);
    setEditName(pkg.name);
    setEditType(pkg.packageType);
    setEditDurationDays(String(pkg.durationDays));
    setEditTotalSessions(
      pkg.totalSessions === null ? "" : String(pkg.totalSessions)
    );
    setEditPrice(String(pkg.price));
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSaveEditPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPkg) return;
    setSavingEditPkg(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/packages-memberships/packages/${editingPkg.id}`, {
        name: editName.trim(),
        packageType: editType,
        durationDays: Number(editDurationDays),
        totalSessions:
          editType === "Monthly"
            ? null
            : editTotalSessions === ""
            ? null
            : Number(editTotalSessions),
        price: Number(editPrice),
      });
      setSuccessMsg(`Đã cập nhật gói tập "${editName.trim()}" thành công.`);
      setEditingPkg(null);
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setSavingEditPkg(false);
    }
  };

  const handleApprovePayment = async (payment: PaymentItem) => {
    setActingPaymentId(payment.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/packages-memberships/payments/${payment.id}/approve`);
      setSuccessMsg(
        `Đã duyệt thanh toán GD #${payment.id} và kích hoạt Thẻ #${payment.membershipId} (${payment.memberName}).`
      );
      setQrPayment(null);
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActingPaymentId(null);
    }
  };

  const handleRejectPayment = async (payment: PaymentItem) => {
    setActingPaymentId(payment.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/packages-memberships/payments/${payment.id}/reject`);
      setSuccessMsg(
        `Đã từ chối thanh toán GD #${payment.id} và hủy Thẻ chờ duyệt #${payment.membershipId}.`
      );
      setQrPayment(null);
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActingPaymentId(null);
    }
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingPkg(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.post("/packages-memberships/packages", {
        name: newName.trim(),
        packageType: newType,
        durationDays: Number(newDurationDays),
        totalSessions:
          newType === "Monthly"
            ? null
            : newTotalSessions === ""
            ? null
            : Number(newTotalSessions),
        price: Number(newPrice),
      });
      setSuccessMsg(`Đã tạo gói tập "${newName.trim()}" thành công.`);
      setShowCreateModal(false);
      setNewName("");
      setNewType("Monthly");
      setNewDurationDays("30");
      setNewTotalSessions("");
      setNewPrice("600000");
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setCreatingPkg(false);
    }
  };

  const handleTogglePackageActive = async (pkg: PackageItem) => {
    setTogglingPkgId(pkg.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/packages-memberships/packages/${pkg.id}`, {
        isActive: !pkg.isActive,
      });
      setSuccessMsg(
        `Đã ${!pkg.isActive ? "mở bán lại" : "ngừng bán"} gói "${pkg.name}".`
      );
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setTogglingPkgId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <CreditCard className="h-6 w-6 text-emerald-600" />
            <span>Gói tập, Thẻ hội viên &amp; Thanh toán</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Mua thẻ qua ACID Transaction, tự tính hạn thẻ bằng Trigger{" "}
            <code>trg_init_membership_from_package</code> và đọc trạng thái từ{" "}
            <code>v_memberships_effective_status</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo gói tập mới</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void fetchAll()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("packages")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "packages"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <ShoppingCart className="h-4 w-4" />
          <span>Bảng giá gói tập ({packages.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("memberships")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "memberships"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <Ticket className="h-4 w-4" />
          <span>
            {isAdmin ? "Danh sách thẻ hội viên" : "Thẻ hội viên của tôi"} (
            {memberships.length})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("payments")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "payments"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <Receipt className="h-4 w-4" />
          <span>Lịch sử thanh toán ({payments.length})</span>
          {pendingPaymentsCount > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
              {pendingPaymentsCount} chờ duyệt
            </span>
          )}
        </button>
      </div>

      {/* Tab 1: Bảng giá gói tập */}
      {activeTab === "packages" &&
        (loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Đang tải bảng giá gói tập...
          </div>
        ) : packages.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Chưa có gói tập nào đang mở bán.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {packages.map((pkg) => (
              <div
                key={pkg.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 shadow-sm ${
                  pkg.isActive
                    ? "border-slate-200 bg-white"
                    : "border-slate-200 bg-slate-50 opacity-75"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                      {getLabel(PACKAGE_TYPE_LABELS, pkg.packageType)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        pkg.isActive
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {pkg.isActive ? "Đang bán" : "Ngừng bán"}
                    </span>
                  </div>

                  <h2 className="mt-3 text-lg font-bold text-slate-900">
                    {pkg.name}
                  </h2>
                  <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                    {formatCurrency(pkg.price)}
                  </p>

                  <div className="mt-3 space-y-1 text-sm text-slate-600">
                    <p>
                      Thời hạn: <strong>{pkg.durationDays} ngày</strong>
                    </p>
                    <p>
                      Số buổi:{" "}
                      <strong>
                        {pkg.totalSessions === null
                          ? "Không giới hạn"
                          : `${pkg.totalSessions} buổi`}
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex gap-2 border-t border-slate-100 pt-4">
                  {pkg.isActive && !isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPkg(pkg);
                        setPaymentMethod("BankTransfer");
                        setStartDate(
                          pkg.packageType === "Monthly" &&
                            chainedMonthlyStartDate
                            ? chainedMonthlyStartDate
                            : getTodayIsoDate()
                        );
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      Mua gói ngay
                    </button>
                  )}

                  {isAdmin && (
                    <div className="flex w-full flex-col gap-2">
                      {pkg.isActive && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPkg(pkg);
                            setPaymentMethod("Cash");
                            setErrorMsg(null);
                            setSuccessMsg(null);
                          }}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <ShoppingCart className="h-3.5 w-3.5" />
                          <span>Bán gói tại quầy</span>
                        </button>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openEditPackageModal(pkg)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          disabled={togglingPkgId === pkg.id}
                          onClick={() => void handleTogglePackageActive(pkg)}
                          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                            pkg.isActive
                              ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          <Power className="h-3.5 w-3.5" />
                          <span>
                            {togglingPkgId === pkg.id
                              ? "Đang lưu..."
                              : pkg.isActive
                              ? "Ngừng bán"
                              : "Mở bán"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}

      {/* Tab 2: Danh sách thẻ hội viên */}
      {activeTab === "memberships" && (
        <div className="space-y-3">
          <div className="relative sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={membershipSearch}
              onChange={(e) => setMembershipSearch(e.target.value)}
              placeholder={
                isAdmin
                  ? "Tìm theo mã thẻ, tên hội viên, tên gói..."
                  : "Tìm theo mã thẻ hoặc tên gói..."
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Mã thẻ</th>
                    {isAdmin && <th className="px-4 py-3">Hội viên</th>}
                    <th className="px-4 py-3">Gói tập</th>
                    <th className="px-4 py-3">Loại gói</th>
                    <th className="px-4 py-3">Hiệu lực</th>
                    <th className="px-4 py-3">Buổi còn lại</th>
                    <th className="px-4 py-3">Trạng thái thực tế</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={isAdmin ? 7 : 6}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Đang tải danh sách thẻ hội viên...
                      </td>
                    </tr>
                  ) : filteredMemberships.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isAdmin ? 7 : 6}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Chưa có thẻ hội viên nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredMemberships.map((m) => (
                    <tr key={m.membershipId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        #{m.membershipId}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {m.memberName}
                        </td>
                      )}
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {m.packageName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {getLabel(PACKAGE_TYPE_LABELS, m.packageType)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatDate(m.startDate)} → {formatDate(m.endDate)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {m.sessionsLeft === null
                          ? "Không giới hạn"
                          : `${m.sessionsLeft} buổi`}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            MEMBERSHIP_BADGE[m.effectiveStatus]
                          }`}
                        >
                          {getLabel(
                            MEMBERSHIP_STATUS_LABELS,
                            m.effectiveStatus
                          )}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* Tab 3: Lịch sử thanh toán */}
      {activeTab === "payments" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={paymentSearch}
                onChange={(e) => setPaymentSearch(e.target.value)}
                placeholder={
                  isAdmin
                    ? "Tìm theo mã GD, hội viên, tên gói..."
                    : "Tìm theo mã GD hoặc tên gói..."
                }
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <select
              value={paymentStatusFilter}
              onChange={(e) => setPaymentStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500"
            >
              <option value="">Tất cả trạng thái</option>
              {(Object.keys(PAYMENT_STATUS_LABELS) as PaymentStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {PAYMENT_STATUS_LABELS[st]}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Mã GD</th>
                    {isAdmin && <th className="px-4 py-3">Hội viên</th>}
                    <th className="px-4 py-3">Gói tập &amp; Hiệu lực</th>
                    <th className="px-4 py-3">Số tiền thực thu</th>
                    <th className="px-4 py-3">Phương thức</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={isAdmin ? 8 : 7}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Đang tải lịch sử thanh toán...
                      </td>
                    </tr>
                  ) : filteredPayments.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isAdmin ? 8 : 7}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Chưa có giao dịch thanh toán nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          #{p.id}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 font-medium text-slate-800">
                            {p.memberName}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {p.packageName}
                          </p>
                          <p className="text-xs text-slate-500">
                            Thẻ #{p.membershipId} •{" "}
                            {getLabel(PACKAGE_TYPE_LABELS, p.packageType)} •{" "}
                            {formatDate(p.membershipStartDate)} →{" "}
                            {formatDate(p.membershipEndDate)}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">
                          {formatCurrency(p.amount)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {getLabel(PAYMENT_METHOD_LABELS, p.paymentMethod)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              PAYMENT_STATUS_BADGE[p.status]
                            }`}
                          >
                            {getLabel(PAYMENT_STATUS_LABELS, p.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {formatDateTime(p.paidAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {p.status === "Pending" ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setQrPayment(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <QrCode className="h-3.5 w-3.5" />
                                <span>{isAdmin ? "QR" : "Mã QR"}</span>
                              </button>
                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    disabled={actingPaymentId === p.id}
                                    onClick={() => void handleApprovePayment(p)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Duyệt</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actingPaymentId === p.id}
                                    onClick={() => void handleRejectPayment(p)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    <span>Từ chối</span>
                                  </button>
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Mua gói tập */}
      {selectedPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {isAdmin ? "Bán gói tại quầy (Kích hoạt ngay)" : "Xác nhận mua gói tập"}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedPkg(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handlePurchase} className="mt-4 space-y-4">
              {isAdmin && (
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Chọn hội viên mua gói
                  </label>
                  <select
                    required
                    value={buyerUserId}
                    onChange={(e) => setBuyerUserId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    {memberOptions.length === 0 ? (
                      <option value="">Chưa có hội viên nào</option>
                    ) : (
                      memberOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          #{m.id} — {m.fullName} ({m.email})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              <div className="rounded-xl bg-slate-50 p-4 text-sm">
                <p className="font-bold text-slate-900">{selectedPkg.name}</p>
                <p className="mt-1 text-slate-600">
                  {getLabel(PACKAGE_TYPE_LABELS, selectedPkg.packageType)} •{" "}
                  {selectedPkg.durationDays} ngày •{" "}
                  {selectedPkg.totalSessions === null
                    ? "Không giới hạn buổi"
                    : `${selectedPkg.totalSessions} buổi`}
                </p>
                <p className="mt-2 text-lg font-extrabold text-emerald-700">
                  {formatCurrency(selectedPkg.price)}
                </p>
              </div>

              {selectedPkg.packageType === "Monthly" &&
                latestMonthlyEndDate &&
                chainedMonthlyStartDate && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                    Bạn đang có gói tháng có hiệu lực đến{" "}
                    <strong>{formatDate(latestMonthlyEndDate)}</strong>. Gói mới
                    sẽ <strong>tự động nối tiếp</strong> từ ngày{" "}
                    <strong>{formatDate(chainedMonthlyStartDate)}</strong> (không
                    bị chồng thời gian).
                  </div>
                )}

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Ngày bắt đầu hiệu lực
                </label>
                <input
                  type="date"
                  required
                  min={
                    selectedPkg.packageType === "Monthly" &&
                    chainedMonthlyStartDate
                      ? chainedMonthlyStartDate
                      : todayIso
                  }
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Phương thức thanh toán
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map(
                    (method) => (
                      <option key={method} value={method}>
                        {PAYMENT_METHOD_LABELS[method]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={purchasing}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {purchasing
                    ? "Đang tạo đơn..."
                    : isAdmin
                    ? "Thanh toán & Kích hoạt"
                    : "Tạo đơn & Hiện mã QR thanh toán"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Mã QR thanh toán VietQR */}
      {qrPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <QrCode className="h-5 w-5 text-emerald-600" />
                <span>Thanh toán QR — GD #{qrPayment.id}</span>
              </h2>
              <button
                type="button"
                onClick={() => setQrPayment(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-4">
                {qrLoading ? (
                  <div className="flex h-[240px] w-[240px] items-center justify-center text-sm text-slate-500">
                    Đang tạo mã QR...
                  </div>
                ) : qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Mã VietQR thanh toán GD #${qrPayment.id}`}
                    className="h-[240px] w-[240px] rounded-lg border border-slate-200 bg-white p-2"
                  />
                ) : (
                  <div className="flex h-[240px] w-[240px] items-center justify-center text-sm text-rose-600">
                    Không tạo được mã QR.
                  </div>
                )}
                <p className="mt-2 text-xs font-medium text-slate-500">
                  Mã QR chuẩn VietQR / NAPAS 247 (tạo trực tiếp offline)
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Ngân hàng</span>
                  <span className="font-semibold text-slate-900">
                    {BANK_PAYMENT_CONFIG.bankName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Số tài khoản</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-semibold text-slate-900">
                      {BANK_PAYMENT_CONFIG.accountNo}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText("accountNo", BANK_PAYMENT_CONFIG.accountNo)
                      }
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-emerald-600"
                      title="Sao chép số tài khoản"
                    >
                      {copiedField === "accountNo" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Chủ tài khoản</span>
                  <span className="font-semibold text-slate-900">
                    {BANK_PAYMENT_CONFIG.accountName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Số tiền</span>
                  <span className="text-base font-extrabold text-emerald-700">
                    {formatCurrency(qrPayment.amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Nội dung CK</span>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-xs font-bold text-amber-800">
                      {buildPaymentTransferNote(qrPayment.id)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          "note",
                          buildPaymentTransferNote(qrPayment.id)
                        )
                      }
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-emerald-600"
                      title="Sao chép nội dung chuyển khoản"
                    >
                      {copiedField === "note" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-2 text-xs text-slate-600">
                  Thẻ <strong>#{qrPayment.membershipId}</strong> •{" "}
                  {qrPayment.packageName} • Hiệu lực dự kiến:{" "}
                  <strong>
                    {formatDate(qrPayment.membershipStartDate)} →{" "}
                    {formatDate(qrPayment.membershipEndDate)}
                  </strong>
                </div>
              </div>

              {qrPayment.status === "Pending" && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                  Đang chờ <strong>Admin kiểm tra &amp; duyệt thanh toán</strong>.
                  Thẻ sẽ tự động kích hoạt ngay sau khi Admin xác nhận.
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                {isAdmin && qrPayment.status === "Pending" && (
                  <>
                    <button
                      type="button"
                      disabled={actingPaymentId === qrPayment.id}
                      onClick={() => void handleRejectPayment(qrPayment)}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      Từ chối
                    </button>
                    <button
                      type="button"
                      disabled={actingPaymentId === qrPayment.id}
                      onClick={() => void handleApprovePayment(qrPayment)}
                      className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Duyệt thanh toán
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setQrPayment(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tạo gói tập (Admin) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Tạo gói tập mới
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePackage} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Tên gói tập
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="VD: Gym Tự Do 3 Tháng"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Loại gói
                  </label>
                  <select
                    value={newType}
                    onChange={(e) => {
                      const next = e.target.value as PackageType;
                      setNewType(next);
                      if (next === "Monthly") {
                        setNewTotalSessions("");
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    {(Object.keys(PACKAGE_TYPE_LABELS) as PackageType[]).map(
                      (t) => (
                        <option key={t} value={t}>
                          {PACKAGE_TYPE_LABELS[t]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Thời hạn (ngày)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newDurationDays}
                    onChange={(e) => setNewDurationDays(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {newType !== "Monthly" && (
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Tổng số buổi
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newTotalSessions}
                    onChange={(e) => setNewTotalSessions(e.target.value)}
                    placeholder="VD: 12"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Giá niêm yết (VNĐ)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1000"
                  required
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingPkg}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {creatingPkg ? "Đang tạo..." : "Lưu gói tập"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Sửa gói tập (Admin) */}
      {editingPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Chỉnh sửa gói tập #{editingPkg.id}
              </h2>
              <button
                type="button"
                onClick={() => setEditingPkg(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditPackage} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Tên gói tập
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Loại gói
                  </label>
                  <select
                    value={editType}
                    onChange={(e) => {
                      const next = e.target.value as PackageType;
                      setEditType(next);
                      if (next === "Monthly") {
                        setEditTotalSessions("");
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    {(Object.keys(PACKAGE_TYPE_LABELS) as PackageType[]).map(
                      (t) => (
                        <option key={t} value={t}>
                          {PACKAGE_TYPE_LABELS[t]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Thời hạn (ngày)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editDurationDays}
                    onChange={(e) => setEditDurationDays(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {editType !== "Monthly" && (
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Tổng số buổi
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editTotalSessions}
                    onChange={(e) => setEditTotalSessions(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Giá niêm yết (VNĐ)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1000"
                  required
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPkg(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEditPkg}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {savingEditPkg ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
