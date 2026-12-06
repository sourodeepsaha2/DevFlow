import { get, post, setToken, removeToken, getToken } from './api';
import { ApiResponse, User } from '../types/api';

const USER_KEY = 'devflow_auth_user';

export interface AuthResponseData {
  user: User;
  token: string;
}

export const authService = {
  async register(email: string, password: string, name?: string): Promise<AuthResponseData> {
    const res = await post<ApiResponse<AuthResponseData>>('/api/auth/register', {
      email,
      password,
      name,
    });
    const data = res.data;
    setToken(data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    return data;
  },

  async login(email: string, password: string): Promise<AuthResponseData> {
    const res = await post<ApiResponse<AuthResponseData>>('/api/auth/login', {
      email,
      password,
    });
    const data = res.data;
    setToken(data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    return data;
  },

  async getMe(): Promise<User> {
    const res = await get<ApiResponse<User>>('/api/auth/me');
    localStorage.setItem(USER_KEY, JSON.stringify(res.data));
    return res.data;
  },

  logout(): void {
    removeToken();
    localStorage.removeItem(USER_KEY);
  },

  getStoredUser(): User | null {
    const stored = localStorage.getItem(USER_KEY);
    if (!stored) return null;
    try {
      return JSON.parse(stored) as User;
    } catch {
      return null;
    }
  },

  getStoredToken(): string | null {
    return getToken();
  },

  isAuthenticated(): boolean {
    return !!getToken() && !!this.getStoredUser();
  },
};
