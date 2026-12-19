import { Link } from "react-router-dom";
import { BrandMark } from "../components/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-50 px-4">
      <div className="card w-full max-w-md text-center sm:p-8">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <p className="mt-5 text-xs font-black uppercase tracking-widest text-gold-700">404</p>
        <h1 className="mt-1 text-2xl font-extrabold text-navy-900">Page not found</h1>
        <p className="mt-2 text-sm text-navy-700">The page you asked for does not exist or was moved.</p>
        <Link to="/" className="btn-gold mt-5 w-full">
          Go to SchoolGuard
        </Link>
      </div>
    </div>
  );
}
