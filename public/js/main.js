import { apiRequest } from './api.js?v=2';
import { state, hydrateSession, clearSession } from './state.js?v=2';
import { esc, roleLabel, showToast } from './ui.js?v=2';
import { renderLandingView, renderCourseDetailView } from './views/landing.js?v=2';
import { renderAuthView } from './views/auth.js?v=2';
import { renderStudentView } from './views/student.js?v=2';
import { renderInstructorView } from './views/instructor.js?v=2';
import { renderAdminView } from './views/admin.js?v=2';
import { renderAccountView } from './views/account.js?v=2';

const appRoot = document.getElementById('app-root');
const mainNav = document.getElementById('main-nav');
const headerActions = document.getElementById('header-actions');
const announcementBar = document.getElementById('announcement-bar');

function renderAnnouncement() {
  const msg = state.settings?.platform_announcement;
  if (msg && msg.trim()) {
    announcementBar.textContent = msg;
    announcementBar.hidden = false;
  } else {
    announcementBar.hidden = true;
  }
}

function renderHeader() {
  const hash = window.location.hash || '#/';
  const links = [
    {
      href: '#/',
      label: 'المقررات الدراسية',
      match: (h) => h === '#/' || h === '' || h.startsWith('#/course/'),
    },
  ];

  if (state.user) {
    if (state.user.role === 'student') {
      links.push({ href: '#/student', label: 'بوابة الطالب', match: (h) => h === '#/student' });
    }
    if (state.user.role === 'instructor') {
      links.push({ href: '#/instructor', label: 'لوحة المحاضر', match: (h) => h === '#/instructor' });
    }
    if (state.user.role === 'admin') {
      links.push({ href: '#/admin', label: 'لوحة الأدمن والأمان', match: (h) => h === '#/admin' });
      links.push({ href: '#/instructor', label: 'استوديو المقررات', match: (h) => h === '#/instructor' });
    }
    links.push({ href: '#/account', label: 'تغيير كلمة المرور', match: (h) => h === '#/account' });
  }

  mainNav.innerHTML = links
    .map(
      (l) => `<a href="${l.href}" class="nav-link ${l.match(hash) ? 'is-active' : ''}">${esc(l.label)}</a>`
    )
    .join('');

  if (state.user) {
    const initial = (state.user.full_name || 'ع').trim().charAt(0);
    headerActions.innerHTML = `
      <a href="#/account" class="user-chip" title="إعدادات أمان الحساب وتغيير كلمة المرور">
        <span class="user-avatar">${esc(initial)}</span>
        <div class="user-chip-meta">
          <strong>${esc(state.user.full_name)}</strong>
          <span>${esc(roleLabel(state.user.role))}</span>
        </div>
      </a>
      <button type="button" class="btn btn--ghost btn--sm" id="logout-btn">خروج</button>
    `;

    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      } catch {
        // Proceed with local cleanup even if session already expired
      }
      clearSession();
      showToast('تم تسجيل الخروج وإنهاء الجلسة بأمان');
      renderHeader();
      window.location.hash = '#/';
      route();
    });
  } else {
    headerActions.innerHTML = `
      <a href="#/auth" class="btn btn--primary btn--sm" id="header-login-btn">${
        state.demoMode ? 'تسجيل الدخول / تجربة المنصة' : 'تسجيل الدخول'
      }</a>
    `;
  }
}

async function route() {
  renderAnnouncement();
  renderHeader();
  const hash = window.location.hash || '#/';
  window.scrollTo({ top: 0, behavior: 'instant' });

  if (hash === '#/auth') {
    renderAuthView(appRoot, () => {
      renderHeader();
    });
    return;
  }

  if (hash === '#/account') {
    await renderAccountView(appRoot, () => renderHeader());
    return;
  }

  if (hash === '#/student') {
    await renderStudentView(appRoot, () => renderHeader());
    return;
  }

  if (hash === '#/instructor') {
    await renderInstructorView(appRoot);
    return;
  }

  if (hash === '#/admin') {
    await renderAdminView(appRoot, () => renderAnnouncement());
    return;
  }

  const courseMatch = hash.match(/^#\/course\/(\d+)$/);
  if (courseMatch) {
    await renderCourseDetailView(appRoot, Number(courseMatch[1]));
    return;
  }

  await renderLandingView(appRoot);
}

async function bootstrap() {
  await hydrateSession();
  window.addEventListener('hashchange', route);
  await route();
}

bootstrap();
