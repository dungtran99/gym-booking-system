import axios from "axios";
import { ApiErrorResponse } from "../types/auth";

export const TOKEN_STORAGE_KEY = "gym_token";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = String(error.config?.url ?? "");
    if (status === 401 && !requestUrl.includes("/auth/login")) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    return Promise.reject(error);
  }
);

export function getApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(err)) {
    const details = err.response?.data?.details;
    if (Array.isArray(details) && details.length > 0) {
      const detailMessages = Array.from(
        new Set(
          details
            .map((item) =>
              item && typeof item === "object" && "message" in item
                ? String((item as { message?: unknown }).message ?? "").trim()
                : ""
            )
            .filter((msg) => msg.length > 0)
        )
      );
      if (detailMessages.length > 0) {
        return detailMessages.join(" • ");
      }
    }
    const serverMessage = err.response?.data?.message;
    if (serverMessage) {
      return serverMessage;
    }
    if (err.code === "ERR_NETWORK") {
      return "Không thể kết nối tới máy chủ Backend (http://localhost:5000).";
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "Đã xảy ra lỗi không xác định.";
}
