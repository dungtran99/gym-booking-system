import {
  Award,
  CalendarClock,
  Mail,
  RefreshCw,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, getApiErrorMessage } from "../services/api";
import { ApiResponse } from "../types/auth";

interface TrainerItem {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  phone: string | null;
  specialty: string;
  experienceYears: number;
  bio: string | null;
  isActive: boolean;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TrainersPage() {
  const [trainers, setTrainers] = useState<TrainerItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">(
    "all"
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchTrainers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.get<ApiResponse<TrainerItem[]>>("/auth/pts", {
        params: { activeOnly: "false" },
      });
      setTrainers(res.data.data);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTrainers();
  }, [fetchTrainers]);

  const filteredTrainers = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return trainers.filter((t) => {
      if (statusFilter === "active" && !t.isActive) return false;
      if (statusFilter === "inactive" && t.isActive) return false;
      if (!keyword) return true;
      return (
        t.fullName.toLowerCase().includes(keyword) ||
        t.specialty.toLowerCase().includes(keyword) ||
        t.email.toLowerCase().includes(keyword)
      );
    });
  }, [trainers, search, statusFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Award className="h-6 w-6 text-amber-500" />
            <span>Đội ngũ Huấn luyện viên (PT)</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Xem chuyên môn, kinh nghiệm và chọn PT phù hợp để xem lịch rảnh hoặc
            đặt buổi tập 1-1.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchTrainers()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Bộ lọc & tìm kiếm */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên hoặc chuyên môn..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "all" | "active" | "inactive")
          }
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500"
        >
          <option value="all">Tất cả PT ({trainers.length})</option>
          <option value="active">Đang nhận dạy</option>
          <option value="inactive">Đã tạm ngừng</option>
        </select>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải danh sách huấn luyện viên...
        </div>
      ) : filteredTrainers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Không tìm thấy huấn luyện viên phù hợp.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTrainers.map((pt) => (
            <div
              key={pt.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-800">
                      {getInitials(pt.fullName)}
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        {pt.fullName}
                      </h2>
                      <p className="text-xs font-semibold text-amber-700">
                        {pt.experienceYears} năm kinh nghiệm
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      pt.isActive
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {pt.isActive ? "Đang nhận dạy" : "Đã tạm ngừng"}
                  </span>
                </div>

                <p className="mt-4 text-sm font-semibold text-slate-800">
                  {pt.specialty}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {pt.bio || "Huấn luyện viên cá nhân tại GymBooking UTT."}
                </p>

                <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                  <Mail className="h-3.5 w-3.5" />
                  <span>{pt.email}</span>
                </p>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4">
                {pt.isActive ? (
                  <Link
                    to={`/pt-bookings?ptId=${pt.id}`}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    <CalendarClock className="h-4 w-4" />
                    <span>Xem lịch &amp; đặt PT này</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full cursor-not-allowed rounded-lg bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-400"
                  >
                    PT đang tạm ngừng
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
