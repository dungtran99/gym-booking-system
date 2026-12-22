import {
  Award,
  BarChart3,
  CalendarClock,
  CreditCard,
  Dumbbell,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import React, { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { UserRole } from "../types/auth";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    to: "/",
    label: "Tổng quan",
    icon: LayoutDashboard,
    roles: ["Admin", "PT", "Member"],
  },
  {
    to: "/pt-bookings",
    label: "Đặt lịch PT 1-1",
    icon: CalendarClock,
    roles: ["Admin", "PT", "Member"],
  },
  {
    to: "/trainers",
    label: "Đội ngũ PT",
    icon: Award,
    roles: ["Admin", "PT", "Member"],
  },
  {
    to: "/gym-classes",
    label: "Lớp học nhóm",
    icon: Users,
    roles: ["Admin", "PT", "Member"],
  },
  {
    to: "/packages",
    label: "Gói tập & Thẻ",
    icon: CreditCard,
    roles: ["Admin", "Member"],
  },
  {
    to: "/check-ins",
    label: "Điểm danh Check-in",
    icon: QrCode,
    roles: ["Admin", "PT"],
  },
  {
    to: "/admin-stats",
    label: "Thống kê Admin",
    icon: BarChart3,
    roles: ["Admin"],
  },
  {
    to: "/profile",
    label: "Hồ sơ cá nhân",
    icon: UserCircle,
    roles: ["Admin", "PT", "Member"],
  },
];

const ROLE_BADGE_CLASS: Record<UserRole, string> = {
  Admin: "bg-indigo-100 text-indigo-700 border-indigo-200",
  PT: "bg-amber-100 text-amber-800 border-amber-200",
  Member: "bg-emerald-100 text-emerald-700 border-emerald-200",
};

export function MainLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter(
    (item) => user && item.roles.includes(user.role)
  );

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Overlay cho mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar trái */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-white">
                GymBooking UTT
              </p>
              <p className="text-[11px] text-slate-400">Đồ án CSDL — Nhóm 11</p>
            </div>
          </div>
          <button
            type="button"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Đóng menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs text-slate-400">
          PostgreSQL 19 + Prisma v6
        </div>
      </aside>

      {/* Khu vực nội dung chính */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Mở menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-slate-700">
              Hệ thống Quản lý & Đặt lịch Phòng Gym
            </span>
          </div>

          {user && (
            <div className="flex items-center gap-3">
              <Link
                to="/profile"
                className="hidden text-right transition-opacity hover:opacity-80 sm:block"
                title="Xem hồ sơ cá nhân"
              >
                <p className="text-sm font-semibold text-slate-900">
                  {user.fullName}
                </p>
                <p className="text-xs text-slate-500">{user.email}</p>
              </Link>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  ROLE_BADGE_CLASS[user.role]
                }`}
              >
                {user.role}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
