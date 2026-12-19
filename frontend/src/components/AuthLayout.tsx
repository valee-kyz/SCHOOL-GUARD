import type { ReactNode } from "react";
import { Link } from "react-router-dom";

const points = [
  "One safe space for students, parents, and school staff.",
  "Private diary entries stay private unless the student shares them.",
  "Every school is isolated. Records are scoped to your school only.",
];

export default function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-navy-50 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative overflow-hidden bg-navy-900 px-5 pb-8 pt-7 text-white sm:px-8 lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-gold-400/10 blur-2xl" aria-hidden="true" />
        <div>
          <Link to="/signin" className="inline-flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gold-400 text-navy-950" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
                <path d="M12 2l8 3v6c0 5-3.4 8.9-8 11-4.6-2.1-8-6-8-11V5l8-3zm0 2.2L6 6.5V11c0 3.9 2.6 7.2 6 8.9 3.4-1.7 6-5 6-8.9V6.5l-6-2.3zm-1 4.8h2v3h3v2h-3v3h-2v-3H8v-2h3V9z" />
              </svg>
            </span>
            <span className="text-xl font-extrabold tracking-tight">
              School<span className="text-gold-400">Guard</span>
            </span>
          </Link>
          <h1 className="mt-6 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl lg:mt-10 lg:text-4xl">
            Safety and communication,
            <span className="block text-gold-400">one school at a time.</span>
          </h1>
          <p className="mt-3 max-w-md text-sm text-navy-100/90 lg:text-base">
            A focused workspace for student wellbeing, parent updates, teacher remarks, and principal reports.
          </p>
          <ul className="mt-5 hidden space-y-2.5 lg:block">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-sm text-navy-100">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-400 text-xs font-black text-navy-950" aria-hidden="true">
                  ✓
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-6 hidden text-xs font-semibold text-navy-100/60 lg:block">
          Keep your school code, student code, and parent ID private. They link accounts.
        </p>
      </aside>

      <main className="flex items-start justify-center px-4 py-6 sm:px-6 lg:items-center lg:px-10 lg:py-12">
        <div className="w-full max-w-lg">
          <div className="mb-4">
            <h2 className="text-2xl font-extrabold tracking-tight text-navy-900">{title}</h2>
            <p className="mt-1 text-sm text-navy-700">{subtitle}</p>
          </div>
          <div className="card sm:p-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
