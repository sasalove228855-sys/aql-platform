import { apiRequest, getToken, setToken } from './api.js?v=2';

export const COLLEGE_YEARS = [
  'الفرقة الأولى',
  'الفرقة الثانية',
  'الفرقة الثالثة',
  'الفرقة الرابعة',
];

export const ACADEMIC_YEARS = [
  'معادلة كلية الأعمال',
  ...COLLEGE_YEARS,
  'الشهادات المهنية',
];

export const DEPARTMENTS = [
  'معادلة كلية الأعمال',
  'الشعبة العامة',
  'المحاسبة',
  'إدارة الأعمال',
  'الاقتصاد',
  'التمويل والاستثمار',
  'التسويق',
  'نظم المعلومات الإدارية',
  'شعبة اللغة الإنجليزية',
  'الشهادات المهنية وسوق العمل',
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
  devices: [],
  settings: {},
  demoMode: false,
  loaded: false,
};

export async function hydrateSession() {
  try {
    if (getToken()) {
      const data = await apiRequest('/api/auth/me');
      state.user = data.user;
      state.devices = data.devices || [];
      state.settings = data.settings || {};
      state.demoMode = Boolean(data.demo_mode);
    } else {
      const cfg = await apiRequest('/api/auth/config');
      state.settings = cfg.settings || {};
      state.demoMode = Boolean(cfg.demo_mode);
    }
  } catch {
    setToken('');
    state.user = null;
    state.devices = [];
    try {
      const cfg = await apiRequest('/api/auth/config');
      state.settings = cfg.settings || {};
      state.demoMode = Boolean(cfg.demo_mode);
    } catch {
      state.settings = {};
      state.demoMode = false;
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
  state.devices = [];
}

export function getHomeRouteForRole(role) {
  if (role === 'admin') return '#/admin';
  if (role === 'instructor') return '#/instructor';
  if (role === 'student') return '#/student';
  return '#/';
}
