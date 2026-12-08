import { apiRequest } from "./apiClient";

export const getSiteSettings = () =>
  apiRequest("/settings");
