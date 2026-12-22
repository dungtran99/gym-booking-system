import {
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { ApiResponse } from "../types/auth";
import {
  CLASS_REGISTRATION_STATUS_LABELS,
  ClassRegistrationStatus,
  getLabel,
  GYM_CLASS_STATUS_LABELS,
  GymClassStatus,
  PACKAGE_TYPE_LABELS,
} from "../utils/labels";

interface GymClassItem {
  id: number;
  className: string;
  instructorId: number;
  instructorName: string;
  startTime: string;
  endTime: string;
  status: GymClassStatus;
  maxCapacity: number;
  enrolledCount: number;
  remainingSlots: number;
  fillRatePercent: number;
}

interface MyRegistrationItem {
  id: number;
  classId: number;
  membershipId: number;
  status: ClassRegistrationStatus;
  registeredAt: string;
}

interface ActiveMembershipOption {
  membershipId: number;
  packageName: string;
  packageType: string;
  sessionsLeft: number | null;
}

interface PtOption {
  id: number;
  fullName: string;
  specialty: string;
}

interface ClassDetailStudent {
  id: number;
  status: ClassRegistrationStatus;
  registeredAt: string;
  membership: {
    id: number;
    user: {
      id: number;
      fullName: string;
      email: string;
      phone: string | null;
    };
  };
}

interface GymClassDetailResponse extends GymClassItem {
  registrations?: ClassDetailStudent[];
}

const STATUS_FILTERS: Array<{ label: string; value: string }> = [
  { label: "Tất cả trạng thái", value: "" },
  { label: GYM_CLASS_STATUS_LABELS.Scheduled, value: "Scheduled" },
  { label: GYM_CLASS_STATUS_LABELS.Completed, value: "Completed" },
  { label: GYM_CLASS_STATUS_LABELS.Cancelled, value: "Cancelled" },
];

const CLASS_STATUS_BADGE: Record<GymClassStatus, string> = {
  Scheduled: "bg-emerald-100 text-emerald-700",
  Completed: "bg-sky-100 text-sky-700",
  Cancelled: "bg-slate-200 text-slate-600",
};

const REG_STATUS_BADGE: Record<ClassRegistrationStatus, string> = {
  Confirmed: "bg-emerald-100 text-emerald-700",
  Attended: "bg-sky-100 text-sky-700",
  Cancelled: "bg-slate-200 text-slate-600",
};

function formatTimeRange(startIso: string, endIso: string) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const dateStr = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
  }).format(start);
  const timeFmt = new Intl.DateTimeFormat("vi-VN", {
    timeStyle: "short",
  });
  return `${dateStr} • ${timeFmt.format(start)} - ${timeFmt.format(end)}`;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getDefaultClassTimes(): { start: string; end: string } {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(10, 0, 0, 0);
  const end = new Date(tomorrow.getTime() + 60 * 60 * 1000);
  return {
    start: toLocalDateTimeInput(tomorrow),
    end: toLocalDateTimeInput(end),
  };
}

export function GymClassesPage() {
  const { user } = useAuth();
  const isMember = user?.role === "Member";
  const isAdmin = user?.role === "Admin";
  const isStaff = user?.role === "Admin" || user?.role === "PT";

  const [classes, setClasses] = useState<GymClassItem[]>([]);
  const [myRegistrations, setMyRegistrations] = useState<MyRegistrationItem[]>(
    []
  );
  const [activeMemberships, setActiveMemberships] = useState<
    ActiveMembershipOption[]
  >([]);
  const [pts, setPts] = useState<PtOption[]>([]);

  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [cancellingClassId, setCancellingClassId] = useState<number | null>(
    null
  );
  const [cancellingAdminClassId, setCancellingAdminClassId] = useState<
    number | null
  >(null);

  // Modal đăng ký lớp (Member)
  const [registerTarget, setRegisterTarget] = useState<GymClassItem | null>(
    null
  );
  const [selectedMembershipId, setSelectedMembershipId] = useState<string>("");
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);

  // Modal xem học viên (Admin / PT)
  const [detailClass, setDetailClass] = useState<GymClassDetailResponse | null>(
    null
  );
  const [detailLoading, setDetailLoading] = useState(false);

  // Modal tạo lớp mới (Admin)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newInstructorId, setNewInstructorId] = useState("");
  const [newMaxCapacity, setNewMaxCapacity] = useState("15");
  const [newStartTime, setNewStartTime] = useState("");
  const [newEndTime, setNewEndTime] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const fetchClassesAndContext = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [clsRes, regRes, memRes, ptRes] = await Promise.all([
        api.get<ApiResponse<GymClassItem[]>>("/gym-classes", {
          params: statusFilter ? { status: statusFilter } : undefined,
        }),
        isMember
          ? api.get<ApiResponse<MyRegistrationItem[]>>(
              "/gym-classes/my-registrations"
            )
          : Promise.resolve(null),
        isMember
          ? api.get<ApiResponse<ActiveMembershipOption[]>>(
              "/packages-memberships/my-memberships",
              { params: { activeOnly: "true" } }
            )
          : Promise.resolve(null),
        isAdmin
          ? api.get<ApiResponse<PtOption[]>>("/auth/pts")
          : Promise.resolve(null),
      ]);

      setClasses(clsRes.data.data);
      if (regRes) {
        setMyRegistrations(regRes.data.data);
      }
      if (memRes) {
        const eligible = memRes.data.data.filter(
          (m) => m.packageType !== "PT_1on1"
        );
        setActiveMemberships(eligible);
        if (eligible.length > 0) {
          setSelectedMembershipId((prev) =>
            eligible.some((m) => String(m.membershipId) === prev)
              ? prev
              : String(eligible[0].membershipId)
          );
        } else {
          setSelectedMembershipId("");
        }
      }
      if (ptRes) {
        setPts(ptRes.data.data);
        if (ptRes.data.data.length > 0) {
          setNewInstructorId((prev) =>
            prev ? prev : String(ptRes.data.data[0].id)
          );
        }
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, isMember, isAdmin]);

  useEffect(() => {
    void fetchClassesAndContext();
  }, [fetchClassesAndContext]);

  const getMyClassRegistration = (
    classId: number
  ): MyRegistrationItem | null => {
    const matches = myRegistrations.filter((r) => r.classId === classId);
    return (
      matches.find((r) => r.status === "Confirmed") ??
      matches.find((r) => r.status === "Attended") ??
      null
    );
  };

  const openRegisterModal = (cls: GymClassItem) => {
    setRegisterTarget(cls);
    setRegisterError(null);
    setSuccessMsg(null);
    setSelectedMembershipId(
      activeMemberships.length > 0
        ? String(activeMemberships[0].membershipId)
        : ""
    );
  };

  const handleConfirmRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerTarget || !selectedMembershipId) return;
    setRegistering(true);
    setRegisterError(null);
    setSuccessMsg(null);
    try {
      await api.post(`/gym-classes/${registerTarget.id}/register`, {
        membershipId: Number(selectedMembershipId),
      });
      setSuccessMsg(
        `Đăng ký lớp "${registerTarget.className}" thành công!`
      );
      setRegisterTarget(null);
      await fetchClassesAndContext();
    } catch (err) {
      setRegisterError(getApiErrorMessage(err));
    } finally {
      setRegistering(false);
    }
  };

  const handleCancelRegistration = async (
    cls: GymClassItem,
    membershipId: number
  ) => {
    setCancellingClassId(cls.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/gym-classes/${cls.id}/cancel-registration`, {
        membershipId,
      });
      setSuccessMsg(`Đã hủy đăng ký lớp "${cls.className}".`);
      await fetchClassesAndContext();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setCancellingClassId(null);
    }
  };

  const handleViewStudents = async (classId: number) => {
    setDetailLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.get<ApiResponse<GymClassDetailResponse>>(
        `/gym-classes/${classId}`
      );
      setDetailClass(res.data.data);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCancelGymClass = async (cls: GymClassItem) => {
    const confirmed = window.confirm(
      `Bạn chắc chắn muốn hủy lớp "${cls.className}"? Tất cả lượt đăng ký đã xác nhận của học viên trong lớp này sẽ tự động chuyển sang Đã hủy.`
    );
    if (!confirmed) return;

    setCancellingAdminClassId(cls.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.patch<
        ApiResponse<{ cancelledRegistrationsCount: number }>
      >(`/gym-classes/${cls.id}/cancel`);
      setSuccessMsg(
        `Đã hủy lớp "${cls.className}" (và ${res.data.data.cancelledRegistrationsCount} lượt đăng ký liên quan).`
      );
      await fetchClassesAndContext();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setCancellingAdminClassId(null);
    }
  };

  const openCreateClassModal = () => {
    const defaults = getDefaultClassTimes();
    setNewClassName("");
    setNewInstructorId(pts[0] ? String(pts[0].id) : "");
    setNewMaxCapacity("15");
    setNewStartTime(defaults.start);
    setNewEndTime(defaults.end);
    setCreateError(null);
    setSuccessMsg(null);
    setShowCreateModal(true);
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setSuccessMsg(null);

    const startDate = new Date(newStartTime);
    const endDate = new Date(newEndTime);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setCreateError("Thời gian bắt đầu/kết thúc không hợp lệ.");
      return;
    }
    if (startDate.getTime() < Date.now()) {
      setCreateError("Không thể tạo lớp học vào thời gian trong quá khứ.");
      return;
    }
    if (endDate <= startDate) {
      setCreateError("Thời gian kết thúc phải sau thời gian bắt đầu.");
      return;
    }

    setCreating(true);
    try {
      await api.post("/gym-classes", {
        className: newClassName.trim(),
        instructorId: Number(newInstructorId),
        maxCapacity: Number(newMaxCapacity),
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
      });
      setShowCreateModal(false);
      setSuccessMsg(`Tạo lớp học "${newClassName.trim()}" thành công!`);
      await fetchClassesAndContext();
    } catch (err) {
      setCreateError(getApiErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Users className="h-6 w-6 text-emerald-600" />
            <span>Lớp học nhóm</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Dữ liệu trực tiếp từ SQL View <code>v_class_fill_rate</code> — đăng
            ký qua Stored Function <code>fn_register_gym_class</code> khóa dòng
            chống vượt sức chứa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500"
          >
            {STATUS_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {isAdmin && (
            <button
              type="button"
              onClick={openCreateClassModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo lớp học nhóm</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void fetchClassesAndContext()}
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

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải danh sách lớp học nhóm...
        </div>
      ) : classes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Không có lớp học nào khớp bộ lọc hiện tại.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {classes.map((cls) => {
            const percent = Math.min(100, Math.max(0, cls.fillRatePercent));
            const myReg = isMember ? getMyClassRegistration(cls.id) : null;
            const isFull = cls.remainingSlots <= 0;
            const isClassEnded =
              cls.status === "Completed" ||
              new Date(cls.endTime).getTime() < Date.now();
            const isMyRegMissed = myReg?.status === "Confirmed" && isClassEnded;

            return (
              <div
                key={cls.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-semibold text-slate-900">
                      {cls.className}
                    </h2>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        CLASS_STATUS_BADGE[cls.status]
                      }`}
                    >
                      {getLabel(GYM_CLASS_STATUS_LABELS, cls.status)}
                    </span>
                  </div>

                  {myReg &&
                    (isMyRegMissed ? (
                      <span className="mt-2 inline-flex rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
                        Vắng mặt (đã tính buổi)
                      </span>
                    ) : (
                      <span
                        className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          REG_STATUS_BADGE[myReg.status]
                        }`}
                      >
                        {myReg.status === "Confirmed"
                          ? "Bạn đã đăng ký"
                          : "Bạn đã tham gia"}
                      </span>
                    ))}

                  <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                    <p className="flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-slate-400" />
                      <span>HLV: {cls.instructorName}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-slate-400" />
                      <span>{formatTimeRange(cls.startTime, cls.endTime)}</span>
                    </p>
                  </div>
                </div>

                <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                      <span className="text-slate-600">
                        Sức chứa: {cls.enrolledCount}/{cls.maxCapacity} học viên
                        ({cls.fillRatePercent}%)
                      </span>
                      <span
                        className={`font-semibold ${
                          isFull ? "text-rose-600" : "text-emerald-700"
                        }`}
                      >
                        {isFull ? "Hết chỗ" : `Còn ${cls.remainingSlots} chỗ`}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isFull ? "bg-rose-500" : "bg-emerald-500"
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>

                  {isMember &&
                    myReg?.status === "Confirmed" &&
                    cls.status === "Scheduled" &&
                    !isClassEnded && (
                      <button
                      type="button"
                      disabled={cancellingClassId === cls.id}
                      onClick={() =>
                        void handleCancelRegistration(cls, myReg.membershipId)
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>
                        {cancellingClassId === cls.id
                          ? "Đang hủy..."
                          : "Hủy đăng ký"}
                      </span>
                    </button>
                  )}

                  {isMember && !myReg && cls.status === "Scheduled" && (
                    <button
                      type="button"
                      disabled={isFull}
                      onClick={() => openRegisterModal(cls)}
                      className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      {isFull ? "Đã đầy chỗ" : "Đăng ký lớp"}
                    </button>
                  )}

                  {isStaff && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={detailLoading}
                        onClick={() => void handleViewStudents(cls.id)}
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                      >
                        Xem danh sách học viên
                      </button>
                      {isAdmin && cls.status === "Scheduled" && (
                        <button
                          type="button"
                          disabled={cancellingAdminClassId === cls.id}
                          onClick={() => void handleCancelGymClass(cls)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>
                            {cancellingAdminClassId === cls.id
                              ? "Đang hủy..."
                              : "Hủy lớp"}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Đăng ký lớp (Member) */}
      {registerTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Đăng ký lớp học nhóm
              </h2>
              <button
                type="button"
                onClick={() => setRegisterTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {registerError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {registerError}
              </div>
            )}

            <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-sm">
              <p className="font-bold text-slate-900">
                {registerTarget.className}
              </p>
              <p className="mt-1 text-slate-600">
                HLV: {registerTarget.instructorName}
              </p>
              <p className="text-slate-600">
                {formatTimeRange(
                  registerTarget.startTime,
                  registerTarget.endTime
                )}
              </p>
            </div>

            {activeMemberships.length === 0 ? (
              <div className="mt-4 space-y-4 text-sm text-slate-600">
                <p>
                  Bạn chưa có thẻ Gói tháng hoặc Gói buổi nào đang hoạt động để
                  đăng ký lớp nhóm (thẻ PT 1-1 chỉ dùng cho đặt lịch PT 1-1).
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRegisterTarget(null)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                  <Link
                    to="/packages"
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Mua gói tập ngay
                  </Link>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleConfirmRegister}
                className="mt-4 space-y-4"
              >
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Chọn thẻ hội viên sử dụng
                  </label>
                  <select
                    required
                    value={selectedMembershipId}
                    onChange={(e) => setSelectedMembershipId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    {activeMemberships.map((m) => (
                      <option key={m.membershipId} value={m.membershipId}>
                        #{m.membershipId} — {m.packageName} (
                        {getLabel(PACKAGE_TYPE_LABELS, m.packageType)} •{" "}
                        {m.sessionsLeft === null
                          ? "Không giới hạn"
                          : `còn ${m.sessionsLeft} buổi`}
                        )
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRegisterTarget(null)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={registering}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {registering ? "Đang đăng ký..." : "Xác nhận đăng ký"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Xem học viên (Admin / PT) */}
      {detailClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Học viên — {detailClass.className}
                </h2>
                <p className="text-xs text-slate-500">
                  {detailClass.enrolledCount}/{detailClass.maxCapacity} học viên
                  • HLV: {detailClass.instructorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailClass(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 max-h-80 overflow-y-auto">
              {!detailClass.registrations ||
              detailClass.registrations.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  Chưa có học viên nào đăng ký lớp này.
                </p>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Hội viên</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">SĐT</th>
                      <th className="px-3 py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailClass.registrations.map((reg) => {
                      const isDetailEnded =
                        detailClass.status === "Completed" ||
                        new Date(detailClass.endTime).getTime() < Date.now();
                      const isAbsent =
                        reg.status === "Confirmed" && isDetailEnded;
                      return (
                        <tr key={reg.id}>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {reg.membership.user.fullName}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {reg.membership.user.email}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {reg.membership.user.phone ?? "—"}
                          </td>
                          <td className="px-3 py-2">
                            {isAbsent ? (
                              <span className="inline-flex rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
                                Vắng mặt (đã tính buổi)
                              </span>
                            ) : (
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  REG_STATUS_BADGE[reg.status]
                                }`}
                              >
                                {getLabel(
                                  CLASS_REGISTRATION_STATUS_LABELS,
                                  reg.status
                                )}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Tạo lớp học nhóm (Admin) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Tạo lớp học nhóm mới
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateClass} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Tên lớp học
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="VD: Zumba Năng Lượng Tối"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    HLV đứng lớp
                  </label>
                  <select
                    required
                    value={newInstructorId}
                    onChange={(e) => setNewInstructorId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    {pts.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Sức chứa tối đa
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newMaxCapacity}
                    onChange={(e) => setNewMaxCapacity(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Giờ bắt đầu
                </label>
                <input
                  type="datetime-local"
                  required
                  min={toLocalDateTimeInput(new Date())}
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Giờ kết thúc
                </label>
                <input
                  type="datetime-local"
                  required
                  min={newStartTime || toLocalDateTimeInput(new Date())}
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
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
                  disabled={creating}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {creating ? "Đang tạo..." : "Lưu lớp học"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
