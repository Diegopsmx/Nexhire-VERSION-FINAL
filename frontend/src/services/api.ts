export type AdminUser = {
  id: string;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  is_staff: boolean;
  is_active: boolean;
  roles: string[];
  role?: string;
};

export type ApiList<T> = {
  count: number;
  limit: number;
  offset: number;
  results: T[];
};

export type ApiRecord = Record<string, unknown> & { id: string };

export type PublicVacancy = ApiRecord & {
  title: string;
  company_name: string;
  description: string;
  department: string;
  location: string;
  employment_type: string;
  salary_min: string | null;
  salary_max: string | null;
  created_at: string;
};

export type CandidateApplication = ApiRecord & {
  candidate_name: string;
  candidate_id: string;
  candidate_email: string;
  candidate_phone: string;
  candidate_summary: string;
  candidate_resume_file_name: string;
  candidate_resume_url: string;
  vacancy_id: string;
  vacancy_title: string;
  company_name: string;
  vacancy_department: string;
  vacancy_location: string;
  status: string;
  created_at: string;
  exam_available: boolean;
  exam_submitted: boolean;
  exam_attempts: number;
  exam_max_attempts: number;
  exam_score: number | null;
  exam_total: number | null;
  exam_passed: boolean | null;
};

export type CandidateProfile = ApiRecord & {
  full_name: string;
  email: string;
  phone: string;
  resume_url: string;
  resume_file_name: string;
  resume_file_url: string;
  summary: string;
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let csrfToken: string | null = null;

async function loadCsrfToken(): Promise<string> {
  const response = await fetch("/api/users/csrf/", {
    credentials: "same-origin",
  });
  const data = (await response.json()) as { csrfToken?: string; error?: string };

  if (!response.ok || !data.csrfToken) {
    throw new ApiError(data.error ?? "No se pudo preparar la sesión segura.", response.status);
  }

  csrfToken = data.csrfToken;
  return csrfToken;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);

  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {
    headers.set("X-CSRFToken", csrfToken ?? (await loadCsrfToken()));
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: "same-origin",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      `El servidor devolvió una respuesta inesperada (HTTP ${response.status}).`,
      response.status,
    );
  }
  if (!response.ok) {
    const body = data as { error?: string; errors?: Record<string, unknown> };
    const details = body.errors ? ` ${JSON.stringify(body.errors)}` : "";
    throw new ApiError(body.error ?? "Ocurrió un error al consultar la API." + details, response.status);
  }

  return data as T;
}

export const api = {
  currentUser: () => request<AdminUser>("/api/users/me/"),

  login: async (username: string, password: string) => {
    const user = await request<AdminUser>("/api/users/login/", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    csrfToken = null;
    return user;
  },

  registerCandidate: async (values: {
    username: string;
    email: string;
    password: string;
    first_name: string;
    last_name: string;
    terms_accepted: boolean;
  }) => {
    await request<AdminUser>("/api/users/register/", {
      method: "POST",
      body: JSON.stringify(values),
    });
    return api.login(values.username, values.password);
  },

  logout: async () => {
    const result = await request<{ message: string }>("/api/users/logout/", {
      method: "POST",
    });
    csrfToken = null;
    return result;
  },

  list: <T extends ApiRecord>(path: string) =>
    request<ApiList<T>>(`${path}?limit=100`),

  read: <T>(path: string) => request<T>(path),

  publicVacancy: (id: string) =>
    request<PublicVacancy>(`/api/vacancies/public/${id}/`),

  create: <T>(path: string, values: Record<string, unknown>) =>
    request<T>(path, { method: "POST", body: JSON.stringify(values) }),

  update: <T>(path: string, id: string, values: Record<string, unknown>) =>
    request<T>(`${path}${id}/`, {
      method: "PATCH",
      body: JSON.stringify(values),
    }),

  replace: <T>(path: string, values: Record<string, unknown>) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(values) }),

  uploadMultipart: <T>(path: string, body: FormData) =>
    request<T>(path, { method: "POST", body }),

  delete: (path: string, id: string) =>
    request<{ deleted: string }>(`${path}${id}/`, { method: "DELETE" }),

  summary: () =>
    request<{
      candidates: number;
      active_vacancies: number;
      applications: number;
      interviews: number;
      hired_applications: number;
    }>("/api/reports/summary/"),
};
