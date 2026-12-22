export type UserRole = "Admin" | "PT" | "Member";

export interface PtProfileSummary {
  id: number;
  specialty: string;
  experienceYears: number;
  bio?: string | null;
  isActive: boolean;
}

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  createdAt: string;
  ptProfile?: PtProfileSummary | null;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  code?: string;
  message?: string;
  details?: unknown;
}
