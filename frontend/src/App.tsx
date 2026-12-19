import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./components/AppLayout";
import ProtectedRoute from "./components/ProtectedRoute";
import AuthCallback from "./pages/AuthCallback";
import { Spinner } from "./components/ui";
import { AuthProvider, useAuth } from "./context/AuthContext";
import LinkCodes from "./pages/LinkCodes";
import NotFound from "./pages/NotFound";
import ParentDashboard from "./pages/ParentDashboard";
import PrincipalDashboard from "./pages/PrincipalDashboard";
import RegisterSchool from "./pages/RegisterSchool";
import SignIn from "./pages/SignIn";
import SignUp from "./pages/SignUp";
import StudentDashboard from "./pages/StudentDashboard";
import TeacherDashboard from "./pages/TeacherDashboard";

function RootRedirect() {
  const { profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-50 text-navy-800">
        <div className="flex items-center gap-3 text-sm font-bold">
          <Spinner className="h-6 w-6" />
          Loading SchoolGuard...
        </div>
      </div>
    );
  }

  return <Navigate to={profile ? "/app" : "/signin"} replace />;
}

function DashboardRouter() {
  const { profile } = useAuth();
  if (!profile) return null;

  switch (profile.role) {
    case "student":
      return <StudentDashboard />;
    case "parent":
      return <ParentDashboard />;
    case "principal":
      return <PrincipalDashboard />;
    case "teacher":
    case "counselor":
      return <TeacherDashboard />;
    default:
      return null;
  }
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/register-school" element={<RegisterSchool />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/app" element={<DashboardRouter />} />
            <Route path="/link" element={<LinkCodes />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
