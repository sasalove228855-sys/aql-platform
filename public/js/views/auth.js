import { apiRequest } from '../api.js';
import { ACADEMIC_YEARS, DEPARTMENTS, state, setSession, getHomeRouteForRole } from '../state.js';
import { esc, showToast } from '../ui.js';

const DEMO_ACCOUNTS = [
  {
    role: 'مدير النظام (أدمن)',
    badgeClass: 'badge--gold',
    name: 'أ. محمود الشريف',
    email: 'admin@aql.edu.eg',
    pass: 'Admin@123',
    desc: 'مراجعة وتأكيد إيصالات فودافون كاش وإنستا باي وإدارة الأمان',
  },
  {
    role: 'محاضر جامعي',
    badgeClass: 'badge--emerald',
    name: 'د. كريم عبد الرحمن',
    email: 'dr.karim@aql.edu.eg',
    pass: 'Teacher@123',
    desc: 'إنشاء المقررات والمحاضرات والاختبارات ومتابعة الطلاب',
  },
  {
    role: 'طالب كلية الأعمال',
    badgeClass: 'badge--neutral',
    name: 'أحمد طارق محمود',
    email: 'student@aql.edu.eg',
    pass: 'Student@123',
    desc: 'مشاهدة المحاضرات وحل الاختبارات والدفع بفودافون كاش وإنستا باي',
  },
];

export function renderAuthView(container, onAuthSuccess) {
  let mode = 'login';

  const draw = () => {
    const showDemo = Boolean(state.demoMode);
    const maxDevices = Number(state.settings?.max_student_devices) || 1;

    const authCardHtml = `
      <div class="card card-pad">
        <div class="tabs" style="margin-bottom:20px;">
          <button type="button" class="tab-btn ${mode === 'login' ? 'is-active' : ''}" id="auth-tab-login">تسجيل الدخول</button>
          <button type="button" class="tab-btn ${mode === 'register' ? 'is-active' : ''}" id="auth-tab-register">حساب طالب جديد</button>
        </div>

        ${
          mode === 'login'
            ? `
              <h1 style="font-size:1.5rem;margin-bottom:6px;">تسجيل الدخول إلى منصة عقل</h1>
              <p style="color:var(--ink-secondary);font-size:0.92rem;margin-bottom:20px;">
                أدخل بريدك الإلكتروني وكلمة المرور للوصول إلى بوابة الطالب أو المحاضر أو الإدارة.
              </p>
              <form id="login-form" class="form-grid">
                <div class="field">
                  <label for="login-email">البريد الإلكتروني</label>
                  <input class="input mono" id="login-email" name="email" type="email" autocomplete="email" required placeholder="name@example.com" />
                </div>
                <div class="field">
                  <label for="login-password">كلمة المرور</label>
                  <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••" />
                </div>
                <button type="submit" class="btn btn--primary btn--lg btn--full" id="login-submit-btn">دخول آمن إلى المنصة</button>
              </form>
            `
            : `
              <h1 style="font-size:1.5rem;margin-bottom:6px;">إنشاء حساب طالب — كلية الأعمال</h1>
              <p style="color:var(--ink-secondary);font-size:0.92rem;margin-bottom:20px;">
                سجّل بياناتك الأكاديمية للاشتراك في مقررات فرقتك الدراسية.
              </p>
              <form id="register-form" class="form-grid">
                <div class="field">
                  <label for="reg-name">الاسم الثلاثي</label>
                  <input class="input" id="reg-name" name="full_name" required placeholder="مثال: يوسف محمد علي" />
                </div>
                <div class="form-grid form-grid--2">
                  <div class="field">
                    <label for="reg-email">البريد الإلكتروني</label>
                    <input class="input mono" id="reg-email" name="email" type="email" required placeholder="student@example.com" />
                  </div>
                  <div class="field">
                    <label for="reg-phone">رقم الهاتف (واتساب / فودافون كاش)</label>
                    <input class="input mono" id="reg-phone" name="phone" required placeholder="010XXXXXXXX" />
                  </div>
                </div>
                <div class="form-grid form-grid--2">
                  <div class="field">
                    <label for="reg-year">الفرقة الدراسية</label>
                    <select class="select" id="reg-year" name="academic_year">
                      ${ACADEMIC_YEARS.map((y) => `<option value="${esc(y)}">${esc(y)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label for="reg-dept">القسم / الشعبة</label>
                    <select class="select" id="reg-dept" name="department">
                      ${DEPARTMENTS.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="field">
                  <label for="reg-pass">كلمة المرور</label>
                  <input class="input" id="reg-pass" name="password" type="password" minlength="8" required placeholder="٨ أحرف على الأقل" />
                </div>
                <button type="submit" class="btn btn--primary btn--lg btn--full" id="register-submit-btn">إنشاء الحساب وربط الجهاز</button>
              </form>
            `
        }

        <div class="security-notice">
          <strong>سياسة حماية المحتوى والأجهزة:</strong>
          يرتبط حساب الطالب تلقائياً بحد أقصى
          <strong>${maxDevices === 1 ? 'جهاز واحد فقط' : `${maxDevices} أجهزة`}</strong>
          لمنع مشاركة الحسابات. في حال تغيير هاتفك أو جهازك، تواصل مع إدارة المنصة لفك الارتباط فوراً.
        </div>
      </div>
    `;

    const demoPanelHtml = showDemo
      ? `
        <aside class="demo-accounts-box">
          <span class="badge badge--gold" style="margin-bottom:10px;">وضع التجربة (DEMO_MODE)</span>
          <h2 style="font-size:1.2rem;margin-bottom:6px;">حسابات التجربة المحلية</h2>
          <p style="font-size:0.86rem;color:var(--ink-secondary);">
            تظهر هذه القائمة فقط لأن <span class="mono">DEMO_MODE=true</span> مُفعّل حالياً. في بيئة الإنتاج تختفي تلقائياً.
          </p>
          <div class="demo-account-list">
            ${DEMO_ACCOUNTS.map(
              (acc, idx) => `
              <button type="button" class="demo-account-card" data-demo-idx="${idx}">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                    <strong>${esc(acc.name)}</strong>
                    <span class="badge ${acc.badgeClass}">${esc(acc.role)}</span>
                  </div>
                  <small style="display:block;margin-bottom:4px;">${esc(acc.desc)}</small>
                  <small class="mono" style="color:var(--brand-emerald);">${esc(acc.email)} • ${esc(acc.pass)}</small>
                </div>
                <span class="btn btn--secondary btn--sm">دخول</span>
              </button>
            `
            ).join('')}
          </div>
        </aside>
      `
      : '';

    container.innerHTML = `
      <section class="auth-wrap">
        <div class="container">
          <div class="${showDemo ? 'auth-layout' : 'auth-single'}">
            ${authCardHtml}
            ${demoPanelHtml}
          </div>
        </div>
      </section>
    `;

    container.querySelector('#auth-tab-login')?.addEventListener('click', () => {
      mode = 'login';
      draw();
    });
    container.querySelector('#auth-tab-register')?.addEventListener('click', () => {
      mode = 'register';
      draw();
    });

    const handleLogin = async (email, password) => {
      const btn = container.querySelector('#login-submit-btn');
      if (btn) btn.disabled = true;
      try {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        setSession(res.token, res.user);
        showToast(`أهلاً بك، ${res.user.full_name}`, 'success');
        onAuthSuccess();
        window.location.hash = getHomeRouteForRole(res.user.role);
      } catch (err) {
        showToast(err.message, 'error');
        if (btn) btn.disabled = false;
      }
    };

    container.querySelector('#login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      await handleLogin(fd.get('email'), fd.get('password'));
    });

    container.querySelector('#register-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = container.querySelector('#register-submit-btn');
      btn.disabled = true;
      try {
        const fd = new FormData(e.currentTarget);
        const res = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: Object.fromEntries(fd.entries()),
        });
        setSession(res.token, res.user);
        showToast(res.message || 'تم إنشاء حسابك بنجاح!', 'success');
        onAuthSuccess();
        window.location.hash = '#/student';
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });

    container.querySelectorAll('[data-demo-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acc = DEMO_ACCOUNTS[Number(btn.dataset.demoIdx)];
        if (acc) handleLogin(acc.email, acc.pass);
      });
    });
  };

  draw();
}
