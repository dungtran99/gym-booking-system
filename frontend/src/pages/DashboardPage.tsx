import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CreditCard,
  QrCode,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../services/api";
import { UserRole } from "../types/auth";

interface HealthState {
  status: "checking" | "online" | "offline";
  database?: string;
}

interface ModuleCard {
  title: string;
  owner: string;
  description: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  statusLabel: string;
}

const MODULE_CARDS: ModuleCard[] = [
  {
    title: "Đặt lịch PT 1-1",
    owner: "Trần Văn Dũng",
    description:
      "Pessimistic Locking (FOR UPDATE), Exclusion Constraint chống trùng giờ & Trigger kiểm tra chéo.",
    to: "/pt-bookings",
    icon: CalendarClock,
    roles: ["Admin", "PT", "Member"],
    statusLabel: "Đã hoàn thiện",
  },
  {
    title: "Lớp học nhóm",
    owner: "Hoàng Minh Tuyền",
    description:
      "Stored Function fn_register_gym_class khóa dòng chống vượt max_capacity & View v_class_fill_rate.",
    to: "/gym-classes",
    icon: Users,
    roles: ["Admin", "PT", "Member"],
    statusLabel: "Đã hoàn thiện",
  },
  {
    title: "Gói tập, Thẻ & Thanh toán",
    owner: "Nguyễn Huyền Trang",
    description:
      "ACID Transaction mua/gia hạn thẻ, Trigger tự tính hạn thẻ & View v_memberships_effective_status.",
    to: "/packages",
    icon: CreditCard,
    roles: ["Admin", "Member"],
    statusLabel: "Đã hoàn thiện",
  },
  {
    title: "Điểm danh Check-in",
    owner: "Nguyễn Duy Minh",
    description:
      "Xác nhận điểm danh qua Trigger trg_after_check_in tự trừ buổi và chuyển trạng thái Expired.",
    to: "/check-ins",
    icon: QrCode,
    roles: ["Admin", "PT"],
    statusLabel: "Đã hoàn thiện",
  },
  {
    title: "Thống kê Admin",
    owner: "Đinh Tuấn Tài",
    description:
      "Biểu đồ doanh thu, Top PT và tỷ lệ lấp đầy lớp học từ 3 SQL Views & Partial Index.",
    to: "/admin-stats",
    icon: BarChart3,
    roles: ["Admin"],
    statusLabel: "Đã hoàn thiện",
  },
];

export function DashboardPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState<HealthState>({ status: "checking" });

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ status: string; database: string }>("/health")
      .then((res) => {
        if (!cancelled) {
          setHealth({ status: "online", database: res.data.database });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHealth({ status: "offline" });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const visibleModules = MODULE_CARDS.filter(
    (m) => user && m.roles.includes(user.role)
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Xin chào, {user?.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Vai trò hiện tại:{" "}
            <span className="font-semibold text-slate-900">{user?.role}</span>{" "}
            — Chọn một phân hệ bên dưới để bắt đầu làm việc.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 sm:self-auto">
          <Activity
            className={`h-4 w-4 ${
              health.status === "online"
                ? "text-emerald-500"
                : health.status === "offline"
                ? "text-rose-500"
                : "text-amber-500"
            }`}
          />
          <span>
            Backend API:{" "}
            {health.status === "online"
              ? `Online (${health.database ?? "connected"})`
              : health.status === "offline"
              ? "Offline"
              : "Đang kiểm tra..."}
          </span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleModules.map((mod) => {
          const Icon = mod.icon;
          const isReady = mod.statusLabel !== "Chờ triển khai";
          return (
            <Link
              key={mod.to}
              to={mod.to}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-emerald-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 group-hover:bg-emerald-50 group-hover:text-emerald-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isReady
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {mod.statusLabel}
                  </span>
                </div>
                <h2 className="mt-4 text-base font-semibold text-slate-900">
                  {mod.title}
                </h2>
                <p className="mt-1 text-xs font-medium text-emerald-700">
                  Phụ trách: {mod.owner}
                </p>
                <p className="mt-2 text-sm text-slate-600">{mod.description}</p>
              </div>

              <div className="mt-4 flex items-center gap-1 text-xs font-semibold text-slate-800 group-hover:text-emerald-600">
                <span>Mở phân hệ</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
