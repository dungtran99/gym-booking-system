import {
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Save,
  ShieldCheck,
  UserCircle,
} from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { ApiResponse } from "../types/auth";

interface MemberCheckInItem {
  id: number;
  membershipId: number;
  checkInTime: string;
  checkOutTime: string | null;
  membership: {
    id: number;
    package: { id: number; name: string; packageType: string };
  };
  ptBooking: {
    id: number;
    pt: { id: number; user: { id: number; fullName: string } };
  } | null;
  classRegistration: {
    id: number;
    gymClass: { id: number; className: string };
  } | null;
  verifier: { id: number; fullName: string; role: string } | null;
}

type ProfileTab = "info" | "password" | "history";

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

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const isMember = user?.role === "Member";
  const isPt = user?.role === "PT";

  const [activeTab, setActiveTab] = useState<ProfileTab>("info");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Thông tin cá nhân
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [savingInfo, setSavingInfo] = useState(false);

  // Hồ sơ chuyên môn PT
  const [specialty, setSpecialty] = useState(user?.ptProfile?.specialty ?? "");
  const [experienceYears, setExperienceYears] = useState(
    String(user?.ptProfile?.experienceYears ?? 0)
  );
  const [bio, setBio] = useState(user?.ptProfile?.bio ?? "");
  const [savingPt, setSavingPt] = useState(false);

  // Đổi mật khẩu
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  // Lịch sử đi tập của Member
  const [checkIns, setCheckIns] = useState<MemberCheckInItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone ?? "");
      if (user.ptProfile) {
        setSpecialty(user.ptProfile.specialty);
        setExperienceYears(String(user.ptProfile.experienceYears));
        setBio(user.ptProfile.bio ?? "");
      }
    }
  }, [user]);

  const fetchMemberHistory = useCallback(async () => {
    if (!isMember) return;
    setHistoryLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.get<ApiResponse<MemberCheckInItem[]>>("/check-ins");
      setCheckIns(res.data.data);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setHistoryLoading(false);
    }
  }, [isMember]);

  useEffect(() => {
    if (activeTab === "history" && isMember) {
      void fetchMemberHistory();
    }
  }, [activeTab, isMember, fetchMemberHistory]);

  const switchTab = (tab: ProfileTab) => {
    setActiveTab(tab);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSavingInfo(true);
    try {
      await api.patch("/auth/me", {
        fullName: fullName.trim(),
        phone: phone.trim() || null,
      });
      await refreshUser();
      setSuccessMsg("Cập nhật thông tin cá nhân thành công.");
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleSavePtProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSavingPt(true);
    try {
      await api.patch("/auth/me/pt-profile", {
        specialty: specialty.trim(),
        experienceYears: Number(experienceYears),
        bio: bio.trim() || null,
      });
      await refreshUser();
      setSuccessMsg("Cập nhật hồ sơ chuyên môn PT thành công.");
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setSavingPt(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg("Mật khẩu mới phải có ít nhất 6 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("Mật khẩu xác nhận không khớp với mật khẩu mới.");
      return;
    }

    setSavingPwd(true);
    try {
      await api.patch("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccessMsg("Đổi mật khẩu thành công.");
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setSavingPwd(false);
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Summary Header Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-lg font-extrabold text-emerald-700">
            {getInitials(user.fullName)}
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{user.fullName}</h1>
            <p className="text-sm text-slate-500">{user.email}</p>
            <p className="mt-1 text-xs text-slate-500">
              Tham gia từ: <strong>{formatDate(user.createdAt)}</strong>
            </p>
          </div>
        </div>

        <span
          className={`self-start rounded-full px-3 py-1 text-xs font-bold sm:self-auto ${
            user.role === "Admin"
              ? "bg-indigo-100 text-indigo-700"
              : user.role === "PT"
              ? "bg-amber-100 text-amber-800"
              : "bg-emerald-100 text-emerald-700"
          }`}
        >
          {user.role}
        </span>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => switchTab("info")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "info"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <UserCircle className="h-4 w-4" />
          <span>Thông tin cá nhân</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab("password")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "password"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <KeyRound className="h-4 w-4" />
          <span>Đổi mật khẩu</span>
        </button>
        {isMember && (
          <button
            type="button"
            onClick={() => switchTab("history")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === "history"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            <span>Lịch sử đi tập</span>
          </button>
        )}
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

      {/* Tab 1: Thông tin cá nhân */}
      {activeTab === "info" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveInfo}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-base font-bold text-slate-900">
              Cập nhật thông tin tài khoản
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Họ và tên
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  maxLength={15}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0901234567"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Email đăng nhập (không thể thay đổi)
              </label>
              <input
                type="email"
                value={user.email}
                disabled
                className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingInfo}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{savingInfo ? "Đang lưu..." : "Lưu thay đổi"}</span>
              </button>
            </div>
          </form>

          {isPt && user.ptProfile && (
            <form
              onSubmit={handleSavePtProfile}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <ShieldCheck className="h-5 w-5 text-amber-500" />
                  <span>Hồ sơ chuyên môn PT</span>
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    user.ptProfile.isActive
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {user.ptProfile.isActive ? "Đang nhận dạy" : "Đã tạm ngừng"}
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Chuyên môn
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Số năm kinh nghiệm
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Giới thiệu bản thân
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Chứng chỉ, thế mạnh huấn luyện..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={savingPt}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingPt ? "Đang lưu..." : "Lưu hồ sơ PT"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Tab 2: Đổi mật khẩu */}
      {activeTab === "password" && (
        <form
          onSubmit={handleChangePassword}
          className="max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900">
            Đổi mật khẩu đăng nhập
          </h2>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Mật khẩu hiện tại
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Mật khẩu mới (tối thiểu 6 ký tự)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Xác nhận mật khẩu mới
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingPwd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>{savingPwd ? "Đang cập nhật..." : "Cập nhật mật khẩu"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tab 3: Lịch sử đi tập (Member) */}
      {isMember && activeTab === "history" && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Hình thức</th>
                  <th className="px-4 py-3">Thẻ sử dụng</th>
                  <th className="px-4 py-3">Người xác nhận</th>
                  <th className="px-4 py-3">Giờ vào</th>
                  <th className="px-4 py-3">Giờ ra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyLoading ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Đang tải lịch sử đi tập...
                    </td>
                  </tr>
                ) : checkIns.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Bạn chưa có lượt check-in nào.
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
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {sourceLabel}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          Thẻ #{ci.membershipId} • {ci.membership.package.name}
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
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
