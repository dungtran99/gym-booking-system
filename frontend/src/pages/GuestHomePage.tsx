import {
  ArrowRight,
  Award,
  CalendarDays,
  Clock,
  CreditCard,
  Dumbbell,
  LogIn,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { ApiResponse } from "../types/auth";
import {
  getLabel,
  PACKAGE_TYPE_LABELS,
  PackageType,
} from "../utils/labels";

interface PublicPackageItem {
  id: number;
  name: string;
  packageType: PackageType;
  durationDays: number;
  totalSessions: number | null;
  price: number;
  isActive: boolean;
}

interface PublicPtItem {
  id: number;
  fullName: string;
  specialty: string;
  experienceYears: number;
  bio: string | null;
  isActive: boolean;
}

interface PublicClassItem {
  id: number;
  className: string;
  instructorName: string;
  startTime: string;
  endTime: string;
  maxCapacity: number;
  enrolledCount: number;
  remainingSlots: number;
  fillRatePercent: number;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(amount);
}

function formatTimeRange(startIso: string, endIso: string): string {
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

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function GuestHomePage() {
  const { user } = useAuth();
  const [packages, setPackages] = useState<PublicPackageItem[]>([]);
  const [pts, setPts] = useState<PublicPtItem[]>([]);
  const [classes, setClasses] = useState<PublicClassItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadPublicData() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [pkgRes, ptRes, clsRes] = await Promise.all([
          api.get<ApiResponse<PublicPackageItem[]>>(
            "/packages-memberships/packages"
          ),
          api.get<ApiResponse<PublicPtItem[]>>("/auth/pts", {
            params: { activeOnly: "true" },
          }),
          api.get<ApiResponse<PublicClassItem[]>>("/gym-classes", {
            params: { status: "Scheduled", upcoming: "true" },
          }),
        ]);
        if (!cancelled) {
          setPackages(pkgRes.data.data);
          setPts(ptRes.data.data);
          setClasses(clsRes.data.data);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(getApiErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void loadPublicData();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900">
                GymBooking UTT
              </p>
              <p className="text-[11px] text-slate-500">
                Phòng tập &amp; Đặt lịch trực tuyến
              </p>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#packages" className="hover:text-emerald-600">
              Gói tập
            </a>
            <a href="#pts" className="hover:text-emerald-600">
              Đội ngũ PT
            </a>
            <a href="#classes" className="hover:text-emerald-600">
              Lịch lớp nhóm
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <span>Vào trang quản lý</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Đăng nhập</span>
                </Link>
                <Link
                  to="/login?mode=register"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <UserPlus className="h-4 w-4" />
                  <span className="hidden sm:inline">Đăng ký hội viên</span>
                  <span className="sm:hidden">Đăng ký</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-slate-900 text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              Cổng thông tin dành cho Khách tham quan
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">
              Tập luyện chủ động, đặt lịch{" "}
              <span className="text-emerald-400">PT &amp; Lớp nhóm</span> dễ dàng
            </h1>
            <p className="mt-4 text-base text-slate-300 sm:text-lg">
              Tham khảo bảng giá gói tập mới nhất, đội ngũ huấn luyện viên cá
              nhân và lịch các lớp học nhóm đang mở trước khi đăng ký hội viên.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to={user ? "/" : "/login?mode=register"}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                <span>{user ? "Mở bảng điều khiển" : "Đăng ký hội viên ngay"}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#packages"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Xem bảng giá gói tập
              </a>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-800/50 p-4">
              <p className="flex items-center gap-2 text-xs font-medium text-slate-400">
                <CreditCard className="h-4 w-4 text-emerald-400" />
                Gói tập đang mở bán
              </p>
              <p className="mt-1 text-2xl font-extrabold text-white">
                {packages.length} gói
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-800/50 p-4">
              <p className="flex items-center gap-2 text-xs font-medium text-slate-400">
                <UserCheck className="h-4 w-4 text-amber-400" />
                Huấn luyện viên đang nhận dạy
              </p>
              <p className="mt-1 text-2xl font-extrabold text-white">
                {pts.length} HLV
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-800/50 p-4">
              <p className="flex items-center gap-2 text-xs font-medium text-slate-400">
                <CalendarDays className="h-4 w-4 text-indigo-400" />
                Lớp học nhóm sắp tới
              </p>
              <p className="mt-1 text-2xl font-extrabold text-white">
                {classes.length} lớp
              </p>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-16 px-4 py-12 sm:px-6 sm:py-16">
        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Section 1: Bảng giá gói tập */}
        <section id="packages" className="scroll-mt-24 space-y-6">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
              <CreditCard className="h-6 w-6 text-emerald-600" />
              <span>Bảng giá Gói tập</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Đa dạng gói tập tự do theo tháng, gói buổi lớp nhóm và gói PT 1-1
              kèm riêng.
            </p>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Đang tải bảng giá gói tập...
            </div>
          ) : packages.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Hiện chưa có gói tập nào đang mở bán.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
                >
                  <div>
                    <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                      {getLabel(PACKAGE_TYPE_LABELS, pkg.packageType)}
                    </span>
                    <h3 className="mt-3 text-lg font-bold text-slate-900">
                      {pkg.name}
                    </h3>
                    <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                      {formatCurrency(pkg.price)}
                    </p>
                    <div className="mt-4 space-y-1.5 text-sm text-slate-600">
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
                  <div className="mt-6 border-t border-slate-100 pt-4">
                    <Link
                      to={user ? "/packages" : "/login?mode=register"}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      <span>{user ? "Mua gói ngay" : "Đăng ký mua gói"}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 2: Đội ngũ PT */}
        <section id="pts" className="scroll-mt-24 space-y-6">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
              <Award className="h-6 w-6 text-amber-500" />
              <span>Đội ngũ Huấn luyện viên (PT)</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Tất cả huấn luyện viên đang nhận dạy lịch 1-1 và đứng lớp nhóm.
            </p>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Đang tải danh sách huấn luyện viên...
            </div>
          ) : pts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Hiện chưa có huấn luyện viên nào đang nhận lịch dạy.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {pts.map((pt) => (
                <div
                  key={pt.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-800">
                        {getInitials(pt.fullName)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-slate-900">
                          {pt.fullName}
                        </h3>
                        <p className="text-xs font-medium text-amber-700">
                          {pt.experienceYears} năm kinh nghiệm
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-800">
                      {pt.specialty}
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {pt.bio || "Huấn luyện viên cá nhân tại GymBooking UTT."}
                    </p>
                  </div>

                  <div className="mt-5 border-t border-slate-100 pt-3">
                    <Link
                      to={user ? "/pt-bookings" : "/login"}
                      className="inline-flex w-full items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {user ? "Xem lịch & đặt PT" : "Đăng nhập đặt lịch PT 1-1"}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 3: Lịch lớp học nhóm sắp tới */}
        <section id="classes" className="scroll-mt-24 space-y-6">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
              <Users className="h-6 w-6 text-indigo-600" />
              <span>Lịch Lớp học nhóm sắp tới</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Số chỗ trống được cập nhật theo thời gian thực từ cơ sở dữ liệu.
            </p>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Đang tải lịch lớp học nhóm...
            </div>
          ) : classes.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Hiện chưa có lớp học nhóm nào sắp diễn ra.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {classes.map((cls) => {
                const isFull = cls.remainingSlots <= 0;
                const percent = Math.min(100, Math.max(0, cls.fillRatePercent));
                return (
                  <div
                    key={cls.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {cls.className}
                        </h3>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            isFull
                              ? "bg-rose-100 text-rose-700"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {isFull ? "Hết chỗ" : `Còn ${cls.remainingSlots} chỗ`}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                        <p className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-slate-400" />
                          <span>HLV: {cls.instructorName}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Clock className="h-4 w-4 text-slate-400" />
                          <span>
                            {formatTimeRange(cls.startTime, cls.endTime)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600">
                          <span>
                            Sức chứa: {cls.enrolledCount}/{cls.maxCapacity} học
                            viên
                          </span>
                          <span>{cls.fillRatePercent}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              isFull ? "bg-rose-500" : "bg-emerald-500"
                            }`}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>

                      <Link
                        to={user ? "/gym-classes" : "/login"}
                        className="inline-flex w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {user
                          ? "Vào trang đăng ký lớp"
                          : "Đăng nhập đăng ký lớp"}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p className="font-semibold text-slate-700">
            GymBooking UTT — Đồ án Cơ sở dữ liệu (Nhóm 11)
          </p>
          <p>Dữ liệu hiển thị trực tiếp từ PostgreSQL API</p>
        </div>
      </footer>
    </div>
  );
}
