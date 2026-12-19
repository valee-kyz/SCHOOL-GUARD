export type Role = "student" | "parent" | "teacher" | "principal" | "counselor";

export const ROLES: Role[] = ["student", "parent", "teacher", "principal", "counselor"];

export interface School {
  id: string;
  name: string;
  school_code: string;
}

export interface Profile {
  id: string;
  school_id: string;
  role: Role;
  full_name: string;
  email: string | null;
  class_name: string | null;
  link_code: string;
  created_at: string;
  school?: School | null;
}

export interface ChildLink {
  id: string;
  full_name: string;
  class_name: string | null;
  link_code: string;
  link_id: string;
  linked_at: string;
}

export interface ParentLink {
  id: string;
  full_name: string;
  link_code: string;
  link_id: string;
  linked_at: string;
}

export interface LinksResponse {
  code: string;
  role: Role;
  children: ChildLink[];
  parents: ParentLink[];
}

export type Visibility = "private" | "shared";

export interface DiaryEntry {
  id: string;
  school_id: string;
  student_id: string;
  body: string;
  mood: string | null;
  visibility: Visibility;
  created_at: string;
  updated_at: string;
}

export interface Remark {
  id: string;
  school_id: string;
  teacher_id: string;
  student_id: string;
  body: string;
  created_at: string;
  teacher_name: string;
  student_name: string;
  student_code: string | null;
  student_class: string | null;
}

export interface ChatMessage {
  id: string;
  school_id: string;
  class_name: string;
  sender_id: string;
  body: string;
  created_at: string;
  sender_name: string;
  sender_role: Role;
}

export type ReportCategory = "report" | "announcement";
export type ReportAudience = "all" | "parents" | "staff" | "students";

export interface PrincipalReport {
  id: string;
  school_id: string;
  principal_id: string;
  category: ReportCategory;
  audience: ReportAudience;
  title: string;
  body: string;
  created_at: string;
  principal_name: string;
}

export type AlertLevel = "info" | "concern" | "urgent";

export interface WelfareAlert {
  id: string;
  school_id: string;
  student_id: string;
  raised_by: string;
  level: AlertLevel;
  message: string;
  status: "open" | "resolved";
  created_at: string;
  resolved_at: string | null;
  student_name: string;
  student_code: string | null;
  raised_by_name: string;
}

export type AttendanceAction = "clock_in" | "clock_out";

export interface AttendanceLog {
  id: string;
  school_id: string;
  student_id: string;
  action: AttendanceAction;
  created_at: string;
}

export type NotificationType = "attendance_clock_in" | "attendance_clock_out";

export interface AppNotification {
  id: string;
  school_id: string;
  user_id: string;
  student_id: string;
  type: NotificationType;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  student_name: string;
  student_code: string | null;
}

export interface Assessment {
  id: string;
  school_id: string;
  class_name: string;
  student_id: string;
  teacher_id: string;
  subject: string;
  title: string;
  score: number;
  max_score: number;
  created_at: string;
  student_name: string;
  student_code: string | null;
  teacher_name: string;
  percentage: number;
}

export const ROLE_LABELS: Record<Role, string> = {
  student: "Student",
  parent: "Parent",
  teacher: "Teacher",
  principal: "Principal",
  counselor: "Counselor",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  student: "Private or shared diary, safety tips, teacher remarks, and class chat.",
  parent: "See linked children, shared diary entries, remarks, reports, and welfare alerts.",
  teacher: "Write remarks and moderate class chat.",
  principal: "Publish reports and announcements to the school.",
  counselor: "Support students with remarks and welfare alerts.",
};

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
