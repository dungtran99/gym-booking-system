import {
  BarChart3,
  CheckCircle2,
  CreditCard,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "../contexts/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { ApiResponse, UserRole } from "../types/auth";
import {
  getLabel,
  GYM_CLASS_STATUS_LABELS,
  GymClassStatus,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
} from "../utils/labels";

interface OverviewStats {
  totalMembers: number;
  totalActivePts: number;
  activeMemberships: number;
  totalRevenue: number;
  upcomingClasses: number;
  todayCheckIns: number;
}

interface RevenueResponse {
  byMonth: Array<{
    month: string;
    totalRevenue: number;
    totalTransactions: number;
  }>;
  byMethod: Array<{
    paymentMethod: PaymentMethod;
    totalRevenue: number;
    totalTransactions: number;
  }>;
}

interface TopPtItem {
  ptId: number;
  ptName: string;
  specialty: string;
  experienceYears: number;
  total1on1Sessions: number;
  totalGroupClasses: number;
  totalTeachingSessions: number;
}

interface ClassFillRateItem {
  classId: number;
  className: string;
  instructorName: string;
  startTime: string;
  endTime: string;
  status: GymClassStatus;
  maxCapacity: number;
  enrolledCount: number;
  remainingSlots: number;
  fillRatePercent: number;
}

interface AdminUserItem {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  createdAt: string;
  ptProfile: {
    id: number;
    specialty: string;
    experienceYears: number;
    bio: string | null;
    isActive: boolean;
  } | null;
}

type AdminTab = "reports" | "users";

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(amount);
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

const ROLE_BADGE: Record<UserRole, string> = {
  Admin: "bg-indigo-100 text-indigo-700",
  PT: "bg-amber-100 text-amber-800",
  Member: "bg-emerald-100 text-emerald-700",
};

const CLASS_STATUS_BADGE: Record<GymClassStatus, string> = {
  Scheduled: "bg-emerald-100 text-emerald-700",
  Completed: "bg-sky-100 text-sky-700",
  Cancelled: "bg-slate-200 text-slate-600",
};

export function AdminStatsPage() {
  const { user: currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>("reports");
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [revenue, setRevenue] = useState<RevenueResponse>({
    byMonth: [],
    byMethod: [],
  });
  const [topPts, setTopPts] = useState<TopPtItem[]>([]);
  const [fillRates, setFillRates] = useState<ClassFillRateItem[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [userSearch, setUserSearch] = useState<string>("");

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal tạo User
  const [showUserModal, setShowUserModal] = useState(false);
  const [uFullName, setUFullName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPhone, setUPhone] = useState("");
  const [uPassword, setUPassword] = useState("Password123!");
  const [uRole, setURole] = useState<UserRole>("PT");
  const [userModalError, setUserModalError] = useState<string | null>(null);
  const [creatingUser, setCreatingUser] = useState(false);

  // Modal tạo Hồ sơ PT (cho phép chọn bất kỳ user chưa có hồ sơ PT để demo Trigger trg_validate_pt_role)
  const [showPtModal, setShowPtModal] = useState(false);
  const [ptUserId, setPtUserId] = useState("");
  const [ptSpecialty, setPtSpecialty] = useState("");
  const [ptYears, setPtYears] = useState("2");
  const [ptBio, setPtBio] = useState("");
  const [ptModalError, setPtModalError] = useState<string | null>(null);
  const [creatingPt, setCreatingPt] = useState(false);
  const [togglingPtId, setTogglingPtId] = useState<number | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<number | null>(null);

  // Modal sửa hồ sơ PT (Admin)
  const [editingPt, setEditingPt] = useState<{
    ptProfileId: number;
    fullName: string;
    specialty: string;
    experienceYears: string;
    bio: string;
  } | null>(null);
  const [editPtError, setEditPtError] = useState<string | null>(null);
  const [savingPtEdit, setSavingPtEdit] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ovRes, revRes, ptRes, fillRes, userRes] = await Promise.all([
        api.get<ApiResponse<OverviewStats>>("/admin-stats/overview"),
        api.get<ApiResponse<RevenueResponse>>("/admin-stats/revenue"),
        api.get<ApiResponse<TopPtItem[]>>("/admin-stats/top-pts"),
        api.get<ApiResponse<ClassFillRateItem[]>>(
          "/admin-stats/class-fill-rate"
        ),
        api.get<ApiResponse<AdminUserItem[]>>("/auth/users", {
          params: roleFilter ? { role: roleFilter } : undefined,
        }),
      ]);
      setOverview(ovRes.data.data);
      setRevenue(revRes.data.data);
      setTopPts(ptRes.data.data);
      setFillRates(fillRes.data.data);
      setUsers(userRes.data.data);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [roleFilter]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const usersWithoutPtProfile = users.filter((u) => !u.ptProfile);
  const filteredUsers = users.filter((u) => {
    const keyword = userSearch.trim().toLowerCase();
    if (!keyword) return true;
    return (
      u.fullName.toLowerCase().includes(keyword) ||
      u.email.toLowerCase().includes(keyword) ||
      (u.phone ?? "").toLowerCase().includes(keyword) ||
      String(u.id) === keyword
    );
  });

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserModalError(null);
    setSuccessMsg(null);
    setCreatingUser(true);
    try {
      await api.post("/auth/users", {
        fullName: uFullName.trim(),
        email: uEmail.trim(),
        phone: uPhone.trim() || undefined,
        password: uPassword,
        role: uRole,
      });
      setShowUserModal(false);
      setSuccessMsg(`Đã tạo tài khoản "${uEmail.trim()}" (${uRole}) thành công.`);
      setUFullName("");
      setUEmail("");
      setUPhone("");
      setUPassword("Password123!");
      await fetchAll();
    } catch (err) {
      setUserModalError(getApiErrorMessage(err));
    } finally {
      setCreatingUser(false);
    }
  };

  const handleCreatePtProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setPtModalError(null);
    setSuccessMsg(null);
    if (!ptUserId) {
      setPtModalError("Vui lòng chọn tài khoản.");
      return;
    }
    setCreatingPt(true);
    try {
      await api.post("/auth/pt-profiles", {
        userId: Number(ptUserId),
        specialty: ptSpecialty.trim(),
        experienceYears: Number(ptYears),
        bio: ptBio.trim() || null,
      });
      setShowPtModal(false);
      setSuccessMsg("Đã tạo hồ sơ PT thành công.");
      setPtSpecialty("");
      setPtYears("2");
      setPtBio("");
      await fetchAll();
    } catch (err) {
      setPtModalError(getApiErrorMessage(err));
    } finally {
      setCreatingPt(false);
    }
  };

  const handleTogglePtActive = async (
    ptProfileId: number,
    currentActive: boolean
  ) => {
    setTogglingPtId(ptProfileId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/auth/pt-profiles/${ptProfileId}`, {
        isActive: !currentActive,
      });
      setSuccessMsg(
        `Đã ${!currentActive ? "kích hoạt lại" : "tạm ngừng"} hồ sơ PT #${ptProfileId}.`
      );
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setTogglingPtId(null);
    }
  };

  const handleDeleteUser = async (target: AdminUserItem) => {
    const confirmed = window.confirm(
      `Bạn chắc chắn muốn xóa tài khoản "${target.fullName}" (${target.email})? Thao tác này không thể hoàn tác.`
    );
    if (!confirmed) return;

    setDeletingUserId(target.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.delete(`/auth/users/${target.id}`);
      setSuccessMsg(
        `Đã xóa tài khoản "${target.fullName}" (${target.email}) thành công.`
      );
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleSavePtEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPt) return;
    setEditPtError(null);
    setSuccessMsg(null);
    setSavingPtEdit(true);
    try {
      await api.patch(`/auth/pt-profiles/${editingPt.ptProfileId}`, {
        specialty: editingPt.specialty.trim(),
        experienceYears: Number(editingPt.experienceYears),
        bio: editingPt.bio.trim() || null,
      });
      setSuccessMsg(`Đã cập nhật hồ sơ PT "${editingPt.fullName}".`);
      setEditingPt(null);
      await fetchAll();
    } catch (err) {
      setEditPtError(getApiErrorMessage(err));
    } finally {
      setSavingPtEdit(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <BarChart3 className="h-6 w-6 text-emerald-600" />
            <span>Thống kê &amp; Quản trị Admin</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tổng hợp trực tiếp từ 3 SQL Views (<code>v_monthly_revenue</code>,{" "}
            <code>v_top_pts</code>, <code>v_class_fill_rate</code>) và quản trị
            tài khoản/hồ sơ PT.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchAll()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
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
          onClick={() => setActiveTab("reports")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "reports"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          <span>Báo cáo &amp; Biểu đồ</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("users")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "users"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Quản trị Tài khoản &amp; PT ({users.length})</span>
        </button>
      </div>

      {/* Tab 1: Báo cáo & Biểu đồ */}
      {activeTab === "reports" && (
        <div className="space-y-6">
          {/* 6 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Tổng doanh thu thực thu
              </p>
              <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                {overview ? formatCurrency(overview.totalRevenue) : "—"}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Hội viên (Member)
              </p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {overview?.totalMembers ?? "—"}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Thẻ đang hoạt động
              </p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {overview?.activeMemberships ?? "—"}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                PT đang nhận dạy
              </p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {overview?.totalActivePts ?? "—"}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Lớp sắp diễn ra
              </p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {overview?.upcomingClasses ?? "—"}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Lượt Check-in hôm nay
              </p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {overview?.todayCheckIns ?? "—"}
              </p>
            </div>
          </div>

          {/* Biểu đồ Doanh thu + Top PT */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">
                Doanh thu theo tháng (v_monthly_revenue)
              </h2>
              <div className="mt-4 h-64 w-full">
                {revenue.byMonth.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">
                    Chưa có dữ liệu thanh toán.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={revenue.byMonth}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="month" fontSize={12} />
                      <YAxis
                        fontSize={12}
                        tickFormatter={(v: number) =>
                          `${Math.round(v / 1000000)}tr`
                        }
                      />
                      <Tooltip
                        formatter={(value: unknown) => [
                          formatCurrency(Number(value)),
                          "Doanh thu",
                        ]}
                      />
                      <Bar
                        dataKey="totalRevenue"
                        fill="#10b981"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>Phân bổ theo phương thức thanh toán</span>
                </p>
                <div className="space-y-1.5 text-sm">
                  {revenue.byMethod.map((item) => (
                    <div
                      key={item.paymentMethod}
                      className="flex items-center justify-between"
                    >
                      <span className="text-slate-700">
                        {getLabel(PAYMENT_METHOD_LABELS, item.paymentMethod)} (
                        {item.totalTransactions} GD)
                      </span>
                      <span className="font-semibold text-slate-900">
                        {formatCurrency(item.totalRevenue)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">
                Top Huấn luyện viên (v_top_pts)
              </h2>
              <div className="mt-4 h-64 w-full">
                {topPts.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">
                    Chưa có dữ liệu huấn luyện viên.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topPts}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="ptName" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Bar
                        dataKey="total1on1Sessions"
                        name="Buổi PT 1-1"
                        stackId="a"
                        fill="#f59e0b"
                      />
                      <Bar
                        dataKey="totalGroupClasses"
                        name="Lớp học nhóm"
                        stackId="a"
                        fill="#6366f1"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-4">
                <div className="space-y-1.5 text-sm">
                  {topPts.map((pt) => (
                    <div
                      key={pt.ptId}
                      className="flex items-center justify-between"
                    >
                      <span className="text-slate-700">
                        <strong>{pt.ptName}</strong> — {pt.specialty} (
                        {pt.experienceYears} năm)
                      </span>
                      <span className="font-semibold text-slate-900">
                        {pt.totalTeachingSessions} buổi
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Bảng tỷ lệ lấp đầy lớp */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Tỷ lệ lấp đầy lớp học nhóm (v_class_fill_rate)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Lớp học</th>
                    <th className="px-4 py-3">HLV</th>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3">Sĩ số</th>
                    <th className="px-4 py-3">Tỷ lệ lấp đầy</th>
                    <th className="px-4 py-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fillRates.map((item) => (
                    <tr key={item.classId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.className}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.instructorName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDateTime(item.startTime)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.enrolledCount}/{item.maxCapacity} (còn{" "}
                        {item.remainingSlots})
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(0, item.fillRatePercent)
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-slate-700">
                            {item.fillRatePercent}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            CLASS_STATUS_BADGE[item.status]
                          }`}
                        >
                          {getLabel(GYM_CLASS_STATUS_LABELS, item.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Quản trị Tài khoản & Hồ sơ PT */}
      {activeTab === "users" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm theo tên, email, SĐT..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-700 outline-none focus:border-emerald-500"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500"
              >
                <option value="">Tất cả vai trò</option>
                <option value="Admin">Admin</option>
                <option value="PT">PT</option>
                <option value="Member">Member</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPtUserId(
                    usersWithoutPtProfile[0]
                      ? String(usersWithoutPtProfile[0].id)
                      : ""
                  );
                  setPtModalError(null);
                  setShowPtModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Tạo hồ sơ PT</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserModalError(null);
                  setShowUserModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <UserPlus className="h-4 w-4" />
                <span>Tạo tài khoản mới</span>
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Họ tên</th>
                    <th className="px-4 py-3">Email / SĐT</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Hồ sơ PT</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Không tìm thấy tài khoản nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        #{u.id}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {u.fullName}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-700">{u.email}</p>
                        <p className="text-xs text-slate-500">
                          {u.phone ?? "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            ROLE_BADGE[u.role]
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {u.ptProfile ? (
                          <div>
                            <p className="font-medium text-slate-800">
                              {u.ptProfile.specialty} (
                              {u.ptProfile.experienceYears} năm)
                            </p>
                            <p className="text-xs text-slate-500">
                              {u.ptProfile.isActive
                                ? "Đang nhận dạy"
                                : "Đã tạm ngừng"}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Chưa có hồ sơ PT
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {u.ptProfile && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditPtError(null);
                                  setEditingPt({
                                    ptProfileId: u.ptProfile!.id,
                                    fullName: u.fullName,
                                    specialty: u.ptProfile!.specialty,
                                    experienceYears: String(
                                      u.ptProfile!.experienceYears
                                    ),
                                    bio: u.ptProfile!.bio ?? "",
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Sửa PT</span>
                              </button>
                              <button
                                type="button"
                                disabled={togglingPtId === u.ptProfile.id}
                                onClick={() =>
                                  void handleTogglePtActive(
                                    u.ptProfile!.id,
                                    u.ptProfile!.isActive
                                  )
                                }
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-60 ${
                                  u.ptProfile.isActive
                                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                }`}
                              >
                                <Power className="h-3.5 w-3.5" />
                                <span>
                                  {u.ptProfile.isActive
                                    ? "Tạm ngừng PT"
                                    : "Kích hoạt lại"}
                                </span>
                              </button>
                            </>
                          )}
                          {u.id !== currentUser?.id ? (
                            <button
                              type="button"
                              disabled={deletingUserId === u.id}
                              onClick={() => void handleDeleteUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>
                                {deletingUserId === u.id ? "Đang xóa..." : "Xóa"}
                              </span>
                            </button>
                          ) : (
                            !u.ptProfile && (
                              <span className="text-xs text-slate-400">
                                Đang đăng nhập
                              </span>
                            )
                          )}
                        </div>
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

      {/* Modal Tạo tài khoản mới */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Tạo tài khoản mới
              </h2>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {userModalError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {userModalError}
              </div>
            )}

            <form onSubmit={handleCreateUser} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Họ tên
                </label>
                <input
                  type="text"
                  required
                  value={uFullName}
                  onChange={(e) => setUFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    SĐT (tùy chọn)
                  </label>
                  <input
                    type="tel"
                    value={uPhone}
                    onChange={(e) => setUPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Vai trò
                  </label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as UserRole)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="Member">Member</option>
                    <option value="PT">PT</option>
                    <option value="Admin">Admin</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Mật khẩu
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {creatingUser ? "Đang tạo..." : "Lưu tài khoản"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tạo hồ sơ PT */}
      {showPtModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Tạo hồ sơ PT mới
              </h2>
              <button
                type="button"
                onClick={() => setShowPtModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-500">
              Trigger <code>trg_validate_pt_role</code> chỉ cho phép tài khoản có
              vai trò <strong>PT</strong> tạo hồ sơ (chọn thử Member sẽ bị chặn
              ngay từ PostgreSQL).
            </p>

            {ptModalError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {ptModalError}
              </div>
            )}

            <form onSubmit={handleCreatePtProfile} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Chọn tài khoản
                </label>
                <select
                  required
                  value={ptUserId}
                  onChange={(e) => setPtUserId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  {usersWithoutPtProfile.length === 0 ? (
                    <option value="">Không còn tài khoản chưa có hồ sơ PT</option>
                  ) : (
                    usersWithoutPtProfile.map((u) => (
                      <option key={u.id} value={u.id}>
                        #{u.id} — {u.fullName} ({u.role})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Chuyên môn
                  </label>
                  <input
                    type="text"
                    required
                    value={ptSpecialty}
                    onChange={(e) => setPtSpecialty(e.target.value)}
                    placeholder="Boxing, Yoga..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Số năm KN
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={ptYears}
                    onChange={(e) => setPtYears(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Giới thiệu (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={ptBio}
                  onChange={(e) => setPtBio(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPtModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingPt || usersWithoutPtProfile.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  <span>{creatingPt ? "Đang lưu..." : "Tạo hồ sơ PT"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Sửa hồ sơ PT (Admin) */}
      {editingPt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Chỉnh sửa hồ sơ PT — {editingPt.fullName}
              </h2>
              <button
                type="button"
                onClick={() => setEditingPt(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editPtError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {editPtError}
              </div>
            )}

            <form onSubmit={handleSavePtEdit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Chuyên môn
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={editingPt.specialty}
                    onChange={(e) =>
                      setEditingPt((prev) =>
                        prev ? { ...prev, specialty: e.target.value } : null
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Số năm KN
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingPt.experienceYears}
                    onChange={(e) =>
                      setEditingPt((prev) =>
                        prev
                          ? { ...prev, experienceYears: e.target.value }
                          : null
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Giới thiệu (tùy chọn)
                </label>
                <textarea
                  rows={3}
                  value={editingPt.bio}
                  onChange={(e) =>
                    setEditingPt((prev) =>
                      prev ? { ...prev, bio: e.target.value } : null
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPt(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingPtEdit}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {savingPtEdit ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
