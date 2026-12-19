import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Spinner } from "./ui";

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-50 text-navy-800">
        <div className="flex items-center gap-3 text-sm font-bold">
          <Spinner className="h-6 w-6" />
          Loading your account...
        </div>
      </div>
    );
  }

  if (!profile) return <Navigate to="/signin" replace />;
  return <>{children}</>;
}
