import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MainLayout } from "./components/MainLayout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { AdminStatsPage } from "./pages/AdminStatsPage";
import { CheckInsPage } from "./pages/CheckInsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GuestHomePage } from "./pages/GuestHomePage";
import { GymClassesPage } from "./pages/GymClassesPage";
import { LoginPage } from "./pages/LoginPage";
import { PackagesPage } from "./pages/PackagesPage";
import { ProfilePage } from "./pages/ProfilePage";
import { PtBookingsPage } from "./pages/PtBookingsPage";
import { TrainersPage } from "./pages/TrainersPage";

function ProtectedHome() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 text-sm font-medium text-slate-600 shadow-sm">
          Đang tải phiên đăng nhập...
        </div>
      </div>
    );
  }

  if (!user) {
    return <GuestHomePage />;
  }

  return <MainLayout />;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/explore" element={<GuestHomePage />} />

          <Route path="/" element={<ProtectedHome />}>
            <Route index element={<DashboardPage />} />
          </Route>

          <Route
            element={
              <ProtectedRoute>
                <MainLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/pt-bookings" element={<PtBookingsPage />} />
            <Route path="/trainers" element={<TrainersPage />} />
            <Route path="/gym-classes" element={<GymClassesPage />} />
            <Route
              path="/packages"
              element={
                <ProtectedRoute allowedRoles={["Admin", "Member"]}>
                  <PackagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/check-ins"
              element={
                <ProtectedRoute allowedRoles={["Admin", "PT"]}>
                  <CheckInsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin-stats"
              element={
                <ProtectedRoute allowedRoles={["Admin"]}>
                  <AdminStatsPage />
                </ProtectedRoute>
              }
            />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
