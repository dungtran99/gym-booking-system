import FullCalendar from "@fullcalendar/react";
import type { DateSelectInfo, EventInput } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import viLocale from "@fullcalendar/react/locales/vi";
import "@fullcalendar/react/skeleton.css";
import classicTheme from "@fullcalendar/react/themes/classic";
import "@fullcalendar/react/themes/classic/palette.css";
import "@fullcalendar/react/themes/classic/theme.css";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import {
  CalendarClock,
  CheckCircle2,
  Plus,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { ApiResponse } from "../types/auth";
import {
  getLabel,
  PACKAGE_TYPE_LABELS,
  PT_BOOKING_STATUS_LABELS,
  PtBookingStatus,
} from "../utils/labels";

interface PtItem {
  id: number;
  userId: number;
  fullName: string;
  specialty: string;
  experienceYears: number;
  isActive: boolean;
}

interface PtBusySlot {
  id: string;
  source: "pt_booking" | "gym_class";
  title: string;
  start: string;
  end: string;
  status: string;
}

interface PtScheduleResponse {
  pt: {
    id: number;
    fullName: string;
    specialty: string;
    isActive: boolean;
  };
  from: string;
  to: string;
  busySlots: PtBusySlot[];
}

interface PtMembershipOption {
  membershipId: number;
  userId: number;
  memberName: string;
  packageName: string;
  packageType: string;
  endDate: string;
  sessionsLeft: number | null;
  effectiveStatus: string;
}

interface PtBookingItem {
  id: number;
  membershipId: number;
  ptId: number;
  startTime: string;
  endTime: string;
  status: PtBookingStatus;
  pt: {
    id: number;
    specialty: string;
    user: { id: number; fullName: string };
  };
  membership: {
    id: number;
    userId: number;
    status: string;
    sessionsLeft: number | null;
    user: { id: number; fullName: string; phone: string | null };
    package: { id: number; name: string; packageType: string };
  };
  checkIn?: { id: number } | null;
}

interface MyClassRegistrationItem {
  id: number;
  classId: number;
  membershipId: number;
  status: string;
  gymClass: {
    id: number;
    className: string;
    startTime: string;
    endTime: string;
    status: string;
  };
}

const STATUS_BADGE: Record<PtBookingStatus, string> = {
  Pending: "bg-amber-100 text-amber-800",
  Confirmed: "bg-emerald-100 text-emerald-700",
  Completed: "bg-sky-100 text-sky-700",
  Cancelled: "bg-slate-200 text-slate-600",
};

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getDefaultBookingTimes(): { start: string; end: string } {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const end = new Date(tomorrow.getTime() + 60 * 60 * 1000);
  return {
    start: toLocalDateTimeInput(tomorrow),
    end: toLocalDateTimeInput(end),
  };
}

export function PtBookingsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedPtId = Number(searchParams.get("ptId")) || null;
  const isAdmin = user?.role === "Admin";
  const isMember = user?.role === "Member";
  const canBook = user?.role === "Member" || user?.role === "Admin";

  const [pts, setPts] = useState<PtItem[]>([]);
  const [selectedPtId, setSelectedPtId] = useState<number | null>(null);
  const [busySlots, setBusySlots] = useState<PtBusySlot[]>([]);
  const [bookings, setBookings] = useState<PtBookingItem[]>([]);
  const [myClassRegs, setMyClassRegs] = useState<MyClassRegistrationItem[]>([]);
  const [ptMemberships, setPtMemberships] = useState<PtMembershipOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  // Modal đặt lịch PT
  const [showBookModal, setShowBookModal] = useState(false);
  const [formPtId, setFormPtId] = useState<string>("");
  const [formMembershipId, setFormMembershipId] = useState<string>("");
  const [formStartTime, setFormStartTime] = useState<string>("");
  const [formEndTime, setFormEndTime] = useState<string>("");
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchPts = useCallback(async () => {
    const res = await api.get<ApiResponse<PtItem[]>>("/auth/pts");
    const list = res.data.data;
    setPts(list);
    if (list.length > 0) {
      setSelectedPtId((prev) => {
        if (
          requestedPtId &&
          list.some((pt) => pt.id === requestedPtId) &&
          prev === null
        ) {
          return requestedPtId;
        }
        return prev ?? list[0].id;
      });
    }
    return list;
  }, [requestedPtId]);

  const fetchBookingsAndMemberships = useCallback(async () => {
    const [bookRes, memRes, classRegRes] = await Promise.all([
      api.get<ApiResponse<PtBookingItem[]>>("/pt-bookings"),
      canBook
        ? api.get<ApiResponse<PtMembershipOption[]>>(
            "/packages-memberships/my-memberships",
            {
              params: { activeOnly: "true", packageType: "PT_1on1" },
            }
          )
        : Promise.resolve(null),
      isMember
        ? api.get<ApiResponse<MyClassRegistrationItem[]>>(
            "/gym-classes/my-registrations"
          )
        : Promise.resolve(null),
    ]);
    setBookings(bookRes.data.data);
    if (memRes) {
      setPtMemberships(memRes.data.data);
      if (memRes.data.data.length > 0) {
        setFormMembershipId((prev) =>
          prev ? prev : String(memRes.data.data[0].membershipId)
        );
      }
    }
    if (classRegRes) {
      setMyClassRegs(classRegRes.data.data);
    }
  }, [canBook, isMember]);

  const fetchPtSchedule = useCallback(async (ptId: number) => {
    setScheduleLoading(true);
    try {
      const from = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const to = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
      const res = await api.get<ApiResponse<PtScheduleResponse>>(
        `/pt-bookings/pt/${ptId}/schedule`,
        { params: { from, to } }
      );
      setBusySlots(res.data.data.busySlots);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setScheduleLoading(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ptList] = await Promise.all([
        fetchPts(),
        fetchBookingsAndMemberships(),
      ]);
      const targetPtId = selectedPtId ?? ptList[0]?.id;
      if (targetPtId) {
        await fetchPtSchedule(targetPtId);
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [fetchPts, fetchBookingsAndMemberships, fetchPtSchedule, selectedPtId]);

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedPtId) {
      void fetchPtSchedule(selectedPtId);
    }
  }, [selectedPtId, fetchPtSchedule]);

  const calendarEvents = useMemo<EventInput[]>(() => {
    if (!isMember) {
      return busySlots.map((slot) => ({
        id: slot.id,
        title: slot.title,
        start: slot.start,
        end: slot.end,
        color: slot.source === "pt_booking" ? "#f59e0b" : "#6366f1",
        contrastColor: "#ffffff",
      }));
    }

    const ownPtBookings = bookings.filter(
      (b) => b.status === "Pending" || b.status === "Confirmed"
    );
    const ownPtSlotIds = new Set(ownPtBookings.map((b) => `pt-booking-${b.id}`));

    const ownClasses = myClassRegs.filter(
      (r) => r.status === "Confirmed" && r.gymClass.status === "Scheduled"
    );
    const ownClassSlotIds = new Set(
      ownClasses.map((r) => `gym-class-${r.classId}`)
    );

    const otherPtEvents: EventInput[] = busySlots
      .filter(
        (slot) =>
          !ownPtSlotIds.has(slot.id) && !ownClassSlotIds.has(slot.id)
      )
      .map((slot) => ({
        id: slot.id,
        title: slot.title,
        start: slot.start,
        end: slot.end,
        color: slot.source === "pt_booking" ? "#f59e0b" : "#6366f1",
        contrastColor: "#ffffff",
      }));

    const myPtEvents: EventInput[] = ownPtBookings.map((b) => ({
      id: `my-pt-${b.id}`,
      title: `Lịch của bạn: PT ${b.pt.user.fullName}`,
      start: b.startTime,
      end: b.endTime,
      color: "#059669",
      contrastColor: "#ffffff",
    }));

    const myClassEvents: EventInput[] = ownClasses.map((r) => ({
      id: `my-class-${r.id}`,
      title: `Lịch của bạn: Lớp ${r.gymClass.className}`,
      start: r.gymClass.startTime,
      end: r.gymClass.endTime,
      color: "#059669",
      contrastColor: "#ffffff",
    }));

    return [...otherPtEvents, ...myPtEvents, ...myClassEvents];
  }, [isMember, busySlots, bookings, myClassRegs]);

  const openBookModal = (ptId?: number, start?: string, end?: string) => {
    const defaults = getDefaultBookingTimes();
    const targetPt = ptId ?? selectedPtId ?? pts[0]?.id;
    setFormPtId(targetPt ? String(targetPt) : "");
    setFormMembershipId(
      ptMemberships.length > 0 ? String(ptMemberships[0].membershipId) : ""
    );
    setFormStartTime(start ?? defaults.start);
    setFormEndTime(end ?? defaults.end);
    setBookingError(null);
    setSuccessMsg(null);
    setShowBookModal(true);
  };

  const handleCalendarSelect = (info: DateSelectInfo) => {
    if (!canBook) return;
    if (info.start.getTime() < Date.now()) {
      setErrorMsg("Không thể đặt lịch PT vào thời gian trong quá khứ.");
      return;
    }
    openBookModal(
      selectedPtId ?? undefined,
      toLocalDateTimeInput(info.start),
      toLocalDateTimeInput(info.end)
    );
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);
    setSuccessMsg(null);

    if (!formPtId || !formMembershipId) {
      setBookingError("Vui lòng chọn huấn luyện viên và thẻ PT 1-1 hợp lệ.");
      return;
    }

    const startDate = new Date(formStartTime);
    const endDate = new Date(formEndTime);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setBookingError("Thời gian bắt đầu/kết thúc không hợp lệ.");
      return;
    }
    if (startDate.getTime() < Date.now()) {
      setBookingError("Không thể đặt lịch PT vào thời gian trong quá khứ.");
      return;
    }
    if (endDate <= startDate) {
      setBookingError("Thời gian kết thúc phải sau thời gian bắt đầu.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post("/pt-bookings", {
        membershipId: Number(formMembershipId),
        ptId: Number(formPtId),
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
      });
      setShowBookModal(false);
      setSuccessMsg("Đặt lịch tập 1-1 với PT thành công!");
      const bookedPtId = Number(formPtId);
      setSelectedPtId(bookedPtId);
      await Promise.all([
        fetchBookingsAndMemberships(),
        fetchPtSchedule(bookedPtId),
      ]);
    } catch (err) {
      setBookingError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (bookingId: number) => {
    setCancellingId(bookingId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.patch(`/pt-bookings/${bookingId}/cancel`);
      setSuccessMsg(`Đã hủy lịch PT #${bookingId} thành công.`);
      await fetchBookingsAndMemberships();
      if (selectedPtId) {
        await fetchPtSchedule(selectedPtId);
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <CalendarClock className="h-6 w-6 text-emerald-600" />
            <span>Đặt lịch PT 1-1</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Chọn PT để xem lịch bận trên FullCalendar (gồm cả lịch 1-1 và lớp
            nhóm) — bảo vệ bởi Exclusion Constraint &amp; Trigger chống trùng
            chéo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canBook && (
            <button
              type="button"
              onClick={() => openBookModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              <span>Đặt lịch PT</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading || scheduleLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                loading || scheduleLoading ? "animate-spin" : ""
              }`}
            />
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

      {/* Khu vực FullCalendar xem slot bận của PT */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="pt-select"
              className="text-sm font-semibold text-slate-700"
            >
              Xem lịch của PT:
            </label>
            <select
              id="pt-select"
              value={selectedPtId ?? ""}
              onChange={(e) => setSelectedPtId(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-emerald-500"
            >
              {pts.length === 0 ? (
                <option value="">Chưa có PT đang hoạt động</option>
              ) : (
                pts.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.fullName} — {pt.specialty}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            {isMember && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-emerald-600" />
                Lịch của bạn
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-amber-500" />
              {isMember ? "Lịch bận PT 1-1" : "Lịch PT 1-1 đã đặt"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-indigo-500" />
              Lịch dạy lớp nhóm
            </span>
            {canBook && (
              <span className="text-emerald-700">
                (Kéo chuột trên khung giờ trống để đặt nhanh)
              </span>
            )}
          </div>
        </div>

        <div className="gym-calendar overflow-x-auto text-sm">
          <FullCalendar
            plugins={[
              classicTheme,
              dayGridPlugin,
              timeGridPlugin,
              interactionPlugin,
            ]}
            locale={viLocale}
            initialView="timeGridWeek"
            headerToolbar={{
              left: "prev,next today",
              center: "title",
              right: "timeGridWeek,dayGridMonth",
            }}
            slotDuration="00:30:00"
            slotHeaderFormat={{
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            }}
            slotMinTime="06:00:00"
            slotMaxTime="22:00:00"
            allDaySlot={false}
            nowIndicator={true}
            dayMaxEvents={true}
            height="auto"
            selectable={canBook}
            selectMirror={canBook}
            selectAllow={(span) => span.start.getTime() >= Date.now()}
            select={handleCalendarSelect}
            events={calendarEvents}
          />
        </div>
      </div>

      {/* Bảng danh sách lịch đặt PT */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">
          Danh sách lịch đặt PT 1-1 ({bookings.length})
        </h2>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Huấn luyện viên</th>
                  <th className="px-4 py-3">Hội viên</th>
                  <th className="px-4 py-3">Gói tập</th>
                  <th className="px-4 py-3">Bắt đầu</th>
                  <th className="px-4 py-3">Kết thúc</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Đang tải danh sách lịch đặt PT...
                    </td>
                  </tr>
                ) : bookings.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Chưa có lịch đặt PT nào phù hợp với tài khoản hiện tại.
                    </td>
                  </tr>
                ) : (
                  bookings.map((b) => {
                    const isNoShow =
                      (b.status === "Completed" && !b.checkIn) ||
                      ((b.status === "Pending" || b.status === "Confirmed") &&
                        new Date(b.endTime).getTime() < Date.now());
                    const canCancel =
                      (b.status === "Pending" || b.status === "Confirmed") &&
                      !isNoShow;
                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          #{b.id}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {b.pt.user.fullName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {b.pt.specialty}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {b.membership.user.fullName}
                          </p>
                          <p className="text-xs text-slate-500">
                            Thẻ #{b.membershipId}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-700">
                            {b.membership.package.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {getLabel(
                              PACKAGE_TYPE_LABELS,
                              b.membership.package.packageType
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {formatDateTime(b.startTime)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {formatDateTime(b.endTime)}
                        </td>
                        <td className="px-4 py-3">
                          {isNoShow ? (
                            <span className="inline-flex rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
                              Vắng mặt (đã trừ buổi)
                            </span>
                          ) : (
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                STATUS_BADGE[b.status]
                              }`}
                            >
                              {getLabel(PT_BOOKING_STATUS_LABELS, b.status)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canCancel ? (
                            <button
                              type="button"
                              disabled={cancellingId === b.id}
                              onClick={() => void handleCancel(b.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>
                                {cancellingId === b.id
                                  ? "Đang hủy..."
                                  : "Hủy lịch"}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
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

      {/* Modal Đặt lịch PT 1-1 */}
      {showBookModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Đặt lịch tập 1-1 với PT
              </h2>
              <button
                type="button"
                onClick={() => setShowBookModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {bookingError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {bookingError}
              </div>
            )}

            {ptMemberships.length === 0 ? (
              <div className="mt-4 space-y-4 text-sm text-slate-600">
                <p>
                  Hiện chưa có thẻ <strong>PT 1-1</strong> nào đang hoạt động để
                  đặt lịch.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBookModal(false)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                  <Link
                    to="/packages"
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Đi mua gói PT 1-1
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateBooking} className="mt-4 space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Huấn luyện viên
                  </label>
                  <select
                    required
                    value={formPtId}
                    onChange={(e) => setFormPtId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    {pts.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.fullName} — {pt.specialty}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Thẻ PT 1-1 sử dụng
                  </label>
                  <select
                    required
                    value={formMembershipId}
                    onChange={(e) => setFormMembershipId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    {ptMemberships.map((m) => (
                      <option key={m.membershipId} value={m.membershipId}>
                        #{m.membershipId}
                        {isAdmin ? ` (${m.memberName})` : ""} — {m.packageName}{" "}
                        (còn {m.sessionsLeft ?? "∞"} buổi)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Thời gian bắt đầu
                  </label>
                  <input
                    type="datetime-local"
                    required
                    min={toLocalDateTimeInput(new Date())}
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Thời gian kết thúc
                  </label>
                  <input
                    type="datetime-local"
                    required
                    min={formStartTime || toLocalDateTimeInput(new Date())}
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowBookModal(false)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {submitting ? "Đang đặt lịch..." : "Xác nhận đặt lịch"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
