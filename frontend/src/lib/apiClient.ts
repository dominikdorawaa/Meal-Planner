import type { RecipeImageInput } from './recipeImage';
import type { MeasureKind, ProductMeasure } from './measures';
import { getLanguage, t } from '../i18n';
import type { ShoppingDepartments } from './shoppingCategories';
import type { ImportQuota, RecipeImportJob, RecipeImportJobs } from './recipeImport';

const API_BASE_URL = import.meta.env.VITE_API_URL || (
  import.meta.env.MODE === 'development'
    ? 'http://localhost:8080'
    : 'https://calendories-a6350b0423bd.herokuapp.com'
);

const TOKEN_KEY = 'mp_auth_token';
const USER_KEY = 'mp_auth_user';

// Typy 

export type UserRole = 'USER' | 'ADMIN';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role?: UserRole;
}

export interface ProductSearchFilters {
  maxKcal?: string;
  minProtein?: string;
  maxFat?: string;
  maxCarbs?: string;
}

export interface ProductSearchParams {
  query: string;
  page: number;
  size: number;
  filters: ProductSearchFilters;
}

export interface Product {
  id: string;
  name: string;
  brand?: string | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  saturated_fat?: number | null;
  sugars?: number | null;
  fiber?: number | null;
  salt?: number | null;
  unit?: string | null;
  image_url?: string | null;
  measures?: ProductMeasure[] | null;
  generic_measures?: ProductMeasure[] | null;
  bar_code?: string | null;
  status?: string;
  source?: string;
  created_by?: string | null;
  deleted?: boolean;
}

export interface RecipeSummary {
  id: string;
  name: string;
  images?: RecipeImageInput[] | null;
  kcal?: number | null;
  protein?: number | null;
  fat?: number | null;
  carbs?: number | null;
  prep_time?: number | null;
  portions?: number | null;
  created_by?: string | null;
  status?: string;
  own?: boolean;
  saved?: boolean;
}

export interface ProductSearchPage {
  items: Product[];
  page: number;
  size: number;
  has_next: boolean;
}

interface AuthResponse {
  token: string;
  user_id: string;
  email: string;
  name: string;
  role: UserRole;
}

// Token helpers

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function toAuthUser(data: AuthResponse): AuthUser {
  return { userId: data.user_id, email: data.email, name: data.name, role: data.role };
}

function saveSession(data: AuthResponse) {
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(USER_KEY, JSON.stringify(toAuthUser(data)));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

// HTTP helper 

let longPendingRequestsCount = 0;

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  requiresAuth = true,
  slowNotice = true
): Promise<T> {
  const isFormData = body instanceof FormData;
  const headers: Record<string, string> = {
    'Accept-Language': getLanguage(),
  };
  if (!isFormData) headers['Content-Type'] = 'application/json';

  if (requiresAuth) {
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  let isLong = false;
  const timeoutId = setTimeout(() => {
    if (!slowNotice) return;
    isLong = true;
    longPendingRequestsCount++;
    if (longPendingRequestsCount === 1) {
      window.dispatchEvent(new CustomEvent('backend-loading', { detail: { isLoading: true } }));
    }
  }, 10000); // 10 sekund - próg powiadomienia o ładowaniu

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: isFormData ? body : body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      if (res.status === 401) {
        if (getToken()) {
          clearSession();
          window.dispatchEvent(new Event('auth-change'));
          throw new Error(t('api.sessionExpired'));
        }
      }
      let message: string;
      let errorBody: unknown = null;
      try {
        const err = await res.json();
        errorBody = err;
        message = err.error || err.message || t('api.serverError', { status: res.status });
      } catch {
        message = t('api.serverError', { status: res.status });
      }
      throw new ApiError(message, res.status, errorBody);
    }

    // 204 No Content
    if (res.status === 204) return undefined as T;

    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  } finally {
    clearTimeout(timeoutId);
    if (isLong) {
      longPendingRequestsCount--;
      if (longPendingRequestsCount === 0) {
        window.dispatchEvent(new CustomEvent('backend-loading', { detail: { isLoading: false } }));
      }
    }
  }
}

// Auth API 

export const api = {
  auth: {
    async register(email: string, password: string, name: string): Promise<AuthUser> {
      const data = await request<AuthResponse>('POST', '/api/auth/register', { email, password, name }, false);
      saveSession(data);
      return toAuthUser(data);
    },

    async login(email: string, password: string): Promise<AuthUser> {
      const data = await request<AuthResponse>('POST', '/api/auth/login', { email, password }, false);
      saveSession(data);
      return toAuthUser(data);
    },

    async refresh(): Promise<void> {
      const renewedToken = getToken();
      const data = await request<AuthResponse>('POST', '/api/auth/refresh');
      if (getToken() === renewedToken) saveSession(data);
    },

    logout() {
      clearSession();
    },

    getUser(): AuthUser | null {
      return getStoredUser();
    },
  },

  // ─── Profile API ─────────────────────────────────────────────────────────────
  profile: {
    async get(): Promise<any> {
      return request<any>('GET', '/api/profile');
    },

    async update(data: any): Promise<any> {
      return request<any>('PUT', '/api/profile', data);
    }
  },

  // ─── Products API ────────────────────────────────────────────────────────────
  products: {
    async search({ query, page, size, filters }: ProductSearchParams): Promise<ProductSearchPage> {
      const params = new URLSearchParams({ q: query.trim(), page: String(page), size: String(size) });
      const filterParams: Record<keyof ProductSearchFilters, string> = {
        maxKcal: 'max_kcal', minProtein: 'min_protein', maxFat: 'max_fat', maxCarbs: 'max_carbs',
      };
      for (const [key, param] of Object.entries(filterParams)) {
        const value = filters[key as keyof ProductSearchFilters];
        if (value !== undefined && value !== '') params.set(param, value);
      }
      return request<ProductSearchPage>('GET', `/api/products/search?${params}`);
    },
    async getById(id: string): Promise<any> {
      return request<any>('GET', `/api/products/${id}`);
    },
    async getByBarCode(barCode: string): Promise<Product> {
      return request<Product>('GET', `/api/products/barcode/${encodeURIComponent(barCode)}`);
    },
    async getExistingByBarCode(barCode: string): Promise<Product> {
      return request<Product>('GET', `/api/products/barcode/${encodeURIComponent(barCode)}/existing`);
    },
    async create(data: any): Promise<any> {
      return request<any>('POST', '/api/products', data);
    },
    async update(id: string, data: Record<string, unknown>): Promise<Product> {
      return request<Product>('PUT', `/api/products/${id}`, data);
    },
    async createOwnVersion(id: string, data: Record<string, unknown>): Promise<Product> {
      return request<Product>('POST', `/api/products/${id}/own-version`, data);
    },
    async delete(id: string): Promise<void> {
      return request<void>('DELETE', `/api/products/${id}`);
    },
    async saved(): Promise<Product[]> {
      return request<Product[]>('GET', '/api/products/saved');
    },
    async own(): Promise<Product[]> {
      return request<Product[]>('GET', '/api/products/own');
    },
    async save(id: string): Promise<void> {
      return request<void>('POST', `/api/products/${id}/saved`);
    },
    async unsave(id: string): Promise<void> {
      return request<void>('DELETE', `/api/products/${id}/saved`);
    }
  },

  measureKinds: {
    async list(): Promise<MeasureKind[]> {
      return request<MeasureKind[]>('GET', '/api/measure-kinds');
    }
  },

  // ─── Recipes API ─────────────────────────────────────────────────────────────
  recipes: {
    async getAll(): Promise<any[]> {
      return request<any[]>('GET', '/api/recipes');
    },
    async getById(id: string): Promise<any> {
      return request<any>('GET', `/api/recipes/${id}`);
    },
    async create(data: any): Promise<any> {
      return request<any>('POST', '/api/recipes', data);
    },
    async update(id: string, data: any): Promise<any> {
      return request<any>('PUT', `/api/recipes/${id}`, data);
    },
    async archive(id: string): Promise<any> {
      return request<any>('PATCH', `/api/recipes/${id}/archive`);
    },
    async restore(id: string): Promise<RecipeSummary> {
      return request<RecipeSummary>('PATCH', `/api/recipes/${id}/restore`);
    },
    async saved(): Promise<RecipeSummary[]> {
      return request<RecipeSummary[]>('GET', '/api/recipes/saved');
    },
    async save(id: string): Promise<void> {
      return request<void>('POST', `/api/recipes/${id}/saved`);
    },
    async unsave(id: string): Promise<void> {
      return request<void>('DELETE', `/api/recipes/${id}/saved`);
    },
    async uploadImage(photo: Blob): Promise<string> {
      const form = new FormData();
      form.append('file', photo, 'recipe-photo.jpg');
      const { url } = await request<{ url: string }>('POST', '/api/recipes/images', form);
      return url;
    }
  },

  recipeImports: {
    async quota(): Promise<ImportQuota> {
      return request<ImportQuota>('GET', '/api/recipe-imports/quota');
    },
    async start({ photos, pdf, text, url }: { photos?: Blob[]; pdf?: File; text?: string; url?: string }): Promise<RecipeImportJob> {
      const form = new FormData();
      photos?.forEach((photo, index) => form.append('files', photo, `recipe-import-${index + 1}.jpg`));
      if (pdf) form.append('files', pdf, pdf.name);
      if (text) form.append('text', text);
      if (url) form.append('url', url);
      return request<RecipeImportJob>('POST', '/api/recipe-imports/jobs', form, true, false);
    },
    async list(): Promise<RecipeImportJobs> {
      return request<RecipeImportJobs>('GET', '/api/recipe-imports/jobs', undefined, true, false);
    },
    async get(id: string): Promise<RecipeImportJob> {
      return request<RecipeImportJob>('GET', `/api/recipe-imports/jobs/${id}`, undefined, true, false);
    },
    async saveRecipe(id: string, index: number, recipe: unknown): Promise<RecipeSummary> {
      return request<RecipeSummary>('POST', `/api/recipe-imports/jobs/${id}/recipes/${index}`, recipe);
    },
    async dismissRecipe(id: string, index: number): Promise<void> {
      return request<void>('DELETE', `/api/recipe-imports/jobs/${id}/recipes/${index}`);
    },
    async restoreRecipe(id: string, index: number): Promise<void> {
      return request<void>('POST', `/api/recipe-imports/jobs/${id}/recipes/${index}/restore`);
    },
    async dismiss(id: string): Promise<void> {
      return request<void>('DELETE', `/api/recipe-imports/jobs/${id}`);
    },
    async restore(id: string): Promise<void> {
      return request<void>('POST', `/api/recipe-imports/jobs/${id}/restore`);
    }
  },

  push: {
    async key(): Promise<{ public_key?: string | null }> {
      return request<{ public_key?: string | null }>('GET', '/api/push/key', undefined, true, false);
    },
    async subscribe({ endpoint, keys }: PushSubscriptionJSON): Promise<void> {
      return request<void>('PUT', '/api/push/subscription', { endpoint, keys }, true, false);
    }
  },

  // ─── Meals API ───────────────────────────────────────────────────────────────
  meals: {
    async getRange(from: string, to: string): Promise<any[]> {
      return request<any[]>('GET', `/api/meals?${new URLSearchParams({ from, to })}`);
    },
    async recent(): Promise<any[]> {
      return request<any[]>('GET', '/api/meals/recent');
    },
    async getById(id: string): Promise<any> {
      return request<any>('GET', `/api/meals/${id}`);
    },
    async add(data: any): Promise<any> {
      return request<any>('POST', '/api/meals', data);
    },
    async update(id: string, data: any): Promise<any> {
      return request<any>('PUT', `/api/meals/${id}`, data);
    },
    async delete(id: string): Promise<void> {
      return request<void>('DELETE', `/api/meals/${id}`);
    }
  },

  // ─── Shopping List API ───────────────────────────────────────────────────────
  shoppingList: {
    async getItems(): Promise<any[]> {
      return request<any[]>('GET', '/api/shopping-list');
    },
    async getRecipes(): Promise<any[]> {
      return request<any[]>('GET', '/api/shopping-list/recipes');
    },
    async addItem(data: any): Promise<any> {
      return request<any>('POST', '/api/shopping-list', data);
    },
    async addRecipe(data: any): Promise<any> {
      return request<any>('POST', '/api/shopping-list/recipes', data);
    },
    async toggleItem(id: string, is_checked: boolean): Promise<any> {
      return request<any>('PATCH', `/api/shopping-list/${id}`, { is_checked });
    },
    async deleteItem(id: string): Promise<void> {
      return request<void>('DELETE', `/api/shopping-list/${id}`);
    },
    async getDepartments(): Promise<ShoppingDepartments> {
      return request<ShoppingDepartments>('GET', '/api/shopping-list/departments');
    },
    async assignDepartment(data: { product_name: string; department?: string; new_department_name?: string }): Promise<ShoppingDepartments> {
      return request<ShoppingDepartments>('PUT', '/api/shopping-list/departments/assignments', data);
    },
    async deleteDepartment(id: string): Promise<ShoppingDepartments> {
      return request<ShoppingDepartments>('DELETE', `/api/shopping-list/departments/${encodeURIComponent(id)}`);
    },
    async clearAll(): Promise<void> {
      return request<void>('DELETE', '/api/shopping-list/clear');
    }
  },

  // Generyczne metody 
  get<T>(path: string): Promise<T> {
    return request<T>('GET', path);
  },
  post<T>(path: string, body: unknown): Promise<T> {
    return request<T>('POST', path, body);
  },
  put<T>(path: string, body: unknown): Promise<T> {
    return request<T>('PUT', path, body);
  },
  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>('PATCH', path, body);
  },
  delete<T>(path: string): Promise<T> {
    return request<T>('DELETE', path);
  },
};
