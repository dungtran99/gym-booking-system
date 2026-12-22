import {
  CheckCircle2,
  LogOut,
  QrCode,
  RefreshCw,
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
} from "../utils/labels";

interface ActiveMembershipOption {
  membershipId: number;
  userId: number;
  memberName: string;
  packageName: string;
  packageType: string;
  endDate: string;
  sessionsLeft: number | null;
}

type CheckInWindowStatus = "too_early" | "open" | "expired";

interface ConfirmedPtBookingOption {
  id: number;
  startTime: string;
  endTime: string;
  windowStatus: CheckInWindowStatus;
  canCheckIn: boolean;
  pt: { id: number; user: { id: number; fullName: string } };
  membership: {
    id: number;
    sessionsLeft: number | null;
    user: { id: number; fullName: string };
    package: { id: number; name: string };
  };
}

interface ConfirmedClassRegistrationOption {
  id: number;
  windowStatus: CheckInWindowStatus;
  canCheckIn: boolean;
  gymClass: {
    id: number;
    className: string;
    startTime: string;
    endTime: string;
    instructor: { user: { id?: number; fullName: string } };
  };
  membership: {
    id: number;
    sessionsLeft: number | null;
    user: { id: number; fullName: string };
    package: { id: number; name: string };
  };
}

interface EligibleOptionsResponse {
  activeMemberships: ActiveMembershipOption[];
  confirmedPtBookings: ConfirmedPtBookingOption[];
  confirmedClassRegistrations: ConfirmedClassRegistrationOption[];
}

interface CheckInRecord {
  id: number;
  membershipId: number;
  checkInTime: string;
  checkOutTime: string | null;
  membership: {
    id: number;
    status: MembershipStatus;
    sessionsLeft: number | null;
    user: { id: number; fullName: string; email: string; phone: string | null };
    package: { id: number; name: string; packageType: string };
  };
  ptBooking: {
    id: number;
    startTime: string;
    pt: { id: number; user: { id: number; fullName: string } };
  } | null;
  classRegistration: {
    id: number;
    gymClass: { id: number; className: string; startTime: string };
  } | null;
  verifier: { id: number; fullName: string; role: string } | null;
}

interface CheckInSubmitResponse {
  checkIn: { id: number; membershipId: number };
  updatedMembership: {
    id: number;
    status: MembershipStatus;
    sessionsLeft: number | null;
  } | null;
}

type CheckInMode = "pt" | "class" | "free";

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function CheckInsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";

  const [mode, setMode] = useState<CheckInMode>("pt");
  const [options, setOptions] = useState<EligibleOptionsResponse>({
    activeMemberships: [],
    confirmedPtBookings: [],
    confirmedClassRegistrations: [],
  });
  const [checkIns, setCheckIns] = useState<CheckInRecord[]>([]);
  const [activeOnly, setActiveOnly] = useState(false);

  const [selectedPtBookingId, setSelectedPtBookingId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedClassRegId, setSelectedClassRegId] = useState("");
  const [selectedMembershipId, setSelectedMembershipId] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [optRes, listRes] = await Promise.all([
        api.get<ApiResponse<EligibleOptionsResponse>>(
          "/check-ins/eligible-options"
        ),
        api.get<ApiResponse<CheckInRecord[]>>("/check-ins", {
          params: activeOnly ? { activeOnly: "true" } : undefined,
        }),
      ]);
      const opt = optRes.data.data;
      setOptions(opt);
      setCheckIns(listRes.data.data);

      setSelectedPtBookingId((prev) =>
        opt.confirmedPtBookings.some((b) => String(b.id) === prev)
          ? prev
          : opt.confirmedPtBookings[0]
          ? String(opt.confirmedPtBookings[0].id)
          : ""
      );
      setSelectedClassId((prev) =>
        opt.confirmedClassRegistrations.some(
          (r) => String(r.gymClass.id) === prev
        )
          ? prev
          : opt.confirmedClassRegistrations[0]
          ? String(opt.confirmedClassRegistrations[0].gymClass.id)
          : ""
      );
      setSelectedClassRegId((prev) =>
        opt.confirmedClassRegistrations.some((r) => String(r.id) === prev)
          ? prev
          : opt.confirmedClassRegistrations[0]
          ? String(opt.confirmedClassRegistrations[0].id)
          : ""
      );
      setSelectedMembershipId((prev) =>
        opt.activeMemberships.some((m) => String(m.membershipId) === prev)
          ? prev
          : opt.activeMemberships[0]
          ? String(opt.activeMemberships[0].membershipId)
          : ""
      );
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeOnly]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!isAdmin && mode === "free") {
      setMode("pt");
    }
  }, [isAdmin, mode]);

  const classGroups = useMemo(() => {
    const map = new Map<
      number,
      {
        id: number;
        className: string;
        instructorName: string;
        startTime: string;
        canCheckIn: boolean;
        count: number;
      }
    >();
    for (const r of options.confirmedClassRegistrations) {
      const existing = map.get(r.gymClass.id);
      if (existing) {
        existing.count += 1;
        if (r.canCheckIn) existing.canCheckIn = true;
      } else {
        map.set(r.gymClass.id, {
          id: r.gymClass.id,
          className: r.gymClass.className,
          instructorName: r.gymClass.instructor.user.fullName,
          startTime: r.gymClass.startTime,
          canCheckIn: r.canCheckIn,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [options.confirmedClassRegistrations]);

  const filteredClassRegistrations = useMemo(
    () =>
      options.confirmedClassRegistrations.filter(
        (r) => String(r.gymClass.id) === selectedClassId
      ),
    [options.confirmedClassRegistrations, selectedClassId]
  );

  useEffect(() => {
    if (!selectedClassId) {
      if (selectedClassRegId) setSelectedClassRegId("");
      return;
    }
    const matches = options.confirmedClassRegistrations.filter(
      (r) => String(r.gymClass.id) === selectedClassId
    );
    if (!matches.some((r) => String(r.id) === selectedClassRegId)) {
      setSelectedClassRegId(matches[0] ? String(matches[0].id) : "");
    }
  }, [selectedClassId, selectedClassRegId, options.confirmedClassRegistrations]);

  const openPtCount = options.confirmedPtBookings.filter(
    (b) => b.canCheckIn
  ).length;
  const openClassCount = options.confirmedClassRegistrations.filter(
    (r) => r.canCheckIn
  ).length;
  const selectedPtOption = options.confirmedPtBookings.find(
    (b) => String(b.id) === selectedPtBookingId
  );
  const selectedClassOption = options.confirmedClassRegistrations.find(
    (r) => String(r.id) === selectedClassRegId
  );
  const isSubmitDisabled =
    submitting ||
    (mode === "pt" && (!selectedPtOption || !selectedPtOption.canCheckIn)) ||
    (mode === "class" &&
      (!selectedClassOption || !selectedClassOption.canCheckIn)) ||
    (mode === "free" && (!isAdmin || !selectedMembershipId));

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    let payload: {
      membershipId: number;
      ptBookingId: number | null;
      classRegistrationId: number | null;
    } | null = null;

    if (mode === "pt") {
      const target = options.confirmedPtBookings.find(
        (b) => String(b.id) === selectedPtBookingId
      );
      if (!target) {
        setErrorMsg("Vui lòng chọn buổi PT 1-1 cần điểm danh.");
        return;
      }
      payload = {
        membershipId: target.membership.id,
        ptBookingId: target.id,
        classRegistrationId: null,
      };
    } else if (mode === "class") {
      const target = options.confirmedClassRegistrations.find(
        (r) => String(r.id) === selectedClassRegId
      );
      if (!target) {
        setErrorMsg("Vui lòng chọn lượt đăng ký lớp cần điểm danh.");
        return;
      }
      payload = {
        membershipId: target.membership.id,
        ptBookingId: null,
        classRegistrationId: target.id,
      };
    } else {
      const target = options.activeMemberships.find(
        (m) => String(m.membershipId) === selectedMembershipId
      );
      if (!target) {
        setErrorMsg("Vui lòng chọn thẻ hội viên hợp lệ.");
        return;
      }
      payload = {
        membershipId: target.membershipId,
        ptBookingId: null,
        classRegistrationId: null,
      };
    }

    setSubmitting(true);
    try {
      const res = await api.post<ApiResponse<CheckInSubmitResponse>>(
        "/check-ins",
        payload
      );
      const updated = res.data.data.updatedMembership;
      if (updated) {
        const sessionsText =
          updated.sessionsLeft === null
            ? "Không giới hạn buổi"
            : `còn ${updated.sessionsLeft} buổi`;
        setSuccessMsg(
          `Check-in #${res.data.data.checkIn.id} thành công! Trigger đã cập nhật Thẻ #${
            updated.id
          }: ${sessionsText} — Trạng thái: ${getLabel(
            MEMBERSHIP_STATUS_LABELS,
            updated.status
          )}.`
        );
      } else {
        setSuccessMsg("Điểm danh Check-in thành công!");
      }
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async (id: number) => {
    setCheckingOutId(id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/check-ins/${id}/check-out`);
      setSuccessMsg(`Đã ghi nhận Check-out cho lượt điểm danh #${id}.`);
      await fetchAll();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setCheckingOutId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <QrCode className="h-6 w-6 text-emerald-600" />
            <span>Điểm danh Check-in / Check-out</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Xác nhận điểm danh kích hoạt Trigger <code>trg_after_check_in</code>{" "}
            tự trừ buổi, tự chuyển <strong>Hết hạn</strong> khi về 0 và chốt
            trạng thái lịch hẹn.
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

      {/* Khu vực Điểm danh nhanh */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Điểm danh Check-in mới
          </h2>
          {!isAdmin && (
            <p className="text-xs text-slate-500">
              Tài khoản PT chỉ xem và điểm danh các buổi PT 1-1 &amp; lớp nhóm
              do chính mình phụ trách trong khung giờ mở điểm danh.
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode("pt")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
              mode === "pt"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Buổi PT 1-1 ({openPtCount} đang mở /{" "}
            {options.confirmedPtBookings.length})
          </button>
          <button
            type="button"
            onClick={() => setMode("class")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
              mode === "class"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Lớp học nhóm ({openClassCount} đang mở /{" "}
            {options.confirmedClassRegistrations.length})
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setMode("free")}
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                mode === "free"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Tập tự do ({options.activeMemberships.length})
            </button>
          )}
        </div>

        <form onSubmit={handleCheckIn} className="mt-4 space-y-3">
          {mode === "pt" && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Chọn lịch PT 1-1 đã xác nhận
              </label>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <select
                  value={selectedPtBookingId}
                  onChange={(e) => setSelectedPtBookingId(e.target.value)}
                  className="w-full flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  {options.confirmedPtBookings.length === 0 ? (
                    <option value="">Không có lịch PT nào chờ điểm danh</option>
                  ) : (
                    options.confirmedPtBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        [{b.canCheckIn ? "Đang mở" : "Chưa tới giờ"}] Lịch #
                        {b.id} — {b.membership.user.fullName} (Thẻ #
                        {b.membership.id}, còn{" "}
                        {b.membership.sessionsLeft ?? "∞"} buổi) • PT:{" "}
                        {b.pt.user.fullName} • {formatDateTime(b.startTime)}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="submit"
                  disabled={isSubmitDisabled}
                  className="shrink-0 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? "Đang xác nhận..." : "Xác nhận Check-in"}
                </button>
              </div>
              {selectedPtOption && (
                <p
                  className={`mt-1.5 text-xs font-medium ${
                    selectedPtOption.canCheckIn
                      ? "text-emerald-700"
                      : "text-amber-700"
                  }`}
                >
                  {selectedPtOption.canCheckIn
                    ? "Đang trong khung giờ mở điểm danh (trước giờ bắt đầu tối đa 30 phút đến lúc kết thúc)."
                    : "Chưa tới giờ điểm danh — hệ thống chỉ mở trước giờ bắt đầu tối đa 30 phút."}
                </p>
              )}
            </div>
          )}

          {mode === "class" && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Chọn lớp học nhóm
                </label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  {classGroups.length === 0 ? (
                    <option value="">
                      Không có lớp học nhóm nào chờ điểm danh
                    </option>
                  ) : (
                    classGroups.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        [{cls.canCheckIn ? "Đang mở" : "Chưa tới giờ"}]{" "}
                        {cls.className} • HLV: {cls.instructorName} •{" "}
                        {formatDateTime(cls.startTime)} ({cls.count} học viên
                        chờ điểm danh)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Chọn học viên cần điểm danh
                </label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <select
                    value={selectedClassRegId}
                    onChange={(e) => setSelectedClassRegId(e.target.value)}
                    className="w-full flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                  >
                    {filteredClassRegistrations.length === 0 ? (
                      <option value="">
                        Không có học viên nào chờ điểm danh trong lớp này
                      </option>
                    ) : (
                      filteredClassRegistrations.map((r) => (
                        <option key={r.id} value={r.id}>
                          ĐK #{r.id} — {r.membership.user.fullName} (Thẻ #
                          {r.membership.id}, còn{" "}
                          {r.membership.sessionsLeft ?? "∞"} buổi)
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="submit"
                    disabled={isSubmitDisabled}
                    className="shrink-0 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting ? "Đang xác nhận..." : "Xác nhận Check-in"}
                  </button>
                </div>
                {selectedClassOption && (
                  <p
                    className={`mt-1.5 text-xs font-medium ${
                      selectedClassOption.canCheckIn
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {selectedClassOption.canCheckIn
                      ? "Đang trong khung giờ mở điểm danh (trước giờ bắt đầu tối đa 30 phút đến lúc kết thúc)."
                      : "Chưa tới giờ điểm danh — hệ thống chỉ mở trước giờ bắt đầu tối đa 30 phút."}
                  </p>
                )}
              </div>
            </div>
          )}

          {isAdmin && mode === "free" && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Chọn thẻ hội viên đang hoạt động
              </label>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <select
                  value={selectedMembershipId}
                  onChange={(e) => setSelectedMembershipId(e.target.value)}
                  className="w-full flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  {options.activeMemberships.length === 0 ? (
                    <option value="">Không có thẻ hoạt động</option>
                  ) : (
                    options.activeMemberships.map((m) => (
                      <option key={m.membershipId} value={m.membershipId}>
                        Thẻ #{m.membershipId} — {m.memberName} • {m.packageName}{" "}
                        ({getLabel(PACKAGE_TYPE_LABELS, m.packageType)} •{" "}
                        {m.sessionsLeft === null
                          ? "Không giới hạn"
                          : `còn ${m.sessionsLeft} buổi`}
                        )
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="submit"
                  disabled={isSubmitDisabled}
                  className="shrink-0 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? "Đang xác nhận..." : "Xác nhận Check-in"}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Bảng lịch sử Check-in / Check-out */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            Lịch sử Check-in / Check-out ({checkIns.length})
          </h2>
          <select
            value={activeOnly ? "active" : "all"}
            onChange={(e) => setActiveOnly(e.target.value === "active")}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-emerald-500"
          >
            <option value="all">Tất cả lượt điểm danh</option>
            <option value="active">Đang ở trong phòng tập</option>
          </select>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Hội viên &amp; Thẻ</th>
                  <th className="px-4 py-3">Hình thức</th>
                  <th className="px-4 py-3">Người xác nhận</th>
                  <th className="px-4 py-3">Giờ vào</th>
                  <th className="px-4 py-3">Giờ ra</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Đang tải lịch sử điểm danh...
                    </td>
                  </tr>
                ) : checkIns.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Chưa có lượt điểm danh nào.
                    </td>
                  </tr>
                ) : (
                  checkIns.map((ci) => {
                    const sourceLabel = ci.ptBooking
                      ? `PT 1-1 (${ci.ptBooking.pt.user.fullName})`
                      : ci.classRegistration
                      ? `Lớp: ${ci.classRegistration.gymClass.className}`
                      : "Tập tự do";

                    return (
                      <tr key={ci.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          #{ci.id}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {ci.membership.user.fullName}
                          </p>
                          <p className="text-xs text-slate-500">
                            Thẻ #{ci.membershipId} •{" "}
                            {ci.membership.sessionsLeft === null
                              ? "Không giới hạn"
                              : `còn ${ci.membership.sessionsLeft} buổi`}{" "}
                            •{" "}
                            {getLabel(
                              MEMBERSHIP_STATUS_LABELS,
                              ci.membership.status
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {sourceLabel}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {ci.verifier
                            ? `${ci.verifier.fullName} (${ci.verifier.role})`
                            : "Tự động"}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {formatDateTime(ci.checkInTime)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {ci.checkOutTime ? (
                            formatDateTime(ci.checkOutTime)
                          ) : (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                              Đang tập
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!ci.checkOutTime ? (
                            <button
                              type="button"
                              disabled={checkingOutId === ci.id}
                              onClick={() => void handleCheckOut(ci.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-60"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              <span>
                                {checkingOutId === ci.id
                                  ? "Đang lưu..."
                                  : "Check-out"}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Hoàn tất
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
