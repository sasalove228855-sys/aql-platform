import { apiRequest, getToken, setToken } from './api.js';

export const ACADEMIC_YEARS = ['الفرقة الأولى', 'الفرقة الثانية', 'الفرقة الثالثة', 'الفرقة الرابعة'];

export const DEPARTMENTS = [
  'الشعبة العامة',
  'المحاسبة',
  'إدارة الأعمال',
  'الاقتصاد',
  'التمويل والاستثمار',
  'التسويق',
  'نظم المعلومات الإدارية',
  'شعبة اللغة الإنجليزية',
];

export const SEMESTERS = ['الفصل الدراسي الأول', 'الفصل الدراسي الثاني'];

export const COVER_OPTIONS = [
  { label: 'غلاف المحاسبة والدفاتر المالية', value: '/assets/course_accounting_cover.jpg' },
  { label: 'غلاف الإدارة والاقتصاد', value: '/assets/course_management_cover.jpg' },
  { label: 'غلاف التمويل والاستثمار', value: '/assets/course_finance_cover.jpg' },
  { label: 'غلاف التسويق والاستراتيجية', value: '/assets/course_marketing_cover.jpg' },
];

export const state = {
  user: null,
  settings: {},
  loaded: false,
};

export async function hydrateSession() {
  try {
    if (getToken()) {
      const data = await apiRequest('/api/auth/me');
      state.user = data.user;
      state.settings = data.settings || {};
    } else {
      const data = await apiRequest('/api/payments/settings');
      state.settings = data.settings || {};
    }
  } catch {
    setToken('');
    state.user = null;
    try {
      const data = await apiRequest('/api/payments/settings');
      state.settings = data.settings || {};
    } catch {
      state.settings = {};
    }
  } finally {
    state.loaded = true;
  }
}

export function setSession(token, user) {
  setToken(token);
  state.user = user;
}

export function clearSession() {
  setToken('');
  state.user = null;
}

export function getHomeRouteForRole(role) {
  if (role === 'admin') return '#/admin';
  if (role === 'instructor') return '#/instructor';
  if (role === 'student') return '#/student';
  return '#/';
}
